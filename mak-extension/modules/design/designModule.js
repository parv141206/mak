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
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageList from 'resource:///org/gnome/shell/ui/messageList.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';
import * as WorkspaceAnimation from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';
import { InjectionManager } from 'resource:///org/gnome/shell/extensions/extension.js';

const DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'mak']);


const CLOSE_OUTSET = 6;

function setupCornerClose(msg) {
    if (msg._makCornerClose)
        return;
    const btn = msg._header?.closeButton;
    if (!btn)
        return;
    msg._makCornerClose = true;
    btn.add_style_class_name('mak-corner-close');
    btn.opacity = 0;
    // Keep the button where GNOME lays it out, but draw it at the message's corner.
    const place = () => {
        let x = 0, y = 0;
        for (let a = btn; a && a !== msg; a = a.get_parent()) {
            x += a.x;
            y += a.y;
        }
        btn.translation_x = -x - CLOSE_OUTSET;
        btn.translation_y = -y - CLOSE_OUTSET;
    };
    const sync = () => {
        btn.ease({
            opacity: msg.hover || btn.hover ? 255 : 0,
            duration: 120,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    };
    msg.track_hover = true;
    msg.connectObject('notify::allocation', place, 'notify::hover', sync, btn);
    btn.connectObject('notify::allocation', place, 'notify::hover', sync, msg);
}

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

        // macOS keeps its clear menu bar legible by shading the *wallpaper* under it (darker
        // under white glyphs, lighter under black ones), fading out a couple of bar heights
        // down. Windows are not shaded. The look (.mak-menubar-scrim) is in shell-*.css.
        this._scrims = [];
        this._buildScrims();
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._buildScrims());


        this._injections = new InjectionManager();

        // macOS notifications: a small round close button at the top-left corner,
        // overlapping the edge, shown only while the pointer is over the notification.
        // canClose() runs in Message's constructor once the header exists.
        const NM = MessageList.NotificationMessage;
        if (NM?.prototype?.canClose) {
            this._injections.overrideMethod(NM.prototype, 'canClose', original => function (...args) {
                const ret = original.apply(this, args);
                try { setupCornerClose(this); } catch (e) {}
                return ret;
            });
        }

        // Collapsed notification groups (macOS stacks): the cards behind the top one show
        // only as slivers below it. Our cards are translucent glass, so their text showed
        // through the top card; hide the content of the stacked cards (keeping their
        // backgrounds) and fade it back in when the group expands.
        const NG = MessageList.NotificationMessageGroup;
        if (NG?.prototype?._updateStackedMessagesFade) {
            this._injections.overrideMethod(NG.prototype, '_updateStackedMessagesFade', original => function (...args) {
                const ret = original.apply(this, args);
                try {
                    const [top, cover_, ...rest] = this.get_children();
                    rest.pop();   // header
                    const show = (item, visible) => {
                        const content = item?.child?.get_child?.();
                        if (!content) return;
                        const target = visible ? 255 : 0;
                        if (content.opacity === target) return;
                        content.remove_transition?.('opacity');
                        if (visible)
                            content.ease({ opacity: 255, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                        else
                            content.opacity = 0;
                    };
                    show(top, true);
                    for (const item of rest)
                        show(item, this.expanded);
                } catch (e) {}
                return ret;
            });
        }

        // Quick Settings submenus (Power, Wi-Fi…): GNOME darkens the whole popup with a
        // brightness effect, which on light glass turned everything muddy grey and showed
        // through the translucent submenu. macOS fades the other modules back while the
        // panel stays bright: fade only the tile grid.
        const QSM = QuickSettings.QuickSettingsMenu;
        if (QSM?.prototype?._setDimmed) {
            this._injections.overrideMethod(QSM.prototype, '_setDimmed', original => function (dim) {
                const grid = this._grid;
                if (!grid)
                    return original.call(this, dim);
                if (this._dimEffect)
                    this._dimEffect.enabled = false;
                grid.remove_transition?.('opacity');
                grid.ease({
                    opacity: dim ? 90 : 255,
                    duration: 160,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
            });
        }

        // Groups restored before this module enabled never went through the hook: refresh them.
        this._refreshStacks(false);

        // Workspace switches (keys or gestures) slide copies of the wallpaper, built by
        // WorkspaceBackground, over a hidden window group: give each copy the menu-bar scrim
        // too, or the shading blinks off for the length of the animation.
        const WB = WorkspaceAnimation.WorkspaceBackground;
        if (WB?.prototype?._createBackground) {
            this._injections.overrideMethod(WB.prototype, '_createBackground', original => function (...args) {
                const ret = original.apply(this, args);
                try {
                    if (this._monitor)
                        this.add_child(new St.Widget({
                            style_class: 'mak-menubar-scrim', reactive: false,
                            x: 0, y: 0, width: this._monitor.width,
                        }));
                } catch (e) {}
                return ret;
            });
        }
    }

    _buildScrims() {
        for (const a of this._scrims ?? [])
            a.destroy();
        this._scrims = [];
        const group = Main.layoutManager._backgroundGroup;
        if (!group)
            return;
        for (const mon of Main.layoutManager.monitors) {
            const scrim = new St.Widget({
                style_class: 'mak-menubar-scrim', reactive: false,
                x: mon.x, y: mon.y, width: mon.width,
            });
            group.add_child(scrim);   // above the desktop picture, below every window
            this._scrims.push(scrim);
        }
    }

    // Re-runs the stack fade on every notification group in the calendar's list; with
    // `restore` it makes all their content visible again (module disabled).
    _refreshStacks(restore) {
        try {
            const root = Main.panel.statusArea.dateMenu?.menu?.box;
            const walk = a => {
                if (a.constructor.$gtype?.name?.includes('NotificationMessageGroup')) {
                    if (restore) {
                        for (const c of a.get_children()) {
                            const content = c.child?.get_child?.();
                            if (content) content.opacity = 255;
                        }
                    } else {
                        a._updateStackedMessagesFade?.();
                    }
                    return;
                }
                for (const c of a.get_children()) walk(c);
            };
            if (root) walk(root);
        } catch (e) {}
    }

    disable() {
        if (this._monitorsId) {
            Main.layoutManager.disconnect(this._monitorsId);
            this._monitorsId = 0;
        }
        for (const a of this._scrims ?? [])
            a.destroy();
        this._scrims = [];
        this._injections?.clear();
        this._injections = null;
        this._refreshStacks(true);
        try { const g = Main.panel.statusArea.quickSettings?.menu?._grid; if (g) g.opacity = 255; } catch (e) {}
        for (const w of Main.osdWindowManager?._osdWindows ?? []) {
            w.x_align = Clutter.ActorAlign.CENTER;
            w.y_align = Clutter.ActorAlign.END;
        }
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

    get _sessionTag() {
        return `${GLib.getenv('WAYLAND_DISPLAY') ?? 'x'}`.replace(/[^\w-]/g, '_');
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
        const copy = Gio.File.new_for_path(GLib.build_filenamev([cacheDir, `shell-${this._sessionTag}-${stamp}.css`]));
        try {
            file.copy(copy, Gio.FileCopyFlags.OVERWRITE, null, null);
            this._loaded = copy;
            this._attach();
        } catch (e) {
            console.error('[Mak Design] load failed:', e);
            this._loaded = null;
        }
        this._applyPanelHeight();
        this._ext._onDesignChanged?.(this.tokens);
    }

    // CSS `height` on #panel is only a floor in St: a tall child still grows the bar.
    // A fixed Clutter height makes the menu bar exactly the token height.
    _applyPanelHeight() {
        const h = Math.round(this.tokens?.menubar?.height ?? 0);
        try {
            if (h > 0 && this._loaded)
                Main.panel.set_height(h);
            else
                Main.panel.set_height(-1);
        } catch (e) {
            console.error('[Mak Design] panel height:', e);
        }
        this._logTallPanelItems(h);
    }

    _logTallPanelItems(h) {
        if (!(h > 0) || this._loggedTall) return;
        this._loggedTall = true;
        try {
            for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
                for (const c of box.get_children()) {
                    if (!c.visible) continue;
                    const [min] = c.get_preferred_height(-1);
                    if (min > h)
                        console.log(`[Mak Design] tall panel item ${min}px:`,
                            c.get_first_child()?.constructor?.name ?? c.constructor.name,
                            c.get_first_child()?.accessible_name ?? '');
                }
            }
        } catch (_) {}
    }

    _cleanCache(cacheDir) {
        try {
            const dir = Gio.File.new_for_path(cacheDir);
            const en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = en.next_file(null))) {
                const name = info.get_name();
                if ((name.startsWith(`shell-${this._sessionTag}-`) || /^shell-\d+\.css$/.test(name)) && name.endsWith('.css'))
                    dir.get_child(name).delete(null);
            }
            en.close(null);
        } catch (_) {}
    }

    _attach() {
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (!theme || !this._loaded)
            return;
        this._reattaching = true;
        try {
            theme.load_stylesheet(this._loaded);
        } finally {
            this._reattaching = false;
        }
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
        try { Main.panel.set_height(-1); } catch (_) {}
        // Clear _loaded first: unload_stylesheet emits the theme's 'changed' synchronously,
        // and _reattach would otherwise load the sheet straight back in (stale rules pile up).
        const file = this._loaded;
        this._loaded = null;
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        try {
            theme?.unload_stylesheet(file);
        } catch (_) {}
        try {
            file.delete(null);
        } catch (_) {}
    }
}
