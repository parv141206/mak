import QtQuick
import qs.theme

// A liquid glass surface in one shader pass: soft drop shadow (outside the shape only),
// low-alpha tinted body, bright 1px specular rim, hairline. The compositor blurs and
// refracts whatever is behind it (hyprglass layer rules on the mak-* namespaces, or
// Hyprland blur with ignore_alpha as the fallback), so the body is just a light tint.
// When hyprglass is active the shader's own lensing band is off, so the edge is not
// refracted twice. Children go on top.
Item {
    id: g
    property real radius: Theme.popoverRadius
    property color fillColor: Theme.glassFill
    property color borderColor: Theme.glassBorder
    // over hyprglass every surface gets the same Tahoe rim (see glass.frag)
    property real rim: Theme.compositorGlass ? (Theme.dark ? 0.85 : 1) : Theme.glassRim
    property real band: Theme.compositorGlass ? 0 : Theme.glassBand
    property real bandWidth: Theme.glassBandWidth
    // 0 = circular corners (what hyprglass draws for region/shape glass), 1 = continuous
    property real smoothing: Theme.cornerSmoothing
    property bool shadow: true
    property real shadowStrength: 1
    property real shadowBlur: 30
    property real shadowY: 10

    // Over hyprglass (Theme.compositorGlass) the compositor draws the glass itself: tint,
    // blur, lens refraction at the rim and the specular light. The shape is then only a
    // clear fill just above the layers' mask threshold (0.03) plus a light hairline edge,
    // and no QML shadow, which the contour mask would trace as part of the glass.
    // traced: false for region-mask layers (the dock), whose shadow stays outside the glass.
    property bool traced: true
    readonly property bool liquid: Theme.compositorGlass
    property color liquidFill: Theme.clearFill
    readonly property color effFill: liquid ? liquidFill : fillColor
    readonly property color effBorder: liquid ? Theme.glassEdge : borderColor
    readonly property bool effShadow: shadow && !(liquid && traced)

    // Peak shadow alpha stays under the layers' ignore_alpha / glass mask threshold (0.2)
    // so the compositor never blurs or refracts the shadow area.
    readonly property real shadowAlpha: effShadow ? Math.min(0.18, (Theme.dark ? 0.16 : 0.10) * shadowStrength) : 0
    readonly property real pad: effShadow ? shadowBlur + Math.abs(shadowY) : 0

    ShaderEffect {
        x: -g.pad
        y: -g.pad
        width: g.width + g.pad * 2
        height: g.height + g.pad * 2
        fragmentShader: Qt.resolvedUrl("../shaders/glass.frag.qsb")
        property size size: Qt.size(width, height)
        property real pad: g.pad
        property real radius: g.radius
        property real smoothing: g.smoothing
        property real rim: g.rim
        property real band: g.band
        property real bandWidth: g.bandWidth
        property real dark: Theme.dark ? 1 : 0
        property real shadowA: g.shadowAlpha
        property real shadowBlur: Math.max(1, g.shadowBlur)
        property real shadowY: g.shadowY
        property vector4d fill: Qt.vector4d(g.effFill.r, g.effFill.g, g.effFill.b, g.effFill.a)
        property vector4d border: Qt.vector4d(g.effBorder.r, g.effBorder.g, g.effBorder.b, g.effBorder.a)
    }
}
