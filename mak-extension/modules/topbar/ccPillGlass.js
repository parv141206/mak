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
const BLEED = 40; // blur a larger area than the pill so its edges don't fade to transparent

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
        this._layer = new Clutter.Actor({ reactive: false, visible: false });
        parent.insert_child_below(this._layer, bp);
        // follow the menu's open/close fade and slide
        for (const p of ['opacity', 'translation-x', 'translation-y'])
            bp.bind_property(p, this._layer, p, 1 /* SYNC_CREATE */);
        this._menu.connectObject('open-state-changed', (_m, open) => {
            if (open) { this._scan(); this._layer.show(); this._queueSync(); }
            else this._layer.hide();
        }, this);
        bp.connectObject('notify::allocation', () => this._queueSync(), this);
        if (this._menu.isOpen) { this._scan(); this._layer.show(); this._queueSync(); }
    }

    disable() {
        if (this._syncId) GLib.source_remove(this._syncId);
        this._syncId = 0;
        this._menu?.disconnectObject(this);
        this._bp?.disconnectObject(this);
        for (const pill of this._pills.keys()) { try { pill.disconnectObject(this); } catch (e) {} }
        this._pills.clear();
        this._layer?.destroy();
        this._layer = null;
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
        const box = this._menu?.box;
        if (!box || !this._layer) return;
        const walk = (actor, depth) => {
            if (this._pills.size >= MAX_PILLS || depth > 12) return;
            for (const child of actor.get_children()) {
                if (this._isPill(child)) { this._add(child); continue; }
                walk(child, depth + 1);
            }
        };
        try { walk(box, 0); } catch (e) { console.warn('[Mak CC] pill glass scan:', e); }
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
            const blur = new Shell.BlurEffect({ mode: Shell.BlurMode.ACTOR, brightness: 1.0 });
            try { blur.radius = 26; } catch (e) { blur.sigma = 13; }
            frost.add_effect_with_name('blur', blur);
            const mask = new CornerEffect({ radius: 999 });
            glass.add_effect_with_name('mask', mask);
            this._layer.add_child(glass);
            this._pills.set(pill, { glass, frost, clone, mask, blur });
            pill.connectObject('notify::allocation', () => this._queueSync(),
                'notify::visible', () => this._queueSync(),
                'destroy', () => this._remove(pill), this);
        } catch (e) {
            console.warn('[Mak CC] pill glass add:', e);
        }
    }

    _remove(pill) {
        const r = this._pills.get(pill);
        this._pills.delete(pill);
        try { r?.glass.destroy(); } catch (e) {}
    }

    _queueSync() {
        if (this._syncId || !this._layer) return;
        this._syncId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._syncId = 0;
            try { this._sync(); } catch (e) { console.warn('[Mak CC] pill glass sync:', e); }
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync() {
        const bp = this._bp;
        if (!bp || !this._layer?.visible) return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const dark = !this._menu?.box?.has_style_class_name('mak-cc-light');
        // stage position of the layer's origin, without the menu's slide
        const [px, py] = this._layer.get_parent().get_transformed_position();
        for (const [pill, r] of this._pills) {
            if (!pill.mapped || !pill.visible) { r.glass.hide(); continue; }
            // pill position in the BoxPointer's (untranslated) space, then in the layer's
            const v = pill.apply_relative_transform_to_point(bp, new Graphene.Point3D({ x: 0, y: 0, z: 0 }));
            const x = Math.round(bp.x + v.x), y = Math.round(bp.y + v.y);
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
            r.glass.show();
        }
    }
}

