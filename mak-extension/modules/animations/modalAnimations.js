// SPDX-License-Identifier: GPL-3.0-or-later
// Mak macOS Modal Dialog Animations Engine
// Applies smooth Apple-style center-zoom spring animations to all modal dialogs,
// Polkit authentication prompts, EndSessionDialogs, and RunDialogs.

import Clutter from 'gi://Clutter';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

const MODAL_OPEN_DURATION = 250;
const MODAL_CLOSE_DURATION = 180;

export class ModalAnimations {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._origFadeOpen = null;
        this._origClose = null;
        this._enabled = false;
    }

    enable() {
        if (this._enabled) return;
        this._enabled = true;

        this._origFadeOpen = ModalDialog.ModalDialog.prototype._fadeOpen;
        this._origClose = ModalDialog.ModalDialog.prototype.close;

        const self = this;

        ModalDialog.ModalDialog.prototype._fadeOpen = function () {
            if (!self._enabled || !self._shouldAnimate()) {
                return self._origFadeOpen.apply(this, arguments);
            }

            this._monitorConstraint.index = global.display.get_current_monitor();
            this._setState(ModalDialog.State.OPENING);

            if (this._lightbox)
                this._lightbox.lightOn();

            if (!this._shouldFadeIn) {
                this.opacity = 255;
                if (this.dialogLayout) {
                    this.dialogLayout.opacity = 255;
                    this.dialogLayout.scale_x = 1.0;
                    this.dialogLayout.scale_y = 1.0;
                }
                this.show();
                this._setState(ModalDialog.State.OPENED);
                this.emit('opened');
                return;
            }

            if (this.dialogLayout) {
                this.dialogLayout.set_pivot_point(0.5, 0.5);
                this.dialogLayout.scale_x = 0.90;
                this.dialogLayout.scale_y = 0.90;
                this.dialogLayout.opacity = 0;
            }

            this.opacity = 0;
            this.show();

            this.ease({
                opacity: 255,
                duration: MODAL_OPEN_DURATION,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            });

            if (this.dialogLayout) {
                this.dialogLayout.ease({
                    opacity: 255,
                    scale_x: 1.0,
                    scale_y: 1.0,
                    duration: MODAL_OPEN_DURATION,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onComplete: () => {
                        this._setState(ModalDialog.State.OPENED);
                        this.emit('opened');
                    },
                });
            } else {
                this._setState(ModalDialog.State.OPENED);
                this.emit('opened');
            }
        };

        ModalDialog.ModalDialog.prototype.close = function () {
            if (this.state === ModalDialog.State.CLOSED || this.state === ModalDialog.State.CLOSING)
                return;

            if (!self._enabled || !self._shouldAnimate()) {
                return self._origClose.apply(this, arguments);
            }

            this._setState(ModalDialog.State.CLOSING);
            this.popModal();
            this._savedKeyFocus = null;

            if (this._shouldFadeOut) {
                this.ease({
                    opacity: 0,
                    duration: MODAL_CLOSE_DURATION,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                });

                if (this.dialogLayout) {
                    this.dialogLayout.set_pivot_point(0.5, 0.5);
                    this.dialogLayout.ease({
                        opacity: 0,
                        scale_x: 0.94,
                        scale_y: 0.94,
                        duration: MODAL_CLOSE_DURATION,
                        mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                        onComplete: () => this._closeComplete(),
                    });
                } else {
                    this._closeComplete();
                }
            } else {
                this._closeComplete();
            }
        };

        console.log('[Mak Animations] macOS Modal Dialog Animations active.');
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

        if (this._origFadeOpen) {
            ModalDialog.ModalDialog.prototype._fadeOpen = this._origFadeOpen;
            this._origFadeOpen = null;
        }
        if (this._origClose) {
            ModalDialog.ModalDialog.prototype.close = this._origClose;
            this._origClose = null;
        }

        console.log('[Mak Animations] Modal Animations disabled.');
    }
}
