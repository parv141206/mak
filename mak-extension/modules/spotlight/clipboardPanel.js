// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Clipboard: Super+V opens a centred, blurred glass clipboard history (Spotlight-style).
// Enter / click pastes the item into the focused window; Delete removes it; Esc closes.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { CornerEffect } from '../blur/bms/effects/corner.js';

const RADIUS = 26;

const KEY = 'clipboard-shortcut';
const TERMINALS = /kitty|ghostty|alacritty|terminal|ptyxis|kgx|konsole|wezterm|foot|tilix|xterm/i;

function ago(t) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.round(s / 60)}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    return `${Math.round(s / 86400)}d`;
}

export class ClipboardPanel {
    constructor(superSettings, makSettings) {
        this._kb = superSettings;     // org.gnome.shell.extensions.superbar (holds the shortcut)
        this._mak = makSettings;      // org.gnome.shell.extensions.mak (history size / persistence)
        this._history = [];
        this._last = '';
        this._open = false;
        this._sel = 0;
        this._rows = [];
        this._grab = null;
    }

    enable() {
        this._clip = St.Clipboard.get_default();
        this._load();
        this._selection = global.display.get_selection();
        this._ownerId = this._selection.connect('owner-changed', (_s, type) => {
            if (type === Meta.SelectionType.SELECTION_CLIPBOARD) this._capture();
        });
        this._capture();
        if (this._kb.settings_schema.has_key(KEY)) {
            Main.wm.addKeybinding(KEY, this._kb, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => this.toggle());
            this._bound = true;
        }
    }

    disable() {
        this._close();
        if (this._bound) Main.wm.removeKeybinding(KEY);
        this._bound = false;
        if (this._ownerId) this._selection.disconnect(this._ownerId);
        this._ownerId = 0;
        this._destroyUi();
        this._vkbd = null;
    }

    // ── history ───────────────────────────────────────────────────────────
    _path() {
        const dir = GLib.build_filenamev([GLib.get_user_config_dir(), 'mak']);
        GLib.mkdir_with_parents(dir, 0o755);
        return GLib.build_filenamev([dir, 'clipboard_history.json']);
    }

    _max() {
        try { return Math.max(5, this._mak.get_int('clipboard-history-size')); } catch (e) { return 30; }
    }

    _load() {
        try {
            const [ok, bytes] = GLib.file_get_contents(this._path());
            const parsed = ok ? JSON.parse(new TextDecoder().decode(bytes)) : [];
            this._history = Array.isArray(parsed) ? parsed.filter(i => i && typeof i.text === 'string') : [];
        } catch (e) {
            this._history = [];
        }
        this._last = this._history[0]?.text ?? '';
    }

    _save() {
        try {
            if (!this._mak.get_boolean('clipboard-save-history')) return;
        } catch (e) {}
        try {
            GLib.file_set_contents(this._path(), JSON.stringify(this._history.slice(0, this._max()), null, 1));
        } catch (e) {
            console.warn('[Mak Clipboard] save failed:', e);
        }
    }

    _capture() {
        this._clip.get_text(St.ClipboardType.CLIPBOARD, (_c, text) => {
            if (!text || !text.trim() || text === this._last) return;
            this._last = text;
            const i = this._history.findIndex(h => h.text === text);
            const item = i >= 0 ? this._history.splice(i, 1)[0] : { id: String(Date.now()), text };
            item.time = Date.now();
            this._history.unshift(item);
            this._history.length = Math.min(this._history.length, this._max());
            this._save();
            if (this._open) this._render();
        });
    }

    // ── UI ────────────────────────────────────────────────────────────────
    _dark() {
        try {
            return new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' })
                .get_string('color-scheme') === 'prefer-dark';
        } catch (e) { return true; }
    }

