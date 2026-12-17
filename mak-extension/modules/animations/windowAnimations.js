// SPDX-License-Identifier: GPL-3.0-or-later
// Mak macOS Window Animations Engine
// Delivers authentic macOS window launch center-zoom, gentle dismiss fade-shrink,
// and silky-smooth cubic-bezier window maximize and restore easing.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SHOW_WINDOW_TIME = 220;
const DIALOG_SHOW_TIME = 200;
const DESTROY_WINDOW_TIME = 160;
const DIALOG_DESTROY_TIME = 150;
const SIZE_CHANGE_TIME = 220;

export class WindowAnimations {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._enabled = false;
        this._origMapWindow = null;
        this._origDestroyWindow = null;
        this._origSizeChangedWindow = null;
    }

    enable() {
        if (this._enabled) return;
        this._enabled = true;

        this._origMapWindow = Main.wm._mapWindow;
        this._origDestroyWindow = Main.wm._destroyWindow;
        this._origSizeChangedWindow = Main.wm._sizeChangedWindow;

        const self = this;

        // ── 1. macOS Window Open / Launch Center Zoom ────────────────────────
        Main.wm._mapWindow = async function (shellwm, actor) {
            if (!self._enabled || !self._shouldUseMacAnimations()) {
                return self._origMapWindow.apply(this, arguments);
            }

            actor._removeMapTimeout?.();

            if (actor.meta_window?.is_override_redirect?.()) {
                shellwm.completed_map(actor);
                return;
            }

            actor._windowType = actor.meta_window?.get_window_type?.() ?? Meta.WindowType.NORMAL;
            actor.meta_window?.connectObject?.('notify::window-type', () => {
                const type = actor.meta_window.get_window_type();
                if (type === actor._windowType)
                    return;
                if (type === Meta.WindowType.MODAL_DIALOG ||
                    actor._windowType === Meta.WindowType.MODAL_DIALOG) {
                    const parent = actor.get_meta_window().get_transient_for();
                    if (parent)
                        this._checkDimming(parent);
                }

                actor._windowType = type;
            }, actor);

            actor.meta_window?.connect?.('unmanaged', window => {
                const parent = window.get_transient_for();
                if (parent)
                    this._checkDimming(parent);
            });

            if (actor.meta_window?.is_attached_dialog?.())
                this._checkDimming(actor.get_meta_window().get_transient_for());

            const types = [
                Meta.WindowType.NORMAL,
                Meta.WindowType.DIALOG,
                Meta.WindowType.MODAL_DIALOG,
            ];
            if (!this._shouldAnimateActor(actor, types)) {
                shellwm.completed_map(actor);
                return;
            }

            switch (this._getAnimationWindowType(actor)) {
            case Meta.WindowType.NORMAL:
                // Authentic macOS Center Zoom:
                // Smoothly zooms forward from center pivot (0.5, 0.5) from scale 0.92 to 1.0
                actor.set_pivot_point(0.5, 0.5);
                actor.scale_x = 0.92;
                actor.scale_y = 0.92;
                actor.opacity = 0;
                actor.show();
                this._mapping.add(actor);

                await this._waitForOverviewToHide();
                actor.ease({
                    opacity: 255,
                    scale_x: 1.0,
                    scale_y: 1.0,
                    duration: SHOW_WINDOW_TIME,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => this._mapWindowDone(shellwm, actor),
                });
                break;

            case Meta.WindowType.MODAL_DIALOG:
            case Meta.WindowType.DIALOG:
                // macOS Sheet / Dialog Zoom
                actor.set_pivot_point(0.5, 0.5);
                actor.scale_x = 0.90;
                actor.scale_y = 0.90;
                actor.opacity = 0;
                actor.show();
                this._mapping.add(actor);

                await this._waitForOverviewToHide();
                actor.ease({
                    opacity: 255,
                    scale_x: 1.0,
                    scale_y: 1.0,
                    duration: DIALOG_SHOW_TIME,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => this._mapWindowDone(shellwm, actor),
                });
                break;

            default:
                shellwm.completed_map(actor);
            }
        };

        // ── 2. macOS Window Close / Destroy Gentle Fade-Shrink ─────────────────
        Main.wm._destroyWindow = function (shellwm, actor) {
            if (!self._enabled || !self._shouldUseMacAnimations()) {
                return self._origDestroyWindow.apply(this, arguments);
            }

            const window = actor.meta_window;
            window?.disconnectObject(actor);

            if (window?.is_attached_dialog?.())
                this._checkDimming(window.get_transient_for());

            const types = [
                Meta.WindowType.NORMAL,
                Meta.WindowType.DIALOG,
                Meta.WindowType.MODAL_DIALOG,
            ];
            if (!this._shouldAnimateActor(actor, types)) {
                shellwm.completed_destroy(actor);
                return;
            }

            switch (this._getAnimationWindowType(actor)) {
            case Meta.WindowType.NORMAL:
                // Authentic macOS Window Close:
                // Window gently fades out while settling backward (scale 1.0 -> 0.95)
                actor.set_pivot_point(0.5, 0.5);
                this._destroying.add(actor);

                actor.ease({
                    opacity: 0,
                    scale_x: 0.95,
                    scale_y: 0.95,
                    duration: DESTROY_WINDOW_TIME,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => this._destroyWindowDone(shellwm, actor),
                });
                break;

            case Meta.WindowType.MODAL_DIALOG:
            case Meta.WindowType.DIALOG:
                actor.set_pivot_point(0.5, 0.5);
                this._destroying.add(actor);

                if (window?.is_attached_dialog?.()) {
                    const parent = window.get_transient_for();
                    parent?.connectObject('unmanaged', () => {
                        actor.remove_all_transitions();
                        this._destroyWindowDone(shellwm, actor);
                    }, actor);
                }

                actor.ease({
                    opacity: 0,
                    scale_x: 0.93,
                    scale_y: 0.93,
                    duration: DIALOG_DESTROY_TIME,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => this._destroyWindowDone(shellwm, actor),
                });
                break;

            default:
                shellwm.completed_destroy(actor);
            }
        };

        // ── 3. macOS Window Maximize & Restore Cubic Easing ───────────────────
        Main.wm._sizeChangedWindow = function (shellwm, actor) {
            if (!self._enabled || !self._shouldUseMacAnimations()) {
                return self._origSizeChangedWindow.apply(this, arguments);
            }

            if (!actor.__animationInfo) return;
            if (this._resizing.has(actor)) return;

            const actorClone = actor.__animationInfo.clone;
            const targetRect = actor.meta_window.get_frame_rect();
            const sourceRect = actor.__animationInfo.oldRect;

            const scaleX = targetRect.width / sourceRect.width;
            const scaleY = targetRect.height / sourceRect.height;

            this._resizePending.delete(actor);
            this._resizing.add(actor);

            Main.uiGroup.add_child(actorClone);

            // Scale and fade out the clone with smooth Apple cubic curve
            actorClone.ease({
                x: targetRect.x,
                y: targetRect.y,
                scale_x: scaleX,
                scale_y: scaleY,
                opacity: 0,
                duration: SIZE_CHANGE_TIME,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            });

            actor.translation_x = -targetRect.x + sourceRect.x;
            actor.translation_y = -targetRect.y + sourceRect.y;
            actor.scale_x = 1 / scaleX;
            actor.scale_y = 1 / scaleY;

            actor.ease({
                scale_x: 1,
                scale_y: 1,
                translation_x: 0,
                translation_y: 0,
                duration: SIZE_CHANGE_TIME,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onStopped: () => this._sizeChangeWindowDone(shellwm, actor),
            });

            if (!actor.__animationInfo) return;
            actor.thaw();
            actor.__animationInfo.frozen = false;
        };

        console.log('[Mak Animations] macOS Window Animations active.');
    }

    _shouldUseMacAnimations() {
        try {
            return this._settings?.get_boolean?.('animations-enabled') ?? true;
        } catch (e) {
            return true;
        }
    }

    disable() {
        if (!this._enabled) return;
        this._enabled = false;

        if (this._origMapWindow) {
            Main.wm._mapWindow = this._origMapWindow;
            this._origMapWindow = null;
        }
        if (this._origDestroyWindow) {
            Main.wm._destroyWindow = this._origDestroyWindow;
            this._origDestroyWindow = null;
        }
        if (this._origSizeChangedWindow) {
            Main.wm._sizeChangedWindow = this._origSizeChangedWindow;
            this._origSizeChangedWindow = null;
        }

        console.log('[Mak Animations] Window Animations disabled.');
    }
}
