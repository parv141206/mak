import QtQuick
import QtQuick.Effects
import qs.theme

// A liquid glass surface: soft shadow + one shader pass (tinted body, lensing band,
// specular rim, hairline). The compositor blurs whatever is behind it (layer rule
// `blur` + `ignore_alpha` on the mak-* namespaces), so the body only needs to be
// translucent. Children go on top.
Item {
    id: g
    property real radius: Theme.popoverRadius
    property color fillColor: Theme.glassFill
    property color borderColor: Theme.glassBorder
    property real rim: Theme.glassRim
    property real band: Theme.glassBand
    property real bandWidth: Theme.glassBandWidth
    property bool shadow: true
    property real shadowStrength: 1
    property real shadowBlur: 28
    property real shadowY: 8

    // Keep the shadow under the layer's ignore_alpha (0.2) so the compositor does not
    // blur the area under the shadow.
    RectangularShadow {
        visible: g.shadow
        anchors.fill: parent
        radius: g.radius
        blur: g.shadowBlur
        spread: 0
        offset.y: g.shadowY
        color: Qt.rgba(0, 0, 0, (Theme.dark ? 0.17 : 0.11) * g.shadowStrength)
    }

    ShaderEffect {
        anchors.fill: parent
        fragmentShader: Qt.resolvedUrl("../shaders/glass.frag.qsb")
        property size size: Qt.size(width, height)
        property real radius: g.radius
        property real smoothing: Theme.cornerSmoothing
        property real rim: g.rim
        property real band: g.band
        property real bandWidth: g.bandWidth
        property real dark: Theme.dark ? 1 : 0
        property vector4d fill: Qt.vector4d(g.fillColor.r, g.fillColor.g, g.fillColor.b, g.fillColor.a)
        property vector4d border: Qt.vector4d(g.borderColor.r, g.borderColor.g, g.borderColor.b, g.borderColor.a)
    }
}
