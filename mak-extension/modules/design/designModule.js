// SPDX-License-Identifier: GPL-3.0-or-later
// Mak design engine (shell side).
//
// `python3 -m makdesign` writes ~/.config/mak/{design.json, shell-light.css, shell-dark.css}
// from the Tahoe / Golden Gate tokens. This module loads the CSS that matches the current
// color-scheme on top of the stock shell theme, and reloads it when either changes, so the
// shell and every GTK app use one set of numbers.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'mak']);

export class DesignModule {
    constructor(extension) {
        this._ext = extension;
        this._loaded = null;
        this._monitor = null;
        this._ifaceSettings = null;
        this._timeout = 0;
        this.tokens = null;
    }

    get active() {
        return this._loaded !== null;
    }

    enable() {
        this._ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._schemeId = this._ifaceSettings.connect('changed::color-scheme', () => this._queue());

        const dir = Gio.File.new_for_path(DIR);
        try {
            dir.make_directory_with_parents(null);
        } catch (_) {}
        this._monitor = dir.monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this._monitorId = this._monitor.connect('changed', (_m, file) => {
            if (file && file.get_basename() === 'design.json')
                this._queue();
        });
        this._themeId = St.ThemeContext.get_for_stage(global.stage)
            .connect('changed', () => this._reattach());
        this._reload();
    }

    disable() {
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        if (this._monitor) {
            this._monitor.disconnect(this._monitorId);
            this._monitor.cancel();
            this._monitor = null;
        }
        if (this._ifaceSettings) {
            this._ifaceSettings.disconnect(this._schemeId);
            this._ifaceSettings = null;
        }
        if (this._themeId) {
            St.ThemeContext.get_for_stage(global.stage).disconnect(this._themeId);
            this._themeId = 0;
        }
        this._unload();
        this.tokens = null;
    }

    _queue() {
        if (this._timeout)
            return;
        // Writers replace files atomically; give the pair of CSS files a moment to land.
        this._timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._timeout = 0;
            this._reload();
            return GLib.SOURCE_REMOVE;
        });
    }

    _dark() {
        const scheme = this._ifaceSettings?.get_string('color-scheme') ?? 'default';
        return scheme === 'prefer-dark';
    }

    _reload() {
        try {
            const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([DIR, 'design.json']));
            this.tokens = JSON.parse(new TextDecoder().decode(bytes));
        } catch (_) {
            this.tokens = null;
        }
        const file = Gio.File.new_for_path(
            GLib.build_filenamev([DIR, this._dark() ? 'shell-dark.css' : 'shell-light.css']));
        this._unload();
        if (!file.query_exists(null))
            return;
        // load_stylesheet caches by GFile; a fresh copy with a unique name forces a re-read.
        const cacheDir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mak']);
        GLib.mkdir_with_parents(cacheDir, 0o755);
        this._cleanCache(cacheDir);
        const stamp = `${Date.now()}`;
        const copy = Gio.File.new_for_path(GLib.build_filenamev([cacheDir, `shell-${stamp}.css`]));
        try {
            file.copy(copy, Gio.FileCopyFlags.OVERWRITE, null, null);
            this._loaded = copy;
            this._attach();
        } catch (e) {
            console.error('[Mak Design] load failed:', e);
            this._loaded = null;
        }
        this._ext._onDesignChanged?.(this.tokens);
    }

    _cleanCache(cacheDir) {
        try {
            const dir = Gio.File.new_for_path(cacheDir);
            const en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = en.next_file(null))) {
                const name = info.get_name();
                if (name.startsWith('shell-') && name.endsWith('.css'))
                    dir.get_child(name).delete(null);
            }
            en.close(null);
        } catch (_) {}
    }

    _attach() {
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (theme && this._loaded)
            theme.load_stylesheet(this._loaded);
    }

    // The theme object is replaced when the shell reloads its theme (e.g. user-theme change):
    // our stylesheet has to be loaded into the new one.
    _reattach() {
        if (!this._loaded || this._reattaching)
            return;
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (!theme)
            return;
        const sheets = (theme.get_custom_stylesheets() ?? []).filter(f => f);
        if (sheets.some(f => f.equal(this._loaded)))
            return;
        this._reattaching = true;
        try {
            theme.load_stylesheet(this._loaded);
        } catch (e) {
            console.error('[Mak Design] reattach failed:', e);
        } finally {
            this._reattaching = false;
        }
    }

    _unload() {
        if (!this._loaded)
            return;
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        try {
            theme?.unload_stylesheet(this._loaded);
        } catch (_) {}
        try {
            this._loaded.delete(null);
        } catch (_) {}
        this._loaded = null;
    }
}
