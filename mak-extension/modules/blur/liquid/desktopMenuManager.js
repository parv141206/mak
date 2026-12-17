// SPDX-License-Identifier: GPL-3.0-or-later
// DesktopMenuManager
// Attaches authentic BackdropGlass via UIManager to desktop background context menus
// (Main.layoutManager._backgroundGroup & Main.layoutManager._bgManagers).

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import GLib from 'gi://GLib';
import { UIManager } from './uiManager.js';

export class DesktopMenuManager {
    constructor(extensionPath, settings, logger) {
        this._path = extensionPath;
        this._settings = settings;
        this._logger = logger;
        this._menus = new Map(); // menu -> { manager, destroyId, openId }
        this._bgGroupSignals = [];
        this._bgManagerSignals = [];
        this._rescanTimeoutId = 0;
        this._enabled = false;
    }

    setup() {
        if (!this._settings) return;
        this._enabled = true;

        this._scan();

        // Listen for new background actors added to _backgroundGroup
        const bgGroup = Main.layoutManager._backgroundGroup;
        if (bgGroup) {
            const id = bgGroup.connect('child-added', () => this._scheduleScan());
            this._bgGroupSignals.push({ target: bgGroup, id });
        }

        // Listen for monitor changes or layout manager background updates
        if (Main.layoutManager._bgManagers) {
            for (const bgManager of Main.layoutManager._bgManagers) {
                if (bgManager && bgManager.connect) {
                    const id = bgManager.connect('changed', () => this._scheduleScan());
                    this._bgManagerSignals.push({ target: bgManager, id });
                }
            }
        }

        const id = Main.layoutManager.connect('monitors-changed', () => this._scheduleScan());
        this._bgGroupSignals.push({ target: Main.layoutManager, id });

        // Also watch uiGroup for background-menu actors
        const uiId = Main.layoutManager.uiGroup.connect('child-added', (_g, child) => {
            if (child.has_style_class_name?.('background-menu') || child.style_class?.includes('background-menu')) {
                this._scheduleScan();
            }
        });
        this._bgGroupSignals.push({ target: Main.layoutManager.uiGroup, id: uiId });
    }

    _scheduleScan() {
        if (!this._enabled) return;
        if (this._rescanTimeoutId) {
            GLib.Source.remove(this._rescanTimeoutId);
            this._rescanTimeoutId = 0;
        }
        this._rescanTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            this._rescanTimeoutId = 0;
            this._scan();
            return GLib.SOURCE_REMOVE;
        });
    }

    _scan() {
        if (!this._enabled) return;

        const candidateMenus = new Set();

        // 1. From background actors in _backgroundGroup
        const bgGroup = Main.layoutManager._backgroundGroup;
        if (bgGroup) {
            for (const child of bgGroup.get_children()) {
                if (child._backgroundMenu && child._backgroundMenu instanceof PopupMenu.PopupMenu) {
                    candidateMenus.add(child._backgroundMenu);
                }
            }
        }

        // 2. From _bgManagers
        if (Main.layoutManager._bgManagers) {
            for (const bgManager of Main.layoutManager._bgManagers) {
                const menu = bgManager?.backgroundActor?._backgroundMenu;
                if (menu && menu instanceof PopupMenu.PopupMenu) {
                    candidateMenus.add(menu);
                }
            }
        }

        // 3. From uiGroup children with background-menu style
        for (const child of Main.layoutManager.uiGroup.get_children()) {
            if (child.has_style_class_name?.('background-menu') || child.style_class?.includes('background-menu')) {
                const menu = child._delegate;
                if (menu && menu instanceof PopupMenu.PopupMenu) {
                    candidateMenus.add(menu);
                }
            }
        }

        // Attach wanted menus
        for (const menu of candidateMenus) {
            if (this._menus.has(menu)) continue;
            this._attachMenu(menu);
        }
    }

    _attachMenu(menu) {
        if (!menu.actor || !menu.box) return;

        menu.actor.add_style_class_name('liquid-glass-transparent');
        menu.box.add_style_class_name('liquid-glass-transparent');

        const manager = new UIManager(
            this._path,
            this._settings,
            this._logger,
            { menu },
            false,
            'enable-desktop-menu-glass',
            'panel-menu',
            'desktop-menu',
            false
        );

        try {
            manager.setup();

            const destroyId = menu.actor.connect('destroy', () => {
                this._detachMenu(menu);
            });

            this._menus.set(menu, { manager, destroyId, openId: 0 });
            this._logger?.log?.('[Liquid Glass] Attached desktop context menu liquid glass');
        } catch (e) {
            console.warn('[Mak LiquidGlass] Failed to attach desktop menu glass:', e);
            manager.cleanup();
        }
    }

    _detachMenu(menu) {
        const entry = this._menus.get(menu);
        if (!entry) return;
        this._menus.delete(menu);
        if (entry.destroyId && menu.actor) {
            try { menu.actor.disconnect(entry.destroyId); } catch (e) {}
        }
        if (entry.openId) {
            try { menu.disconnect(entry.openId); } catch (e) {}
        }
        try {
            entry.manager?.cleanup();
        } catch (e) {}
    }

    cleanup() {
        this._enabled = false;
        if (this._rescanTimeoutId) {
            GLib.Source.remove(this._rescanTimeoutId);
            this._rescanTimeoutId = 0;
        }

        for (const { target, id } of this._bgGroupSignals) {
            try { target.disconnect(id); } catch (e) {}
        }
        this._bgGroupSignals = [];

        for (const { target, id } of this._bgManagerSignals) {
            try { target.disconnect(id); } catch (e) {}
        }
        this._bgManagerSignals = [];

        for (const [menu] of [...this._menus.entries()]) {
            this._detachMenu(menu);
        }
        this._menus.clear();
    }
}
