/** @file Provides various utility functions used withing signal handling code. */
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import { boxShadowCss } from '../utils/box_shadow.js';
import { APP_SHADOWS, ROUNDED_CORNERS_EFFECT, SHADOW_PADDING, } from '../utils/constants.js';
import { readFile } from '../utils/file.js';
import { logDebug, logError } from '../utils/log.js';
import { getPref } from '../utils/settings.js';
/**
 * Get the actor that rounded corners should be applied to.
 * In Wayland, the effect is applied to WindowActor, but in X11, it is applied
 * to WindowActor.first_child.
 *
 * @param actor - The window actor to unwrap.
 * @returns The correct actor that the effect should be applied to.
 */
export function unwrapActor(actor) {
    if (!actor) return null;
    const BLUR_NAMES = new Set(['blur-actor', 'bms-application-blurred-widget', 'liquid-glass-window']);

    // Check direct children for the surface actor
    if (typeof actor.get_children === 'function') {
        const children = actor.get_children();
        for (const child of children) {
            if (!BLUR_NAMES.has(child.name) &&
                (child.constructor?.name?.includes('SurfaceActor') || child.toString().includes('SurfaceActor'))) {
                return child;
            }
        }
        for (const child of children) {
            if (!BLUR_NAMES.has(child.name)) {
                return child;
            }
        }
    }

    const type = actor.metaWindow?.get_client_type?.();
    return type === Meta.WindowClientType.X11 && actor.get_first_child ? actor.get_first_child() : actor;
}
/**
 * Get the correct rounded corner setting for a window (custom settings if a
 * window has custom overrides, global settings otherwise).
 *
 * @param win - The window to get the settings for.
 * @returns The matching settings object.
 */
export function getRoundedCornersCfg(win) {
    const globalCfg = getPref('global-rounded-corner-settings');
    const customCfgList = getPref('custom-rounded-corner-settings');
    if (win.wmClass === null ||
        !customCfgList[win.wmClass] ||
        !customCfgList[win.wmClass].enabled) {
        return globalCfg;
    }
    return customCfgList[win.wmClass];
}
/**
 * Get the Clutter.Effect object for the rounded corner effect of a specific
 * window.
 *
 * @param actor - The window actor to get the effect for.
 * @returns The corresponding Clutter.Effect object.
 */
export function getRoundedCornersEffect(actor) {
    const target = unwrapActor(actor);
    return target?.get_effect ? target.get_effect(ROUNDED_CORNERS_EFFECT) : null;
}
/** Compute outer bounds for rounded corners of a window
 *
 * @param actor - The window actor to compute the bounds for.
 * @param [x, y, width, height] - The content offsets of the window actor.
 */
export function computeBounds(actor, [x, y, width, height]) {
    const target = unwrapActor(actor) || actor;
    const targetW = target.get_width ? target.get_width() : (target.width || actor.get_width?.() || actor.width || 0);
    const targetH = target.get_height ? target.get_height() : (target.height || actor.get_height?.() || actor.height || 0);

    const win = actor.metaWindow || actor.meta_window || actor.get_meta_window?.();
    const clientType = win?.get_client_type?.();

    const bounds = {
        x1: x + 1,
        y1: y + 1,
        x2: x + targetW + width,
        y2: y + targetH + height,
    };
    // Kitty draws its window decoration by itself, so we need to manually
    // clip its shadow and recompute the outer bounds for it.
    if (getPref('tweak-kitty-terminal') &&
        clientType === Meta.WindowClientType.WAYLAND &&
        actor.metaWindow.wmClass === 'kitty') {
        const [x1, y1, x2, y2] = APP_SHADOWS.kitty;
        bounds.x1 += x1;
        bounds.y1 += y1;
        bounds.x2 -= x2;
        bounds.y2 -= y2;
    }
    return bounds;
}
/**
 * Compute the offset of actual window contents from the entire window buffer.
 *
 * @param window - The window to compute the offset for.
 * @returns The content offsets of the window (x, y, width, height).
 */
export function computeWindowContentsOffset(window) {
    const bufferRect = window.get_buffer_rect();
    const frameRect = window.get_frame_rect();
    return [
        frameRect.x - bufferRect.x,
        frameRect.y - bufferRect.y,
        frameRect.width - bufferRect.width,
        frameRect.height - bufferRect.height,
    ];
}
/**
 * Compute the offset of the shadow actor for a window.
 *
 * @param [offsetX, offsetY, offsetWidth, offsetHeight] - The content offsets of the window actor.
 */
export function computeShadowActorOffset([offsetX, offsetY, offsetWidth, offsetHeight,]) {
    return [
        offsetX - SHADOW_PADDING,
        offsetY - SHADOW_PADDING,
        2 * SHADOW_PADDING + offsetWidth,
        2 * SHADOW_PADDING + offsetHeight,
    ];
}
/** Update the CSS style of a shadow actor
 *
 * @param win - The window to update the style for.
 * @param actor - The shadow actor to update the style for.
 * @param borderRadius - The border radius of the shadow actor.
 * @param shadow - The shadow settings for the window.
 * @param padding - The padding of the shadow actor.
 */
