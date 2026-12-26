/**
 * @file Contains the implementation of handlers for various events that need
 * to be processed by the extension. Those handlers are bound to event signals
 * in effect_manager.ts.
 */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import { ClipShadowEffect } from '../effect/clip_shadow_effect.js';
import { RoundedCornersEffect } from '../effect/rounded_corners_effect.js';
import { CLIP_SHADOW_EFFECT, ROUNDED_CORNERS_EFFECT, SHADOW_PADDING, } from '../utils/constants.js';
import { logDebug } from '../utils/log.js';
import { getPref } from '../utils/settings.js';
import { hasMetaWindow } from '../utils/types.js';
import { destroyRim, updateRim } from './rim.js';
import { computeBounds, computeShadowActorOffset, computeWindowContentsOffset, getRoundedCornersCfg, getRoundedCornersEffect, isChromium, shouldEnableEffect, unwrapActor, updateShadowActorStyle, } from './utils.js';
/**
 * Per-actor queue lock to run event handlers one after another and avoid
 * needlessly refreshing the effect a lot of times.
 */
function withActorLock(actor, fn) {
    const prev = actor.rwcLock;
    const next = prev ? prev.then(() => fn(), () => fn()) : Promise.resolve().then(() => fn());
    actor.rwcLock = next.catch(err => {
        console.error(`[RWC ERROR in withActorLock for ${actor?.metaWindow?.wmClass}]:`, err);
    });
    return actor.rwcLock;
}
export function onAddEffect(actor) {
    return withActorLock(actor, async () => {
        try {
            logDebug(`Adding effect to ${actor?.metaWindow.wmClass}`);
            const win = actor.metaWindow;
            // Skip windows that already have the effect to prevent a memory leak
            const shouldHaveEffect = await shouldEnableEffect(win);
            const effect = getRoundedCornersEffect(actor);
            const hasEffect = effect && actor.rwcCustomData;
            logDebug(`[onAddEffect] ${win?.wmClass}: shouldHaveEffect=${shouldHaveEffect}, hasEffect=${Boolean(hasEffect)}, target=${unwrapActor(actor)?.constructor?.name}`);
            if (!shouldHaveEffect || hasEffect) {
                logDebug(`Skipping ${win.wmClass}`);
                return;
            }
            createEffect(actor);
        } catch (err) {
            console.error(`[RWC CRITICAL ERROR onAddEffect ${actor?.metaWindow?.wmClass}]:`, err);
        }
    });
}
/**
 * Create the effect on an actor.
 *
 * @param actor - The window actor to create the effect on.
 */
