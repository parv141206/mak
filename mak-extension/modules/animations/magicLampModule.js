// SPDX-License-Identifier: GPL-3.0-or-later
// Mak macOS Magic Lamp (Genie Effect) Window Minimization Engine
// Authentic mesh deformation animation that pours windows into the dock icon

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const MINIMIZE_EFFECT_NAME = 'mak-magic-lamp-minimize';
const UNMINIMIZE_EFFECT_NAME = 'mak-magic-lamp-unminimize';

class AbstractCommonMagicLampEffect extends Clutter.DeformEffect {
    static {
        GObject.registerClass(this);
    }

    _init(params = {}) {
        super._init();

        this._duration = params.duration || 350;
        this.EPSILON = 40;

        this.isMinimizeEffect = false;
        this.newFrameEvent = null;
        this.completedEvent = null;

        this.timerId = null;
        this.msecs = 0;

        this.monitor = { x: 0, y: 0, width: 0, height: 0 };
        this.iconMonitor = { x: 0, y: 0, width: 0, height: 0 };
        this.window = { x: 0, y: 0, width: 0, height: 0, scale: 1 };
        this.icon = params.icon || { x: 0, y: 0, width: 0, height: 0 };

        this.progress = 0;
        this.split = 0.3;
        this.k = 0;
        this.j = 0;
        this.expandWidth = 0;
        this.fullWidth = 0;
        this.expandHeight = 0;
        this.fullHeight = 0;
        this.width = 0;
        this.height = 0;
        this.x = 0;
        this.y = 0;
        this.offsetX = 0;
        this.offsetY = 0;
        this.effectX = 0;
        this.effectY = 0;
        this.iconPosition = null;

        this.toTheBorder = true;
        this.EFFECT = 'default';
        this.X_TILES = 12.0;
        this.Y_TILES = 12.0;

        this.initialized = false;
    }

    destroy_actor(actor) {}