    _buildUi() {
        this._shield = new St.Widget({ reactive: true, style_class: 'mak-clip-shield' });
        this._shield.connect('button-press-event', () => { this._close(); return Clutter.EVENT_STOP; });

        this._card = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'mak-clip-card', reactive: true,
        });
        this._blur = new Shell.BlurEffect({ mode: Shell.BlurMode.BACKGROUND, brightness: 0.9 });
        try { this._blur.radius = 36; } catch (e) { this._blur.sigma = 18; }
        this._card.add_effect_with_name('mak-clip-blur', this._blur);
        // Shell's blur is rectangular: mask it (and everything else) to the card's rounded shape.
        try {
            this._corners = new CornerEffect({ radius: RADIUS });
            this._card.add_effect_with_name('mak-clip-corners', this._corners);
            this._card.connect('notify::size', () => this._syncCorners());
        } catch (e) {
            console.warn('[Mak Clipboard] corner mask unavailable:', e);
        }

        const head = new St.BoxLayout({ style_class: 'mak-clip-head' });
        head.add_child(new St.Icon({ icon_name: 'edit-paste-symbolic', style_class: 'mak-clip-head-icon',
            y_align: Clutter.ActorAlign.CENTER }));
        this._entry = new St.Entry({ hint_text: 'Search Clipboard', style_class: 'mak-clip-entry',
            x_expand: true, can_focus: true });
        this._entry.clutter_text.connect('text-changed', () => { this._sel = 0; this._render(); });
        this._entry.clutter_text.connect('key-press-event', (_a, ev) => this._onKey(ev));
        this._entry.clutter_text.connect('activate', () => this._choose(this._sel));
        head.add_child(this._entry);
        const clear = new St.Button({ label: 'Clear', style_class: 'mak-clip-clear', y_align: Clutter.ActorAlign.CENTER });
        clear.connect('clicked', () => { this._history = []; this._save(); this._render(); });
        head.add_child(clear);
        this._card.add_child(head);

        this._scroll = new St.ScrollView({ style_class: 'mak-clip-scroll', x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC });
        this._list = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style_class: 'mak-clip-list' });
        this._scroll.set_child(this._list);
        this._card.add_child(this._scroll);

        this._hint = new St.Label({ text: '↵ Paste    ⌦ Remove    esc Close', style_class: 'mak-clip-hint',
            x_align: Clutter.ActorAlign.CENTER });
        this._card.add_child(this._hint);

        Main.layoutManager.addTopChrome(this._shield);
        Main.layoutManager.addTopChrome(this._card);
    }

    _syncCorners() {
        if (!this._corners || !this._card) return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        try {
            this._corners.radius = RADIUS * scale;
            this._corners.width = this._card.width;
            this._corners.height = this._card.height;
        } catch (e) {}
    }

    _destroyUi() {
        if (this._card) {
            Main.layoutManager.removeChrome(this._card);
            Main.layoutManager.removeChrome(this._shield);
            this._card.destroy();
            this._shield.destroy();
        }
        this._card = this._shield = this._entry = this._list = null;
    }

    _filtered() {
        const q = (this._entry?.get_text() ?? '').trim().toLowerCase();
        return q ? this._history.filter(h => h.text.toLowerCase().includes(q)) : this._history;
    }

    _render() {
        if (!this._list) return;
        this._list.destroy_all_children();
        this._rows = [];
        const items = this._filtered();
        if (!items.length) {
            this._list.add_child(new St.Label({ text: this._history.length ? 'No matches' : 'Nothing copied yet',
                style_class: 'mak-clip-empty', x_align: Clutter.ActorAlign.CENTER }));
            return;
        }
        this._sel = Math.min(this._sel, items.length - 1);
        items.forEach((item, i) => {
            const row = new St.Button({ style_class: 'mak-clip-row', x_expand: true, can_focus: false });
            const box = new St.BoxLayout({ x_expand: true });
            const oneLine = item.text.replace(/\s+/g, ' ').trim();
            const label = new St.Label({ text: oneLine.slice(0, 400), style_class: 'mak-clip-text',
                x_expand: true, y_align: Clutter.ActorAlign.CENTER });
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            box.add_child(label);
            const meta = item.text.length > 80 ? `${item.text.length} chars · ${ago(item.time)}` : ago(item.time);
            box.add_child(new St.Label({ text: meta, style_class: 'mak-clip-meta', y_align: Clutter.ActorAlign.CENTER }));
            if (i < 9) box.add_child(new St.Label({ text: `⌘${i + 1}`, style_class: 'mak-clip-key',
                y_align: Clutter.ActorAlign.CENTER }));
            row.set_child(box);
            row.connect('clicked', () => this._choose(i));
            row.connect('notify::hover', () => { if (row.hover) { this._sel = i; this._highlight(); } });
            this._list.add_child(row);
            this._rows.push(row);
        });
        this._highlight();
    }

    _fitHeight() {
        const mon = Main.layoutManager.primaryMonitor;
        const n = Math.max(this._history.length, 3);
        return Math.min(520, mon.height - 160, 112 + n * 40);
    }

    _highlight() {
        this._rows.forEach((r, i) => (i === this._sel ? r.add_style_pseudo_class('selected') : r.remove_style_pseudo_class('selected')));
        const r = this._rows[this._sel];
        if (r && this._scroll) {
            const adj = this._scroll.vadjustment;
            const [, y] = [0, r.y];
            if (y < adj.value) adj.value = y;
            else if (y + r.height > adj.value + adj.page_size) adj.value = y + r.height - adj.page_size;
        }
    }

    _onKey(ev) {
        const k = ev.get_key_symbol();
        const n = this._rows.length;
        if (k === Clutter.KEY_Escape) { this._close(); return Clutter.EVENT_STOP; }
        if (k === Clutter.KEY_Down && n) { this._sel = (this._sel + 1) % n; this._highlight(); return Clutter.EVENT_STOP; }
        if (k === Clutter.KEY_Up && n) { this._sel = (this._sel - 1 + n) % n; this._highlight(); return Clutter.EVENT_STOP; }
        if (k === Clutter.KEY_Delete && n) {
            const item = this._filtered()[this._sel];
            this._history = this._history.filter(h => h !== item);
            this._save();
            this._render();
            return Clutter.EVENT_STOP;
        }
        const mods = ev.get_state();
        if ((mods & (Clutter.ModifierType.SUPER_MASK | Clutter.ModifierType.MOD4_MASK)) || (mods & Clutter.ModifierType.CONTROL_MASK)) {
            const d = k - Clutter.KEY_1;
            if (d >= 0 && d < Math.min(9, n)) { this._choose(d); return Clutter.EVENT_STOP; }
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _choose(i) {
        const item = this._filtered()[i];
        if (!item) return;
        this._last = item.text;
        this._clip.set_text(St.ClipboardType.CLIPBOARD, item.text);
        // move to top
        this._history = [item, ...this._history.filter(h => h !== item)];
        item.time = Date.now();
        this._save();
        const win = this._prevFocus;
        this._close();
        if (!win) return;
        const terminal = TERMINALS.test(`${win.get_wm_class() ?? ''} ${win.get_gtk_application_id?.() ?? ''}`);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
            this._paste(terminal);
            return GLib.SOURCE_REMOVE;
        });
    }

    _paste(shift) {
        try {
            if (!this._vkbd) {
                const backend = global.stage?.context?.get_backend?.() ?? global.backend ?? Clutter.get_default_backend?.();
                const seat = backend.get_default_seat();
                this._vkbd = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            }
            const t = GLib.get_monotonic_time();
            const keys = [Clutter.KEY_Control_L, ...(shift ? [Clutter.KEY_Shift_L] : []), Clutter.KEY_v];
            keys.forEach(k => this._vkbd.notify_keyval(t, k, Clutter.KeyState.PRESSED));
            keys.reverse().forEach(k => this._vkbd.notify_keyval(t + 10, k, Clutter.KeyState.RELEASED));
        } catch (e) {
            console.warn('[Mak Clipboard] paste failed:', e);
        }
    }

    toggle() {
        if (this._open) this._close();
        else this._show();
    }

    _show() {
        if (Main.overview.visible) Main.overview.hide();
        this._prevFocus = global.display.focus_window;
        this._capture();
        if (!this._card) this._buildUi();
        const dark = this._dark();
        this._card.remove_style_class_name(dark ? 'light' : 'dark');
        this._card.add_style_class_name(dark ? 'dark' : 'light');

        const mon = Main.layoutManager.primaryMonitor;
        const W = Math.min(640, mon.width - 80);
        const H = this._fitHeight();
        this._shield.set_position(mon.x, mon.y);
        this._shield.set_size(mon.width, mon.height);
        this._entry.set_text('');
        this._sel = 0;
        this._render();
        this._card.set_size(W, H);
        this._syncCorners();
        this._card.set_position(mon.x + Math.round((mon.width - W) / 2), mon.y + Math.round((mon.height - 520) / 2.4));
        this._shield.show();
        this._card.show();
        this._card.set_pivot_point(0.5, 0.5);
        this._card.opacity = 0;
        this._card.scale_x = this._card.scale_y = 0.96;
        this._card.ease({ opacity: 255, scale_x: 1, scale_y: 1, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD });

        this._grab = Main.pushModal(this._card, { actionMode: Shell.ActionMode.POPUP });
        this._open = true;
        this._entry.grab_key_focus();
    }

    _close() {
        if (!this._open) return;
        this._open = false;
        if (this._grab) { Main.popModal(this._grab); this._grab = null; }
        this._shield?.hide();
        this._card?.ease({
            opacity: 0, scale_x: 0.97, scale_y: 0.97, duration: 110, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this._card?.hide(),
        });
    }
}
