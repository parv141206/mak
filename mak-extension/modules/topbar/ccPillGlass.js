// mak: Control Center "Pills Only" — each control gets its own frosted glass.
// With the panel background gone, the pills sat directly on whatever was behind the menu and
// were unreadable. Behind every pill we put a rounded glass: a live copy of the windows and
// wallpaper (a Clutter.Clone of the window group), blurred in ACTOR mode and masked to the pill's
// shape — the same recipe as the desktop widgets. (A BACKGROUND-mode blur can't be rounded:
// it either paints square or, inside the mask's offscreen, blurs nothing.)
// Deliberately NOT mak's liquid-glass shader path (that one hung the GPU once).

import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import Shell from 'gi://Shell';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { CornerEffect } from '../blur/bms/effects/corner.js';

const MAX_PILLS = 48;
const BLEED = 56; // blur a larger area than the pill so its edges don't fade to transparent

export class CcPillGlass {
    constructor() {
        this._pills = new Map(); // pill actor -> { glass, clone, mask, blur }
        this._menu = null;
        this._layer = null;
        this._syncId = 0;
    }

    enable() {
        this._menu = Main.panel.statusArea.quickSettings?.menu;
        const bp = this._menu?._boxPointer;
        const parent = bp?.get_parent();
        if (!bp || !parent) return;
        this._bp = bp;
        this._parent = parent;
        this._layers = new Map(); // top-level part (panel, submenu overlay) -> glass layer under it
        this._shown = false;
        this._menu.connectObject('open-state-changed', (_m, open) => {
            if (open) this._onOpen();
            else this._onClose();
        }, this);
        bp.connectObject('notify::allocation', () => this._queueSync(), this);
        if (this._menu.isOpen) this._onOpen();
    }

