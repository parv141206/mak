/** @file Binds the actual corner rounding shader to the windows. */
var _a;
import { GLSLEffect } from '../../compat/glslEffect.js';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import { readShader } from '../utils/file.js';
import { getPref } from '../utils/settings.js';
const [declarations, code] = await readShader(import.meta.url, 'shader/rounded_corners.frag');
class Uniforms {
    bounds = 0;
    clipRadius = 0;
    borderWidth = 0;
    borderColor = 0;
    borderedAreaBounds = 0;
    borderedAreaClipRadius = 0;
    exponent = 0;
    pixelStep = 0;
    contentAlphaMask = 0;
    texOrigin = 0;
}
export const RoundedCornersEffect = GObject.registerClass({
    GTypeName: 'MakRoundedCornersEffect',
}, class Effect extends GLSLEffect {
    /**
     * To store a uniform value, we need to know its location in the shader,
     * which is done by calling `this.get_uniform_location()`. This is
     * expensive, so we cache the location of uniforms when the shader is
     * created.
     */
    static uniforms = new Uniforms();
    constructor() {
        super();
        for (const k in Effect.uniforms) {
            Effect.uniforms[k] =
                this.get_uniform_location(k);
        }
    }
    _buildPipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, declarations, code, false);
    }
    /**
     * Update uniforms of the shader.
     * For more information, see the comments in the shader file.
     *
     * @param config - Rounded corners configuration
     * @param windowBounds - Bounds of the window without padding
     */
    updateUniforms(config, windowBounds) {
        // The edge lines are drawn by the rim actor (manager/rim.js) when it is in use.
        const borderWidth = this.useRim ? 0 : getPref('border-width');
        const borderColor = config.borderColor;
        const outerRadius = config.borderRadius;
        const { padding, smoothing } = config;
        const win = this.actor?.metaWindow || this.actor?.get_parent?.()?.metaWindow;
        const isMax = Boolean(win && (win.maximizedHorizontally || win.maximizedVertically));
        const maxOffset = isMax ? 1 : 0;
        const bounds = [
            windowBounds.x1 + padding.left + maxOffset,
            windowBounds.y1 + padding.top + maxOffset,
            windowBounds.x2 - padding.right - maxOffset,
            windowBounds.y2 - padding.bottom - maxOffset,
        ];
        const borderedAreaBounds = [
            bounds[0] + borderWidth,
            bounds[1] + borderWidth,
            bounds[2] - borderWidth,
            bounds[3] - borderWidth,
        ];
        let borderedAreaRadius = outerRadius - borderWidth;
        if (borderedAreaRadius < 0.001) {
            borderedAreaRadius = 0.0;
        }
        const pixelStep = [
            1 / this.actor.get_width(),
            1 / this.actor.get_height(),
        ];
        this._volKey = null;  // re-derive the texture mapping on the next paint
        // This is needed for squircle corners
        let exponent = smoothing * 10 + 2;
        let radius = outerRadius * 0.5 * exponent;
        const width = bounds[2] - bounds[0];
        const height = bounds[3] - bounds[1];
        const maxRadius = Math.min(width, height) * 0.5;
        if (radius > maxRadius) {
            exponent *= maxRadius / radius;
            radius = maxRadius;
        }
        borderedAreaRadius *= radius / outerRadius;
        this.clipRect = bounds;      // [x1, y1, x2, y2] in the effect actor's space
        this.clipRadius = radius;
        this.#setUniforms(bounds, radius, borderWidth, borderColor, borderedAreaBounds, borderedAreaRadius, pixelStep, exponent);
    }
    // The offscreen texture covers the actor's paint volume, not its allocation. When a
    // child surface reaches outside the window (Chromium's omnibox suggestions while
    // typing), the volume grows and its origin moves; mapping texture coordinates with
    // the allocation then put the corners in the wrong place (square top corners).
    // Map them with the volume actually painted, checked every paint (cheap).
    vfunc_paint_target(node, paintContext) {
        // Texture coordinates span the offscreen target, which Clutter sizes from the
        // actor's stage paint box enlarged for effects (clutter-actor.c
        // _clutter_actor_box_enlarge_for_effects: x2' = ceil(x2 + 0.75),
        // x1' = x2' - round(width) - 3; usually 2px left/top, 1px right/bottom). Map them
        // back to actor-local pixels exactly; otherwise the clip and the 1px border land
        // 1-2px off and stretch, which broke the border round the corners and squared
        // Chromium's corners when a child surface grew the paint volume.
        try {
            const actor = this.actor;
            const [okT, tw, th] = this.get_target_size();
            const pb = actor?.get_paint_box?.();
            const box = Array.isArray(pb) ? (pb[0] ? pb[1] : null) : pb;
            const aw = actor?.get_width?.() ?? 0, ah = actor?.get_height?.() ?? 0;
            if (okT && box && tw > 0 && th > 0 && aw > 0 && ah > 0) {
                // Everything in stage pixels, from the same paint box Clutter sized the
                // target with; the actor's own on-screen origin and scale take it back to
                // actor-local pixels. (The paint volume's origin is not reliable for X11
                // surfaces: it put the clip 6px inside kitty's real edge.)
                const [sx, sy] = actor.get_transformed_position();
                const [tsw, tsh] = actor.get_transformed_size();
                const kx = tsw / aw, ky = tsh / ah;          // stage px per local px
                const sw = box.x2 - box.x1, sh = box.y2 - box.y1;
                const ex1 = Math.ceil(box.x2 + 0.75) - Math.round(sw) - 3;
                const ey1 = Math.ceil(box.y2 + 0.75) - Math.round(sh) - 3;
                const key = `${ex1 - sx}|${ey1 - sy}|${tw}|${th}|${kx}|${ky}`;
                if (key !== this._volKey && kx > 0 && ky > 0) {
                    this._volKey = key;
                    const u = Effect.uniforms;
                    // p_local = tex * (tw / k) + (ex1 - sx) / k
                    this.set_uniform_float(u.pixelStep, 2, [kx / tw, ky / th]);
                    this.set_uniform_float(u.texOrigin, 2, [(ex1 - sx) / kx, (ey1 - sy) / ky]);
                }
            }
        } catch (_e) {}
        super.vfunc_paint_target(node, paintContext);
    }
    #setUniforms(bounds, radius, borderWidth, borderColor, borderedAreaBounds, borderedAreaRadius, pixelStep, exponent) {
        const uniforms = Effect.uniforms;
        this.set_uniform_float(uniforms.bounds, 4, bounds);
        this.set_uniform_float(uniforms.clipRadius, 1, [radius]);
        this.set_uniform_float(uniforms.borderWidth, 1, [borderWidth]);
        this.set_uniform_float(uniforms.borderColor, 4, borderColor);
        this.set_uniform_float(uniforms.borderedAreaBounds, 4, borderedAreaBounds);
        this.set_uniform_float(uniforms.borderedAreaClipRadius, 1, [
            borderedAreaRadius,
        ]);
        this.set_uniform_float(uniforms.pixelStep, 2, pixelStep);
        this.set_uniform_float(uniforms.texOrigin, 2, [0, 0]);
        this.set_uniform_float(uniforms.exponent, 1, [exponent]);
        this.set_uniform_float(uniforms.contentAlphaMask, 1, [this.contentAlphaMask ?? 1]);
        this.queue_repaint();
    }
});
