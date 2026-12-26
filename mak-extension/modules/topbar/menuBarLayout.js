// SPDX-License-Identifier: GPL-3.0-or-later
// Menu bar layout: order and show/hide for the status items on the right of the top bar.
//
//   topbar-right-box-order (as)  ids in the order the user wants them
//   topbar-hidden-items    (as)  ids to hide
//   topbar-known-items     (s)   JSON [{id,label}] of what is in the bar right now, for the mak app
//
// Ids are Main.panel.statusArea role names ('quickSettings', 'dateMenu', 'MakClipboard', or the
// role another extension registered). Items not in the order list sit to the left of the listed ones.
//
// Safety (see the Control Center editor freeze, e0ebb93): moves use set_child_at_index, which emits
// no child-added/removed; signal handlers only queue one idle at PRIORITY_DEFAULT_IDLE; a burst cap
// stops a tug-of-war with another extension; any error falls back to showing everything.

import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SYS_ROLE = 'system-monitor@gnome-shell-extensions.gcampax.github.com';
const ORDER_KEY = 'topbar-right-box-order';
const HIDDEN_KEY = 'topbar-hidden-items';
const KNOWN_KEY = 'topbar-known-items';

// Items that must stay visible: the Control Center menu is anchored to quickSettings, the clock
// opens notifications.
export const ALWAYS_SHOWN = new Set(['quickSettings', 'dateMenu']);

const LABELS = {
    MakStats: 'System Stats',
    'system-monitor': 'System Monitor',
    MakUserSwitcher: 'User Switcher',
    keyboard: 'Input Source',
    MakBluetoothBattery: 'Bluetooth Battery',
    MakBattery: 'Battery',
    quickSettings: 'System Status',
    MakCaffeine: 'Keep Awake',
    MakPowerSaver: 'Power Saver',
    MakNotes: 'Quick Note',
    MakClipboard: 'Clipboard History',
    MakSpotlight: 'Spotlight',
    MakControlCenter: 'Control Center',
    MakQuickSettings: 'Mak Menu',
    dateMenu: 'Clock',
    a11y: 'Accessibility',
    screenRecording: 'Screen Recording',
    screenSharing: 'Screen Sharing',
    dwellClick: 'Dwell Click',
    'widgets-gallery': 'Widgets',
};

const BURST_WINDOW_US = 3 * GLib.USEC_PER_SEC;
const BURST_MAX = 40;

export class MenuBarLayout {
    constructor(settings) {
        this._settings = settings;
        this._box = Main.panel._rightBox;
        this._hidden = new Set();   // containers we hid
        this._idleId = 0;
        this._applying = false;
        this._signals = [];
        this._settingsId = 0;
        this._burstStart = 0;
        this._burstCount = 0;
        this._lastKnown = null;
        // Stock order, to put things back on disable.
        this._stock = this._ids().filter(Boolean);
    }

    _has(key) {
        return !!this._settings.settings_schema?.has_key(key);
    }

    _strv(key) {
        try { return this._has(key) ? this._settings.get_strv(key) : []; } catch (e) { return []; }
    }

    _roleMap() {
        const map = new Map();
        for (const [role, ind] of Object.entries(Main.panel.statusArea)) {
            const c = ind?.container;
            if (c) map.set(c, role === SYS_ROLE ? 'system-monitor' : role);
        }
        return map;
    }

    _ids() {
        const map = this._roleMap();
        return this._box ? this._box.get_children().map(c => map.get(c) ?? null) : [];
    }

    enable() {
        if (!this._box) return;
        this._signals = [
            this._box.connect('child-added', (_b, child) => this._onChildAdded(child)),
            this._box.connect('child-removed', (_b, child) => {
                this._hidden.delete(child);
                this.queue();
            }),
        ];
        this._settingsId = this._settings.connect('changed', (_s, key) => {
            if (key === ORDER_KEY || key === HIDDEN_KEY) {
                this._burstCount = 0;   // a user change always gets through
                this.queue();
            }
        });
        this.queue();
    }

    // Hide right away so a hidden item never flashes; ordering waits for the idle.
    _onChildAdded(child) {
        if (this._applying) return;
        try {
            const id = this._roleMap().get(child);
            if (id && !ALWAYS_SHOWN.has(id) && this._strv(HIDDEN_KEY).includes(id) && child.visible) {
                child.hide();
                this._hidden.add(child);
            }
        } catch (e) {}
        this.queue();
    }

