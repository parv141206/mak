// SPDX-License-Identifier: GPL-3.0-or-later
// Mak Global Menu: Contextual and application-aware menu definitions

const item = (label, action, icon) => ({label, action, icon});
const disabled = (label, icon) => ({label, icon, enabled: false});
const header = label => ({type: 'section-header', label});
const separator = {type: 'separator'};
const submenu = (label, icon, children) => ({type: 'submenu', label, icon, children});

// First exported GTK action that exists, as a menu entry.
function gtkItem(gtk, label, names, icon) {
    const name = gtk && names.find(n => gtk.actions.has(n));
    if (!name)
        return null;
    return {label, icon, enabled: gtk.actions.get(name), callback: () => gtk.activate(name)};
}

export function appMenuItems(focus, desktopName, gtk = null) {
    if (!focus) {
        return [
            disabled(`About ${desktopName}`, 'dialog-information-symbolic'),
            separator,
            item(`Open ${desktopName}`, 'open-file-manager', 'folder-symbolic'),
            item('System Settings...', 'open-settings', 'preferences-system-symbolic'),
            separator,
            item('Empty Trash...', 'empty-bin', 'user-trash-full-symbolic'),
        ];
    }

    const items = [];
    const windows = focus.app?.get_windows() ?? [];
    if (windows.length > 0) {
        items.push(header('Open Windows'));
        for (const win of windows) {
            items.push(item(win.get_title() || focus.name, `activate-window:${win.get_id()}`, 'window-symbolic'));
        }
        items.push(separator);
    }

    const shortcuts = gtkItem(gtk, 'Keyboard Shortcuts', ['app.shortcuts', 'win.show-help-overlay', 'app.show-help-overlay'], 'preferences-desktop-keyboard-shortcuts-symbolic');
    items.push(
        gtkItem(gtk, `About ${focus.name}`, ['app.about', 'win.about'], 'dialog-information-symbolic') ??
            item(`About ${focus.name}`, `app-details:${focus.desktopId}`, 'dialog-information-symbolic'),
        separator,
        gtkItem(gtk, 'Settings...', ['app.preferences', 'win.preferences', 'app.settings', 'win.show-preferences'], 'preferences-system-symbolic') ??
            item('Settings...', 'preferences', 'preferences-system-symbolic'),
        ...(shortcuts ? [shortcuts] : []),
        separator,
        gtkItem(gtk, 'New Window', ['app.new-window', 'win.new-window'], 'window-new-symbolic') ??
            item('New Window', 'new-app-window', 'window-new-symbolic'),
        separator,
        gtkItem(gtk, `Quit ${focus.name}`, ['app.quit'], 'application-exit-symbolic') ??
            item(`Quit ${focus.name}`, 'close', 'application-exit-symbolic'),
    );
    return items;
}

const fileMenu = desktopName => submenu('File', 'folder-symbolic', [
    item(`New ${desktopName} Window`, 'new-file-manager-win', 'window-new-symbolic'),
    item('New Folder', 'new-folder', 'folder-new-symbolic'),
    item('New Tab', 'new-tab', 'tab-new-symbolic'),
    item('Open...', 'virtual-open', 'document-open-symbolic'),
    item('Open With', 'native-open-with', 'document-open-symbolic'),
    item('Print...', 'print', 'document-print-symbolic'),
    separator,
    item('Get Info', 'properties', 'dialog-information-symbolic'),
    disabled('Compress', 'package-x-generic-symbolic'),
    disabled('Duplicate', 'edit-copy-symbolic'),
    separator,
    item('Move to Trash', 'delete-item', 'user-trash-symbolic'),
    separator,
    item('Close Window', 'close', 'window-close-symbolic'),
]);

const EDIT_MENU = submenu('Edit', 'document-edit-symbolic', [
    item('Undo', 'undo', 'edit-undo-symbolic'),
    item('Redo', 'redo', 'edit-redo-symbolic'),
    separator,
    item('Cut', 'cut', 'edit-cut-symbolic'),
    item('Copy', 'copy', 'edit-copy-symbolic'),
    item('Paste', 'paste', 'edit-paste-symbolic'),
    item('Delete', 'delete-item', 'edit-delete-symbolic'),
    item('Select All', 'select-all', 'edit-select-all-symbolic'),
]);

const VIEW_MENU = submenu('View', 'view-grid-symbolic', [
    disabled('as Icons', 'view-grid-symbolic'),
    disabled('as List', 'view-list-symbolic'),
    separator,
    item('Enter Full Screen', 'toggle-fullscreen', 'view-fullscreen-symbolic'),
]);

