// SPDX-License-Identifier: GPL-3.0-or-later
// Mak macOS Menu Animations Engine
// Applies smooth macOS micro-zoom and cubic ease-out fade to all shell menus,
// panel popups, desktop context menus, and submenus.

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';

const MENU_OPEN_DURATION = 170;
const MENU_CLOSE_DURATION = 130;

export class MenuAnimations {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._origOpen = null;
        this._origClose = null;
        this._enabled = false;
    }

    enable() {
        if (this._enabled) return;
        this._enabled = true;

        this._origOpen = BoxPointer.BoxPointer.prototype.open;
        this._origClose = BoxPointer.BoxPointer.prototype.close;

        const self = this;

        BoxPointer.BoxPointer.prototype.open = function (animate, onComplete) {
            if (!self._enabled || !self._shouldAnimate()) {
                return self._origOpen.apply(this, arguments);
            }

            const hasAnim = animate !== BoxPointer.PopupAnimation.NONE;
            if (!hasAnim) {
                this.opacity = 255;
                this.scale_x = 1.0;
                this.scale_y = 1.0;
                this.show();
                if (onComplete) onComplete();
                return;
            }

            this.remove_all_transitions();
            this.opacity = 0;
            this.scale_x = 0.95;
            this.scale_y = 0.95;

            // Anchor pivot according to menu origin
            switch (this._arrowSide) {
            case St.Side.TOP:
                this.set_pivot_point(0.5, 0.0);
                break;
            case St.Side.BOTTOM:
                this.set_pivot_point(0.5, 1.0);
                break;
            case St.Side.LEFT:
                this.set_pivot_point(0.0, 0.5);
                break;
            case St.Side.RIGHT:
                this.set_pivot_point(1.0, 0.5);
                break;
            default:
                this.set_pivot_point(0.5, 0.5);
            }

            this.show();
            this.ease({
                opacity: 255,
                scale_x: 1.0,
                scale_y: 1.0,
                duration: MENU_OPEN_DURATION,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onComplete: () => {
                    this._muteInput = false;
                    if (onComplete) onComplete();
                },
            });
        };

        BoxPointer.BoxPointer.prototype.close = function (animate, onComplete) {
            if (!this.visible) return;

            if (!self._enabled || !self._shouldAnimate()) {
                return self._origClose.apply(this, arguments);
            }

            const hasAnim = animate !== BoxPointer.PopupAnimation.NONE;
            if (!hasAnim) {
                this.hide();
                this.opacity = 0;
                this.scale_x = 1.0;
                this.scale_y = 1.0;
                if (onComplete) onComplete();
                return;
            }

            this._muteInput = true;
            this._muteKeys = true;
            this.remove_all_transitions();

            this.ease({
                opacity: 0,
                scale_x: 0.97,
                scale_y: 0.97,
                duration: MENU_CLOSE_DURATION,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onComplete: () => {
                    this.hide();
                    this.opacity = 0;
                    this.scale_x = 1.0;
                    this.scale_y = 1.0;
                    if (onComplete) onComplete();
                },
            });
        };

        console.log('[Mak Animations] macOS Menu Animations active.');
    }

    _shouldAnimate() {
        try {
            return this._settings?.get_boolean?.('animations-enabled') ?? true;
        } catch (e) {
            return true;
        }
    }

    disable() {
        if (!this._enabled) return;
        this._enabled = false;

        if (this._origOpen) {
            BoxPointer.BoxPointer.prototype.open = this._origOpen;
            this._origOpen = null;
        }
        if (this._origClose) {
            BoxPointer.BoxPointer.prototype.close = this._origClose;
            this._origClose = null;
        }

        console.log('[Mak Animations] Menu Animations disabled.');
    }
}
