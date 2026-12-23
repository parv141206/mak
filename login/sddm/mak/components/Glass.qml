import QtQuick

// Translucent "glass" surface. The wallpaper behind is already blurred, so a tinted fill, a hairline edge and
// (for the tahoe style) a top sheen are enough to read as glass.
Rectangle {
    id: glass

    property QtObject th
    property bool hovered: false
    property bool pressed: false
    property bool focusRing: false

    color: glass.pressed ? th.glassPressed : glass.hovered ? th.glassHover : th.glass
    border.width: Math.max(1, Math.round(th.s))
    border.color: th.glassBorder
    antialiasing: true
    Behavior on color { ColorAnimation { duration: 140 } }

    Rectangle {
        anchors.fill: parent
        anchors.margins: glass.border.width
        radius: Math.max(0, glass.radius - glass.border.width)
        visible: glass.th.sheen > 0
        gradient: Gradient {
            GradientStop { position: 0.0; color: Qt.rgba(1, 1, 1, glass.th.sheen) }
            GradientStop { position: 0.55; color: Qt.rgba(1, 1, 1, 0) }
        }
    }

    // keyboard focus ring
    Rectangle {
        readonly property real gap: 3 * glass.th.s
        anchors.fill: parent
        anchors.margins: -gap
        radius: glass.radius + gap
        color: "transparent"
        border.width: Math.max(2, Math.round(2 * glass.th.s))
        border.color: glass.th.accent
        opacity: glass.focusRing ? 1 : 0
        visible: opacity > 0
        Behavior on opacity { NumberAnimation { duration: 120 } }
    }
}
