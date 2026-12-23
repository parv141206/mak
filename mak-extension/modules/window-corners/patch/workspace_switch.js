/** @file Provides functions for handling shadows during workspace switching. */
import Clutter from 'gi://Clutter';
import { getRoundedCornersEffect } from '../manager/utils.js';
import { SHADOW_PADDING } from '../utils/constants.js';
import { hasMetaWindow } from '../utils/types.js';
import { ClipShadowEffect } from '../effect/clip_shadow_effect.js';
/**
 * Add shadows to windows when switching workspaces.
 * @param self - The workspace animation controller.
 */
export function addShadowsInWorkspaceSwitch(self) {
    for (const monitor of self._switchData.monitors) {
        for (const workspace of monitor._workspaceGroups) {
            const windowRecords = workspace._windowRecords;
            // Switching workspaces messes with the window stacking order,
            // so the shadows need to be restacked in order to always be
            // behind the window.
            const restackedConnection = global.display.connect('restacked', () => {
                for (const { clone } of windowRecords) {
                    const shadow = clone.shadowClone;
                    if (shadow) {
                        workspace.set_child_below_sibling(shadow, clone);
                    }
                }
            });
            const destroyConnection = workspace.connect('destroy', () => {
                global.display.disconnect(restackedConnection);
                workspace.disconnect(destroyConnection);
            });
            for (const { windowActor: actor, clone } of windowRecords) {
                if (!hasMetaWindow(actor)) {
                    continue;
                }
                const win = actor.metaWindow;
                // Skip windows that don't have a shadow or an enabled RWC effect.
                const shadow = actor.rwcCustomData?.shadow;
                const enabled = getRoundedCornersEffect(actor)?.enabled;
                if (!(shadow && enabled && win)) {
                    continue;
                }
                // Clone the shadow actor and set its dimensions to match the
                // window actor size.
                const shadowClone = new Clutter.Clone({
                    source: shadow,
                });
                const frameRect = win.get_frame_rect();
                shadowClone.width = frameRect.width + SHADOW_PADDING * 2;
                shadowClone.height = frameRect.height + SHADOW_PADDING * 2;
                shadowClone.x =
                    clone.x + frameRect.x - actor.x - SHADOW_PADDING;
                shadowClone.y =
                    clone.y + frameRect.y - actor.y - SHADOW_PADDING;
                // Compatibility with Desktop Cube
                const notifyId = clone.connect('notify::translation-z', () => {
                    shadowClone.translationZ = clone.translationZ - 0.05;
                });
                const destroyConnection = clone.connect('destroy', () => {
                    clone.disconnect(notifyId);
                    clone.disconnect(destroyConnection);
                });
                // Store the reference to the shadow clone. This allows restacking
                // them, as you can see at the top of this function.
                // A clone does not reliably carry the source's clip effect; without it the
                // shadow's light interior shows through translucent windows as dark bands.
                shadowClone.add_effect(new ClipShadowEffect());
                clone.shadowClone = shadowClone;
                clone.bind_property('visible', shadowClone, 'visible', 0);
                workspace.insert_child_below(shadowClone, clone);
            }
        }
    }
}
/**
 * Delete shadow clones after switching workspaces.
 * @param self - The workspace animation controller.
 */
export function removeShadowsAfterWorkspaceSwitch(self) {
    for (const monitor of self._switchData.monitors) {
        for (const workspace of monitor._workspaceGroups) {
            for (const { clone } of workspace._windowRecords) {
                clone.shadowClone?.destroy();
                delete clone.shadowClone;
            }
        }
    }
}
