// SPDX-License-Identifier: GPL-3.0-or-later
// AltTabManager
// Attaches authentic BackdropGlass to Alt+Tab switcher popups (both AppSwitcher and ThumbnailSwitcher simultaneously)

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

export class AltTabManager {
    constructor(extensionPath, settings, logger, makSettings = null) {
        this._path = extensionPath;
        this._settings = settings; // liquidSettings
        this._makSettings = makSettings;
        this._logger = logger;
        this._uiChildAddedId = 0;
        this._activePopups = new Map(); // popupActor -> entry
        this._enabled = false;
    }

    setup() {
        if (!this._settings) return;
        this._enabled = true;

        this._uiChildAddedId = Main.layoutManager.uiGroup.connect('child-added', (_group, child) => {
            this._checkChild(child);
        });

        // Scan existing children in uiGroup
        for (const child of Main.layoutManager.uiGroup.get_children()) {
            this._checkChild(child);
        }
    }

    _checkChild(child) {
        if (!this._enabled || !child || !isActorValid(child)) return;
        const isSwitcher = child.has_style_class_name?.('switcher-popup') ||
                           child.style_class?.includes('switcher-popup') ||
                           child._switcherList !== undefined;
        if (isSwitcher && !this._activePopups.has(child)) {
            this._hookSwitcherPopup(child);
        }
    }

