/** @file Provides functions for handling shadows during workspace switching. */
import Clutter from 'gi://Clutter';
import { getRoundedCornersEffect } from '../manager/utils.js';
import { hasMetaWindow } from '../utils/types.js';
import St from 'gi://St';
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
                // Build a fresh shadow instead of a Clutter.Clone of the live one: a clone
                // re-paints the source's offscreen-clipped texture scaled to the clone box,
                // which showed up as hard dark bands mid-swipe. Same style (radius + blur), no
                // white footprint box (the window covers that area anyway).
                const style = (shadow.first_child?.style ?? '')
                    .replace(/background:\s*[^;]+;/, 'background: transparent;');
                const shadowClone = new St.Bin({
                    child: new St.Widget({ style, x_expand: true, y_expand: true }),
                    x: clone.x + shadow.x - actor.x,
                    y: clone.y + shadow.y - actor.y,
                    width: shadow.width,
                    height: shadow.height,
                    reactive: false,
                    style: shadow.style ?? '',  // the SHADOW_PADDING inset
                });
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
