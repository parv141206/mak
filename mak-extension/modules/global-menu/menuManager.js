// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Global Menu Manager: Top-level menu buttons and window action dispatch

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import { appMenuItems, builtinMenus, WINDOW_MENU } from './menuModel.js';
import { loadGtkMenus, windowEndpoints } from './gtkMenus.js';
import { debug, spawn, spawnLine } from './utils.js';

const HOME = GLib.get_home_dir();
const UserDir = GLib.UserDirectory;

const specialDir = (type, fallback) => GLib.get_user_special_dir(type) || `${HOME}/${fallback}`;

const LAUNCHERS = {
    'open-file-manager': () => ['xdg-open', HOME],
    'new-file-manager-win': () => ['xdg-open', HOME],
    'go-home': () => ['xdg-open', HOME],
    'go-recents': () => ['xdg-open', 'recent:///'],
    'go-documents': () => ['xdg-open', specialDir(UserDir.DIRECTORY_DOCUMENTS, 'Documents')],
    'go-desktop': () => ['xdg-open', specialDir(UserDir.DIRECTORY_DESKTOP, 'Desktop')],
    'go-downloads': () => ['xdg-open', specialDir(UserDir.DIRECTORY_DOWNLOAD, 'Downloads')],
    'open-settings': () => ['gnome-control-center'],
    'open-system-help': () => ['yelp'],
    'empty-bin': () => ['gio', 'trash', '--empty'],
};

const WINDOW_ACTIONS = {
    close: win => win.delete(global.get_current_time()),
    minimize: win => win.minimize(),
    maximize: win => (win.is_maximized() ? win.unmaximize() : win.maximize()),
};

// evdev key codes
const KEY = {
    A: 30, B: 48, C: 46, D: 32, E: 18, F: 33, G: 34, H: 35, I: 23, J: 36, K: 37, L: 38, M: 50,
    N: 49, O: 24, P: 25, Q: 16, R: 19, S: 39, T: 20, U: 22, V: 47, W: 17, X: 45, Y: 21, Z: 44,
    ZERO: 11, MINUS: 12, EQUAL: 13, COMMA: 51,
    CTRL: 29, SHIFT: 42, ALT: 56,
    ENTER: 28, DELETE: 111, LEFT: 105, RIGHT: 106, UP: 103, DOWN: 108,
    F10: 68, F11: 87, F12: 88, ESCAPE: 1,
};

const SHORTCUTS = {
    'copy': [KEY.CTRL, KEY.C],
    'paste': [KEY.CTRL, KEY.V],
    'cut': [KEY.CTRL, KEY.X],
    'undo': [KEY.CTRL, KEY.Z],
    'redo': [KEY.CTRL, KEY.Y],
    'select-all': [KEY.CTRL, KEY.A],
    'new-tab': [KEY.CTRL, KEY.T],
    'print': [KEY.CTRL, KEY.P],
    'toggle-fullscreen': [KEY.F11],
    'go-back': [KEY.ALT, KEY.LEFT],
    'go-forward': [KEY.ALT, KEY.RIGHT],
    'delete-item': [KEY.DELETE],
    'virtual-open': [KEY.ENTER],
    'properties': [KEY.ALT, KEY.ENTER],
    'reload': [KEY.CTRL, KEY.R],
    'force-reload': [KEY.CTRL, KEY.SHIFT, KEY.R],
    'zoom-in': [KEY.CTRL, KEY.EQUAL],
    'zoom-out': [KEY.CTRL, KEY.MINUS],
    'zoom-reset': [KEY.CTRL, KEY.ZERO],
    'dev-tools': [KEY.CTRL, KEY.SHIFT, KEY.I],
    'new-incognito': [KEY.CTRL, KEY.SHIFT, KEY.N],
    'close-tab': [KEY.CTRL, KEY.W],
    'save': [KEY.CTRL, KEY.S],
    'save-as': [KEY.CTRL, KEY.SHIFT, KEY.S],
    'find': [KEY.CTRL, KEY.F],
    'history': [KEY.CTRL, KEY.H],
    'preferences': [KEY.CTRL, KEY.COMMA],
};

const MODIFIER_KEYVALS = [
    [Clutter.ModifierType.CONTROL_MASK, Clutter.KEY_Control_L],
    [Clutter.ModifierType.SHIFT_MASK, Clutter.KEY_Shift_L],
    [Clutter.ModifierType.MOD1_MASK, Clutter.KEY_Alt_L],
    [Clutter.ModifierType.SUPER_MASK, Clutter.KEY_Super_L],
];