    on_tick_elapsed(timer, msecs) {}

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);

        if (!this.actor || this.initialized) return;
        this.initialized = true;

        const monitorIdx = actor.meta_window?.get_monitor?.() ?? Main.layoutManager.primaryIndex;
        this.monitor = Main.layoutManager.monitors[monitorIdx] || Main.layoutManager.primaryMonitor;

        [this.window.x, this.window.y] = [
            this.actor.get_x() - this.monitor.x,
            this.actor.get_y() - this.monitor.y,
        ];
        [this.window.width, this.window.height] = actor.get_size();

        if (!this.icon || (this.icon.x === 0 && this.icon.y === 0 && this.icon.width === 0 && this.icon.height === 0)) {
            this.icon = {
                x: this.monitor.x + this.monitor.width / 2,
                y: this.monitor.height + this.monitor.y,
                width: 0,
                height: 0,
            };
        }

        Main.layoutManager.monitors.forEach((mon, idx) => {
            let scale = 1;
            if (global.display && global.display.get_monitor_scale) {
                scale = global.display.get_monitor_scale(idx);
            }
            if (
                this.icon.x >= mon.x &&
                this.icon.x <= mon.x + mon.width * scale &&
                this.icon.y >= mon.y &&
                this.icon.y <= mon.y + mon.height * scale
            ) {
                this.iconMonitor = mon;
            }
        });

        if (this.iconMonitor.x === 0 && this.iconMonitor.y === 0 && this.iconMonitor.width === 0 && this.iconMonitor.height === 0) {
            this.iconMonitor = this.monitor;
        }

        [this.icon.x, this.icon.y, this.icon.width, this.icon.height] = [
            this.icon.x - this.monitor.x,
            this.icon.y - this.monitor.y,
            this.icon.width,
            this.icon.height,
        ];

        if (this.icon.y + this.icon.height >= this.monitor.height - this.EPSILON) {
            this.iconPosition = St.Side.BOTTOM;
            if (this.toTheBorder) {
                this.icon.y = this.iconMonitor.y + this.iconMonitor.height - this.monitor.y;
                this.icon.height = 0;
            }
        } else if (this.icon.x <= this.EPSILON) {
            this.iconPosition = St.Side.LEFT;
            if (this.toTheBorder) {
                this.icon.x = this.iconMonitor.x - this.monitor.x;
                this.icon.width = 0;
            }
        } else if (this.icon.x + this.icon.width >= this.monitor.width - this.EPSILON) {
            this.iconPosition = St.Side.RIGHT;
            if (this.toTheBorder) {
                this.icon.x = this.iconMonitor.x + this.iconMonitor.width - this.monitor.x;
                this.icon.width = 0;
            }
        } else {
            this.iconPosition = St.Side.TOP;
            if (this.toTheBorder) {
                this.icon.y = this.iconMonitor.y - this.monitor.y;
                this.icon.height = 0;
            }
        }

        this.set_n_tiles(this.X_TILES, this.Y_TILES);

        const winArea = Math.max(1, this.window.width * this.window.height);
        const monArea = Math.max(1, this.monitor.width * this.monitor.height);
        const duration = Math.round(this._duration + monArea / (winArea * 3));

        this.timerId = new Clutter.Timeline({ actor: this.actor, duration: Math.min(550, duration) });
        this.newFrameEvent = this.timerId.connect('new-frame', this.on_tick_elapsed.bind(this));
        this.completedEvent = this.timerId.connect('completed', this.destroy.bind(this));
        this.timerId.start();
    }

    destroy() {
        if (this.timerId) {
            if (this.newFrameEvent) {
                this.timerId.disconnect(this.newFrameEvent);
                this.newFrameEvent = null;
            }
            if (this.completedEvent) {
                this.timerId.disconnect(this.completedEvent);
                this.completedEvent = null;
            }
            this.timerId = null;
        }

        const actor = this.get_actor();
        if (actor) {
            actor.remove_effect(this);
            this.destroy_actor(actor);
        }
    }

    vfunc_deform_vertex(w, h, v) {
        if (!this.initialized) return;

        const propX = w / this.window.width;
        const propY = h / this.window.height;

        if (this.iconPosition === St.Side.LEFT) {
            this.width = this.window.width - this.icon.width + this.window.x * this.k;
            this.x = (this.width - this.j * this.width) * v.tx;
            this.y =
                v.ty * this.window.height * (this.x + (this.width - this.x) * (1 - this.k)) / this.width +
                v.ty * this.icon.height * (this.width - this.x) / this.width;

            this.offsetX = this.icon.width - this.window.x * this.k;
            this.offsetY = (this.icon.y - this.window.y) * ((this.width - this.x) / this.width) * this.k;
            this.effectY =
                Math.sin((0.5 - (this.width - this.x) / this.width) * 2 * Math.PI) *
                (this.window.y + this.window.height * v.ty - (this.icon.y + this.icon.height * v.ty)) /
                7 * this.k;
        } else if (this.iconPosition === St.Side.TOP) {
            this.height = this.window.height - this.icon.height + this.window.y * this.k;
            this.y = (this.height - this.j * this.height) * v.ty;
            this.x =
                v.tx * this.window.width * (this.y + (this.height - this.y) * (1 - this.k)) / this.height +
                v.tx * this.icon.width * (this.height - this.y) / this.height;

            this.offsetX = (this.icon.x - this.window.x) * ((this.height - this.y) / this.height) * this.k;
            this.offsetY = this.icon.height - this.window.y * this.k;
            this.effectX =
                Math.sin((0.5 - (this.height - this.y) / this.height) * 2 * Math.PI) *
                (this.window.x + this.window.width * v.tx - (this.icon.x + this.icon.width * v.tx)) /
                7 * this.k;
        } else if (this.iconPosition === St.Side.RIGHT) {
            this.expandWidth = this.iconMonitor.width - this.icon.width - this.window.x - this.window.width;
            this.fullWidth = this.iconMonitor.width - this.icon.width - this.window.x - this.expandWidth * (1 - this.k);
            this.width = this.fullWidth - this.j * this.fullWidth;

            this.x = v.tx * this.width;
            this.y =
                v.ty * this.icon.height +
                v.ty * (this.window.height - this.icon.height) * (1 - this.j) * (1 - v.tx) +
                v.ty * (this.window.height - this.icon.height) * (1 - this.k) * v.tx;

            this.offsetY =
                (this.icon.y - this.window.y) * (this.x / this.fullWidth) * this.k +
                (this.icon.y - this.window.y) * this.j;
            this.offsetX =
                this.iconMonitor.width - this.icon.width - this.window.x - this.width - this.expandWidth * (1 - this.k);
            this.effectY =
                Math.sin(((this.width - this.x) / this.fullWidth) * 2 * Math.PI + Math.PI) *
                (this.window.y + this.window.height * v.ty - (this.icon.y + this.icon.height * v.ty)) /
                7 * this.k;
        } else {
            // St.Side.BOTTOM (Default dock position)
            this.expandHeight = this.iconMonitor.height - this.icon.height - this.window.y - this.window.height;
            this.fullHeight =
                this.iconMonitor.height - this.icon.height - this.window.y - this.expandHeight * (1 - this.k);
            this.height = this.fullHeight - this.j * this.fullHeight;

            this.y = v.ty * this.height;
            this.x =
                v.tx * this.icon.width +
                v.tx * (this.window.width - this.icon.width) * (1 - this.j) * (1 - v.ty) +
                v.tx * (this.window.width - this.icon.width) * (1 - this.k) * v.ty;

            this.offsetX =
                (this.icon.x - this.window.x) * (this.y / this.fullHeight) * this.k +
                (this.icon.x - this.window.x) * this.j;
            this.offsetY =
                this.iconMonitor.height - this.icon.height - this.window.y - this.height - this.expandHeight * (1 - this.k);
            this.effectX =
                Math.sin(((this.height - this.y) / this.fullHeight) * 2 * Math.PI + Math.PI) *
                (this.window.x + this.window.width * v.tx - (this.icon.x + this.icon.width * v.tx)) /
                7 * this.k;
        }

        v.x = (this.x + this.offsetX + this.effectX) * propX;
        v.y = (this.y + this.offsetY + this.effectY) * propY;
    }
}

