// SPDX-License-Identifier: GPL-3.0-or-later
// ModalDialogManager
// Attaches authentic BackdropGlass hardware-accelerated liquid glass refraction
// to all Modal Dialogs (Polkit authentication prompts, EndSessionDialog, RunDialog),
// AppFolderDialogs, and Screenshot UI panels.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import GLib from 'gi://GLib';
import { BackdropGlass } from './rendering/backdropGlass.js';
import { setClipIfChanged } from './actors/writes.js';
import { hexToColorArray } from './animation/colors.js';
import { isActorValid } from './actors/lifecycle.js';
import { ensureGlassAllocated } from './actors/allocation.js';
import { startSyncLoop, stopStageLoop } from './animation/frameLoops.js';
import { getAllocatedSize } from './actors/geometry.js';

const SHADER_PADDING = 20;
const CLIP_PADDING = 200;

export class ModalDialogManager {
    constructor(extensionPath, settings, logger, makSettings = null) {
        this._path = extensionPath;
        this._settings = settings; // liquidSettings
        this._makSettings = makSettings;
        this._logger = logger;
        this._modalChildAddedId = 0;
        this._uiChildAddedId = 0;
        this._activeEntries = new Map(); // targetActor -> entry
        this._enabled = false;
    }

    setup() {
        if (!this._settings) return;
        this._enabled = true;

        // 1. Watch Modal Dialog Group for system modal dialogs
        const modalGroup = Main.layoutManager.modalDialogGroup;
        if (modalGroup) {
            this._modalChildAddedId = modalGroup.connect('child-added', (_group, child) => {
                this._checkModalChild(child);
            });

            for (const child of modalGroup.get_children()) {
                this._checkModalChild(child);
            }
        }

        // 2. Watch uiGroup for AppFolderDialogs and Screenshot UI
        const uiGroup = Main.layoutManager.uiGroup;
        if (uiGroup) {
            this._uiChildAddedId = uiGroup.connect('child-added', (_group, child) => {
                this._checkUiChild(child);
            });

            for (const child of uiGroup.get_children()) {
                this._checkUiChild(child);
            }
        }

        console.log('[Mak LiquidGlass] ModalDialogManager active across all system dialogs & popups.');
    }

    _checkModalChild(child) {
        if (!this._enabled || !child || !isActorValid(child)) return;

        // In GNOME Shell, modal dialogs are St.Widgets with dialogLayout
        const card = child.dialogLayout?._dialog || child.dialogLayout || child;
        if (card && isActorValid(card) && !this._activeEntries.has(card)) {
            this._hookDialogActor(child, card, Main.layoutManager.modalDialogGroup, 22);
        }
    }

    _checkUiChild(child) {
        if (!this._enabled || !child || !isActorValid(child)) return;

        // Check for AppFolderDialog
        const isFolderDialog = child.has_style_class_name?.('app-folder-dialog') ||
                               child.child?.has_style_class_name?.('app-folder-dialog') ||
                               child._viewBox?.has_style_class_name?.('app-folder-dialog');
        if (isFolderDialog) {
            const card = child._viewBox || child.child || child;
            if (card && isActorValid(card) && !this._activeEntries.has(card)) {
                this._hookDialogActor(child, card, Main.layoutManager.uiGroup, 26);
                return;
            }
        }

        // Check for Screenshot UI Panel
        const isScreenshot = child.has_style_class_name?.('screenshot-ui-panel') ||
                             child._panel?.has_style_class_name?.('screenshot-ui-panel');
        if (isScreenshot) {
            const card = child._panel || child;
            if (card && isActorValid(card) && !this._activeEntries.has(card)) {
                this._hookDialogActor(child, card, Main.layoutManager.uiGroup, 24);
            }
        }
    }