const IGNORED_APPS = [
    'gjs', 'org.gnome.gjs', 'gnome-shell', 'mutter',
    'io.github.shiroosl.globalmenu',
];

const titleCase = id => id.split(/[-_.]/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

function focusedApp(window) {
    if (!window || window.get_window_type() !== Meta.WindowType.NORMAL)
        return null;

    const app = Shell.WindowTracker.get_default().get_window_app(window);
    const wmClass = window.get_wm_class() ?? '';
    const identity = [app?.get_id(), app?.get_name(), wmClass, window.get_title()].join(' ').toLowerCase();

    if (IGNORED_APPS.some(name => identity.includes(name)) || !(app || wmClass))
        return null;

    if (app)
        return { app, name: app.get_name(), desktopId: app.get_id(), wmClass };
    return { app: null, name: titleCase(wmClass), desktopId: `${wmClass.toLowerCase()}.desktop`, wmClass };
}

// GTK accelerator ('<Primary><Shift>q') -> macOS-style glyphs ('⌃⇧Q')
const ACCEL_KEYS = {
    comma: ',', period: '.', slash: '/', question: '?', plus: '+', minus: '-', equal: '=',
    Delete: '⌦', BackSpace: '⌫', Return: '↩', KP_Enter: '⌤', Escape: '⎋', Tab: '⇥', space: 'Space',
    Left: '←', Right: '→', Up: '↑', Down: '↓', Page_Up: '⇞', Page_Down: '⇟', Home: '↖', End: '↘',
};
function accelLabel(accel) {
    if (!accel || typeof accel !== 'string')
        return '';
    const mods = [...accel.matchAll(/<(\w+)>/g)].map(m => m[1].toLowerCase());
    const key = accel.replace(/<\w+>/g, '');
    if (!key)
        return '';
    let glyphs = '';
    if (mods.some(m => m === 'primary' || m === 'control' || m === 'ctrl'))
        glyphs += '⌃';
    if (mods.includes('alt'))
        glyphs += '⌥';
    if (mods.includes('shift'))
        glyphs += '⇧';
    if (mods.includes('super') || mods.includes('meta'))
        glyphs += '⌘';
    return glyphs + (ACCEL_KEYS[key] ?? (key.length === 1 ? key.toUpperCase() : key));
}

function createDesktopFolder() {
    const desktop = specialDir(UserDir.DIRECTORY_DESKTOP, 'Desktop');
    const fileFor = name => Gio.File.new_for_path(GLib.build_filenamev([desktop, name]));

    let name = 'Untitled Folder';
    for (let n = 2; fileFor(name).query_exists(null); n++)
        name = `Untitled Folder ${n}`;

    try {
        fileFor(name).make_directory(null);
    } catch (e) {
        debug(`could not create folder: ${e}`);
    }
}

export const TopLevelMenuButton = GObject.registerClass(
class TopLevelMenuButton extends PanelMenu.Button {
    _init(label, children, app = null, isAppTitle = false) {
        super._init(0.5, label);
        this._app = app;
        this._keyboard = null;
        this._timeouts = new Set();
        this._isAppTitle = isAppTitle;

        this.add_style_class_name('mak-global-menu-item');
        if (isAppTitle) {
            this.add_style_class_name('mak-global-menu-app-item');
        }

        const labelWidget = new St.Label({
            text: label,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: isAppTitle ? 'mak-app-title-label' : 'panel-button-label',
        });
        this.add_child(labelWidget);

        this._fill(children, this.menu);
        this.menu.connectObject('open-state-changed', () => this._centerMenu(), this);
    }

    _centerMenu() {
        const buttonWidth = Math.round(this.get_width());
        const menuWidth = Math.round(this.menu.actor?.get_width() ?? 0);
        if (buttonWidth <= 0 || menuWidth <= 0)
            return;

        let offset = Math.round((menuWidth - buttonWidth) / 2);

        const [buttonX] = this.get_transformed_position();
        const monitor = Main.layoutManager.findMonitorForActor(this) ?? Main.layoutManager.primaryMonitor;
        if (monitor) {
            const left = buttonX - offset;
            const right = left + menuWidth;
            if (left < monitor.x)
                offset -= monitor.x - left;
            else if (right > monitor.x + monitor.width)
                offset += right - (monitor.x + monitor.width);
        }

        this.menu.actor.translation_x = offset;
    }

    _fill(items, menu) {
        for (const item of items) {
            if (item.type === 'separator') {
                menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            } else if (item.type === 'section-header') {
                const heading = new PopupMenu.PopupMenuItem(item.label, {activate: false});
                heading.setSensitive(false);
                heading.label.add_style_class_name('popup-subtitle-menu-item');
                menu.addMenuItem(heading);
            } else if (item.type === 'submenu') {
                const sub = new PopupMenu.PopupSubMenuMenuItem(item.label, !!item.icon);
                if (item.icon)
                    sub.icon.icon_name = item.icon;
                this._fill(item.children, sub.menu);
                menu.addMenuItem(sub);
            } else {
                menu.addMenuItem(this._actionItem(item));
            }
        }
    }

    _actionItem({label, icon, action, enabled, callback, accel}) {
        const entry = icon
            ? new PopupMenu.PopupImageMenuItem(label, icon)
            : new PopupMenu.PopupMenuItem(label);

        const shortcut = accelLabel(accel);
        if (shortcut) {
            entry.label.x_expand = true;
            entry.add_child(new St.Label({
                text: shortcut,
                style_class: 'mak-menu-accel',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }

        if (enabled === false)
            entry.setSensitive(false);
        else if (callback)
            entry.connectObject('activate', () => callback(), entry);
        else if (action)
            entry.connectObject('activate', () => this._perform(action), entry);
        return entry;
    }

    _perform(action) {
        const split = action.indexOf(':');
        const kind = split < 0 ? action : action.slice(0, split);
        const arg = split < 0 ? '' : action.slice(split + 1);

        switch (kind) {
        case 'custom-command':
            spawnLine(arg);
            return;
        case 'custom-shortcut':
            this._sendAccelerator(arg);
            return;
        case 'activate-window':
            this._activateWindow(arg);
            return;
        case 'new-app-window':
            this._app?.open_new_window(-1);
            return;
        case 'app-details':
            if (arg)
                spawn(['gnome-software', `--details=${arg}`]);
            return;
        case 'new-folder':
            createDesktopFolder();
            return;
        case 'native-open-with':
            this._openWith();
            return;
        }

        const windowAction = WINDOW_ACTIONS[action];
        if (windowAction) {
            const window = global.display.get_focus_window();
            if (window)
                windowAction(window);
        } else if (LAUNCHERS[action]) {
            spawn(LAUNCHERS[action]());
        } else if (SHORTCUTS[action]) {
            this._tap(SHORTCUTS[action]);
        }
    }

    _activateWindow(id) {
        const target = this._app?.get_windows().find(win => String(win.get_id()) === id);
        target?.activate(global.get_current_time());
    }

    _virtualKeyboard() {
        this._keyboard ??= Clutter.get_default_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        return this._keyboard;
    }

    _tap(keys) {
        try {
            const keyboard = this._virtualKeyboard();
            let time = GLib.get_monotonic_time();
            for (const key of keys)
                keyboard.notify_key(time += 10, key, Clutter.KeyState.PRESSED);
            for (const key of [...keys].reverse())
                keyboard.notify_key(time += 10, key, Clutter.KeyState.RELEASED);
        } catch (e) {
            debug(`virtual keyboard failed: ${e}`);
        }
    }

    _sendAccelerator(accelerator) {
        const [ok, keyval, mods] = Clutter.accelerator_parse(accelerator);
        if (!ok) {
            debug(`could not parse shortcut '${accelerator}'`);
            return;
        }

        const held = MODIFIER_KEYVALS.filter(([mask]) => mods & mask).map(([, key]) => key);
        try {
            const keyboard = this._virtualKeyboard();
            let time = GLib.get_monotonic_time();
            for (const key of [...held, keyval])
                keyboard.notify_keyval(time += 5, key, Clutter.KeyState.PRESSED);
            for (const key of [keyval, ...held.reverse()])
                keyboard.notify_keyval(time += 5, key, Clutter.KeyState.RELEASED);
        } catch (e) {
            debug(`could not send shortcut '${accelerator}': ${e}`);
        }
    }

    _openWith() {
        this._tap([KEY.SHIFT, KEY.F10]);
        this._delay(150, () => this._tap([KEY.H]));
    }

    _delay(ms, callback) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timeouts.delete(id);
            callback();
            return GLib.SOURCE_REMOVE;
        });
        this._timeouts.add(id);
    }

    destroy() {
        this._timeouts.forEach(id => GLib.source_remove(id));
        this._timeouts.clear();
        this._keyboard = null;
        super.destroy();
    }
});

export class MenuManager {
    constructor(uuid, settings) {
        this.uuid = uuid;
        this._settings = settings;
        this._buttons = [];
        this._serial = 0;
        this._cache = new Map();
    }

    _isMenuEnabled(key) {
        try {
            return this._settings.get_boolean(key);
        } catch (e) {
            return true;
        }
    }

    _getDesktopAppName() {
        try {
            return this._settings.get_string('global-menu-desktop-app-name') || 'Finder';
        } catch (e) {
            return 'Finder';
        }
    }

    updateMenuForWindow(window) {
        const serial = ++this._serial;
        const focus = focusedApp(window);
        const ep = focus ? windowEndpoints(window) : null;
        const key = ep ? `${ep.bus}|${ep.app}|${ep.win}|${ep.menubar}` : null;

        if (!key) {
            this._render(window, focus, null);
            return;
        }

        // Show the last known real menus at once; otherwise keep the bar
        // unchanged for the few ms the app needs to answer.
        const cached = this._cache.get(key);
        if (cached)
            this._render(window, focus, cached);
        let fallback = cached ? 0 : GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            fallback = 0;
            if (serial === this._serial)
                this._render(window, focus, null);
            return GLib.SOURCE_REMOVE;
        });

        loadGtkMenus(window).then(gtk => {
            if (fallback)
                GLib.source_remove(fallback);
            if (serial !== this._serial)
                return;
            const sig = gtk ? JSON.stringify([gtk.menubar, [...gtk.actions]]) : '';
            if (cached && cached.sig === sig)
                return;
            if (gtk) {
                gtk.sig = sig;
                this._cache.set(key, gtk);
                if (this._cache.size > 24)
                    this._cache.delete(this._cache.keys().next().value);
            }
            this._render(window, focus, gtk);
        }).catch(e => debug(`gtk menus failed: ${e}`));
    }

    _render(window, focus, gtk) {
        const desktopName = this._getDesktopAppName();

        const menus = [];
        if (this._isMenuEnabled('global-menu-app-enabled') || this._isMenuEnabled('menu-app-enabled')) {
            menus.push({
                label: focus?.name ?? desktopName,
                children: appMenuItems(focus, desktopName, gtk),
                isAppTitle: true,
            });
        }

        const builtin = gtk?.menubar
            ? [...gtk.menubar.map(menu => ['menu-app-enabled', menu]),
                ...(gtk.menubar.some(m => /^window$/i.test(m.label)) ? [] : [['menu-window-enabled', WINDOW_MENU]])]
            : builtinMenus(desktopName, focus, gtk);
        for (const [key, menu] of builtin) {
            const makKey = key.replace('menu-', 'global-menu-');
            if (this._isMenuEnabled(key) || this._isMenuEnabled(makKey)) {
                menus.push(menu);
            }
        }
        menus.push(...this._customMenus());

        this._destroyButtons();

        // Slot 0 is MakAppleMenu (Arch logo). Global menu items start at slot 1.
        const firstSlot = 1;
        menus.forEach((menu, i) => {
            const button = new TopLevelMenuButton(menu.label, menu.children, focus?.app ?? null, menu.isAppTitle);
            Main.panel.addToStatusArea(`${this.uuid}-${i}`, button, firstSlot + i, 'left');
            this._buttons.push(button);
        });
    }

    _customMenus() {
        let sections;
        try {
            const str = this._settings.get_string('global-menu-custom-menus') || this._settings.get_string('custom-menus');
            sections = JSON.parse(str || '[]');
        } catch (_e) {
            sections = [];
        }

        return sections
            .filter(section => section && section.enabled !== false)
            .map(section => {
                const children = (Array.isArray(section.items) ? section.items : [])
                    .filter(entry => entry?.value)
                    .map(entry => ({
                        label: entry.label || '(untitled)',
                        action: `${entry.kind === 'shortcut' ? 'custom-shortcut' : 'custom-command'}:${entry.value}`,
                    }));

                if (children.length === 0)
                    children.push({label: 'No items configured', enabled: false});

                return {label: section.label || 'Custom', children};
            });
    }

    _destroyButtons() {
        this._buttons.forEach(button => button.destroy());
        this._buttons = [];
    }

    clear() {
        this._serial++;
        this._destroyButtons();
    }

    destroy() {
        this.clear();
    }
}
