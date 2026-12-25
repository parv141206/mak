import QtQuick
import qs.theme

// macOS menu bar battery glyph: rounded outline, nub, fill level, bolt when charging.
// With showPercent the level is written inside the glyph, like the GNOME mak rice.
Item {
    id: bat
    property real level: 1          // 0..1
    property bool charging: false
    property bool showPercent: false
    property color color: Theme.label
    readonly property bool low: level <= 0.1 && !charging
    implicitWidth: body.width + 3
    implicitHeight: 13

    Rectangle {
        id: body
        width: bat.showPercent ? 27 : 23; height: bat.showPercent ? 13 : 11.5
        anchors.verticalCenter: parent.verticalCenter
        radius: 4
        color: "transparent"
        border.width: 1
        border.color: Qt.rgba(bat.color.r, bat.color.g, bat.color.b, 0.42)
        Rectangle {
            x: 2; y: 2
            height: parent.height - 4
            width: Math.max(2, (parent.width - 4) * Math.max(0, Math.min(1, bat.level)))
            radius: 2.2
            color: bat.charging ? Theme.green : (bat.low ? Theme.red : (bat.showPercent ? Qt.rgba(bat.color.r, bat.color.g, bat.color.b, 0.32) : bat.color))
            Behavior on width { NumberAnimation { duration: 400; easing.type: Easing.OutCubic } }
        }
        Text {
            visible: bat.showPercent && !bat.charging
            anchors.centerIn: parent
            anchors.verticalCenterOffset: 0.5
            text: Math.round(bat.level * 100)
                        color: bat.color
            font.family: Theme.fontText
            font.pixelSize: 9
            font.weight: Font.Bold
            font.features: { "tnum": 1 }
        }
    }
    Rectangle {
        anchors.left: body.right
        anchors.leftMargin: 1
        anchors.verticalCenter: body.verticalCenter
        width: 1.8; height: 4.5
        radius: 0.9
        color: Qt.rgba(bat.color.r, bat.color.g, bat.color.b, 0.42)
    }
    Symbol {
        visible: bat.charging
        anchors.centerIn: body
        size: 11
        svgPath: "M13.5 2 L5 13.5 H11 L10 22 L19 10 H13 Z"
        color: "white"
    }
}