function createEffect(actor) {
    try {
        const target = unwrapActor(actor);
        logDebug(`[createEffect] ${actor?.metaWindow?.wmClass}: target=${target?.constructor?.name}, adding effect...`);
        const effect = new RoundedCornersEffect();
        target?.add_effect_with_name(ROUNDED_CORNERS_EFFECT, effect);
        logDebug(`[createEffect] ${actor?.metaWindow?.wmClass}: effect added! Target effects now: ${target?.get_effects?.()?.map(e => e.constructor?.name).join(',')}`);
        const shadow = createShadow(actor);
        // Bind properties of the window to the shadow actor.
        const propertyBindings = [];
        for (const prop of [
            'pivot-point',
            'translation-x',
            'translation-y',
            'scale-x',
            'scale-y',
            'visible',
        ]) {
            const binding = actor.bind_property(prop, shadow, prop, GObject.BindingFlags.SYNC_CREATE);
            propertyBindings.push(binding);
        }
        // Store shadow, app type, visible binding, so that we can access them later
        actor.rwcCustomData = {
            shadow,
            unminimizedTimeoutId: 0,
            propertyBindings,
        };
        // Make sure the effect is applied correctly.
        updateEffect(actor);
        logDebug(`[createEffect] ${actor?.metaWindow?.wmClass}: successfully finished!`);
    } catch (err) {
        console.error(`[RWC CRITICAL ERROR in createEffect for ${actor?.metaWindow?.wmClass}]:`, err);
    }
}
export function onRemoveEffect(actor) {
    const name = ROUNDED_CORNERS_EFFECT;
    unwrapActor(actor)?.remove_effect_by_name(name);
    // Unbind all properties
    for (const binding of actor.rwcCustomData?.propertyBindings || []) {
        binding.unbind();
    }
    destroyRim(actor);
    // Remove shadow actor
    const shadow = actor.rwcCustomData?.shadow;
    if (shadow) {
        shadow.get_constraints().forEach(constraint => {
            shadow.remove_constraint(constraint);
        });
        global.windowGroup.remove_child(shadow);
        shadow.clear_effects();
        shadow.destroy();
    }
    // Remove all timeout handler
    const timeoutId = actor.rwcCustomData?.unminimizedTimeoutId;
    if (timeoutId) {
        GLib.source_remove(timeoutId);
    }
    delete actor.rwcCustomData;
}
export function onMinimize(actor) {
    // Compatibility with "Compiz alike magic lamp effect".
    // When minimizing a window, disable the shadow to make the magic lamp effect
    // work.
    const magicLampEffect = actor.get_effect('minimize-magic-lamp-effect');
    const shadow = actor.rwcCustomData?.shadow;
    const roundedCornersEffect = getRoundedCornersEffect(actor);
    if (magicLampEffect && shadow && roundedCornersEffect) {
        logDebug('Minimizing with magic lamp effect');
        shadow.visible = false;
        roundedCornersEffect.enabled = false;
    }
}
export async function onUnminimize(actor) {
    // Compatibility with "Compiz alike magic lamp effect".
    // When unminimizing a window, wait until the effect is completed before
    // showing the shadow.
    const magicLampEffect = actor.get_effect('unminimize-magic-lamp-effect');
    const shadow = actor.rwcCustomData?.shadow;
    const roundedCornersEffect = getRoundedCornersEffect(actor);
    if (magicLampEffect && shadow && roundedCornersEffect) {
        shadow.visible = false;
        const timer = magicLampEffect.timerId;
        const id = timer.connect('new-frame', source => {
            // Wait until the effect is 98% completed
            if (source.get_progress() > 0.98) {
                logDebug('Unminimizing with magic lamp effect');
                shadow.visible = true;
                roundedCornersEffect.enabled = true;
                source.disconnect(id);
            }
        });
    }
    // Chromium has a bug where windows are sometimes unminimized to the
    // wrong location, and then move to the correct position shortly after.
    // This forces an effect refresh after the window has already moved to the
    // proper position; otherwise, the effect bounds would use the wrong one and
    // cut off a part of the window.
    //
    // See https://github.com/flexagoon/rounded-window-corners/issues/124
    if ((await isChromium(actor.metaWindow)) &&
        actor.rwcCustomData !== undefined) {
        const oldTimeout = actor.rwcCustomData.unminimizedTimeoutId;
        if (oldTimeout !== 0)
            GLib.source_remove(oldTimeout);
        actor.rwcCustomData.unminimizedTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            refreshRoundedCorners(actor);
            return GLib.SOURCE_REMOVE;
        });
    }
}
export function onRestacked() {
    for (const actor of global.get_window_actors()) {
        const shadow = actor.rwcCustomData?.shadow;
        if (!(actor.visible && shadow)) {
            continue;
        }
        global.windowGroup.set_child_below_sibling(shadow, actor);
    }
}
export const onSizeChanged = refreshRoundedCorners;
export const onFocusChanged = refreshShadow;
export const onSettingsChanged = refreshAllRoundedCorners;
/**
 * Create the shadow actor for a window.
 *
 * @param actor - The window actor to create the shadow actor for.
 */
function createShadow(actor) {
    const shadow = new St.Bin({
        name: 'Shadow Actor',
        child: new St.Bin({
            xExpand: true,
            yExpand: true,
        }),
    });
    shadow.firstChild.add_style_class_name('shadow');
    refreshShadow(actor);
    // We have to clip the shadow because of this issue:
    // https://gitlab.gnome.org/GNOME/gnome-shell/-/issues/4474
    shadow.add_effect_with_name(CLIP_SHADOW_EFFECT, new ClipShadowEffect());
    // Draw the shadow actor below the window actor.
    global.windowGroup.insert_child_below(shadow, actor);
    // Bind position and size between window and shadow
    for (let i = 0; i < 4; i++) {
        const constraint = new Clutter.BindConstraint({
            source: actor,
            coordinate: i,
            offset: 0,
        });
        shadow.add_constraint(constraint);
    }
    return shadow;
}
/**
 * Refresh the shadow actor for a window.
 *
 * @param actor - The window actor to refresh the shadow for.
 */
