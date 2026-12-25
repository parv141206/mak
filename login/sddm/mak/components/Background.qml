import QtQuick
import QtQuick.Effects

// Wallpaper, blurred and dimmed. The image is decoded at a reduced size before blurring: that both deepens the
// blur far beyond MultiEffect's 64px limit and keeps it cheap on 4K screens.
Item {
    id: bg

    property QtObject th
    property url source
    property url fallbackSource
    property real blurRadius: 64
    property real dim: 0.25
    property color dimColor: "black"

    clip: true

    // the software renderer has no shader effects: show the (downscaled, so still soft) image as is
    readonly property bool fx: GraphicsInfo.api !== GraphicsInfo.Software
    readonly property bool blurred: blurRadius > 0
    readonly property real downscale: blurred ? Math.min(12, 1 + blurRadius / 16) : 1
    readonly property real bleed: blurred ? Math.ceil(Math.min(blurRadius, 160) * th.s) : 0

    // shown only if neither the wallpaper nor the bundled default can be read
    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#241d4f" }
            GradientStop { position: 1.0; color: "#0e0c22" }
        }
    }

    Image {
        id: wall
        anchors.fill: parent
        anchors.margins: -bg.bleed
        source: bg.source
        fillMode: Image.PreserveAspectCrop
        sourceSize: Qt.size(Math.ceil(width / bg.downscale), Math.ceil(height / bg.downscale))
        asynchronous: false
        cache: false
        smooth: true
        visible: !bg.fx && status === Image.Ready
    }
    Image {
        id: fallbackWall
        anchors.fill: wall
        source: wall.status === Image.Error || String(bg.source) === "" ? bg.fallbackSource : ""
        fillMode: Image.PreserveAspectCrop
        sourceSize: wall.sourceSize
        asynchronous: false
        cache: false
        smooth: true
        visible: !bg.fx && wall.status !== Image.Ready && status === Image.Ready
    }

    readonly property Image shown: wall.status === Image.Ready ? wall : fallbackWall

    MultiEffect {
        anchors.fill: wall
        source: bg.shown
        visible: bg.fx && bg.shown.status === Image.Ready
        autoPaddingEnabled: false
        blurEnabled: bg.blurred
        blur: 1.0
        blurMax: Math.max(1, Math.min(64, Math.round(bg.blurRadius)))
        blurMultiplier: bg.blurRadius > 64 ? Math.min(2, (bg.blurRadius - 64) / 64) : 0
        saturation: bg.blurred ? 0.12 : 0
    }

    Rectangle {
        anchors.fill: parent
        color: bg.dimColor
        opacity: bg.dim
    }
}
