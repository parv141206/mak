// One glass for every shell surface: menus (panel, Quick Settings, calendar, dock and
// desktop right-click, submenus inside them), Alt+Tab, OSDs, notification banners, modal
// dialogs and Spotlight.
//
// The design engine's St CSS draws each surface's tint, hairline and corner radius from one
// material token; this module only puts the blurred, saturated, lensed backdrop under it.
// Every glass shares one fixed parameter set (no per-surface profiles), takes its shape
// from the surface's own CSS radius and follows the surface's on-screen rect, scale and
// paint opacity every frame, so whatever animates the surface animates the glass with it.
//
// Glass actors come from a small pool created (and their shaders loaded) at enable, so a
// popup never waits a frame for its glass.
import St from 'gi://St';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { InjectionManager } from 'resource:///org/gnome/shell/extensions/extension.js';
import { BackdropGlass } from './rendering/backdropGlass.js';
import { placeScreenGlass, GLASS_SHADOW_MAX_RADIUS } from './actors/glassBounds.js';
import { ensureGlassAllocated } from './actors/allocation.js';

const PAD = 20;          // shader padding around the rect (room for the rim and shadow)
const POOL_WARM = 3;     // glasses created up front
const SCAN_DEPTH = 9;

// Surfaces found by style class (menus are found through PopupMenu.open instead).
const SURFACE_CLASSES = [
    'switcher-list',          // Alt+Tab / window switcher
    'osd-window',             // volume / brightness HUD
    'modal-dialog',           // alerts, auth, end session
    'notification-banner',    // banner
    'spotlight-material',     // mak Spotlight
    'workspace-switcher',
    'screenshot-ui-panel',
    'mak-glass-surface',      // opt-in for mak's own popups
];

// Defaults; the design tokens (design.json "shell_glass") override them.
const DEFAULT_MATERIAL = {
    blur: 26,                 // px, dual-Kawase radius
    saturation: 1.8,          // vibrancy
    brightness: 1.0,
    contrast: 1.0,
    displacement: 18,         // edge lensing
    ior: 1.45,
    max_z: 18,
    chroma: 0.0,
    rim: 0.55,                // specular rim along the edge
    rim_width: 1.2,
    shadow_radius: 34,
    shadow_intensity: 0.16,
};

// The renderer reads its uniforms from a GSettings-like object; this one is fixed, so
// no global key can make one surface differ from another.
class FixedSettings {
    constructor(values) {
        this._v = values;
        this.settings_schema = { has_key: k => k in this._v };
    }
    get_double(k) { return Number(this._v[k] ?? 0); }
    get_int(k) { return Math.round(Number(this._v[k] ?? 0)); }
    get_boolean(k) { return !!this._v[k]; }
    get_string(k) { return String(this._v[k] ?? ''); }
    connect() { return 0; }
    disconnect() {}
}

function rendererValues(m) {
    return {
        'glass-max-z': m.max_z,
        'glass-displacement-scale': m.displacement,
        'glass-edge-smoothing': 1.0,
        'glass-profile-shape-n': 2.0,
        'glass-ior': m.ior,
        'glass-chroma-strength': m.chroma,
        'glass-specular-intensity': 0.0,
        'glass-shininess': 42.0,
        'glass-rim-width': m.rim_width,
        'glass-rim-intensity': m.rim,
        'glass-rim-directional-power': 1.6,
        'glass-rim-power': 1.0,
        'glass-rim-light-color-intensity': 0.0,
        'glass-sheen-intensity': 0.0,
        'glass-light-angle-deg': 90.0,
        'shadow-radius': m.shadow_radius,
        'shadow-intensity': m.shadow_intensity,
        'glass-ao-intensity': 0.0,
        'glass-ao-radius': 1.0,
        'glass-corner-smoothing': 0.0,   // circular arcs, exactly like St's border-radius
        'glass-backdrop-highlights': false,
        'glass-blur-downscale': 2,
        'blur-method': 0,
        'glass-debug-diagnostics': false,
    };
}

export class ShellGlass {
    constructor(extensionPath, logger, getTokens) {
        this._path = extensionPath;
        this._logger = logger;
        this._getTokens = getTokens;
        this._material = { ...DEFAULT_MATERIAL };
        this._settings = new FixedSettings(rendererValues(this._material));
        this._pool = [];
        this._active = new Map();     // surface -> state
        this._tracked = new Map();    // surface -> signal ids
        this._layerSignals = [];
        this._injections = new InjectionManager();
        this._frameId = 0;
        this._lastStepUs = 0;
    }