    _onOpen() {
        this._shown = true;
        this._scan();
        for (const l of this._layers.values()) l.show();
        this._queueSync();
        // submenus (Wi-Fi, Bluetooth, …) appear after the menu opens: pick up new pills
        // a few times a second, only while the Control Center is open
        if (!this._pollId) {
            this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, 150, () => {
                this._scan();
                this._queueSync();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _onClose() {
        this._shown = false;
        for (const l of this._layers?.values() ?? []) l.hide();
        if (this._pollId) GLib.source_remove(this._pollId);
        this._pollId = 0;
    }

    disable() {
        if (this._syncId) GLib.source_remove(this._syncId);
        this._syncId = 0;
        if (this._pollId) GLib.source_remove(this._pollId);
        this._pollId = 0;
        for (const [a, align] of this._centered ?? []) { try { a.y_align = align; } catch (e) {} }
        this._centered = null;
        this._menu?.disconnectObject(this);
        this._bp?.disconnectObject(this);
        for (const top of this._layers?.keys() ?? []) { try { top.disconnectObject(this); } catch (e) {} }
        for (const pill of this._pills.keys()) { try { pill.disconnectObject(this); } catch (e) {} }
        this._pills.clear();
        for (const l of this._layers?.values() ?? []) { try { l.destroy(); } catch (e) {} }
        this._layers = null;
        this._parent = null;
        this._menu = null;
        this._bp = null;
    }

    // A pill is an actor whose own CSS paints a tinted, rounded background.
    _isPill(actor) {
        if (!(actor instanceof St.Widget) || !actor.visible) return false;
        let node;
        try { node = actor.get_theme_node(); } catch (e) { return false; }
        const bg = node.get_background_color();
        if (!bg || bg.alpha < 4) return false;
        return node.get_border_radius(St.Corner.TOPLEFT) >= 8;
    }

    _scan() {
        if (!this._parent || !this._layers) return;
        const walk = (actor, depth) => {
            if (this._pills.size >= MAX_PILLS || depth > 12) return;
            for (const child of actor.get_children()) {
                if (this._isPill(child)) { this._add(child); continue; }
                walk(child, depth + 1);
            }
        };
        // the panel itself and GNOME's submenu overlay are separate children of the menu actor
        const layers = new Set(this._layers.values());
        try {
            for (const top of this._parent.get_children())
                if (!layers.has(top) && top.visible) walk(top, 0);
        } catch (e) { console.warn('[Mak CC] pill glass scan:', e); }
    }

    _add(pill) {
        if (this._pills.has(pill)) return;
        try {
            // mask on the outer actor, blur on the inner one (the order the widgets use)
            const glass = new St.Widget({ reactive: false, clip_to_allocation: true });
            const frost = new St.Widget({ reactive: false, clip_to_allocation: true });
            const clone = new Clutter.Clone({ source: global.window_group, reactive: false });
            frost.add_child(clone);
            glass.add_child(frost);
            // a frosted tint over the blur keeps text readable on any wallpaper or window
            const tint = new St.Widget({ reactive: false });
            glass.add_child(tint);
            const blur = new Shell.BlurEffect({ mode: Shell.BlurMode.ACTOR, brightness: 1.0 });
            try { blur.radius = 40; } catch (e) { blur.sigma = 20; }
            frost.add_effect_with_name('blur', blur);
            const mask = new CornerEffect({ radius: 999 });
            glass.add_effect_with_name('mask', mask);
            const top = this._topOf(pill);
            if (!top) { glass.destroy(); return; }
            this._layerFor(top).add_child(glass);
            this._pills.set(pill, { glass, frost, clone, mask, blur, top, tint });
            pill.connectObject('notify::allocation', () => this._queueSync(),
                'notify::visible', () => this._queueSync(),
                'notify::mapped', () => this._queueSync(),
                'destroy', () => this._remove(pill), this);
        } catch (e) {
            console.warn('[Mak CC] pill glass add:', e);
        }
    }

    _topOf(actor) {
        for (let a = actor; a; a = a.get_parent()) {
            if (a.get_parent() === this._parent) return a;
        }
        return null;
    }

    _layerFor(top) {
        let layer = this._layers.get(top);
        if (layer) return layer;
        layer = new Clutter.Actor({ reactive: false, visible: this._shown });
        this._parent.insert_child_below(layer, top);
        // follow that part's open/close fade and slide
        for (const p of ['opacity', 'translation-x', 'translation-y'])
            top.bind_property(p, layer, p, 1 /* SYNC_CREATE */);
        top.connectObject('notify::allocation', () => this._queueSync(),
            'destroy', () => { try { layer.destroy(); } catch (e) {} this._layers?.delete(top); }, this);
        this._layers.set(top, layer);
        return layer;
    }

    _remove(pill) {
        const r = this._pills.get(pill);
        this._pills.delete(pill);
        try { r?.glass.destroy(); } catch (e) {}
    }

    _roundFix(pill) {
        // a round button (radius ≥ half its size) stretched taller than wide by its row would
        // be an oval: let it keep its natural (square) height, centred in the row
        try {
            const r = pill.get_theme_node().get_border_radius(St.Corner.TOPLEFT);
            const [w, h] = pill.get_size();
            if (r * 2 >= Math.min(w, h) && w < 90 && h > w + 1) {
                this._centered ??= new Map();
                if (!this._centered.has(pill)) this._centered.set(pill, pill.y_align);
                pill.y_align = Clutter.ActorAlign.CENTER;
            }
        } catch (e) {}
    }

    _queueSync() {
        if (this._syncId || !this._layers) return;
        this._syncId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._syncId = 0;
            try { this._sync(); } catch (e) { console.warn('[Mak CC] pill glass sync:', e); }
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync() {
        if (!this._parent || !this._shown) return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const dark = !this._menu?.box?.has_style_class_name('mak-cc-light');
        // stage position of the layer's origin, without the menu's slide
        const [px, py] = this._parent.get_transformed_position();
        for (const [pill, r] of this._pills) {
            if (!pill.mapped || !pill.visible) { r.glass.hide(); continue; }
            this._roundFix(pill);
            // pill position in its part's (untranslated) space, then in the layer's
            const top = r.top;
            const v = pill.apply_relative_transform_to_point(top, new Graphene.Point3D({ x: 0, y: 0, z: 0 }));
            const x = Math.round(top.x + v.x), y = Math.round(top.y + v.y);
            const w = Math.round(pill.width), h = Math.round(pill.height);
            r.glass.set_position(x, y);
            r.glass.set_size(w, h);
            r.frost.set_position(-BLEED, -BLEED);
            r.frost.set_size(w + 2 * BLEED, h + 2 * BLEED);
            r.clone.set_position(-(px + x) + BLEED, -(py + y) + BLEED);
            const rad = pill.get_theme_node().get_border_radius(St.Corner.TOPLEFT);
            r.mask.width = w;
            r.mask.height = h;
            r.mask.radius = rad / scale;
            r.blur.brightness = dark ? 0.72 : 1.0;
            r.tint.set_position(0, 0);
            r.tint.set_size(w, h);
            const tintCss = dark ? 'background-color: rgba(30, 30, 34, 0.50);' : 'background-color: rgba(250, 250, 252, 0.58);';
            if (r.tint.style !== tintCss) r.tint.style = tintCss;
            r.glass.show();
        }
    }
}