    queue() {
        if (this._applying || this._idleId || !this._box) return;
        const now = GLib.get_monotonic_time();
        if (now - this._burstStart > BURST_WINDOW_US) {
            this._burstStart = now;
            this._burstCount = 0;
        }
        if (++this._burstCount > BURST_MAX) {
            if (this._burstCount === BURST_MAX + 1)
                console.warn('[Mak MenuBar] too many re-layouts, pausing (another extension moving items?)');
            return;
        }
        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._apply();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Listed items go to the right end in `order`; items not listed (new indicators from GNOME or
    // other extensions) stay on their left in their current order, like new menu extras on macOS.
    _reorder(order) {
        const box = this._box;
        const children = box.get_children();
        const map = this._roleMap();
        const rank = new Map(order.map((id, i) => [id, i]));
        const isListed = c => rank.has(map.get(c));
        const listed = children.filter(isListed)
            .sort((a, b) => rank.get(map.get(a)) - rank.get(map.get(b)));
        const desired = [...children.filter(c => !isListed(c)), ...listed];
        for (let i = 0; i < desired.length; i++) {
            if (box.get_child_at_index(i) !== desired[i])
                box.set_child_at_index(desired[i], i);
        }
    }

    _pullSystemMonitor() {
        // Keep the GNOME system-monitor extension on the right like the old code did.
        const c = Main.panel.statusArea[SYS_ROLE]?.container;
        if (!c) return;
        const p = c.get_parent();
        if (p && p !== this._box && (p === Main.panel._leftBox || p === Main.panel._centerBox)) {
            p.remove_child(c);
            this._box.insert_child_at_index(c, 0);
        }
        c.remove_style_class_name('mak-system-stats-left');
        c.remove_style_class_name('mak-system-stats-center');
        c.add_style_class_name('mak-system-stats-right');
    }

    _apply() {
        if (!this._box) return;
        this._applying = true;
        try {
            this._pullSystemMonitor();
            this._reorder(this._strv(ORDER_KEY));

            const hidden = new Set(this._strv(HIDDEN_KEY));
            const map = this._roleMap();
            for (const c of this._box.get_children()) {
                const id = map.get(c);
                if (id && hidden.has(id) && !ALWAYS_SHOWN.has(id)) {
                    if (c.visible) c.hide();
                    this._hidden.add(c);
                } else if (this._hidden.has(c)) {
                    this._hidden.delete(c);
                    c.show();
                }
            }
            this._publish(map);
        } catch (e) {
            console.warn('[Mak MenuBar] layout failed, showing stock items:', e);
            this._showAll();
        } finally {
            this._applying = false;
        }
    }

    _publish(map) {
        if (!this._has(KNOWN_KEY)) return;
        const items = [];
        for (const c of this._box.get_children()) {
            const id = map.get(c);
            if (!id) continue;
            const ind = id === 'system-monitor' ? Main.panel.statusArea[SYS_ROLE] : Main.panel.statusArea[id];
            // Skip indicators that are dormant right now (screen recording, dwell click...),
            // unless the user hid them.
            if (!this._hidden.has(c) && ind && ind !== c && ind.visible === false)
                continue;
            let label = LABELS[id];
            if (!label) {
                const a = ind?.accessible_name || ind?.get_accessible_name?.() || '';
                label = a && a.length < 40 ? a : id.replace(/@.*$/, '').replace(/[-_]/g, ' ');
            }
            items.push({ id, label });
        }
        const json = JSON.stringify(items);
        if (json === this._lastKnown) return;
        this._lastKnown = json;
        try {
            if (this._settings.get_string(KNOWN_KEY) !== json)
                this._settings.set_string(KNOWN_KEY, json);
        } catch (e) {}
    }

    _showAll() {
        for (const c of this._hidden) {
            try { c.show(); } catch (e) {}
        }
        this._hidden.clear();
    }

    disable() {
        if (this._idleId) {
            GLib.source_remove(this._idleId);
            this._idleId = 0;
        }
        for (const id of this._signals) {
            try { this._box.disconnect(id); } catch (e) {}
        }
        this._signals = [];
        if (this._settingsId) {
            try { this._settings.disconnect(this._settingsId); } catch (e) {}
            this._settingsId = 0;
        }
        this._showAll();
    }

    // After mak's own items are gone: put the stock items back in their original order.
    restoreStock() {
        if (!this._box) return;
        this._applying = true;
        try { this._reorder(this._stock); } catch (e) {} finally { this._applying = false; }
    }
}
