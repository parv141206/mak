// SPDX-License-Identifier: GPL-3.0-or-later
// Mak: macOS Tahoe "Edit Controls" for the Control Center (GNOME's Quick Settings).
//
// The Quick Settings grid gets a 4-column layout manager that understands Tahoe's tile sizes
// (1x1 circle, 2x1 pill, 4x1 row, 2x2 block), per-item order and user-hidden items. "Edit
// Controls" (bottom of the Control Center) turns on edit mode: every tile gets a remove badge
// and a resize arc, tiles can be dragged (or clicked, then clicked onto a target) to reorder,
// and a glass gallery of every available control opens to the left, from which controls are
// added by click or drag. The layout is kept in the `control-center-layout` key (JSON) and
// re-applied when Quick Settings items appear later. Disabling restores GNOME's own layout.

import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

const _uid = Math.floor(Math.random() * 10000000);
const KEY = 'control-center-layout';
const N = 4;                        // grid columns (a stock toggle is 2 wide, a slider 4)
const GALLERY_W = 600;
const GALLERY_H = 560;
const SIZES = { '1x1': [1, 1], '2x1': [2, 1], '4x1': [4, 1], '2x2': [2, 2] };
const TOGGLE_SIZES = ['2x1', '1x1', '2x2'];
const SLIDER_SIZES = ['4x1', '2x1'];

const CATEGORIES = [
    ['all', 'All Controls', 'view-app-grid-symbolic'],
    ['connections', 'Connections', 'network-wireless-symbolic'],
    ['media', 'Sound & Media', 'audio-volume-high-symbolic'],
    ['display', 'Display', 'display-brightness-symbolic'],
    ['focus', 'Focus & Power', 'weather-clear-night-symbolic'],
    ['capture', 'Capture', 'camera-photo-symbolic'],
    ['windows', 'Windows', 'focus-windows-symbolic'],
    ['utilities', 'Utilities', 'applications-utilities-symbolic'],
];

// GNOME's own items, by class name.
const KNOWN = {
    SystemItem: { id: 'system', label: 'Battery & Power', cat: 'utilities', kind: 'fixed', icon: 'system-shutdown-symbolic' },
    OutputStreamSlider: { id: 'sound', label: 'Sound', cat: 'media', kind: 'slider' },
    InputStreamSlider: { id: 'microphone', label: 'Microphone', cat: 'media', kind: 'slider' },
    BrightnessItem: { id: 'display', label: 'Display', cat: 'display', kind: 'slider' },
    NMWiredToggle: { id: 'wired', label: 'Wired', cat: 'connections' },
    NMWirelessToggle: { id: 'wifi', label: 'Wi-Fi', cat: 'connections' },
    NMModemToggle: { id: 'mobile', label: 'Mobile Broadband', cat: 'connections' },
    NMBluetoothToggle: { id: 'bt-tether', label: 'Bluetooth Tethering', cat: 'connections' },
    NMVpnToggle: { id: 'vpn', label: 'VPN', cat: 'connections' },
    BluetoothToggle: { id: 'bluetooth', label: 'Bluetooth', cat: 'connections' },
    RfkillToggle: { id: 'airplane', label: 'Airplane Mode', cat: 'connections' },
    PowerProfilesToggle: { id: 'power-mode', label: 'Power Mode', cat: 'focus' },
    NightLightToggle: { id: 'night-light', label: 'Night Light', cat: 'display' },
    DarkModeToggle: { id: 'dark-mode', label: 'Dark Mode', cat: 'display' },
    DoNotDisturbToggle: { id: 'dnd', label: 'Do Not Disturb', cat: 'focus' },
    KeyboardBrightnessToggle: { id: 'kbd-brightness', label: 'Keyboard Brightness', cat: 'display' },
    RotationToggle: { id: 'auto-rotate', label: 'Auto Rotate', cat: 'display' },
    BackgroundAppsToggle: { id: 'background-apps', label: 'Background Apps', cat: 'utilities', kind: 'fixed' },
    CaffeineQuickToggle: { id: 'keep-awake', label: 'Keep Awake', cat: 'focus' },
};

