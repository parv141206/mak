/** @file Provides functions for handling shadows during workspace switching. */
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import { getRoundedCornersEffect } from '../manager/utils.js';
import { hasMetaWindow } from '../utils/types.js';
import St from 'gi://St';
import { ClipShadowEffect } from '../effect/clip_shadow_effect.js';
import { SHADOW_PADDING } from '../utils/constants.js';
/**
 * Add shadows to windows when switching workspaces.
 * @param self - The workspace animation controller.
 */
export function addShadowsInWorkspaceSwitch(self) {
    for (const monitor of self._switchData.monitors) {
        for (const workspace of monitor._workspaceGroups) {
            const windowRecords = workspace._windowRecords;
            // The window that will take focus on an incoming workspace (its most recently
            // used one) gets its focused shadow right away, not only once the swipe ends.
            const metaWs = workspace._workspace;
            const incoming = metaWs && metaWs !== global.workspace_manager.get_active_workspace();
            const willFocus = incoming
                ? global.display.get_tab_list(Meta.TabList.NORMAL, metaWs)[0] ?? null : null;
            // Each workspace clips at the screen edge, which sliced the shadow of any window
            // near the edge into a hard line mid-swipe. Let shadows spill into the gap
            // between workspaces (GNOME spaces them ~100px apart).
            const spill = 64;
            workspace.clip_to_allocation = false;
            workspace.set_clip(-spill, -spill, workspace.width + 2 * spill, workspace.height + 2 * spill);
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
                // (Windows on the incoming workspace are hidden actors with hidden shadows
                // until the switch ends; they still need one.)
                if (!(shadow && enabled && win) || win.minimized) {
                    continue;
                }
                // A fresh copy of the live shadow (same styles, same clip effect, same
                // opacity: unfocused windows run theirs at half strength). Geometry comes from
                // the frame, not the source: a hidden window's shadow (other workspace) keeps a
                // stale size, and a Clutter.Clone of it got stretched into dark slabs.
                const frame = win.get_frame_rect();
                const live = shadow.visible && shadow.width > actor.width;
                const shadowClone = new St.Bin({
                    style: shadow.style ?? '',
                    child: new St.Widget({ style: shadow.first_child?.style ?? '', x_expand: true, y_expand: true }),
                    x: clone.x + (live ? shadow.x - actor.x : frame.x - actor.x - SHADOW_PADDING),
                    y: clone.y + (live ? shadow.y - actor.y : frame.y - actor.y - SHADOW_PADDING),
                    width: live ? shadow.width : frame.width + 2 * SHADOW_PADDING,
                    height: live ? shadow.height : frame.height + 2 * SHADOW_PADDING,
                    opacity: win === willFocus ? 255 : shadow.opacity,
                    reactive: false,
                });
                shadowClone.add_effect(new ClipShadowEffect());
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
