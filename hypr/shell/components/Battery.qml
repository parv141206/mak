import QtQuick
import qs.theme

// macOS menu bar battery glyph: rounded outline, nub, fill level, bolt when charging.
Item {
    id: bat
    property real level: 1          // 0..1
    property bool charging: false
    property color color: Theme.label
    implicitWidth: 25
    implicitHeight: 12

    Rectangle {
        id: body
        width: 22; height: 11.5
        anchors.verticalCenter: parent.verticalCenter
        radius: 3.6
        color: "transparent"
        border.width: 1
        border.color: Qt.rgba(bat.color.r, bat.color.g, bat.color.b, 0.45)
        Rectangle {
            x: 2; y: 2
            height: parent.height - 4
            width: Math.max(1.5, (parent.width - 4) * Math.max(0, Math.min(1, bat.level)))
            radius: 1.8
            color: bat.charging ? Theme.green : (bat.level <= 0.1 ? Theme.red : bat.color)
            Behavior on width { NumberAnimation { duration: 400; easing.type: Easing.OutCubic } }
        }
    }
    Rectangle {
        anchors.left: body.right
        anchors.leftMargin: 1
        anchors.verticalCenter: body.verticalCenter
        width: 1.6; height: 4.2
        radius: 0.8
        color: Qt.rgba(bat.color.r, bat.color.g, bat.color.b, 0.45)
    }
    Symbol {
        visible: bat.charging
        anchors.centerIn: body
        size: 11
        svgPath: "M13.5 2 L5 13.5 H11 L10 22 L19 10 H13 Z"
        color: "white"
    }
}
