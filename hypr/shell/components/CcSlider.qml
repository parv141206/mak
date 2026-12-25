import QtQuick
import qs.theme

// Control Center slider: a thick rounded track with the value filled in white and the
// glyph inside the track, like macOS Sonoma/Tahoe. Drag or click anywhere; scroll works.
Item {
    id: sl
    property real value: 0.5            // 0..1
    property string icon: "sun.small"
    property int iconLevel: -1
    signal moved(real v)
    implicitHeight: 24

    readonly property real shown: dragging ? dragValue : value
    property bool dragging: ma.pressed
    property real dragValue: 0

    Rectangle {
        id: track
        anchors.fill: parent
        radius: height / 2
        color: Theme.dark ? Qt.rgba(1, 1, 1, 0.1) : Qt.rgba(0, 0, 0, 0.08)
        clip: true

        Rectangle {
            id: fill
            height: parent.height
            width: Math.max(parent.height, parent.height + (parent.width - parent.height) * sl.shown)
            radius: height / 2
            color: Theme.dark ? Qt.rgba(1, 1, 1, 0.92) : "white"
            Behavior on width { enabled: !sl.dragging; NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
            // knob edge
            Rectangle {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                width: parent.height; height: parent.height; radius: height / 2
                color: "white"
                border.width: 0.5
                border.color: Qt.rgba(0, 0, 0, 0.12)
            }
        }
        Symbol {
            anchors.verticalCenter: parent.verticalCenter
            x: 5
            size: parent.height - 9
            name: sl.icon
            level: sl.iconLevel
            color: Qt.rgba(0, 0, 0, 0.5)
        }
    }

    MouseArea {
        id: ma
        anchors.fill: parent
        preventStealing: true
        function valAt(x) { return Math.max(0, Math.min(1, (x - track.height / 2) / (track.width - track.height))); }
        onPressed: m => { sl.dragValue = valAt(m.x); sl.moved(sl.dragValue); }
        onPositionChanged: m => { if (pressed) { sl.dragValue = valAt(m.x); sl.moved(sl.dragValue); } }
        onWheel: w => sl.moved(Math.max(0, Math.min(1, sl.value + (w.angleDelta.y > 0 ? 0.05 : -0.05))))
    }
}
