// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Unified macOS Animations Suite
// Coordinates Window launch zoom, close fade, cubic window resize,
// popup menu micro-zoom, modal sheet center-spring easing, and Magic Lamp genie minimize.

import { WindowAnimations } from './windowAnimations.js';
import { MenuAnimations } from './menuAnimations.js';
import { ModalAnimations } from './modalAnimations.js';
import { MagicLampModule } from './magicLampModule.js';

export class AnimationsModule {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._windowAnim = new WindowAnimations(extension);
        this._menuAnim = new MenuAnimations(extension);
        this._modalAnim = new ModalAnimations(extension);
        this._magicLamp = new MagicLampModule(extension);
        this._enabled = false;
        this._settingsId = 0;
    }

    enable() {
        if (this._enabled) return;
        this._enabled = true;

        const animEnabled = this._settings?.get_boolean?.('animations-enabled') ?? true;
        const genieEnabled = this._settings?.get_boolean?.('magic-lamp-enabled') ?? true;

        if (animEnabled) {
            this._windowAnim.enable();
            this._menuAnim.enable();
            this._modalAnim.enable();
        }

        if (genieEnabled) {
            this._magicLamp.enable();
        }

        if (this._settings) {
            this._settingsId = this._settings.connect('changed', (_s, key) => {
                if (key === 'animations-enabled') {
                    const on = this._settings.get_boolean('animations-enabled');
                    if (on) {
                        this._windowAnim.enable();
                        this._menuAnim.enable();
                        this._modalAnim.enable();
                    } else {
                        this._windowAnim.disable();
                        this._menuAnim.disable();
                        this._modalAnim.disable();
                    }
                } else if (key === 'magic-lamp-enabled') {
                    const on = this._settings.get_boolean('magic-lamp-enabled');
                    if (on) {
                        this._magicLamp.enable();
                    } else {
                        this._magicLamp.disable();
                    }
                }
            });
        }

        console.log('[Mak Animations] Master macOS Animation Suite enabled.');
    }

    disable() {
        if (!this._enabled) return;
        this._enabled = false;

        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
        }

        this._windowAnim.disable();
        this._menuAnim.disable();
        this._modalAnim.disable();
        this._magicLamp.disable();

        console.log('[Mak Animations] Master macOS Animation Suite disabled.');
    }
}