    _hookDialogActor(parentActor, cardActor, containerGroup, cornerRadius = 22) {
        const getMakBool = (key, def) => {
            try { return this._makSettings?.get_boolean(key) ?? def; } catch (e) { return def; }
        };
        const getMakStr = (key, def) => {
            try { return this._makSettings?.get_string(key) || def; } catch (e) { return def; }
        };
        const getMakDbl = (key, def) => {
            try { return this._makSettings?.get_double(key) ?? def; } catch (e) { return def; }
        };

        const isGlassEnabled = getMakBool('blur-liquid-glass', true);
        if (!isGlassEnabled) return;

        // GNOME 51: some dialog layouts are plain Clutter actors (no St API).
        if (typeof cardActor?.add_style_class_name !== 'function') return;
        cardActor.add_style_class_name('liquid-glass-transparent');

        const tintColor = getMakStr('menu-tint-color', '#ffffff');
        const tintStr = getMakDbl('menu-tint-strength', 0.10);
        const displacement = this._settings?.get_double('glass-displacement-scale') || 36.0;
        const chroma = this._settings?.get_double('glass-chroma-strength') || 0.50;

        const glass = new BackdropGlass({
            extensionPath: this._path,
            settings: this._settings,
            logger: this._logger,
            owner: cardActor,
        });

        glass.setPadding(SHADER_PADDING);
        glass.setIsDock(false);
        glass.setCornerRadius(cornerRadius);
        glass.setDisplacementScale(displacement);
        glass.setChromaStrength(chroma);
        glass.setRimIntensity(0.95);
        glass.setBlurRadius(4);
        glass.setTintColor(...hexToColorArray(tintColor));
        glass.setTintStrength(tintStr);
        glass.hide();
        glass.opacity = 0;

        // Insert glass right below the parent dialog in its container
        containerGroup.insert_child_below(glass, parentActor);

        const entry = {
            parentActor,
            cardActor,
            glass,
            frameSignalId: 0,
            frameSyncId: 0,
            destroyed: false,
        };

        this._activeEntries.set(cardActor, entry);

        const frameSlot = {
            get: () => entry.frameSyncId,
            set: (id) => { entry.frameSyncId = id; }
        };
        const frameSignalSlot = {
            get: () => entry.frameSignalId,
            set: (id) => { entry.frameSignalId = id; }
        };

        const syncGeometry = () => {
            if (!this._enabled || entry.destroyed || !glass || !isActorValid(glass)) return;
            if (!cardActor || !isActorValid(cardActor) || !cardActor.mapped) {
                if (glass.visible) glass.hide();
                return;
            }

            const monitor = Main.layoutManager.primaryMonitor;
            if (!monitor) return;

            const [absX, absY] = cardActor.get_transformed_position();
            const [w, h] = getAllocatedSize(cardActor);

            if (!Number.isFinite(absX) || !Number.isFinite(absY) || !(w > 0) || !(h > 0)) {
                if (glass.visible) glass.hide();
                return;
            }

            const bgW = Math.max(1.0, w + (SHADER_PADDING * 2));
            const bgH = Math.max(1.0, h + (SHADER_PADDING * 2));
            const bgX = absX - SHADER_PADDING;
            const bgY = absY - SHADER_PADDING;

            const screenW = monitor.width;
            const screenH = monitor.height;

            const localBgX = bgX - monitor.x;
            const localBgY = bgY - monitor.y;

            glass.remove_transition('size');
            glass.remove_transition('position');
            glass.set_position(monitor.x, monitor.y);
            glass.set_size(screenW, screenH);
            glass.remove_transition('size');
            glass.remove_transition('position');

            setClipIfChanged(glass, localBgX - CLIP_PADDING, localBgY - CLIP_PADDING, bgW + CLIP_PADDING * 2, bgH + CLIP_PADDING * 2);

            glass.setShadowMaxRadius(CLIP_PADDING - 20);
            glass.setResolution(screenW, screenH);
            glass.setGlassGeometry(localBgX, localBgY, bgW, bgH);
            glass.setCornerRadius(cornerRadius);
            glass.setDisplacementScale(displacement);
            glass.setChromaStrength(chroma);
            glass.setRimIntensity(0.95);
            glass.setBlurRadius(4);

            const cardOp = cardActor.get_paint_opacity ? cardActor.get_paint_opacity() : cardActor.opacity;
            const parentOp = parentActor.get_paint_opacity ? parentActor.get_paint_opacity() : parentActor.opacity;
            const targetOpacity = Math.min(cardOp, parentOp);
            glass.opacity = targetOpacity;

            if (parentActor.visible && cardActor.visible && targetOpacity > 0) {
                glass.show();
            } else {
                glass.hide();
            }

            glass.syncSources();
        };

        const startFrameSync = () => {
            if (entry.frameSignalId !== 0 || entry.destroyed) return;
            startSyncLoop(frameSignalSlot, frameSlot, {
                alive: () => !entry.destroyed && isActorValid(cardActor) && cardActor.mapped,
                honourFreeze: true,
                errorTag: 'ModalDialogManager',
                step: () => {
                    ensureGlassAllocated(glass);
                    syncGeometry();
                },
            });
        };

        const stopFrameSync = () => {
            stopStageLoop(frameSignalSlot, frameSlot);
        };

        const cleanup = () => {
            if (entry.destroyed) return;
            entry.destroyed = true;
            stopFrameSync();
            this._activeEntries.delete(cardActor);

            try {
                if (glass && isActorValid(glass)) {
                    glass.destroy();
                }
            } catch (e) {}
        };

        parentActor.connectObject('destroy', cleanup, this);
        cardActor.connectObject(
            'notify::mapped', () => {
                if (cardActor.mapped) {
                    syncGeometry();
                    startFrameSync();
                } else {
                    stopFrameSync();
                    if (glass.visible) glass.hide();
                }
            },
            'notify::visible', () => {
                if (cardActor.visible && cardActor.mapped) {
                    syncGeometry();
                    startFrameSync();
                } else {
                    stopFrameSync();
                    if (glass.visible) glass.hide();
                }
            },
            'destroy', cleanup,
            this
        );

        if (cardActor.mapped) {
            syncGeometry();
            startFrameSync();
        }
    }

    disable() {
        if (!this._enabled) return;
        this._enabled = false;

        if (this._modalChildAddedId) {
            try {
                Main.layoutManager.modalDialogGroup?.disconnect(this._modalChildAddedId);
            } catch (e) {}
            this._modalChildAddedId = 0;
        }

        if (this._uiChildAddedId) {
            try {
                Main.layoutManager.uiGroup?.disconnect(this._uiChildAddedId);
            } catch (e) {}
            this._uiChildAddedId = 0;
        }

        for (const [cardActor, entry] of this._activeEntries) {
            entry.destroyed = true;
            stopStageLoop({ get: () => entry.frameSignalId, set: (id) => { entry.frameSignalId = id; } },
                          { get: () => entry.frameSyncId, set: (id) => { entry.frameSyncId = id; } });
            try {
                if (entry.glass && isActorValid(entry.glass)) {
                    entry.glass.destroy();
                }
            } catch (e) {}
        }
        this._activeEntries.clear();

        console.log('[Mak LiquidGlass] ModalDialogManager disabled.');
    }
}