function refreshShadow(actor) {
    const win = actor.metaWindow;
    const shadow = actor.rwcCustomData?.shadow;
    if (!shadow)
        return;
    // Rebuilding a blurred St box-shadow is a CPU blur over the whole window, so doing it
    // on every focus change made app switching stutter. Keep one (focused) shadow texture
    // and only fade it for inactive windows; the style string is unchanged, so St reuses it.
    const focused = getPref('focused-shadow');
    const unfocused = getPref('unfocused-shadow');
    const { borderRadius, padding } = getRoundedCornersCfg(win);
    updateShadowActorStyle(win, shadow, borderRadius, focused, padding);
    const ratio = focused.opacity > 0 ? Math.min(1, unfocused.opacity / focused.opacity) : 1;
    shadow.remove_transition('opacity');
    shadow.ease({
        opacity: Math.round(255 * (win.appears_focused ? 1 : ratio)),
        duration: 150,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    });
}
/**
 * Refresh rounded corners state and settings for a window.
 *
 * @param actor - The window actor to refresh the rounded corners settings for.
 */
function refreshRoundedCorners(actor) {
    return withActorLock(actor, async () => {
        const win = actor.metaWindow;
        const shouldHaveEffect = await shouldEnableEffect(win);
        const windowInfo = actor.rwcCustomData;
        const effect = getRoundedCornersEffect(actor);
        const hasEffect = effect && windowInfo;
        // onAddEffect already skips windows that shouldn't have rounded corners.
        // This if statement is just for code readability to match the check for
        // onRemoveEffect below.
        if (!hasEffect && shouldHaveEffect) {
            createEffect(actor);
            // createEffect already calls updateEffect at the end,
            // so return here to avoid running the update twice.
            return;
        }
        if (hasEffect && !shouldHaveEffect) {
            onRemoveEffect(actor);
            return;
        }
        // Don'd do anything when the window doesn't have the effect and shouldn't have it.
        if (!hasEffect)
            return;
        updateEffect(actor);
    });
}
/**
 * Update effect uniforms and constraints for a window.
 *
 * @param actor - The window actor to update the effect for.
 */
function updateEffect(actor) {
    const win = actor.metaWindow;
    const windowInfo = actor.rwcCustomData;
    if (!windowInfo)
        return;
    const effect = getRoundedCornersEffect(actor);
    if (!effect)
        return;
    if (!effect.enabled) {
        effect.enabled = true;
    }
    const cfg = getRoundedCornersCfg(win);
    const windowContentOffset = computeWindowContentsOffset(win);
    // X11 windows inside a mutter frame (kitty, xterm…): the client area reaches the
    // effect with alpha 0 (the 24-bit client inside the 32-bit frame pixmap; mutter makes it
    // opaque later), so the border must not be masked by content alpha there.
    effect.contentAlphaMask = (win.get_client_type?.() === Meta.WindowClientType.X11 && win.decorated) ? 0 : 1;
    const bounds = computeBounds(actor, windowContentOffset);
    effect.useRim = true;
    effect.updateUniforms(cfg, bounds);
    try {
        const c = cfg.borderColor;   // [r, g, b, a] 0..1
        const inner = c ? `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3]})` : null;
        updateRim(actor, effect, inner, getPref('border-width'));
    } catch (e) {
        console.error('[mak rim]', e);
    }
    const shadow = windowInfo.shadow;
    // Place the shadow from the very rect the clip uses (in the window actor's space: the
    // clipped surface can sit offset inside it, as X11 frames do), so the shadow's cut-out
    // always matches the visible window instead of leaving a halo round it.
    let offsets = computeShadowActorOffset(windowContentOffset);
    try {
        const target = effect.actor ?? actor;
        const tx = target === actor ? 0 : target.x, ty = target === actor ? 0 : target.y;
        const left = tx + bounds.x1 - 1, top = ty + bounds.y1 - 1;
        const w = bounds.x2 - bounds.x1 + 1, h = bounds.y2 - bounds.y1 + 1;
        if (w > 0 && h > 0)
            offsets = [left - SHADOW_PADDING, top - SHADOW_PADDING,
                w + 2 * SHADOW_PADDING - actor.get_width(), h + 2 * SHADOW_PADDING - actor.get_height()];
    } catch (_e) {}
    const constraints = shadow.get_constraints();
    constraints.forEach((constraint, i) => {
        if (constraint instanceof Clutter.BindConstraint) {
            constraint.offset = offsets[i];
        }
    });
    refreshShadow(actor);
}
/** Refresh rounded corners settings for all windows. */
function refreshAllRoundedCorners() {
    for (const actor of global.get_window_actors()) {
        if (hasMetaWindow(actor)) {
            refreshRoundedCorners(actor);
        }
    }
}