class MagicLampMinimizeEffect extends AbstractCommonMagicLampEffect {
    static {
        GObject.registerClass(this);
    }

    _init(params = {}) {
        super._init(params);
        this.k = 0;
        this.j = 0;
        this.isMinimizeEffect = true;
    }

    destroy_actor(actor) {
        if (Main.wm?._shellwm?.original_completed_minimize) {
            Main.wm._shellwm.original_completed_minimize(actor);
        }
    }

    on_tick_elapsed(timer) {
        if (Main.overview?.visible) {
            this.destroy();
            return;
        }

        this.progress = timer.get_progress();
        this.k = this.progress <= this.split ? this.progress * (1 / this.split) : 1;
        this.j = this.progress > this.split ? (this.progress - this.split) * (1 / (1 - this.split)) : 0;

        if (this.actor?.get_parent()) {
            this.actor.get_parent().queue_redraw();
        }
        this.invalidate();
    }

    vfunc_modify_paint_volume(pv) {
        return false;
    }
}

class MagicLampUnminimizeEffect extends AbstractCommonMagicLampEffect {
    static {
        GObject.registerClass(this);
    }

    _init(params = {}) {
        super._init(params);
        this.k = 1;
        this.j = 1;
        this.isMinimizeEffect = false;
    }

    destroy_actor(actor) {
        if (Main.wm?._shellwm?.original_completed_unminimize) {
            Main.wm._shellwm.original_completed_unminimize(actor);
        }
    }

    on_tick_elapsed(timer) {
        if (Main.overview?.visible) {
            this.destroy();
            return;
        }

        this.progress = timer.get_progress();
        this.k = 1 - (this.progress > 1 - this.split ? (this.progress - (1 - this.split)) * (1 / this.split) : 0);
        this.j = 1 - (this.progress <= 1 - this.split ? this.progress * (1 / (1 - this.split)) : 1);

        if (this.actor?.get_parent()) {
            this.actor.get_parent().queue_redraw();
        }
        this.invalidate();
    }

    vfunc_modify_paint_volume(pv) {
        return false;
    }
}

