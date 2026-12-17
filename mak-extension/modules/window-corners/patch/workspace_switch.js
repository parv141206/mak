/** @file Provides functions for handling shadows during workspace switching. */
import Clutter from 'gi://Clutter';
import { getRoundedCornersEffect } from '../manager/utils.js';
import { SHADOW_PADDING } from '../utils/constants.js';
import { hasMetaWindow } from '../utils/types.js';
/**
 * Add shadows to windows when switching workspaces.
 * @param self - The workspace animation controller.
 */
export function addShadowsInWorkspaceSwitch(_self) {
    // Disabled to prevent harsh unclipped shadow clones and black rectangular
    // bands during horizontal workspace swipe and transition animations.
    // GNOME Shell handles window clone transitions cleanly without stray shadow clones.
}
/**
 * Delete shadow clones after switching workspaces.
 * @param self - The workspace animation controller.
 */
export function removeShadowsAfterWorkspaceSwitch(_self) {
    // No-op
}
