#version 440
// mak liquid glass surface: one pass that draws the tinted body, the lensing band along
// the edge (where real glass bends light and the blurred backdrop looks brighter) and the
// thin specular rim lit from the top-left, on top of the compositor's backdrop blur.
//
// Idea of an SDF-driven edge band with a directional glow inspired by the Quickintosh
// LiquidGlass shader (GPL-3.0, github.com/quickintosh) — rewritten for a rounded box with
// pixel-space parameters and no scene texture (the compositor provides the backdrop).

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 size;        // item size in px
    float radius;     // corner radius in px
    float smoothing;  // 0 = circular corners, 1 = continuous (squircle-like) corners
    float rim;        // specular rim strength 0..1
    float band;       // lensing band strength 0..1
    float bandWidth;  // lensing band width in px
    float dark;       // 0 light appearance, 1 dark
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
    vec2 half_ = size * 0.5;
    vec2 p = (qt_TexCoord0 - 0.5) * size;
    float r = min(radius, min(half_.x, half_.y));
    float n = mix(2.0, 2.6, smoothing);
    float d = sdBox(p, half_, r, n);           // < 0 inside
    float cov = clamp(0.5 - d, 0.0, 1.0);      // 1px anti-aliased coverage
    if (cov <= 0.0) { fragColor = vec4(0.0); return; }
    float inside = max(-d, 0.0);

    // outward normal of the nearest edge
    vec2 q = abs(p) - half_ + r;
    vec2 nrm;
    if (q.x > 0.0 && q.y > 0.0) nrm = normalize(q) * sign(p);
    else nrm = (q.x > q.y) ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));

    vec2 L = normalize(vec2(-0.55, -0.83));    // light from top-left (y grows down)
    float facing = dot(nrm, L);                // 1 on the lit edge, -1 opposite
    float lit = 0.5 + 0.5 * facing;

    vec3 col = fill.rgb;
    float a = fill.a;

    // lensing band: the backdrop is magnified/brightened towards the rim
    float b = 1.0 - smoothstep(0.0, bandWidth, inside);
    b = b * b * band;
    vec3 bandCol = mix(vec3(1.0), vec3(1.0), dark);
    float bandAmt = b * mix(0.22 + 0.22 * lit, 0.07 + 0.10 * lit, dark);
    col = mix(col, bandCol, bandAmt);
    a = max(a, a + bandAmt * 0.35);

    // soft top sheen
    float sheen = (1.0 - qt_TexCoord0.y) * mix(0.05, 0.025, dark) * band;
    col += sheen;

    // specular rim: both the lit edge and (weaker) the opposite edge catch light,
    // like the inner reflection of a glass slab
    float rimMask = 1.0 - smoothstep(0.35, 1.6, inside);
    float spec = rimMask * rim * (0.25 + 0.75 * pow(max(facing, 0.0), 1.5) + 0.35 * pow(max(-facing, 0.0), 2.0));
    col = mix(col, vec3(1.0), clamp(spec * mix(0.9, 0.55, dark), 0.0, 1.0));
    a = max(a, spec * 0.8);

    // hairline border (outermost pixel)
    float hair = 1.0 - smoothstep(0.0, 1.0, inside);
    col = mix(col, border.rgb, hair * border.a * (1.0 - spec));
    a = mix(a, max(a, border.a), hair);

    a = clamp(a, 0.0, 1.0) * cov * qt_Opacity;
    fragColor = vec4(col * a, a);
}