const GO_MENU = submenu('Go', 'compass-symbolic', [
    item('Back', 'go-back', 'go-previous-symbolic'),
    item('Forward', 'go-forward', 'go-next-symbolic'),
    separator,
    item('Recents', 'go-recents', 'document-open-recent-symbolic'),
    item('Documents', 'go-documents', 'folder-documents-symbolic'),
    item('Desktop', 'go-desktop', 'user-desktop-symbolic'),
    item('Downloads', 'go-downloads', 'folder-download-symbolic'),
    item('Home', 'go-home', 'go-home-symbolic'),
]);

export const WINDOW_MENU = submenu('Window', 'preferences-system-windows-symbolic', [
    item('Minimize', 'minimize', 'window-minimize-symbolic'),
    item('Zoom', 'maximize', 'window-maximize-symbolic'),
    separator,
    item('Close', 'close', 'window-close-symbolic'),
]);

const HELP_MENU = submenu('Help', 'help-about-symbolic', [
    item('System Help', 'open-system-help', 'help-browser-symbolic'),
]);

// Browser contextual menus
const browserFileMenu = () => submenu('File', 'folder-symbolic', [
    item('New Tab', 'new-tab', 'tab-new-symbolic'),
    item('New Window', 'new-app-window', 'window-new-symbolic'),
    item('New Incognito Window', 'new-incognito', 'view-private-symbolic'),
    item('Open File...', 'virtual-open', 'document-open-symbolic'),
    separator,
    item('Close Tab', 'close-tab', 'window-close-symbolic'),
    item('Close Window', 'close', 'window-close-symbolic'),
    separator,
    item('Save Page As...', 'save-as', 'document-save-as-symbolic'),
    item('Print...', 'print', 'document-print-symbolic'),
]);

const browserViewMenu = () => submenu('View', 'view-grid-symbolic', [
    item('Reload This Page', 'reload', 'view-refresh-symbolic'),
    item('Force Reload', 'force-reload', 'view-refresh-symbolic'),
    separator,
    item('Enter Full Screen', 'toggle-fullscreen', 'view-fullscreen-symbolic'),
    separator,
    item('Actual Size', 'zoom-reset', 'zoom-original-symbolic'),
    item('Zoom In', 'zoom-in', 'zoom-in-symbolic'),
    item('Zoom Out', 'zoom-out', 'zoom-out-symbolic'),
    separator,
    item('Developer Tools', 'dev-tools', 'applications-engineering-symbolic'),
]);

const browserHistoryMenu = () => submenu('History', 'compass-symbolic', [
    item('Back', 'go-back', 'go-previous-symbolic'),
    item('Forward', 'go-forward', 'go-next-symbolic'),
    item('Home', 'go-home', 'go-home-symbolic'),
    separator,
    item('Show Full History', 'history', 'document-open-recent-symbolic'),
]);

// Terminal contextual menus
const terminalFileMenu = () => submenu('File', 'folder-symbolic', [
    item('New Tab', 'new-tab', 'tab-new-symbolic'),
    item('New Window', 'new-app-window', 'window-new-symbolic'),
    separator,
    item('Close Tab', 'close-tab', 'window-close-symbolic'),
    item('Close Window', 'close', 'window-close-symbolic'),
]);

const terminalEditMenu = () => submenu('Edit', 'document-edit-symbolic', [
    item('Copy', 'copy', 'edit-copy-symbolic'),
    item('Paste', 'paste', 'edit-paste-symbolic'),
    item('Select All', 'select-all', 'edit-select-all-symbolic'),
]);

const terminalViewMenu = () => submenu('View', 'view-grid-symbolic', [
    item('Enter Full Screen', 'toggle-fullscreen', 'view-fullscreen-symbolic'),
    separator,
    item('Zoom In', 'zoom-in', 'zoom-in-symbolic'),
    item('Zoom Out', 'zoom-out', 'zoom-out-symbolic'),
    item('Normal Size', 'zoom-reset', 'zoom-original-symbolic'),
]);

// Editor contextual menus
const editorFileMenu = () => submenu('File', 'folder-symbolic', [
    item('New File', 'new-tab', 'document-new-symbolic'),
    item('New Window', 'new-app-window', 'window-new-symbolic'),
    item('Open File...', 'virtual-open', 'document-open-symbolic'),
    separator,
    item('Save', 'save', 'document-save-symbolic'),
    item('Save As...', 'save-as', 'document-save-as-symbolic'),
    separator,
    item('Close Editor', 'close-tab', 'window-close-symbolic'),
    item('Close Window', 'close', 'window-close-symbolic'),
]);

