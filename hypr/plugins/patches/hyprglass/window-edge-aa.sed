/float cornerAlpha  = 1.0 - smoothstep(-1.5, 0.5, cornerSdf);/a\
    // Use the gradient length so diagonal edges keep the same filter width as straight edges.\
    float edgeHalfPx = 0.88 * clamp(length(vec2(dFdx(cornerSdf), dFdy(cornerSdf))), 0.9, 1.2);\
    if (!hasMask) cornerAlpha = 1.0 - smoothstep(-edgeHalfPx, edgeHalfPx, cornerSdf);
/if (cornerSdf > 0.0) discard;/d
/float ring = .*smoothstep(-tail, -core, cornerSdf);/a\
#ifndef HYPRGLASS_FEATURE_CONTOUR\
        if (!hasMask && abs(cornerSdf + 0.5 * tail) < 0.5 * tail + edgeHalfPx) {\
            // Integrate the narrow highlight across the pixel footprint.\
            vec4 d = cornerSdf + edgeHalfPx * vec4(-0.75, -0.25, 0.25, 0.75);\
            ring = dot((1.0 - smoothstep(-core, 0.0, d)) * smoothstep(-tail, -core, d), vec4(0.15, 0.35, 0.35, 0.15));\
        }\
#endif