export function updateShadowActorStyle(win, actor, borderRadius, shadow, padding) {
    const { left, right, top, bottom } = padding;
    // Increase border_radius when smoothing is on.
    // Read global settings once to avoid repeated GSettings deserializations.
    let adjustedBorderRadius = borderRadius;
    const globalCfg = getPref('global-rounded-corner-settings');
    if (globalCfg !== null) {
        adjustedBorderRadius *= 1.0 + globalCfg.smoothing;
    }
    actor.style = `padding: ${SHADOW_PADDING}px;`;
    const child = actor.firstChild;
    const hideShadowForMaximizedFullscreen = !getPref('keep-shadow-for-maximized-fullscreen') &&
        (win.maximizedHorizontally ||
            win.maximizedVertically ||
            win.fullscreen);
    const newChildStyle = hideShadowForMaximizedFullscreen
        ? 'opacity: 0;'
        // The white box is inset 2px (concentric, radius - 2) so its antialiased edge (which the clip effect removes)
        // sits under the window instead of leaving a 1px gap in the shadow at its edge.
        : `background: white;
               border-radius: ${Math.max(0, adjustedBorderRadius - 2)}px;
               ${boxShadowCss(shadow)};
               margin: ${top + 2}px
                       ${right + 2}px
                       ${bottom + 2}px
                       ${left + 2}px;`;
    // Only update style and queue a redraw when the style actually changed.
    if (child.style !== newChildStyle) {
        child.style = newChildStyle;
        child.queue_redraw();
    }
}
/**
 * Check whether a window should have rounded corners.
 *
 * @param win - The window to check.
 * @returns Whether the window should have rounded corners.
 */
export async function shouldEnableEffect(win) {
    // Skip rounded corners for the DING (Desktop Icons NG) extension.
    //
    // https://extensions.gnome.org/extension/2087/desktop-icons-ng-ding/
    if (win.gtkApplicationId === 'com.rastersoft.ding') {
        return false;
    }
    // Skip blacklisted applications.
    if (win.wmClass === null) {
        logDebug(`Warning: wm_class_instance of ${win}: ${win.title} is null`);
        return false;
    }
    // handles blacklist / whitelist
    const isException = getPref('blacklist').includes(win.wmClass);
    const enableExceptions = getPref('whitelist');
    if (isException !== enableExceptions) {
        return false;
    }
    // Only apply the effect to normal windows (skip menus, tooltips, etc.)
    if (win.windowType !== Meta.WindowType.NORMAL &&
        win.windowType !== Meta.WindowType.DIALOG &&
        win.windowType !== Meta.WindowType.MODAL_DIALOG) {
        return false;
    }
    // Skip libhandy/libadwaita applications according to settings.
    const appType = win._appType ?? (await getAppType(win));
    win._appType = appType; // Cache the result.
    logDebug(`Check Type of window:${win.wmClass} => ${appType}`);
    if (getPref('skip-libadwaita-app') &&
        appType === 'LibAdwaita' &&
        !isException) {
        return false;
    }
    if (getPref('skip-libhandy-app') &&
        appType === 'LibHandy' &&
        !isException) {
        return false;
    }
    // Skip maximized/fullscreen windows according to settings.
    const maximized = win.maximizedHorizontally || win.maximizedVertically;
    const fullscreen = win.fullscreen;
    const cfg = getRoundedCornersCfg(win);
    return (!(maximized || fullscreen) ||
        (maximized && !fullscreen && cfg.keepRoundedCorners.maximized) ||
        (fullscreen && cfg.keepRoundedCorners.fullscreen));
}
/**
 * Check if a window is Chromium/Electron-based.
 *
 * @param win - The window to check.
 * @returns whether the application uses Chromium.
 */
export async function isChromium(win) {
    // biome-ignore lint/suspicious/noEqualsToNull: matching both null and undefined is intended.
    if (win._isChromium != null)
        return win._isChromium;

    const wmClass = (win.wmClass || '').toLowerCase();
    const appId = (win.gtkApplicationId || '').toLowerCase();
    const knownChromium = [
        'google-chrome', 'chrome', 'chromium', 'brave-browser', 'brave',
        'code', 'electron', 'microsoft-edge', 'edge', 'antigravity',
        'slack', 'discord', 'spotify', 'obsidian', 'cursor'
    ];
    if (knownChromium.some(k => wmClass.includes(k) || appId.includes(k))) {
        win._isChromium = true;
        return true;
    }

    return await withProcMaps(win, contents => {
        const hasChromiumShm = contents.includes('/dev/shm/.org.chromium.Chromium') ||
                               contents.includes('chrome-sandbox') ||
                               contents.includes('libcef.so');
        win._isChromium = hasChromiumShm;
        logDebug(win.wmClass, 'chromium', hasChromiumShm);
        return hasChromiumShm;
    }, () => {
        win._isChromium = false;
        return false;
    });
}
/**
 * Get the type of the application (LibHandy/LibAdwaita/Other).
 *
 * @param win - The window to get the type of.
 * @returns the type of the application.
 */
function getAppType(win) {
    return withProcMaps(win, contents => {
        if (contents.includes('libhandy-1.so')) {
            return 'LibHandy';
        }
        if (contents.includes('libadwaita-1.so')) {
            return 'LibAdwaita';
        }
        return 'Other';
    }, () => 'Other');
}
/**
 * Read /proc/{pid}/maps of a window and process the contents.
 * Suppresses permission errors and logs the rest.
 *
 * @param win - The window to read the maps from.
 * @param successCb - The function to run on the read contents.
 * @param errorCb - The value to run in case of an error.
 * @returns the result of the callback.
 */
async function withProcMaps(win, successCb, errorCb) {
    try {
        const contents = await readFile(`/proc/${win.get_pid()}/maps`);
        return successCb(contents);
    }
    catch (e) {
        if (e instanceof Gio.IOErrorEnum &&
            e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.PERMISSION_DENIED)) {
            logDebug(`Permission denied reading /proc maps for ${win.wmClass}`);
        }
        else {
            logError(e);
        }
        return errorCb();
    }
}
