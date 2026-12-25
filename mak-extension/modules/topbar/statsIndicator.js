// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Stats: one compact menu-bar item (CPU, memory, temperature) in the style of
// iStat Menus; its menu holds the details (network, swap, disk, load, uptime).

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const INTERVAL_S = 2;
const decoder = new TextDecoder();

function read(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? decoder.decode(bytes) : '';
    } catch {
        return '';
    }
}

// The CPU package sensor: coretemp "Package id 0", k10temp "Tctl", else the first CPU-ish one.
function findTempInput() {
    const base = '/sys/class/hwmon';
    let fallback = null;
    try {
        const dir = Gio.File.new_for_path(base).enumerate_children('standard::name', 0, null);
        let info;
        const hw = [];
        while ((info = dir.next_file(null)))
            hw.push(info.get_name());
        dir.close(null);
        for (const prefer of ['coretemp', 'k10temp', 'zenpower', 'cpu_thermal', 'acpitz']) {
            for (const h of hw) {
                if (read(`${base}/${h}/name`).trim() !== prefer)
                    continue;
                for (let i = 1; i < 16; i++) {
                    const label = read(`${base}/${h}/temp${i}_label`).trim();
                    const input = `${base}/${h}/temp${i}_input`;
                    if (!GLib.file_test(input, GLib.FileTest.EXISTS))
                        continue;
                    if (/package|tctl|tdie/i.test(label))
                        return input;
                    fallback ??= input;
                }
            }
        }
    } catch {}
    return fallback;
}

