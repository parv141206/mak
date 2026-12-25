import QtQuick
import qs.theme

// Control Center slider, macOS Tahoe style: a slim knobless track with the value filled
// in, a small glyph at each end. The whole row is the hit area (drag, click, scroll).
Item {
    id: sl
    property real value: 0.5            // 0..1
    property string icon: "sun.small"   // left (minimum) glyph
    property int iconLevel: -1
    property string maxIcon: ""         // right glyph ("" = none)
    property int maxIconLevel: -1
    signal moved(real v)
    implicitHeight: 22

    readonly property real shown: dragging ? dragValue : value
    property bool dragging: ma.pressed
    property real dragValue: 0
    readonly property color glyph: Theme.dark ? Qt.rgba(1, 1, 1, 0.85) : Qt.rgba(0, 0, 0, 0.6)

    Symbol {
        id: lo
        anchors.verticalCenter: parent.verticalCenter
        size: 16
        name: sl.icon
        level: sl.iconLevel
        color: sl.glyph
    }
    Symbol {
        id: hi
        visible: sl.maxIcon !== ""
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        size: 18
        name: sl.maxIcon
        level: sl.maxIconLevel
        color: sl.glyph
    }

    Rectangle {
        id: track
        anchors.left: lo.right
        anchors.leftMargin: 10
        anchors.right: hi.visible ? hi.left : parent.right
        anchors.rightMargin: hi.visible ? 10 : 0
        anchors.verticalCenter: parent.verticalCenter
        height: ma.containsMouse || sl.dragging ? 12 : 10
        Behavior on height { NumberAnimation { duration: 120 } }
        radius: height / 2
        color: Theme.dark ? Qt.rgba(1, 1, 1, 0.2) : Qt.rgba(0, 0, 0, 0.1)

        Rectangle {
            height: parent.height
            width: Math.max(parent.height, parent.width * sl.shown)
            radius: height / 2
            color: Theme.dark ? Qt.rgba(1, 1, 1, 0.92) : Qt.rgba(1, 1, 1, 1)
            border.width: Theme.dark ? 0 : 0.5
            border.color: Qt.rgba(0, 0, 0, 0.08)
            Behavior on width { enabled: !sl.dragging; NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        }
    }

    MouseArea {
        id: ma
        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        function valAt(x) { return Math.max(0, Math.min(1, (x - track.x) / track.width)); }
        onPressed: m => { sl.dragValue = valAt(m.x); sl.moved(sl.dragValue); }
        onPositionChanged: m => { if (pressed) { sl.dragValue = valAt(m.x); sl.moved(sl.dragValue); } }
        onWheel: w => sl.moved(Math.max(0, Math.min(1, sl.value + (w.angleDelta.y > 0 ? 0.05 : -0.05))))
    }
}
