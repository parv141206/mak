#version 440
// mak liquid glass surface: one pass that draws the soft drop shadow (outside the shape
// only, so it never greys the translucent body), the tinted body, an optional lensing band
// along the edge (only when the compositor's hyprglass is not already refracting the
// layer) and the thin specular rim lit from the top, on top of the compositor's backdrop
// blur.
//
// Idea of an SDF-driven edge band with a directional glow inspired by the Quickintosh
// LiquidGlass shader (GPL-3.0, github.com/quickintosh) — rewritten for a rounded box with
// pixel-space parameters and no scene texture (the compositor provides the backdrop).

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 size;        // effect size in px (body + 2 * pad)
    float pad;        // shadow margin around the body in px
    float radius;     // corner radius in px
    float smoothing;  // 0 = circular corners, 1 = continuous (squircle-like) corners
    float rim;        // specular rim strength 0..1
    float band;       // lensing band strength 0..1
    float bandWidth;  // lensing band width in px
    float dark;       // 0 light appearance, 1 dark
    float shadowA;    // drop shadow peak alpha (keep < the compositor's ignore_alpha)
    float shadowBlur; // drop shadow reach in px
    float shadowY;    // drop shadow y offset in px
    vec4 fill;        // body colour, straight alpha
    vec4 border;      // hairline colour, straight alpha
};

// rounded box with a superellipse-ish corner (p-norm) so corners read as Apple's
// continuous curves rather than circles
float sdBox(vec2 p, vec2 b, float r, float n) {
    vec2 q = abs(p) - b + r;
    vec2 m = max(q, 0.0);
    float len = pow(pow(m.x, n) + pow(m.y, n), 1.0 / n);
    return len + min(max(q.x, q.y), 0.0) - r;
}

void main() {
    vec2 body = size - 2.0 * pad;
    vec2 half_ = body * 0.5;
    vec2 p = qt_TexCoord0 * size - pad - half_;
    float r = min(radius, min(half_.x, half_.y));
    // continuous corners on rounded rectangles; pills and circles keep true round caps
    float capped = smoothstep(0.86, 0.98, r / max(1.0, min(half_.x, half_.y)));
    float n = mix(2.0, 2.6, smoothing * (1.0 - capped));
    float d = sdBox(p, half_, r, n);           // < 0 inside
    float cov = clamp(0.5 - d, 0.0, 1.0);      // 1px anti-aliased coverage

    // ── drop shadow (outside only) ─────────────────────────────────
    float sh = 0.0;
    if (shadowA > 0.0) {
        float ds = sdBox(p - vec2(0.0, shadowY), half_, r, n);
        float t = clamp((ds + shadowBlur * 0.25) / (shadowBlur * 1.25), 0.0, 1.0);
        sh = shadowA * (1.0 - t) * (1.0 - t);
        // tight contact line, like macOS' 0 0 1px ring
        sh += shadowA * 0.6 * (1.0 - smoothstep(0.0, 2.0, d));
        sh *= (1.0 - cov);
    }
    if (cov <= 0.0) { fragColor = vec4(0.0, 0.0, 0.0, sh * qt_Opacity); return; }
    float inside = max(-d, 0.0);

    // outward normal of the nearest edge
    vec2 q = abs(p) - half_ + r;
    vec2 nrm;
    if (q.x > 0.0 && q.y > 0.0) nrm = normalize(q) * sign(p);
    else nrm = (q.x > q.y) ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));

    vec2 L = normalize(vec2(-0.35, -0.94));    // light from the top, slightly left (y grows down)
    float facing = dot(nrm, L);                // 1 on the lit edge, -1 opposite

    vec3 col = fill.rgb;
    float a = fill.a;

    // lensing band: the backdrop is magnified/brightened towards the rim
    if (band > 0.0) {
        float b = 1.0 - smoothstep(0.0, bandWidth, inside);
        b = b * b * band;
        float lit = 0.5 + 0.5 * facing;
        float bandAmt = b * mix(0.18 + 0.18 * lit, 0.05 + 0.08 * lit, dark);
        col = mix(col, vec3(1.0), bandAmt);
        a = max(a, a + bandAmt * 0.3);
    }

    // Tahoe rim, two device pixels: the outermost one is the hairline (`border`: a faint
    // dark line over hyprglass, which separates the glass from bright backdrops), and just
    // inside it a 1px specular line, brightest where the edge faces the light (top-left),
    // still clearly there on the far side (bottom-right catches a reflection), never grey.
    float hair = 1.0 - smoothstep(0.0, 1.0, inside);
    float rimMask = smoothstep(0.3, 1.0, inside) * (1.0 - smoothstep(1.0, 1.9, inside));   // ~1px, thin
    float lit = pow(max(facing, 0.0), 1.1);
    float back = pow(max(-facing, 0.0), 2.0);
    float spec = rimMask * rim * (0.5 + 0.5 * lit + 0.35 * back);
    float specA = clamp(spec * mix(0.50, 0.40, dark), 0.0, 1.0);   // subtle: the lens carries the edge
    // soft inner glow just inside the lit edge (the "thickness" of the glass)
    float glow = (1.0 - smoothstep(1.5, 8.0, inside)) * lit * rim * mix(0.04, 0.025, dark);

    col = mix(col, border.rgb, hair * border.a);
    a = mix(a, max(a, border.a), hair);

    // composite rim + glow (white) over the body, premultiplied maths in straight form
    float wA = clamp(specA + glow, 0.0, 1.0);
    float outA = wA + a * (1.0 - wA);
    vec3 outC = outA > 0.0 ? (vec3(1.0) * wA + col * a * (1.0 - wA)) / outA : col;

    float bodyA = clamp(outA, 0.0, 1.0) * cov;
    // shadow behind the body's anti-aliased edge
    float finalA = bodyA + sh * (1.0 - bodyA);
    vec3 premul = outC * bodyA;
    fragColor = vec4(premul, finalA) * qt_Opacity;
}