    _hookSwitcherPopup(popupActor) {
        const getMakBool = (key, def) => {
            try { return this._makSettings?.get_boolean(key) ?? def; } catch (e) { return def; }
        };
        const getMakInt = (key, def) => {
            try { return this._makSettings?.get_int(key) ?? def; } catch (e) { return def; }
        };
        const getMakStr = (key, def) => {
            try { return this._makSettings?.get_string(key) || def; } catch (e) { return def; }
        };
        const getMakDbl = (key, def) => {
            try { return this._makSettings?.get_double(key) ?? def; } catch (e) { return def; }
        };

        const isGlassEnabled = getMakBool('alttab-liquid-glass', true);
        if (!isGlassEnabled) return;

        popupActor.add_style_class_name('liquid-glass-transparent');

        const cornerRad = getMakInt('alttab-corner-radius', 24);
        const blurRadius = getMakInt('alttab-blur-radius', 3);
        const tintColor = getMakStr('alttab-tint-color', '#000000');
        const tintStr = getMakDbl('alttab-tint-strength', 0.18);

        const displacement = this._settings?.get_double('glass-displacement-scale') || 36.0;
        const chroma = this._settings?.get_double('glass-chroma-strength') || 0.50;

        const createGlass = (owner) => {
            const glass = new BackdropGlass({
                extensionPath: this._path,
                settings: this._settings,
                logger: this._logger,
                owner,
            });
            glass.setPadding(SHADER_PADDING);
            glass.setIsDock(false);
            glass.setCornerRadius(cornerRad);
            glass.setDisplacementScale(displacement);
            glass.setChromaStrength(chroma);
            glass.setRimIntensity(0.95);
            glass.setBlurRadius(blurRadius);
            glass.setTintColor(...hexToColorArray(tintColor));
            glass.setTintStrength(tintStr);
            glass.hide();
            glass.opacity = 0;
            Main.layoutManager.uiGroup.insert_child_below(glass, popupActor);
            return glass;
        };

        const entry = {
            popupActor,
            glasses: new Map(), // switcherListActor -> { glass, signals }
            signals: [],
            frameSignalId: 0,
            frameSyncId: 0,
            destroyed: false,
        };

        const frameSlot = {
            get: () => entry.frameSyncId,
            set: (id) => { entry.frameSyncId = id; }
        };
        const frameSignalSlot = {
            get: () => entry.frameSignalId,
            set: (id) => { entry.frameSignalId = id; }
        };

        const syncListGeometry = (list, glass) => {
            if (!this._enabled || entry.destroyed || !glass) return;
            if (!list || !isActorValid(list) || !list.mapped) {
                if (glass.visible) glass.hide();
                return;
            }

            const monitor = Main.layoutManager.primaryMonitor;
            if (!monitor) return;

            const [absX, absY] = list.get_transformed_position();
            const [w, h] = getAllocatedSize(list);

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
            glass.setCornerRadius(cornerRad);
            glass.setDisplacementScale(displacement);
            glass.setChromaStrength(chroma);
            glass.setRimIntensity(0.95);
            glass.setBlurRadius(blurRadius);

            const listOp = list.get_paint_opacity ? list.get_paint_opacity() : list.opacity;
            const popupOp = popupActor.get_paint_opacity ? popupActor.get_paint_opacity() : popupActor.opacity;
            const targetOpacity = Math.min(listOp, popupOp);
            glass.opacity = targetOpacity;

            if (popupActor.visible && list.visible && targetOpacity > 0) {
                glass.show();
            } else {
                glass.hide();
            }

            glass.syncSources();
        };

        const startFrameSync = () => {
            if (entry.frameSignalId !== 0 || entry.destroyed) return;
            startSyncLoop(frameSignalSlot, frameSlot, {
                alive: () => !entry.destroyed && entry.glasses.size > 0 && isActorValid(entry.popupActor) && entry.popupActor.mapped,
                honourFreeze: true,
                errorTag: 'AltTabManager',
                step: () => {
                    for (const [list, { glass }] of entry.glasses) {
                        ensureGlassAllocated(glass);
                        syncListGeometry(list, glass);
                    }
                },
            });
        };

        const stopFrameSync = () => {
            stopStageLoop(frameSignalSlot, frameSlot);
        };

        const attachList = (list) => {
            if (!list || !isActorValid(list) || entry.glasses.has(list)) return;

            const isThumb = entry.glasses.size > 0;
            const glass = createGlass(isThumb ? 'alt-tab-thumb' : 'alt-tab-app');
            glass.setLiveGeometryHook(() => syncListGeometry(list, glass));

            list.add_style_class_name('liquid-glass-transparent');

            const signals = [];
            try {
                signals.push({
                    target: list,
                    id: list.connect('notify::allocation', () => syncListGeometry(list, glass))
                });
                signals.push({
                    target: list,
                    id: list.connect('notify::mapped', () => {
                        if (isActorValid(list) && list.mapped) {
                            startFrameSync();
                            syncListGeometry(list, glass);
                        } else {
                            glass.hide();
                        }
                    })
                });
                signals.push({
                    target: list,
                    id: list.connect('destroy', () => {
                        detachList(list);
                    })
                });
            } catch (e) {}

            entry.glasses.set(list, { glass, signals });

            if (list.mapped) {
                startFrameSync();
                syncListGeometry(list, glass);
            }
        };

        const detachList = (list) => {
            const data = entry.glasses.get(list);
            if (!data) return;
            entry.glasses.delete(list);
            for (const { target, id } of data.signals) {
                try { if (isActorValid(target)) target.disconnect(id); } catch (e) {}
            }
            if (data.glass) {
                try {
                    data.glass.hide();
                    data.glass.destroy();
                } catch (e) {}
            }
            if (entry.glasses.size === 0) {
                stopFrameSync();
            }
        };

        // Attach initial switcherList if already present
        if (popupActor._switcherList && isActorValid(popupActor._switcherList)) {
            attachList(popupActor._switcherList);
        }

        // Attach any existing child switcher-lists
        for (const child of popupActor.get_children()) {
            if (child.has_style_class_name?.('switcher-list') || child.style_class?.includes('switcher-list')) {
                attachList(child);
            }
        }

        // Hook child-added to catch ThumbnailSwitcher when created on further selection
        const childAddedId = popupActor.connect('child-added', (_p, child) => {
            if (child.has_style_class_name?.('switcher-list') || child.style_class?.includes('switcher-list') || child === popupActor._switcherList || child === popupActor._thumbnails) {
                attachList(child);
            }
        });
        entry.signals.push({ target: popupActor, id: childAddedId });

        const opacityId = popupActor.connect('notify::opacity', () => {
            if (entry.destroyed) return;
            for (const [list, { glass }] of entry.glasses) {
                syncListGeometry(list, glass);
            }
        });
        entry.signals.push({ target: popupActor, id: opacityId });

        const visibleId = popupActor.connect('notify::visible', () => {
            if (entry.destroyed) return;
            if (!popupActor.visible) {
                for (const [, { glass }] of entry.glasses) {
                    glass.hide();
                }
            }
        });
        entry.signals.push({ target: popupActor, id: visibleId });

        const mappedId = popupActor.connect('notify::mapped', () => {
            if (entry.destroyed) return;
            if (popupActor.mapped) {
                startFrameSync();
                for (const [list, { glass }] of entry.glasses) {
                    syncListGeometry(list, glass);
                }
            } else {
                stopFrameSync();
                for (const [, { glass }] of entry.glasses) {
                    glass.hide();
                }
            }
        });
        entry.signals.push({ target: popupActor, id: mappedId });

        const destroyId = popupActor.connect('destroy', () => {
            stopFrameSync();
            this._cleanupPopup(popupActor);
        });
        entry.signals.push({ target: popupActor, id: destroyId });

        this._activePopups.set(popupActor, entry);

        if (popupActor.mapped) {
            startFrameSync();
            for (const [list, { glass }] of entry.glasses) {
                syncListGeometry(list, glass);
            }
        }
    }

    _cleanupPopup(popupActor) {
        const entry = this._activePopups.get(popupActor);
        if (!entry) return;
        entry.destroyed = true;
        this._activePopups.delete(popupActor);

        for (const { target, id } of entry.signals) {
            try {
                if (isActorValid(target)) target.disconnect(id);
            } catch (e) {}
        }
        entry.signals = [];

        for (const [list, data] of entry.glasses) {
            for (const { target, id } of data.signals) {
                try { if (isActorValid(target)) target.disconnect(id); } catch (e) {}
            }
            try {
                data.glass?.hide();
                data.glass?.destroy();
            } catch (e) {}
        }
        entry.glasses.clear();
    }

    cleanup() {
        this._enabled = false;
        if (this._uiChildAddedId) {
            Main.layoutManager.uiGroup.disconnect(this._uiChildAddedId);
            this._uiChildAddedId = 0;
        }

        for (const [popupActor] of [...this._activePopups.entries()]) {
            this._cleanupPopup(popupActor);
        }
        this._activePopups.clear();
    }
}