    enable() {
        this.updateMaterial();
        for (let i = 0; i < POOL_WARM; i++)
            this._pool.push(this._makeGlass());

        // Every PopupMenu: panel menus, Quick Settings, calendar, desktop and dock menus.
        const self = this;
        this._injections.overrideMethod(PopupMenu.PopupMenu.prototype, 'open', original => function (...args) {
            try {
                // Control Center "pills only": no panel glass, just the individual tiles.
                if (this.box?.has_style_class_name?.('mak-cc-pills-only')) {
                    if (self._tracked.has(this.box)) self._untrack(this.box);
                } else {
                    self._track(this.box);
                }
            } catch (e) { self._err(e); }
            return original.apply(this, args);
        });

        // Class-matched surfaces in the shell's layers.
        const layers = [Main.layoutManager.uiGroup, Main.layoutManager.modalDialogGroup,
            Main.messageTray?._bannerBin].filter(Boolean);
        for (const layer of layers) {
            const id = layer.connect('child-added', (_l, child) => this._watchSubtree(child));
            this._layerSignals.push([layer, id]);
            for (const child of layer.get_children())
                this._watchSubtree(child);
        }
    }

    disable() {
        this._stopLoop();
        this._injections.clear();
        for (const [layer, id] of this._layerSignals) {
            try { layer.disconnect(id); } catch (e) {}
        }
        this._layerSignals = [];
        for (const surface of [...this._tracked.keys()])
            this._untrack(surface);
        for (const glass of this._pool)
            this._destroyGlass(glass);
        this._pool = [];
    }

    // Reads design.json "shell_glass" (if any) and pushes it into every glass.
    updateMaterial() {
        const t = this._getTokens?.();
        const m = { ...DEFAULT_MATERIAL, ...(t?.shell_glass ?? {}) };
        this._material = m;
        const values = rendererValues(m);
        this._settings._v = values;
        const all = [...this._pool, ...[...this._active.values()].map(s => s.glass)];
        for (const glass of all)
            this._configure(glass);
    }

    // ── glass pool ─────────────────────────────────────────────────────────

    _makeGlass() {
        const glass = new BackdropGlass({
            extensionPath: this._path, settings: this._settings, logger: this._logger, owner: 'shell-glass',
        });
        glass.set_size(1, 1);
        glass.set_pivot_point(0, 0);
        this._configure(glass);
        glass.hide();
        // Parked in the ui group (hidden) so its shaders load and it has a stage.
        Main.layoutManager.uiGroup.add_child(glass);
        return glass;
    }

    _configure(glass) {
        const m = this._material;
        glass.setPadding(PAD);
        glass.setTintColor(0, 0, 0);
        glass.setTintStrength(0);          // the tint is the surface's own CSS background
        glass.setDisplacementScale(m.displacement);
        glass.setChromaStrength(m.chroma);
        glass.setRimIntensity(m.rim);
        glass.setIsDock(false);
        glass.setBrightness(m.brightness);
        glass.setContrast(m.contrast);
        glass.setSaturation(m.saturation);
        glass.setBlurRadius(m.blur);
        glass.setCornerSmoothingEnabled?.(false);
        glass.setShadowMaxRadius(GLASS_SHADOW_MAX_RADIUS);
    }

    _destroyGlass(glass) {
        try { glass.get_parent()?.remove_child(glass); } catch (e) {}
        try { glass.cleanup?.(); } catch (e) {}
        try { glass.destroy(); } catch (e) {}
    }

    _acquire() {
        const glass = this._pool.pop() ?? this._makeGlass();
        // Keep the pool warm for the next popup.
        if (this._pool.length === 0)
            GLib.idle_add(GLib.PRIORITY_LOW, () => {
                if (this._pool.length === 0 && this._tracked !== null)
                    this._pool.push(this._makeGlass());
                return GLib.SOURCE_REMOVE;
            });
        return glass;
    }

    _release(glass) {
        glass.hide();
        glass.opacity = 0;
        const parent = glass.get_parent();
        if (parent !== Main.layoutManager.uiGroup) {
            parent?.remove_child(glass);
            Main.layoutManager.uiGroup.add_child(glass);
        }
        if (this._pool.length < 6)
            this._pool.push(glass);
        else
            this._destroyGlass(glass);
    }

    // ── surface discovery ──────────────────────────────────────────────────

    _watchSubtree(root) {
        // Switchers and dialogs build their content after being added; look again when
        // they map.
        this._scan(root, 0);
        if (root._makGlassMapId)
            return;
        root._makGlassMapId = root.connect('notify::mapped', () => {
            if (root.mapped)
                this._scan(root, 0);
        });
        // Alt+Tab adds its window-thumbnail list to the popup after it is already shown.
        root.connect('child-added', (_r, child) => {
            if (root.mapped)
                this._scan(child, 1);
        });
        const did = root.connect('destroy', () => { root._makGlassMapId = 0; });
        root._makGlassDestroyId = did;
    }

    _scan(actor, depth) {
        if (!actor || depth > SCAN_DEPTH || actor instanceof BackdropGlass)
            return;
        if (actor instanceof St.Widget) {
            for (const cls of SURFACE_CLASSES) {
                if (actor.has_style_class_name(cls)) {
                    this._track(actor);
                    return;
                }
            }
        }
        for (const child of actor.get_children())
            this._scan(child, depth + 1);
    }