const fmtBytes = b => {
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (b >= 1024 && i < u.length - 1) {
        b /= 1024;
        i++;
    }
    return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`;
};
const fmtRate = b => `${fmtBytes(b)}/s`;

export const StatsIndicator = GObject.registerClass(
class StatsIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Mak Stats');
        this.add_style_class_name('mak-stats');

        const box = new St.BoxLayout({style_class: 'mak-stats-box', y_align: Clutter.ActorAlign.CENTER});
        this._cpu = this._cell(box, 'CPU');
        this._mem = this._cell(box, 'MEM');
        this._temp = this._cell(box, null);
        this.add_child(box);

        this._rows = {};
        const section = (title, keys) => {
            const head = new PopupMenu.PopupMenuItem(title, {reactive: false});
            head.label.add_style_class_name('mak-stats-heading');
            this.menu.addMenuItem(head);
            for (const k of keys) {
                const row = new PopupMenu.PopupMenuItem('', {reactive: false});
                row.label.x_expand = true;
                const val = new St.Label({style_class: 'mak-stats-value', y_align: Clutter.ActorAlign.CENTER});
                row.add_child(val);
                this.menu.addMenuItem(row);
                this._rows[k] = {row, val};
                row.label.text = k;
            }
        };
        section('Processor', ['Usage', 'Load average', 'Temperature']);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        section('Memory', ['Used', 'Swap']);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        section('Network', ['Download', 'Upload']);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        section('Disk', ['Home', 'Uptime']);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const open = new PopupMenu.PopupMenuItem('Open System Monitor…');
        open.connect('activate', () => {
            // Mission Center first (the rice's system monitor), then the GNOME ones
            for (const id of ['io.missioncenter.MissionCenter.desktop', 'org.gnome.SystemMonitor.desktop',
                'gnome-system-monitor.desktop', 'net.nokyan.Resources.desktop']) {
                const app = Gio.DesktopAppInfo.new(id);
                if (!app) continue;
                try { app.launch([], null); return; } catch {}
            }
        });
        this.menu.addMenuItem(open);

        this.menu.connect('open-state-changed', (_m, open) => {
            if (!open)
                return;
            // Non-clickable rows are styled :insensitive (greyed); show them in the menu's text colour.
            try {
                const c = this.menu.box.get_theme_node().get_foreground_color();
                const css = `color: rgba(${c.red},${c.green},${c.blue},${(c.alpha / 255).toFixed(3)});`;
                for (const {row, val} of Object.values(this._rows)) {
                    row.label.style = css;
                    val.style = css;
                }
            } catch {}
            this._update();
        });

        this._tempInput = findTempInput();
        this._prevCpu = null;
        this._prevNet = null;
        this._update();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, INTERVAL_S, () => {
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _cell(box, caption) {
        const cell = new St.BoxLayout({style_class: 'mak-stats-cell', y_align: Clutter.ActorAlign.CENTER});
        if (caption)
            cell.add_child(new St.Label({text: caption, style_class: 'mak-stats-caption', y_align: Clutter.ActorAlign.CENTER}));
        const value = new St.Label({text: '–', style_class: 'mak-stats-num', y_align: Clutter.ActorAlign.CENTER});
        cell.add_child(value);
        box.add_child(cell);
        return value;
    }

    _cpuUsage() {
        const line = read('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
        const idle = line[3] + (line[4] || 0);
        const total = line.reduce((a, b) => a + b, 0);
        let pct = 0;
        if (this._prevCpu) {
            const dt = total - this._prevCpu.total;
            pct = dt > 0 ? 100 * (1 - (idle - this._prevCpu.idle) / dt) : 0;
        }
        this._prevCpu = {idle, total};
        return Math.max(0, Math.min(100, pct));
    }

    _memory() {
        const m = {};
        for (const l of read('/proc/meminfo').split('\n')) {
            const [k, v] = l.split(':');
            if (v)
                m[k] = parseInt(v) * 1024;
        }
        return {
            total: m.MemTotal, used: m.MemTotal - m.MemAvailable,
            swapTotal: m.SwapTotal, swapUsed: m.SwapTotal - m.SwapFree,
        };
    }

    _network() {
        let rx = 0, tx = 0;
        for (const l of read('/proc/net/dev').split('\n').slice(2)) {
            const [name, rest] = l.split(':');
            if (!rest || /^\s*(lo|docker|veth|br-|virbr|tun|wg|proton)/.test(name))
                continue;
            const f = rest.trim().split(/\s+/).map(Number);
            rx += f[0];
            tx += f[8];
        }
        const now = GLib.get_monotonic_time() / 1e6;
        let down = 0, up = 0;
        if (this._prevNet) {
            const dt = Math.max(now - this._prevNet.t, 0.001);
            down = Math.max(0, (rx - this._prevNet.rx) / dt);
            up = Math.max(0, (tx - this._prevNet.tx) / dt);
        }
        this._prevNet = {rx, tx, t: now};
        return {down, up};
    }

    _update() {
        const cpu = this._cpuUsage();
        const mem = this._memory();
        const memPct = mem.total ? 100 * mem.used / mem.total : 0;
        const temp = this._tempInput ? parseInt(read(this._tempInput)) / 1000 : NaN;

        this._cpu.text = `${Math.round(cpu)}%`;
        this._mem.text = `${Math.round(memPct)}%`;
        this._temp.text = Number.isFinite(temp) ? `${Math.round(temp)}°` : '';
        this._temp.get_parent().visible = Number.isFinite(temp);

        const net = this._network();
        if (!this.menu.isOpen)
            return;
        const set = (k, v) => { this._rows[k].val.text = v; };
        const load = read('/proc/loadavg').split(' ').slice(0, 3).join('  ');
        const up = parseFloat(read('/proc/uptime'));
        const d = Math.floor(up / 86400), h = Math.floor(up % 86400 / 3600), mi = Math.floor(up % 3600 / 60);
        set('Usage', `${cpu.toFixed(0)}%`);
        set('Load average', load);
        set('Temperature', Number.isFinite(temp) ? `${temp.toFixed(0)} °C` : '—');
        set('Used', `${fmtBytes(mem.used)} of ${fmtBytes(mem.total)}`);
        set('Swap', mem.swapTotal ? `${fmtBytes(mem.swapUsed)} of ${fmtBytes(mem.swapTotal)}` : 'Off');
        set('Download', fmtRate(net.down));
        set('Upload', fmtRate(net.up));
        try {
            const info = Gio.File.new_for_path(GLib.get_home_dir())
                .query_filesystem_info('filesystem::size,filesystem::free', null);
            const size = info.get_attribute_uint64('filesystem::size');
            const free = info.get_attribute_uint64('filesystem::free');
            set('Home', `${fmtBytes(free)} free of ${fmtBytes(size)}`);
        } catch {
            set('Home', '—');
        }
        set('Uptime', d ? `${d}d ${h}h ${mi}m` : `${h}h ${mi}m`);
    }

    destroy() {
        if (this._timer) {
            GLib.source_remove(this._timer);
            this._timer = 0;
        }
        super.destroy();
    }
});