const editorEditMenu = () => submenu('Edit', 'document-edit-symbolic', [
    item('Undo', 'undo', 'edit-undo-symbolic'),
    item('Redo', 'redo', 'edit-redo-symbolic'),
    separator,
    item('Cut', 'cut', 'edit-cut-symbolic'),
    item('Copy', 'copy', 'edit-copy-symbolic'),
    item('Paste', 'paste', 'edit-paste-symbolic'),
    separator,
    item('Find...', 'find', 'edit-find-symbolic'),
    item('Select All', 'select-all', 'edit-select-all-symbolic'),
]);

// Ordinary apps: only what every app understands.
const appFileMenu = gtk => submenu('File', 'folder-symbolic', [
    gtkItem(gtk, 'New Window', ['app.new-window', 'win.new-window'], 'window-new-symbolic') ??
        item('New Window', 'new-app-window', 'window-new-symbolic'),
    ...[gtkItem(gtk, 'Open...', ['win.open', 'app.open'], 'document-open-symbolic'),
        gtkItem(gtk, 'Save', ['win.save'], 'document-save-symbolic'),
        gtkItem(gtk, 'Save As...', ['win.save-as'], 'document-save-as-symbolic'),
        gtkItem(gtk, 'Print...', ['win.print', 'app.print'], 'document-print-symbolic')].filter(Boolean),
    separator,
    item('Close Window', 'close', 'window-close-symbolic'),
]);

const APP_VIEW_MENU = submenu('View', 'view-grid-symbolic', [
    item('Enter Full Screen', 'toggle-fullscreen', 'view-fullscreen-symbolic'),
]);

function helpMenu(gtk) {
    const extra = [
        gtkItem(gtk, 'Help', ['app.help', 'win.help'], 'help-browser-symbolic'),
        gtkItem(gtk, 'Keyboard Shortcuts', ['app.shortcuts', 'win.show-help-overlay', 'app.show-help-overlay'], 'preferences-desktop-keyboard-shortcuts-symbolic'),
    ].filter(Boolean);
    return extra.length ? submenu('Help', 'help-about-symbolic', [...extra, separator, ...HELP_MENU.children]) : HELP_MENU;
}

export function builtinMenus(desktopName, focus = null, gtk = null) {
    const HELP_MENU = helpMenu(gtk);
    const id = (focus?.desktopId || focus?.name || '').toLowerCase();
    const isBrowser = id.includes('chrome') || id.includes('firefox') || id.includes('brave') || id.includes('edge') || id.includes('browser');
    const isTerminal = id.includes('alacritty') || id.includes('terminal') || id.includes('ptyxis') || id.includes('kitty') || id.includes('konsole');
    const isEditor = id.includes('code') || id.includes('cursor') || id.includes('gedit') || id.includes('text') || id.includes('kate') || id.includes('sublime');

    if (isBrowser) {
        return [
            ['menu-file-enabled', browserFileMenu()],
            ['menu-edit-enabled', EDIT_MENU],
            ['menu-view-enabled', browserViewMenu()],
            ['menu-go-enabled', browserHistoryMenu()],
            ['menu-window-enabled', WINDOW_MENU],
            ['menu-help-enabled', HELP_MENU],
        ];
    }

    if (isTerminal) {
        return [
            ['menu-file-enabled', terminalFileMenu()],
            ['menu-edit-enabled', terminalEditMenu()],
            ['menu-view-enabled', terminalViewMenu()],
            ['menu-window-enabled', WINDOW_MENU],
            ['menu-help-enabled', HELP_MENU],
        ];
    }

    if (isEditor) {
        return [
            ['menu-file-enabled', editorFileMenu()],
            ['menu-edit-enabled', editorEditMenu()],
            ['menu-view-enabled', VIEW_MENU],
            ['menu-window-enabled', WINDOW_MENU],
            ['menu-help-enabled', HELP_MENU],
        ];
    }

    const isFiles = !focus || id.includes('nautilus') || id.includes('nemo') || id.includes('thunar') || id.includes('files');
    if (!isFiles) {
        return [
            ['menu-file-enabled', appFileMenu(gtk)],
            ['menu-edit-enabled', EDIT_MENU],
            ['menu-view-enabled', APP_VIEW_MENU],
            ['menu-window-enabled', WINDOW_MENU],
            ['menu-help-enabled', HELP_MENU],
        ];
    }

    return [
        ['menu-file-enabled', fileMenu(desktopName)],
        ['menu-edit-enabled', EDIT_MENU],
        ['menu-view-enabled', VIEW_MENU],
        ['menu-go-enabled', GO_MENU],
        ['menu-window-enabled', WINDOW_MENU],
        ['menu-help-enabled', HELP_MENU],
    ];
}
