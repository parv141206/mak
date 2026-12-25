// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Global Menu Module: Native macOS Application Menus integrated into Mak Suite

import { MenuManager } from './menuManager.js';
import { setDebug } from './utils.js';

export class GlobalMenuModule {
    constructor(extension) {
        this._extension = extension;
        this._settings = extension.getSettings('org.gnome.shell.extensions.mak');
        this._menuManager = null;
        this._focusNotifyId = 0;
        this._settingsChangedId = 0;
    }

    enable() {
        if (this._menuManager) return;
        try {
            setDebug(false);
            this._menuManager = new MenuManager('MakGlobalMenu', this._settings);

            // Listen to focus window changes
            this._focusNotifyId = global.display.connect('notify::focus-window', () => {
                this._syncMenus();
            });

            // Listen to settings changes
            this._settingsChangedId = this._settings.connect('changed', (settings, key) => {
                if (key.startsWith('global-menu') || key === 'topbar-global-menu') {
                    this._syncMenus();
                }
            });

            this._syncMenus();
            console.log('[Mak GlobalMenu] Integrated macOS Global Menu enabled.');
        } catch (err) {
            console.warn('[Mak GlobalMenu] Failed to enable Global Menu:', err);
        }
    }

    disable() {
        if (this._focusNotifyId) {
            try { global.display.disconnect(this._focusNotifyId); } catch (e) {}
            this._focusNotifyId = 0;
        }

        if (this._settingsChangedId) {
            try { this._settings.disconnect(this._settingsChangedId); } catch (e) {}
            this._settingsChangedId = 0;
        }

        if (this._menuManager) {
            try { this._menuManager.destroy(); } catch (e) {}
            this._menuManager = null;
        }

        console.log('[Mak GlobalMenu] Global Menu disabled.');
    }

    _syncMenus() {
        if (!this._menuManager) return;
        const enabled = this._settings.get_boolean('topbar-global-menu');
        if (!enabled) {
            this._menuManager.clear();
            return;
        }

        const win = global.display.focus_window;
        this._menuManager.updateMenuForWindow(win);
    }
}
