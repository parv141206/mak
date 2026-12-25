// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Spotlight Search Module Adapter

import Gio from 'gi://Gio';
import SearchBar from './extension.js';
import { ClipboardPanel } from './clipboardPanel.js';

export class SpotlightModule {
    constructor(extension) {
        this._extension = extension;
        this._searchBar = null;
    }

    enable() {
        if (this._searchBar) return;
        try {
            const dir = this._extension.dir ?? Gio.File.new_for_path(this._extension.path);
            this._searchBar = new SearchBar({
                uuid: 'mak-spotlight@local',
                path: this._extension.path,
                dir: dir,
                'settings-schema': 'org.gnome.shell.extensions.superbar',
            });
            this._searchBar.getSettings = (schema) => this._extension.getSettings(schema || 'org.gnome.shell.extensions.superbar');
            try {
                const superSettings = this._searchBar.getSettings();
                if (superSettings && superSettings.get_int('background-opacity') > 80) {
                    superSettings.set_int('background-opacity', 75);
                }
            } catch (e) {}
            this._searchBar.enable();
            try {
                this._clipboard = new ClipboardPanel(this._searchBar.getSettings(), this._extension.getSettings('org.gnome.shell.extensions.mak'));
                this._clipboard.enable();
            } catch (e) {
                console.warn('[Mak Clipboard] enable failed:', e);
                this._clipboard = null;
            }
        } catch (err) {
            console.warn('[Mak Spotlight] Failed to enable Spotlight:', err);
        }
    }

    toggle() {
        if (this._searchBar && typeof this._searchBar._toggleSearch === 'function') {
            this._searchBar._toggleSearch();
        }
    }

    disable() {
        try { this._clipboard?.disable(); } catch (e) {}
        this._clipboard = null;
        if (!this._searchBar) return;
        try {
            this._searchBar.disable();
        } catch (err) {
            console.warn('[Mak Spotlight] Failed to disable Spotlight:', err);
        }
        this._searchBar = null;
    }
}