export class MagicLampModule {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._minimizeId = 0;
        this._unminimizeId = 0;
        this._enabled = false;
    }

    enable() {
        if (this._enabled) return;
        this._enabled = true;

        const duration = this._settings?.get_double?.('magic-lamp-duration') ?? 350;

        // Bypass standard GNOME window manager linear minimize
        if (Main.wm._shouldAnimateActor) {
            Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor = Main.wm._shouldAnimateActor;
            Main.wm._shouldAnimateActor = function (actor, types) {
                const stack = new Error().stack;
                if (stack && (stack.includes('_minimizeWindow') || stack.includes('_unminimizeWindow'))) {
                    return false;
                }
                return Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor.apply(this, arguments);
            };
        }

        Main.wm._shellwm.original_completed_minimize = Main.wm._shellwm.completed_minimize;
        Main.wm._shellwm.completed_minimize = function (actor) {};

        Main.wm._shellwm.original_completed_unminimize = Main.wm._shellwm.completed_unminimize;
        Main.wm._shellwm.completed_unminimize = function (actor) {};

        this._minimizeId = global.window_manager.connect('minimize', (e, actor) => {
            if (Main.overview?.visible) {
                Main.wm._shellwm.original_completed_minimize(actor);
                return;
            }

            const icon = this._getIconGeometry(actor);
            this._destroyActorEffect(actor);
            actor.add_effect_with_name(
                MINIMIZE_EFFECT_NAME,
                new MagicLampMinimizeEffect({ duration, icon })
            );
        });

        this._unminimizeId = global.window_manager.connect('unminimize', (e, actor) => {
            actor.show();
            if (Main.overview?.visible) {
                Main.wm._shellwm.original_completed_unminimize(actor);
                return;
            }

            const icon = this._getIconGeometry(actor);
            this._destroyActorEffect(actor);
            actor.add_effect_with_name(
                UNMINIMIZE_EFFECT_NAME,
                new MagicLampUnminimizeEffect({ duration, icon })
            );
        });

        console.log('[Mak MagicLamp] macOS Genie deformation engine enabled.');
    }

    disable() {
        if (!this._enabled) return;
        this._enabled = false;

        if (this._minimizeId) {
            global.window_manager.disconnect(this._minimizeId);
            this._minimizeId = 0;
        }
        if (this._unminimizeId) {
            global.window_manager.disconnect(this._unminimizeId);
            this._unminimizeId = 0;
        }

        global.get_window_actors?.().forEach(actor => {
            this._destroyActorEffect(actor);
        });

        if (Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor) {
            Main.wm._shouldAnimateActor = Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor;
            Main.wm.original_minimizeMaximizeWindow_shouldAnimateActor = null;
        }
        if (Main.wm._shellwm.original_completed_minimize) {
            Main.wm._shellwm.completed_minimize = Main.wm._shellwm.original_completed_minimize;
            Main.wm._shellwm.original_completed_minimize = null;
        }
        if (Main.wm._shellwm.original_completed_unminimize) {
            Main.wm._shellwm.completed_unminimize = Main.wm._shellwm.original_completed_unminimize;
            Main.wm._shellwm.original_completed_unminimize = null;
        }

        console.log('[Mak MagicLamp] Disabled cleanly.');
    }

    _getIconGeometry(actor) {
        try {
            const [success, icon] = actor.meta_window?.get_icon_geometry?.() ?? [false, null];
            if (success && icon && (icon.width > 0 || icon.height > 0)) return icon;

            const monitorIdx = actor.meta_window?.get_monitor?.() ?? Main.layoutManager.primaryIndex;
            const monitor = Main.layoutManager.monitors[monitorIdx] || Main.layoutManager.primaryMonitor;

            const win = actor.meta_window || actor.get_meta_window?.();
            const tracker = Shell.WindowTracker?.get_default?.();
            const app = (win && tracker) ? tracker.get_window_app(win) : null;
            const pid = win ? win.get_pid() : null;

            // 1. Search Mak Dock items
            const docks = this._extension?._dock?._manager?._docks || [];
            for (const dock of docks) {
                const dashBox = dock?._dash?._box || dock?._box;
                if (dashBox) {
                    for (const child of dashBox.get_children()) {
                        const childApp = child.child?._delegate?.app || child._delegate?.app;
                        if (app && childApp === app) {
                            const [tx, ty] = child.get_transformed_position();
                            const [tw, th] = child.get_transformed_size();
                            return { x: tx, y: ty, width: tw, height: th };
                        }
                    }
                }
            }

            // 2. Search Dash-to-Dock / Ubuntu Dock if installed
            const extDock = Main.panel.statusArea['dash-to-dock'] || Main.panel.statusArea['ubuntu-dock'];
            if (extDock?._box) {
                for (const child of extDock._box.get_children()) {
                    const childApp = child.child?._delegate?.app || child._delegate?.app;
                    if (app && childApp === app) {
                        const [tx, ty] = child.get_transformed_position();
                        const [tw, th] = child.get_transformed_size();
                        return { x: tx, y: ty, width: tw, height: th };
                    }
                }
            }

            // Default to center-bottom of monitor (standard dock position)
            return {
                x: monitor.x + Math.round(monitor.width / 2),
                y: monitor.y + monitor.height - 10,
                width: 0,
                height: 0,
            };
        } catch (e) {
            return { x: 0, y: 0, width: 0, height: 0 };
        }
    }

    _destroyActorEffect(actor) {
        if (!actor) return;
        try {
            const minEff = actor.get_effect(MINIMIZE_EFFECT_NAME);
            if (minEff) minEff.destroy();
            const unminEff = actor.get_effect(UNMINIMIZE_EFFECT_NAME);
            if (unminEff) unminEff.destroy();
        } catch (e) {}
    }
}
