// SPDX-License-Identifier: GPL-3.0-or-later
// Mak desktop widgets.
//
// The widget engine in this folder (desktop/, gallery/, widgets/, utils/ ...) is
// vendored from "Widgets" by TheRealSourcer, v0.3.1
// (https://github.com/TheRealSourcer/widgets, GPL-3.0, see ./LICENSE), with mak
// changes: glass surfaces (Shell.BlurEffect + mak's CornerEffect), Tahoe styling,
// a size toggle in edit mode, a Notes widget, mak settings and storage paths.

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {configureLogger, resetLogger, warn} from './logger.js';
import {ExtensionController} from './desktop/controller.js';
import {screenTimeEngine} from './utils/screenTimeEngine.js';

const SCHEMA = 'org.gnome.shell.extensions.mak.widgets';

export class WidgetsModule {
    constructor(extension) {
        this._extension = extension;
        this._controller = null;
        this._settings = null;
        this._stylesheet = null;
    }

    get _dir() {
        const root = this._extension.dir ?? Gio.File.new_for_path(this._extension.path);
        return root.get_child('modules').get_child('widgets');
    }

    enable() {
        if (this._controller) return;
        configureLogger(null);
        this._settings = this._extension.getSettings(SCHEMA);

        try {
            const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
            this._stylesheet = this._dir.get_child('stylesheet.css');
            theme.load_stylesheet(this._stylesheet);
        } catch (e) {
            warn('mak-widgets-css', `stylesheet: ${e}`);
            this._stylesheet = null;
        }

        this._controller = new ExtensionController(this._settings, this._dir,
            () => { try { this._extension.openPreferences(); } catch (e) {} });
        try {
            this._controller.enable();
        } catch (e) {
            this.disable();
            throw e;
        }

        // Screen Time counts all the time while widgets are on, not only while its widget is
        // on the desktop (it used to start from zero whenever the widget was added).
        try { this._releaseScreenTime = screenTimeEngine.acquire(); } catch (e) { warn('mak-widgets-st', `screen time: ${e}`); }

        try {
            Main.wm.addKeybinding('toggle-gallery', this._settings, Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
                () => this._controller?.toggleGallery());
            this._keybinding = true;
        } catch (e) {
            warn('mak-widgets-keys', `gallery shortcut: ${e}`);
        }
    }

    disable() {
        if (this._keybinding) {
            Main.wm.removeKeybinding('toggle-gallery');
            this._keybinding = false;
        }
        try { this._controller?.destroy(); } catch (e) { console.error('[Mak Widgets] destroy:', e); }
        try { this._releaseScreenTime?.(); } catch (e) {}
        this._releaseScreenTime = null;
        this._controller = null;
        if (this._stylesheet) {
            try { St.ThemeContext.get_for_stage(global.stage).get_theme().unload_stylesheet(this._stylesheet); } catch (e) {}
            this._stylesheet = null;
        }
        this._settings = null;
        resetLogger();
    }

    // For scripting / debugging via Eval.
    get controller() {
        return this._controller;
    }
}