    _track(surface) {
        if (!surface || this._tracked.has(surface))
            return;
        const ids = [
            surface.connect('notify::mapped', () => this._onMapped(surface)),
            surface.connect('destroy', () => this._untrack(surface)),
        ];
        this._tracked.set(surface, ids);
        this._onMapped(surface);
    }

    _untrack(surface) {
        const ids = this._tracked.get(surface);
        if (ids) {
            for (const id of ids) {
                try { surface.disconnect(id); } catch (e) {}
            }
        }
        this._tracked.delete(surface);
        this._deactivate(surface);
    }

    _onMapped(surface) {
        if (surface.mapped)
            this._activate(surface);
        // An unmapped surface is released by the frame loop (or right here if the loop
        // is not running), so a closing fade keeps its glass to the end.
        else if (!this._frameId)
            this._deactivate(surface);
    }

    _activate(surface) {
        if (this._active.has(surface))
            return;
        const glass = this._acquire();
        const state = { glass, host: null, last: null };
        this._active.set(surface, state);
        this._place(surface, state);
        this._sync(surface, state);
        this._startLoop();
    }

    _deactivate(surface) {
        const state = this._active.get(surface);
        if (!state)
            return;
        this._active.delete(surface);
        this._release(state.glass);
        if (this._active.size === 0)
            this._stopLoop();
    }

    // The glass goes right below the surface's top-level actor in its layer: it must
    // paint before the surface (it reads the stage) and outside any offscreen-redirected
    // ancestor (the BoxPointer, fading dialogs).
    _place(surface, state) {
        let host = surface;
        const layers = new Set([Main.layoutManager.uiGroup, Main.layoutManager.modalDialogGroup, global.stage]);
        while (host.get_parent() && !layers.has(host.get_parent()))
            host = host.get_parent();
        const layer = host.get_parent();
        if (!layer)
            return false;
        const glass = state.glass;
        if (glass.get_parent() !== layer) {
            glass.get_parent()?.remove_child(glass);
            layer.insert_child_below(glass, host);
        } else if (host.get_previous_sibling() !== glass) {
            layer.set_child_below_sibling(glass, host);
        }
        state.host = host;
        return true;
    }

    // ── per-frame sync ─────────────────────────────────────────────────────

    _startLoop() {
        if (this._frameId)
            return;
        this._frameId = global.stage.connect('before-update', () => {
            const now = GLib.get_monotonic_time();
            if (now - this._lastStepUs < 4000)
                return;
            this._lastStepUs = now;
            for (const [surface, state] of [...this._active]) {
                try {
                    if (!surface.mapped) {
                        this._deactivate(surface);
                        continue;
                    }
                    this._place(surface, state);
                    ensureGlassAllocated(state.glass);
                    this._sync(surface, state);
                } catch (e) {
                    this._err(e);
                    this._deactivate(surface);
                }
            }
        });
    }

    _stopLoop() {
        if (this._frameId) {
            global.stage.disconnect(this._frameId);
            this._frameId = 0;
        }
    }

    _sync(surface, state) {
        const glass = state.glass;
        const opacity = surface.get_paint_opacity();
        const ext = surface.get_transformed_extents();
        const w = ext?.get_width?.() ?? 0, h = ext?.get_height?.() ?? 0;
        if (!(w >= 2) || !(h >= 2) || opacity === 0) {
            if (glass.visible)
                glass.hide();
            return;
        }
        const x = ext.get_x(), y = ext.get_y();
        const [aw] = surface.get_size();
        const scale = aw > 0 ? w / aw : 1;

        // Shape: the surface's own CSS radius (clamped like St does for pills).
        let radius = 0;
        try {
            radius = surface.get_theme_node().get_border_radius(St.Corner.TOPLEFT);
        } catch (e) {}
        radius = Math.min(radius * scale, Math.min(w, h) / 2);

        const cx = x + w / 2, cy = y + h / 2;
        const mon = Main.layoutManager.monitors.find(m =>
            cx >= m.x && cx < m.x + m.width && cy >= m.y && cy < m.y + m.height) ?? Main.layoutManager.primaryMonitor;

        const key = `${x}|${y}|${w}|${h}|${radius}|${mon.x}|${mon.y}`;
        if (state.last !== key) {
            const lx = x - mon.x - PAD, ly = y - mon.y - PAD;
            placeScreenGlass(glass, mon.x, mon.y, mon.width, mon.height, { x: lx, y: ly, w: w + PAD * 2, h: h + PAD * 2 });
            glass.setResolution(mon.width, mon.height);
            glass.setGlassGeometry(lx, ly, w + PAD * 2, h + PAD * 2);
            glass.setCornerRadius(radius);
            glass.setAnimationScale(Math.max(0.01, Math.min(1, scale)));
            state.last = key;
        }
        glass.opacity = opacity;
        if (!glass.visible)
            glass.show();
        glass.syncSources();
    }

    _err(e) {
        this._logger?.error?.(`[Mak ShellGlass] ${e}\n${e?.stack ?? ''}`);
    }
}