function hexOf(color) {
    return `#${[color.red, color.green, color.blue].map(v => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

// ── layout manager ──────────────────────────────────────────────────────────────────────

let _layoutClass = null;
let _layoutBase = null;

// A subclass of GNOME's (unexported) QuickSettingsLayout, so the `column-span` child meta
// that QuickSettingsMenu.addItem() sets keeps working for items added later.
function layoutClassFor(Base) {
    if (_layoutClass && _layoutBase === Base)
        return _layoutClass;
    _layoutBase = Base;
    _layoutClass = GObject.registerClass({ GTypeName: `MakCCLayout_${_uid}` },
        class MakCCLayout extends Base {
            _init(overlay, params) {
                super._init(overlay, params);
                this.mak = null;
                this.lastBoxes = new Map();
            }

            _span(container, child) {
                const s = this.mak?.spanOf(child);
                if (s)
                    return s;
                const cs = this.get_child_meta(container, child)?.columnSpan ?? 1;
                return [cs >= 2 ? N : 2, 1];
            }

            _isItem(child) {
                return child !== this._overlay && child.visible &&
                    !(this.mak?.isDecoration(child) || this.mak?.isHidden(child));
            }

            _compute(container) {
                const placed = [];
                const occ = [];
                const free = (r, c, w, h) => {
                    for (let i = r; i < r + h; i++) {
                        for (let j = c; j < c + w; j++) {
                            if (occ[i]?.[j])
                                return false;
                        }
                    }
                    return true;
                };
                let cr = 0, cc = 0;
                for (const child of container) {
                    if (!this._isItem(child))
                        continue;
                    let [w, h] = this._span(container, child) ?? [];
                    w = Number.isFinite(w) ? Math.clamp(Math.round(w), 1, N) : N;
                    h = Number.isFinite(h) ? Math.clamp(Math.round(h), 1, 2) : 1;
                    let r = cr, c = cc;
                    // Always ends within a few rows; the cap only guards against a bad span.
                    for (let guard = 0; !(c + w <= N && free(r, c, w, h)); guard++) {
                        if (guard > 4096)
                            throw new Error('Control Center layout did not converge');
                        c++;
                        if (c + w > N) {
                            r++;
                            c = 0;
                        }
                    }
                    for (let i = r; i < r + h; i++) {
                        occ[i] ??= new Array(N).fill(false);
                        for (let j = c; j < c + w; j++)
                            occ[i][j] = true;
                    }
                    placed.push({ child, r, c, w, h });
                    cr = r;
                    cc = c + w;
                    if (cc >= N) {
                        cr++;
                        cc = 0;
                    }
                }

                const n = occ.length;
                const nat = new Array(n).fill(0);
                const min = new Array(n).fill(0);
                let unit = 0;
                for (const p of placed) {
                    if (p.h !== 1)
                        continue;
                    const [m, t] = p.child.get_preferred_height(-1);
                    nat[p.r] = Math.max(nat[p.r], t);
                    min[p.r] = Math.max(min[p.r], m);
                    unit = Math.max(unit, t);
                }
                unit ||= 52;
                for (let r = 0; r < n; r++) {
                    if (!nat[r]) {
                        nat[r] = unit;
                        min[r] = unit;
                    }
                }
                for (const p of placed) {
                    if (p.h !== 2)
                        continue;
                    const [, t] = p.child.get_preferred_height(-1);
                    const have = nat[p.r] + nat[p.r + 1] + this.row_spacing;
                    if (t > have)
                        nat[p.r + 1] += t - have;
                }
                return { placed, nat, min };
            }

            _fail(e) {
                if (!this._failed)
                    console.error('[Mak CC] layout failed, using GNOME\'s layout:', e);
                this._failed = true;
                this.mak?.layoutFailed();
            }

            vfunc_get_preferred_width(container, forHeight) {
                if (!this.mak || this._failed)
                    return super.vfunc_get_preferred_width(container, forHeight);
                try {
                    return this._preferredWidth(container);
                } catch (e) {
                    this._fail(e);
                    return super.vfunc_get_preferred_width(container, forHeight);
                }
            }

            vfunc_get_preferred_height(container, forWidth) {
                if (!this.mak || this._failed)
                    return super.vfunc_get_preferred_height(container, forWidth);
                try {
                    return this._preferredHeight(container, forWidth);
                } catch (e) {
                    this._fail(e);
                    return super.vfunc_get_preferred_height(container, forWidth);
                }
            }

            vfunc_allocate(container, box) {
                if (!this.mak || this._failed) {
                    super.vfunc_allocate(container, box);
                    return;
                }
                try {
                    this._allocate(container, box);
                } catch (e) {
                    this._fail(e);
                    super.vfunc_allocate(container, box);
                }
            }

            _preferredWidth(container) {
                let minW = 0, natW = 0;
                for (const child of container) {
                    if (!this._isItem(child))
                        continue;
                    let [w] = this._span(container, child) ?? [];
                    w = Number.isFinite(w) ? Math.clamp(Math.round(w), 1, N) : N;
                    const [cm, cn] = child.get_preferred_width(-1);
                    const gaps = (Math.min(w, N) - 1) * this.column_spacing;
                    minW = Math.max(minW, (cm - gaps) / w);
                    natW = Math.max(natW, (cn - gaps) / w);
                }
                const spacing = (N - 1) * this.column_spacing;
                return [N * minW + spacing, N * natW + spacing];
            }

            _preferredHeight(container, forWidth) {
                const { nat, min } = this._compute(container);
                let [minH, natH] = this._overlay.get_preferred_height(forWidth);
                const spacing = Math.max(0, nat.length - 1) * this.row_spacing;
                minH += spacing + min.reduce((a, b) => a + b, 0);
                natH += spacing + nat.reduce((a, b) => a + b, 0);
                return [minH, natH];
            }

            _allocate(container, box) {
                const { placed, nat } = this._compute(container);
                const width = box.get_width();
                const [, overlayHeight] = this._overlay.get_preferred_height(width);
                this._overlay.allocate_available_size(0, 0, width, overlayHeight);

                const cw = Math.floor((width - (N - 1) * this.column_spacing) / N);
                const menuAfter = new Set();
                for (const p of placed) {
                    if (p.child.menu?.actor?.visible)
                        menuAfter.add(p.r + p.h - 1);
                }
                const rowY = [];
                let y = box.y1;
                for (let r = 0; r < nat.length; r++) {
                    rowY[r] = y;
                    y += nat[r] + this.row_spacing;
                    if (menuAfter.has(r))
                        y += overlayHeight;
                }

                const rtl = container.text_direction === Clutter.TextDirection.RTL;
                const animate = this.mak?.animating ?? false;
                const boxes = new Map();
                for (const p of placed) {
                    const w = cw * p.w + this.column_spacing * (p.w - 1);
                    let x = box.x1 + p.c * (cw + this.column_spacing);
                    if (rtl)
                        x = box.x1 + box.x2 - x - w;
                    let h = this.row_spacing * (p.h - 1);
                    for (let i = p.r; i < p.r + p.h; i++)
                        h += nat[i];
                    const cb = new Clutter.ActorBox({ x1: x, y1: rowY[p.r], x2: x + w, y2: rowY[p.r] + h });
                    if (animate) {
                        p.child.save_easing_state();
                        p.child.set_easing_duration(160);
                        p.child.set_easing_mode(Clutter.AnimationMode.EASE_OUT_QUAD);
                        p.child.allocate(cb);
                        p.child.restore_easing_state();
                    } else {
                        p.child.allocate(cb);
                    }
                    boxes.set(p.child, cb);
                }

                // Hidden (removed by the user) items keep a zero box; they are clipped to it.
                const empty = new Clutter.ActorBox({ x1: box.x1, y1: box.y1, x2: box.x1, y2: box.y1 });
                for (const child of container) {
                    if (child.visible && this.mak?.isHidden(child))
                        child.allocate(empty);
                }
                this.lastBoxes = boxes;
                this.mak?.allocateDecorations(boxes, empty);
            }
        });
    return _layoutClass;
}

// ── mak's own tiles ─────────────────────────────────────────────────────────────────────

const ActionTile = GObject.registerClass({ GTypeName: `MakCCActionTile_${_uid}` },
    class ActionTile extends QuickSettings.QuickToggle {
        _init(title, iconName, action) {
            super._init({ title, iconName, toggleMode: false });
            this.connect('clicked', () => {
                try {
                    action(this);
                } catch (e) {
                    console.warn(`[Mak CC] ${title}:`, e.message);
                }
            });
        }
    });

const SettingTile = GObject.registerClass({ GTypeName: `MakCCSettingTile_${_uid}` },
    class SettingTile extends QuickSettings.QuickToggle {
        _init(title, iconName, settings, key) {
            super._init({ title, iconName, toggleMode: true });
            settings.bind(key, this, 'checked', Gio.SettingsBindFlags.DEFAULT);
        }
    });

const NowPlayingTile = GObject.registerClass({ GTypeName: `MakCCNowPlaying_${_uid}` },
    class NowPlayingTile extends St.Widget {
        _init() {
            super._init({
                style_class: 'mak-cc-nowplaying',
                layout_manager: new Clutter.BinLayout(),
                reactive: true,
                x_expand: true,
            });
            this._box = new St.BoxLayout({ style_class: 'mak-cc-np-box', x_expand: true, y_expand: true });
            this.add_child(this._box);

            this._art = new St.Icon({ style_class: 'mak-cc-np-art', icon_name: 'audio-x-generic-symbolic' });
            this._artBin = new St.Bin({ style_class: 'mak-cc-np-artbin', child: this._art, y_align: Clutter.ActorAlign.CENTER });
            this._box.add_child(this._artBin);

            this._texts = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER, style_class: 'mak-cc-np-texts' });
            this._title = new St.Label({ style_class: 'mak-cc-np-title', text: 'Not Playing' });
            this._artist = new St.Label({ style_class: 'mak-cc-np-artist', text: '' });
            this._title.clutter_text.ellipsize = 3;   // Pango.EllipsizeMode.END
            this._artist.clutter_text.ellipsize = 3;
            this._texts.add_child(this._title);
            this._texts.add_child(this._artist);
            this._box.add_child(this._texts);

            this._controls = new St.BoxLayout({ style_class: 'mak-cc-np-controls', y_align: Clutter.ActorAlign.CENTER });
            const btn = (icon, cb) => {
                const b = new St.Button({ style_class: 'mak-cc-np-btn', can_focus: true, child: new St.Icon({ icon_name: icon }) });
                b.connect('clicked', cb);
                this._controls.add_child(b);
                return b;
            };
            this._prev = btn('media-skip-backward-symbolic', () => this._player?.previous());
            this._play = btn('media-playback-start-symbolic', () => this._player?.playPause());
            this._next = btn('media-skip-forward-symbolic', () => this._player?.next());
            this._box.add_child(this._controls);

            this._player = null;
            this._source = null;
            this._initSource();
            this.connect('destroy', () => this._teardown());
        }

        async _initSource() {
            try {
                const Mpris = await import('resource:///org/gnome/shell/ui/mpris.js');
                if (this._destroyed)
                    return;
                this._source = new Mpris.MprisSource();
                this._source.connectObject(
                    'player-added', () => this._pick(),
                    'player-removed', () => this._pick(), this);
                this._pick();
            } catch (e) {
                console.warn('[Mak CC] Now Playing:', e.message);
            }
        }

        _pick() {
            const players = this._source?.players ?? [];
            const player = players.find(p => p.status === 'Playing') ?? players[0] ?? null;
            if (player !== this._player) {
                this._player?.disconnectObject(this);
                this._player = player;
                this._player?.connectObject('changed', () => {
                    if (this._source && this._player?.status !== 'Playing')
                        this._pick();
                    this._sync();
                }, this);
            }
            this._sync();
        }

        _sync() {
            const p = this._player;
            this._title.text = p ? (p.trackTitle || p.app?.get_name() || 'Unknown') : 'Not Playing';
            this._artist.text = p ? (p.trackArtists ?? []).join(', ') : '';
            this._artist.visible = !!this._artist.text;
            this._play.child.icon_name = p?.status === 'Playing' ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            for (const b of [this._prev, this._play, this._next])
                b.reactive = !!p;
            let gicon = null;
            try {
                if (p?.trackCoverUrl)
                    gicon = new Gio.FileIcon({ file: Gio.File.new_for_uri(p.trackCoverUrl) });
            } catch (e) {}
            if (gicon) {
                this._art.gicon = gicon;
                this._artBin.add_style_class_name('has-art');
            } else {
                this._art.gicon = p?.app?.get_icon() ?? null;
                if (!this._art.gicon)
                    this._art.icon_name = 'audio-x-generic-symbolic';
                this._artBin.remove_style_class_name('has-art');
            }
        }

        // 4x1: art · text · ⏮ ⏯ ⏭ — 2x2: art over text over controls — 2x1: art · text · ⏯
        makSetSize(size) {
            this._box.orientation = size === '2x2' ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
            this._prev.visible = this._next.visible = size !== '2x1';
            this._artBin.x_align = size === '2x2' ? Clutter.ActorAlign.START : Clutter.ActorAlign.FILL;
            this._controls.x_align = size === '2x2' ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.END;
            this._texts.y_expand = size === '2x2';
        }

        _teardown() {
            this._destroyed = true;
            this._player?.disconnectObject(this);
            this._player = null;
            this._source?.disconnectObject(this);
            this._source = null;
        }
    });

// ── the editor ──────────────────────────────────────────────────────────────────────────

export class ControlCenterEditor {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._enabled = false;
    }

    // Called by the layout manager.
    spanOf(child) {
        const rec = this._items?.get(child);
        return rec ? SIZES[rec.size] : null;
    }

    isHidden(child) {
        return this._items?.get(child)?.hidden ?? false;
    }

    isDecoration(child) {
        return this._decos?.has(child) ?? false;
    }

    // Easing allocations restarted on every relayout and never settled: tiles snap instead.
    get animating() {
        return false;
    }

    enable() {
        if (this._enabled)
            return;
        const qs = Main.panel.statusArea.quickSettings;
        if (!qs?.menu?._grid)
            return;
        this._enabled = true;
        this._failing = false;
        this._runs = {};
        this._qs = qs;
        this._menu = qs.menu;
        this._grid = qs.menu._grid;
        this._items = new Map();
        this._decos = new Map();
        this._ownTiles = [];
        this._editing = false;
        this._selected = null;
        this._drag = null;
        this._layout = this._readLayout();

        this._installLayout();
        this._createOwnTiles();
        this._natural = this._grid.get_children();
        for (const child of this._grid.get_children())
            this._adopt(child);

        this._grid.connectObject(
            'child-added', (_g, child) => this._onChildAdded(child),
            'child-removed', (_g, child) => this._onChildRemoved(child), this);
        this._settings.connectObject(`changed::${KEY}`, () => {
            if (this._saving)
                return;
            this._layout = this._readLayout();
            this._apply();
        }, this);
        this._menu.connectObject('open-state-changed', (_m, open) => {
            if (open)
                this._syncTone();
            else
                this._setEditing(false);
        }, this);

        this._buildFooter();
        this._apply();
    }

    disable() {
        if (!this._enabled)
            return;
        this._enabled = false;
        this._setEditing(false);
        if (this._applyId) {
            GLib.source_remove(this._applyId);
            this._applyId = 0;
        }
        if (this._decoId) {
            GLib.source_remove(this._decoId);
            this._decoId = 0;
        }
        this._grid.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._menu.disconnectObject(this);

        this._footer?.destroy();
        this._footer = null;
        this._menu.box.remove_style_class_name('mak-cc-light');

        for (const rec of this._items.values())
            this._release(rec);
        this._items.clear();

        for (const tile of this._ownTiles) {
            this._natural = this._natural.filter(a => a !== tile);
            tile.destroy();
        }
        this._ownTiles = [];

        // GNOME's own order, then GNOME's own layout manager.
        for (const actor of this._natural) {
            if (actor.get_parent() === this._grid)
                this._grid.set_child_above_sibling(actor, null);
        }
        this._restoreLayout();
        this._natural = [];
        this._showDesktopWindows = null;
    }

    // ── layout manager swap ──

    _installLayout() {
        const old = this._grid.layout_manager;
        const Base = old._makBase ?? old.constructor;
        this._origColumns = old._makOrigColumns ?? old.n_columns;
        const spans = new Map();
        for (const child of this._grid.get_children()) {
            if (child !== old._overlay)
                spans.set(child, old.get_child_meta(this._grid, child)?.column_span ?? 1);
        }
        const Cls = layoutClassFor(Base);
        const lm = new Cls(old._overlay, {
            n_columns: N, row_spacing: old.row_spacing, column_spacing: old.column_spacing,
        });
        lm._makBase = Base;
        lm._makOrigColumns = this._origColumns;
        lm.mak = this;
        this._grid.layout_manager = lm;
        for (const [child, span] of spans)
            lm.child_set_property(this._grid, child, 'column-span', span);
    }

    _restoreLayout() {
        const lm = this._grid.layout_manager;
        if (!lm?._makBase)
            return;
        lm.mak = null;
        const spans = new Map();
        for (const child of this._grid.get_children()) {
            if (child !== lm._overlay)
                spans.set(child, lm.get_child_meta(this._grid, child)?.column_span ?? 1);
        }
        const orig = new lm._makBase(lm._overlay, {
            n_columns: this._origColumns ?? 2, row_spacing: lm.row_spacing, column_spacing: lm.column_spacing,
        });
        this._grid.layout_manager = orig;
        for (const [child, span] of spans)
            orig.child_set_property(this._grid, child, 'column-span', Math.min(span, orig.n_columns));
        this._grid.queue_relayout();
    }

    // ── items ──

    _describe(actor) {
        if (actor._makCC)
            return { ...actor._makCC };
        const name = actor.constructor?.name ?? 'Item';
        const known = KNOWN[name];
        const isSlider = actor instanceof QuickSettings.QuickSlider;
        const isToggle = actor instanceof QuickSettings.QuickToggle || actor instanceof QuickSettings.QuickMenuToggle;
        let kind = known?.kind ?? (isSlider ? 'slider' : isToggle ? 'toggle' : 'fixed');
        const span = this._grid.layout_manager.get_child_meta(this._grid, actor)?.column_span ?? 1;
        const d = {
            id: known?.id ?? `ext:${name}`,
            label: known?.label ?? (actor.title || actor.accessible_name || name.replace(/([a-z])([A-Z])/g, '$1 $2')),
            cat: known?.cat ?? 'utilities',
            kind,
            icon: known?.icon ?? null,
        };
        if (kind === 'toggle') {
            d.sizes = TOGGLE_SIZES;
        } else if (kind === 'slider') {
            d.sizes = SLIDER_SIZES;
        } else {
            d.sizes = [span >= 2 ? '4x1' : '2x1'];
            if (kind === 'fixed' && span < 2 && isToggle)
                d.sizes = TOGGLE_SIZES;
        }
        return d;
    }

    _adopt(actor) {
        if (actor === this._grid.layout_manager._overlay || this._decos.has(actor) || this._items.has(actor))
            return;
        const d = this._describe(actor);
        let id = d.id, n = 2;
        const taken = new Set([...this._items.values()].map(r => r.id));
        while (taken.has(id))
            id = `${d.id}#${n++}`;
        const rec = {
            ...d, id, actor, own: !!actor._makCC, hidden: false, size: d.sizes[0], mods: [],
        };
        this._items.set(actor, rec);
        actor.connectObject(
            'notify::visible', () => this._queueApply(),
            'destroy', () => this._forget(actor), this);
    }

    _release(rec) {
        try {
            rec.actor.disconnectObject(this);
        } catch (e) {}
        this._resetSize(rec);
        this._setHidden(rec, false);
    }

    _forget(actor) {
        const rec = this._items.get(actor);
        if (!rec)
            return;
        this._items.delete(actor);
        rec.mods = [];
        if (this._selected === rec)
            this._selected = null;
        this._queueApply();
    }

    _onChildAdded(child) {
        if (this._decos.has(child) || child === this._grid.layout_manager._overlay)
            return;
        if (!this._natural.includes(child)) {
            // GNOME inserts before a sibling or appends: remember where, for disable().
            const next = child.get_next_sibling();
            const at = next ? this._natural.indexOf(next) : -1;
            if (at >= 0)
                this._natural.splice(at, 0, child);
            else
                this._natural.push(child);
        }
        this._adopt(child);
        this._queueApply();
    }

    _onChildRemoved(child) {
        if (this._decos.has(child)) {
            this._decos.delete(child);
            return;
        }
        this._natural = this._natural.filter(a => a !== child);
        const rec = this._items.get(child);
        if (!rec)
            return;
        this._release(rec);
        this._items.delete(child);
        this._queueApply();
    }

    _orderedRecs() {
        const out = [];
        for (const child of this._grid.get_children()) {
            const rec = this._items.get(child);
            if (rec)
                out.push(rec);
        }
        return out;
    }

    // ── persistence ──

    _readLayout() {
        try {
            const s = this._settings.get_string(KEY);
            if (!s)
                return null;
            const j = JSON.parse(s);
            if (!j || typeof j !== 'object')
                return null;
            return {
                order: Array.isArray(j.order) ? j.order.filter(x => typeof x === 'string') : [],
                hidden: Array.isArray(j.hidden) ? j.hidden.filter(x => typeof x === 'string') : [],
                sizes: j.sizes && typeof j.sizes === 'object' ? j.sizes : {},
            };
        } catch (e) {
            console.warn('[Mak CC] bad control-center-layout, using the usual controls:', e.message);
            return null;
        }
    }

    _save() {
        const recs = this._orderedRecs();
        const prev = this._layout ?? { order: [], hidden: [], sizes: {} };
        const present = new Set(recs.map(r => r.id));
        const order = recs.map(r => r.id);
        // Keep the place of items that are not here right now (unplugged, extension off…).
        prev.order.forEach((id, i) => {
            if (present.has(id))
                return;
            const before = prev.order.slice(0, i).reverse().find(x => order.includes(x));
            order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
        });
        const hidden = recs.filter(r => r.hidden).map(r => r.id)
            .concat(prev.hidden.filter(id => !present.has(id)));
        const sizes = {};
        for (const [id, s] of Object.entries(prev.sizes)) {
            if (!present.has(id))
                sizes[id] = s;
        }
        for (const r of recs) {
            if (r.size !== r.sizes[0])
                sizes[r.id] = r.size;
        }
        this._layout = { order, hidden, sizes };
        this._saving = true;
        try {
            this._settings.set_string(KEY, JSON.stringify({ v: 1, ...this._layout }));
        } finally {
            this._saving = false;
        }
    }

    _resetToUsual() {
        this._layout = null;
        this._saving = true;
        try {
            this._settings.reset(KEY);
        } finally {
            this._saving = false;
        }
        this._selected = null;
        this._apply();
    }

    // ── applying the layout ──

    _queueApply() {
        if (this._applyId || !this._enabled)
            return;
        // DEFAULT_IDLE runs below Clutter's redraw priority: whatever happens here, frames
        // still get painted (a PRIORITY_DEFAULT idle that kept re-queuing itself froze the
        // screen once).
        this._applyId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._applyId = 0;
            this._apply();
            return GLib.SOURCE_REMOVE;
        });
    }

    _apply() {
        if (!this._enabled || this._applying || !this._breaker('apply'))
            return;
        this._applying = true;
        try {
            this._applyLayout();
        } catch (e) {
            console.error('[Mak CC] could not apply the layout:', e);
            this.layoutFailed();
        } finally {
            this._applying = false;
        }
    }

    // Allows `max` runs of `what` per second; past that something is feeding back into
    // itself, and the editor turns itself off (GNOME's layout comes back) instead of
    // spinning.
    _breaker(what, max = 40) {
        const now = GLib.get_monotonic_time();
        this._runs ??= {};
        const r = this._runs[what] ??= { since: now, n: 0 };
        if (now - r.since > 1000000) {
            r.since = now;
            r.n = 0;
        }
        if (++r.n <= max)
            return true;
        if (!this._failing)
            console.error(`[Mak CC] ${what} is looping, turning Control Center editing off`);
        this.layoutFailed();
        return false;
    }

    // Any failure: back to GNOME's own Control Center, never a hang.
    layoutFailed() {
        if (this._failing || !this._enabled)
            return;
        this._failing = true;
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            try {
                this.disable();
            } catch (e) {
                console.error('[Mak CC] disable after failure:', e);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _applyLayout() {
        const L = this._layout;
        const natural = this._natural.map(a => this._items.get(a)).filter(Boolean);

        for (const rec of natural) {
            const mentioned = L && (L.order.includes(rec.id) || L.hidden.includes(rec.id));
            const hidden = L && mentioned ? L.hidden.includes(rec.id) : rec.own;
            const size = L?.sizes?.[rec.id];
            this._setHidden(rec, hidden);
            this._setSize(rec, rec.sizes.includes(size) ? size : rec.sizes[0]);
        }

        // Saved order; an item the layout does not know follows its natural predecessor.
        let desired = natural;
        if (L) {
            const pos = new Map(L.order.map((id, i) => [id, i]));
            let last = -1;
            const keyed = natural.map((rec, i) => {
                let k;
                if (pos.has(rec.id)) {
                    k = pos.get(rec.id);
                    last = k;
                } else {
                    k = last + (i + 1) / (natural.length + 2) / 1000;
                }
                return { rec, k, i };
            });
            keyed.sort((a, b) => a.k - b.k || a.i - b.i);
            desired = keyed.map(x => x.rec);
        }
        this._reorder(desired.map(r => r.actor));
        this._afterChange(false);
    }

    _reorder(actors) {
        const current = this._grid.get_children().filter(a => this._items.has(a));
        const same = current.length === actors.length && current.every((a, i) => a === actors[i]);
        if (!same) {
            for (const a of actors) {
                if (a.get_parent() === this._grid)
                    this._grid.set_child_above_sibling(a, null);
            }
        }
        for (const d of this._decos.keys())
            this._grid.set_child_above_sibling(d, null);
    }

    _afterChange(save) {
        if (save)
            this._save();
        this._grid.queue_relayout();
        if (this._editing) {
            this._queueDecorations();
            this._syncGallery();
        }
    }

    // Decorations are rebuilt from an idle: the change usually comes from one of their own
    // click or drag handlers.
    _queueDecorations() {
        if (this._decoId)
            return;
        this._decoId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._decoId = 0;
            if (this._enabled && this._editing && !this._drag && this._breaker('decorations'))
                this._syncDecorations();
            return GLib.SOURCE_REMOVE;
        });
    }

    _setHidden(rec, hidden) {
        if (rec.hidden === hidden)
            return;
        rec.hidden = hidden;
        const a = rec.actor;
        if (hidden) {
            rec.hideMods = [['clip_to_allocation', a.clip_to_allocation], ['can_focus', a.can_focus], ['opacity', a.opacity]];
            a.menu?.close?.({ animate: false });
            a.clip_to_allocation = true;
            a.can_focus = false;
            a.opacity = 0;
        } else {
            for (const [prop, val] of rec.hideMods ?? []) {
                try {
                    a[prop] = val;
                } catch (e) {}
            }
            rec.hideMods = null;
        }
    }

    _mod(rec, obj, prop, value) {
        if (!obj)
            return;
        rec.mods.push([obj, prop, obj[prop]]);
        obj[prop] = value;
    }

    _resetSize(rec) {
        for (const s of Object.keys(SIZES))
            rec.actor.remove_style_class_name(`mak-cc-${s}`);
        for (const [obj, prop, val] of rec.mods.reverse()) {
            try {
                obj[prop] = val;
            } catch (e) {}
        }
        rec.mods = [];
    }

    _setSize(rec, size) {
        if (rec.size === size && rec.applied)
            return;
        this._resetSize(rec);
        rec.size = size;
        rec.applied = true;
        const a = rec.actor;
        a.add_style_class_name(`mak-cc-${size}`);
        a.makSetSize?.(size);
        if (rec.kind !== 'toggle' || !(a instanceof QuickSettings.QuickToggle || a instanceof QuickSettings.QuickMenuToggle))
            return;
        const inner = a instanceof QuickSettings.QuickMenuToggle ? a._box?.get_first_child() : a;
        const icon = inner?._icon;
        const titleBox = inner?._title?.get_parent();
        if (size === '1x1') {
            this._mod(rec, titleBox, 'visible', false);
            if (a._menuButton) {
                this._mod(rec, a._menuButton, 'visible', false);
                this._mod(rec, a._menuButton.get_previous_sibling(), 'visible', false);
            }
            this._mod(rec, icon, 'x_expand', true);
            this._mod(rec, icon, 'x_align', Clutter.ActorAlign.CENTER);
        } else if (size === '2x2') {
            this._mod(rec, inner?._box, 'orientation', Clutter.Orientation.VERTICAL);
            this._mod(rec, icon, 'x_align', Clutter.ActorAlign.START);
            this._mod(rec, icon, 'y_expand', true);
            this._mod(rec, icon, 'y_align', Clutter.ActorAlign.START);
            this._mod(rec, titleBox, 'y_align', Clutter.ActorAlign.END);
        }
    }

    // ── mak's own tiles ──

    _createOwnTiles() {
        const s = this._settings;
        const close = () => {
            if (Main.panel.closeQuickSettings)
                Main.panel.closeQuickSettings();
            else
                this._menu.close();
        };
        const add = (tile, meta) => {
            tile._makCC = meta;
            this._ownTiles.push(tile);
            this._menu.addItem(tile, meta.sizes[0] === '4x1' ? 2 : 1);
        };
        const ACTION_SIZES = ['1x1', '2x1', '2x2'];
        const action = (id, label, cat, icon, fn) =>
            add(new ActionTile(label, icon, fn), { id, label, cat, kind: 'toggle', icon, sizes: ACTION_SIZES });

        add(new NowPlayingTile(), {
            id: 'mak-now-playing', label: 'Now Playing', cat: 'media', kind: 'media',
            icon: 'audio-x-generic-symbolic', sizes: ['4x1', '2x2', '2x1'],
        });
        action('mak-screenshot', 'Screenshot', 'capture', 'screenshot-recorded-symbolic', () => {
            close();
            import('resource:///org/gnome/shell/ui/screenshot.js').then(m => m.showScreenshotUI());
        });
        action('mak-screen-record', 'Screen Recording', 'capture', 'media-record-symbolic', () => {
            close();
            import('resource:///org/gnome/shell/ui/screenshot.js').then(m => m.showScreenRecordingUI());
        });
        action('mak-color-picker', 'Color Picker', 'capture', 'color-select-symbolic', () => {
            close();
            this._pickColor();
        });
        action('mak-overview', 'Mission Control', 'windows', 'focus-windows-symbolic', () => {
            close();
            Main.overview.toggle();
        });
        action('mak-app-grid', 'Launchpad', 'windows', 'view-app-grid-symbolic', () => {
            close();
            Main.overview.showApps();
        });
        action('mak-show-desktop', 'Show Desktop', 'windows', 'user-desktop-symbolic', () => {
            close();
            this._toggleDesktop();
        });
        if (s.settings_schema.has_key('zen-mode-enabled')) {
            add(new SettingTile('Zen Mode', 'weather-clear-night-symbolic', s, 'zen-mode-enabled'), {
                id: 'mak-zen', label: 'Zen Mode', cat: 'focus', kind: 'toggle', icon: 'weather-clear-night-symbolic', sizes: TOGGLE_SIZES,
            });
        }
        action('mak-lock', 'Lock Screen', 'utilities', 'system-lock-screen-symbolic', () => {
            close();
            Main.screenShield?.lock(true);
        });
        action('mak-settings', 'Mak Settings', 'utilities', 'preferences-system-symbolic', () => {
            close();
            const bin = GLib.find_program_in_path('mak-app');
            const argv = bin ? [bin]
                : ['python3', GLib.build_filenamev([GLib.get_home_dir(), 'projects', 'mak', 'mak-app', 'main.py'])];
            try {
                Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
            } catch (e) {
                console.warn('[Mak CC] could not open mak settings:', e.message);
            }
        });
    }

    async _pickColor() {
        try {
            const { PickPixel } = await import('resource:///org/gnome/shell/ui/screenshot.js');
            const color = await new PickPixel(new Shell.Screenshot()).pickAsync();
            if (!color)
                return;
            const hex = hexOf(color);
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, hex);
            Main.notify('Color Picker', `${hex} copied to the clipboard`);
        } catch (e) {
            console.warn('[Mak CC] color picker:', e.message);
        }
    }

    _toggleDesktop() {
        const ws = global.workspace_manager.get_active_workspace();
        const wins = ws.list_windows().filter(w =>
            !w.minimized && !w.skip_taskbar && w.window_type === Meta.WindowType.NORMAL);
        if (wins.length) {
            this._showDesktopWindows = wins;
            wins.forEach(w => w.minimize());
        } else {
            for (const w of this._showDesktopWindows ?? []) {
                try {
                    w.unminimize();
                } catch (e) {}
            }
            this._showDesktopWindows = null;
        }
    }

    // ── footer: "Edit Controls" / "Done" ──

    _buildFooter() {
        this._footer = new St.BoxLayout({ style_class: 'mak-cc-footer', x_expand: true, x_align: Clutter.ActorAlign.CENTER });
        this._editBtn = new St.Button({ style_class: 'mak-cc-edit-btn', label: 'Edit Controls', can_focus: true, x_align: Clutter.ActorAlign.CENTER });
        this._editBtn.connect('clicked', () => this._setEditing(!this._editing));
        this._footer.add_child(this._editBtn);
        this._menu.box.add_child(this._footer);
    }

    _syncTone() {
        // Light or dark material: follow the Control Center's own text colour.
        const fg = this._menu.box.get_theme_node().get_foreground_color();
        const light = (0.299 * fg.red + 0.587 * fg.green + 0.114 * fg.blue) < 128;
        if (light)
            this._menu.box.add_style_class_name('mak-cc-light');
        else
            this._menu.box.remove_style_class_name('mak-cc-light');
        this._light = light;
    }

    _setEditing(on) {
        if (!this._enabled && on)
            return;
        if (on === this._editing)
            return;
        this._editing = on;
        this._endDrag(false);
        this._selected = null;
        if (on) {
            this._syncTone();
            for (const rec of this._items.values())
                rec.actor.menu?.close?.({ animate: false });
            this._menu.box.add_style_class_name('mak-cc-editing');
            this._editBtn.label = 'Done';
            this._editBtn.add_style_class_name('mak-cc-done-btn');
            this._buildGallery();
            this._syncDecorations();
        } else {
            this._menu.box.remove_style_class_name('mak-cc-editing');
            if (this._editBtn) {
                this._editBtn.label = 'Edit Controls';
                this._editBtn.remove_style_class_name('mak-cc-done-btn');
            }
            this._clearDecorations();
            this._destroyGallery();
        }
        this._grid.queue_relayout();
    }

    // ── edit-mode decorations on the Control Center tiles ──

    _addDeco(actor, target, place) {
        this._decos.set(actor, { target, place });
        this._grid.add_child(actor);
    }

    _clearDecorations() {
        // Destroyed while still in _decos: their child-removed must not count as a layout
        // change (that used to re-queue apply → decorations → apply … forever).
        for (const d of [...this._decos.keys()])
            d.destroy();
        this._decos.clear();
        this._decoFor = null;
    }

    _syncDecorations() {
        this._clearDecorations();
        if (!this._editing)
            return;
        this._decoFor = new Map();
        for (const rec of this._orderedRecs()) {
            if (rec.hidden || !rec.actor.visible)
                continue;
            const shield = new St.Button({ style_class: 'mak-cc-shield', reactive: true, can_focus: false });
            if (this._selected === rec)
                shield.add_style_class_name('selected');
            shield.connect('clicked', () => this._onTileClicked(rec));
            this._addPan(shield, {
                begin: () => this._beginDrag({ rec, source: rec.actor, grabActor: shield }),
            });
            this._addDeco(shield, rec.actor, 'cover');

            const remove = new St.Button({
                style_class: 'mak-cc-remove', can_focus: true, accessible_name: `Remove ${rec.label}`,
                child: new St.Icon({ icon_name: 'list-remove-symbolic', style_class: 'mak-cc-remove-icon' }),
            });
            remove.connect('clicked', () => this._remove(rec));
            this._addDeco(remove, rec.actor, 'top-left');

            if (rec.sizes.length > 1) {
                const arc = new St.DrawingArea({ style_class: 'mak-cc-resize-arc', width: 22, height: 22 });
                arc.connect('repaint', area => this._paintArc(area));
                const resize = new St.Button({
                    style_class: 'mak-cc-resize', can_focus: true, child: arc,
                    accessible_name: `Resize ${rec.label}`,
                });
                resize.connect('clicked', () => this._cycleSize(rec));
                this._addDeco(resize, rec.actor, 'bottom-right');
            }
            this._decoFor.set(rec, shield);
        }
    }

    _paintArc(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const cx = w - 11, cy = h - 11, r = 8;
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setSourceRGBA(0, 0, 0, 0.35);
        cr.setLineWidth(5);
        cr.arc(cx, cy, r, 0, Math.PI / 2);
        cr.stroke();
        cr.setSourceRGBA(1, 1, 1, 0.95);
        cr.setLineWidth(3);
        cr.arc(cx, cy, r, 0, Math.PI / 2);
        cr.stroke();
        cr.$dispose();
    }

    allocateDecorations(boxes, empty) {
        for (const [deco, { target, place }] of this._decos) {
            const b = boxes.get(target);
            if (!b) {
                deco.allocate(empty);
                continue;
            }
            let box;
            if (place === 'cover') {
                box = b;
            } else if (place === 'top-left') {
                box = new Clutter.ActorBox({ x1: b.x1 - 6, y1: b.y1 - 6, x2: b.x1 + 16, y2: b.y1 + 16 });
            } else {
                box = new Clutter.ActorBox({ x1: b.x2 - 22, y1: b.y2 - 22, x2: b.x2, y2: b.y2 });
            }
            if (this.animating && place !== 'cover') {
                deco.save_easing_state();
                deco.set_easing_duration(160);
                deco.allocate(box);
                deco.restore_easing_state();
            } else {
                deco.allocate(box);
            }
        }
    }

    // ── edit actions ──

    _onTileClicked(rec) {
        // Click fallback for reordering: click a tile, then click where it should go.
        if (!this._selected) {
            this._selected = rec;
        } else if (this._selected === rec) {
            this._selected = null;
        } else {
            this._moveRelative(this._selected, rec);
            this._selected = null;
            this._afterChange(true);
            return;
        }
        for (const [r, shield] of this._decoFor ?? []) {
            if (r === this._selected)
                shield.add_style_class_name('selected');
            else
                shield.remove_style_class_name('selected');
        }
    }

    // Puts `rec` where `target` is (after it when moving forward, before it when moving back).
    _moveRelative(rec, target) {
        const order = this._orderedRecs();
        const from = order.indexOf(rec);
        const to = order.indexOf(target);
        if (from < 0 || to < 0 || from === to)
            return;
        order.splice(from, 1);
        order.splice(order.indexOf(target) + (from < to ? 1 : 0), 0, rec);
        this._reorder(order.map(r => r.actor));
    }

    _remove(rec) {
        if (this._selected === rec)
            this._selected = null;
        this._setHidden(rec, true);
        this._afterChange(true);
    }

    _addRec(rec, beforeRec = null) {
        this._setHidden(rec, false);
        const order = this._orderedRecs().filter(r => r !== rec);
        // New controls go after the last visible one (or before the drop target).
        let at;
        if (beforeRec && beforeRec !== rec) {
            at = order.indexOf(beforeRec);
        } else {
            let last = -1;
            order.forEach((r, i) => {
                if (!r.hidden && r.actor.visible && r.id !== 'background-apps')
                    last = i;
            });
            at = last + 1;
        }
        order.splice(Math.max(0, at), 0, rec);
        this._reorder(order.map(r => r.actor));
        this._afterChange(true);
    }

    _cycleSize(rec) {
        const i = rec.sizes.indexOf(rec.size);
        this._setSize(rec, rec.sizes[(i + 1) % rec.sizes.length]);
        this._afterChange(true);
    }

    // ── dragging (tiles in the Control Center, and from the gallery) ──

    _addPan(actor, { begin }) {
        const pan = new Clutter.PanGesture();
        pan.connect('recognize', () => {
            const { x, y } = pan.get_centroid_abs();
            begin(x, y);
            this._dragMotion(x, y);
        });
        pan.connect('pan-update', () => {
            const { x, y } = pan.get_centroid_abs();
            this._dragMotion(x, y);
        });
        pan.connect('end', () => {
            const { x, y } = pan.get_centroid_abs();
            this._dragMotion(x, y);
            this._endDrag(true);
        });
        pan.connect('cancel', () => this._endDrag(false));
        actor.add_action(pan);
        return pan;
    }

    _beginDrag({ rec, source, grabActor, fromGallery = false }) {
        this._endDrag(false);
        const [sx, sy] = source.get_transformed_position();
        const clone = new Clutter.Clone({ source, opacity: 230, reactive: false });
        clone.set_size(source.width, source.height);
        this._menu.actor.add_child(clone);
        clone.set_pivot_point(0.5, 0.5);
        clone.ease({ scale_x: 1.06, scale_y: 1.06, duration: 120 });
        const [px, py] = global.get_pointer();
        this._drag = {
            rec, clone, fromGallery, grab: global.stage.grab(grabActor),
            // An actor that is not allocated yet reports NaN: grab it by its middle then.
            dx: Number.isFinite(sx) ? px - sx : source.width / 2,
            dy: Number.isFinite(sy) ? py - sy : source.height / 2,
            target: null, overGrid: false,
        };
        if (!fromGallery)
            rec.actor.opacity = 70;
    }

    _gridPoint(x, y) {
        const [ok, gx, gy] = this._grid.transform_stage_point(x, y);
        if (!ok)
            return null;
        const inside = gx >= -8 && gy >= -8 && gx <= this._grid.width + 8 && gy <= this._grid.height + 8;
        return inside ? [gx, gy] : null;
    }

    _recAt(gx, gy) {
        for (const [child, b] of this._grid.layout_manager.lastBoxes ?? []) {
            if (gx >= b.x1 && gx < b.x2 && gy >= b.y1 && gy < b.y2)
                return this._items.get(child) ?? null;
        }
        return null;
    }

    _dragMotion(x, y) {
        const d = this._drag;
        if (!d)
            return;
        d.clone.set_position(x - d.dx, y - d.dy);
        const p = this._gridPoint(x, y);
        d.overGrid = !!p;
        d.target = p ? this._recAt(...p) : null;
        if (!d.fromGallery && d.target && d.target !== d.rec) {
            // Live reorder while dragging a Control Center tile.
            this._moveRelative(d.rec, d.target);
            this._grid.queue_relayout();
        }
        if (this._gallery) {
            if (!d.fromGallery && this._overGallery(x, y))
                this._gallery.add_style_class_name('drop-remove');
            else
                this._gallery.remove_style_class_name('drop-remove');
        }
    }

    _overGallery(x, y) {
        const g = this._gallery;
        if (!g?.mapped)
            return false;
        const [ok, gx, gy] = g.transform_stage_point(x, y);
        return ok && gx >= 0 && gy >= 0 && gx <= g.width && gy <= g.height;
    }

    _endDrag(commit) {
        const d = this._drag;
        if (!d)
            return;
        this._drag = null;
        d.grab?.dismiss();
        d.clone.destroy();
        this._gallery?.remove_style_class_name('drop-remove');
        if (!d.fromGallery)
            d.rec.actor.opacity = d.rec.hidden ? 0 : 255;
        if (!commit) {
            this._afterChange(false);
            return;
        }
        if (d.fromGallery) {
            if (d.overGrid)
                this._addRec(d.rec, d.target);
            return;
        }
        const [px, py] = global.get_pointer();
        if (this._overGallery(px, py))
            this._remove(d.rec);
        else
            this._afterChange(true);
    }

    // ── the gallery ──

    _buildGallery() {
        this._destroyGallery();
        const g = new St.BoxLayout({
            // Deliberately not a 'mak-glass-surface': putting the shell glass under this
            // panel hung the GPU (i915) during testing. Solid material instead.
            style_class: 'mak-cc-gallery',
            orientation: Clutter.Orientation.VERTICAL,
            reactive: true,
            width: GALLERY_W,
            height: GALLERY_H,
        });
        if (this._light)
            g.add_style_class_name('mak-cc-light');
        try {
            const bg = this._menu.box.get_theme_node().get_background_color();
            if (bg.alpha < 40) {
                // "Pills Only" leaves the panel transparent (reads as black): use a real material
                g.set_style(this._light ? 'background-color: rgba(246, 246, 248, 0.99);'
                    : 'background-color: rgba(32, 32, 35, 0.99);');
            } else {
                const a = Math.max(bg.alpha, 238) / 255;
                g.set_style(`background-color: rgba(${bg.red},${bg.green},${bg.blue},${a.toFixed(2)});`);
            }
        } catch (e) {}

        // Search
        this._search = new St.Entry({
            style_class: 'mak-cc-search', hint_text: 'Search Controls', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({ icon_name: 'edit-find-symbolic', style_class: 'mak-cc-search-icon' }),
        });
        this._search.clutter_text.connect('text-changed', () => this._fillGallery());
        g.add_child(this._search);

        const body = new St.BoxLayout({ style_class: 'mak-cc-gallery-body', x_expand: true, y_expand: true });
        g.add_child(body);

        const side = new St.BoxLayout({ style_class: 'mak-cc-sidebar', orientation: Clutter.Orientation.VERTICAL });
        this._category ??= 'all';
        this._catButtons = new Map();
        for (const [id, label, icon] of CATEGORIES) {
            const row = new St.BoxLayout({ style_class: 'mak-cc-cat-row', x_expand: true, x_align: Clutter.ActorAlign.START });
            row.add_child(new St.Icon({ icon_name: icon, style_class: 'mak-cc-cat-icon' }));
            row.add_child(new St.Label({ text: label, y_align: Clutter.ActorAlign.CENTER }));
            const b = new St.Button({ style_class: 'mak-cc-cat', child: row, can_focus: true, x_expand: true });
            b.connect('clicked', () => {
                this._category = id;
                this._syncCategories();
                this._fillGallery();
            });
            this._catButtons.set(id, b);
            side.add_child(b);
        }
        body.add_child(side);

        this._scroll = new St.ScrollView({
            style_class: 'mak-cc-gallery-scroll', x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
        });
        this._list = new St.BoxLayout({ style_class: 'mak-cc-gallery-list', orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        this._scroll.set_child(this._list);
        body.add_child(this._scroll);

        const foot = new St.BoxLayout({ style_class: 'mak-cc-gallery-footer', x_expand: true });
        foot.add_child(new St.Label({ text: 'Click or drag to add', style_class: 'mak-cc-hint', x_expand: true, y_align: Clutter.ActorAlign.CENTER }));
        const usual = new St.Button({ style_class: 'mak-cc-pill', label: 'Usual Controls', can_focus: true });
        usual.connect('clicked', () => this._resetToUsual());
        foot.add_child(usual);
        g.add_child(foot);

        this._gallery = g;
        this._menu.actor.add_child(g);
        this._menu.box.connectObject('notify::allocation', () => this._queuePlaceGallery(), this);
        this._syncCategories();
        this._fillGallery();
        this._placeGallery();
        g.opacity = 0;
        g.ease({ opacity: 255, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
    }

    _destroyGallery() {
        if (this._placeId) {
            GLib.source_remove(this._placeId);
            this._placeId = 0;
        }
        this._menu?.box.disconnectObject(this);
        this._gallery?.destroy();
        this._gallery = null;
        this._search = null;
        this._list = null;
        this._scroll = null;
        this._catButtons = null;
        this._galleryTiles = null;
    }

    // notify::allocation fires in the middle of a layout pass: move the gallery afterwards.
    _queuePlaceGallery() {
        if (this._placeId)
            return;
        this._placeId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._placeId = 0;
            this._placeGallery();
            return GLib.SOURCE_REMOVE;
        });
    }

    _placeGallery() {
        const g = this._gallery;
        if (!g)
            return;
        const [bx, by] = this._menu.box.get_transformed_position();
        if (!Number.isFinite(bx) || !Number.isFinite(by))
            return;     // the box is not allocated yet; notify::allocation brings us back
        const mon = Main.layoutManager.primaryMonitor;
        let x = bx - GALLERY_W - 14;
        if (mon)
            x = Math.max(mon.x + 8, x);
        const h = mon ? Math.min(GALLERY_H, mon.y + mon.height - by - 16) : GALLERY_H;
        const nx = Math.round(x), ny = Math.round(by), nh = Math.max(320, Math.round(h));
        if (g.x !== nx || g.y !== ny)
            g.set_position(nx, ny);
        if (g.height !== nh)
            g.height = nh;
    }

    _syncCategories() {
        for (const [id, b] of this._catButtons ?? []) {
            if (id === this._category)
                b.add_style_pseudo_class('checked');
            else
                b.remove_style_pseudo_class('checked');
        }
    }

    _syncGallery() {
        for (const [rec, t] of this._galleryTiles ?? []) {
            const on = !rec.hidden;
            t.badge.icon_name = on ? 'object-select-symbolic' : 'list-add-symbolic';
            t.badgeBin.style_class = `mak-cc-badge ${on ? 'on' : 'add'}`;
            t.tile.accessible_name = `${on ? 'Remove' : 'Add'} ${rec.label}`;
        }
    }

    _iconProps(rec) {
        const a = rec.actor;
        if (rec.icon)
            return { icon_name: rec.icon };
        const gicon = a.gicon ?? a._icon?.gicon ?? null;
        if (gicon)
            return { gicon };
        const name = a.icon_name ?? a.iconName ?? a._icon?.icon_name;
        return { icon_name: name || 'application-x-addon-symbolic' };
    }

    _fillGallery() {
        if (!this._list)
            return;
        this._list.destroy_all_children();
        this._galleryTiles = new Map();
        const q = (this._search?.text ?? '').trim().toLowerCase();
        const recs = [...this._items.values()]
            .filter(r => r.actor.visible)
            .filter(r => !q || r.label.toLowerCase().includes(q) || r.cat.includes(q));
        const cats = this._category === 'all' || q ? CATEGORIES.slice(1) : CATEGORIES.filter(c => c[0] === this._category);
        let any = false;
        for (const [cat, label] of cats) {
            const list = recs.filter(r => r.cat === cat);
            if (!list.length)
                continue;
            any = true;
            this._list.add_child(new St.Label({ text: label, style_class: 'mak-cc-section-title' }));
            const gl = new Clutter.GridLayout({ column_homogeneous: true, column_spacing: 6, row_spacing: 14 });
            const grid = new St.Widget({ layout_manager: gl, style_class: 'mak-cc-gallery-grid', x_expand: true });
            let col = 0, row = 0;
            for (const rec of list) {
                const wide = rec.sizes.every(s => s === '4x1') || rec.kind === 'slider' || rec.kind === 'media';
                const span = wide ? 2 : 1;
                if (col + span > 4) {
                    col = 0;
                    row++;
                }
                gl.attach(this._galleryTile(rec, wide), col, row, span, 1);
                col += span;
                if (col >= 4) {
                    col = 0;
                    row++;
                }
            }
            // Keep four even columns when a section has fewer tiles.
            for (let c = col; c < 4 && row === 0; c++)
                gl.attach(new St.Widget({ x_expand: true }), c, 0, 1, 1);
            this._list.add_child(grid);
        }
        if (!any)
            this._list.add_child(new St.Label({ text: 'No Controls', style_class: 'mak-cc-empty', x_align: Clutter.ActorAlign.CENTER }));
        this._syncGallery();
    }

    _galleryTile(rec, wide) {
        const box = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true });
        const holder = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_align: Clutter.ActorAlign.CENTER });
        const shape = new St.Bin({
            style_class: `mak-cc-gtile-shape ${wide ? 'wide' : 'round'}`,
            child: new St.Icon({ ...this._iconProps(rec), style_class: 'mak-cc-gtile-icon' }),
        });
        holder.add_child(shape);
        const badge = new St.Icon({ icon_name: 'list-add-symbolic', style_class: 'mak-cc-badge-icon' });
        const badgeBin = new St.Bin({
            style_class: 'mak-cc-badge add', child: badge,
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.START, x_expand: true, y_expand: true,
        });
        holder.add_child(badgeBin);
        box.add_child(holder);
        const label = new St.Label({ text: rec.label, style_class: 'mak-cc-gtile-label', x_align: Clutter.ActorAlign.CENTER });
        label.clutter_text.line_wrap = true;
        label.clutter_text.set_line_alignment(2);   // Pango.Alignment.CENTER
        box.add_child(label);

        const tile = new St.Button({ style_class: 'mak-cc-gtile', child: box, can_focus: true, x_expand: true });
        tile.connect('clicked', () => {
            if (rec.hidden)
                this._addRec(rec);
            else
                this._remove(rec);
        });
        this._addPan(tile, {
            begin: () => {
                if (!rec.hidden)
                    return;
                this._beginDrag({ rec, source: shape, grabActor: tile, fromGallery: true });
            },
        });
        this._galleryTiles.set(rec, { tile, badge, badgeBin });
        return tile;
    }
}
