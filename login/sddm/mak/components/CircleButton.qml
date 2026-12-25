import QtQuick
import QtQuick.Effects

// Round glass button with a label underneath (Sleep / Restart / Shut Down / Switch User).
// Keyboard: Tab to focus, Enter or Space to press.
Item {
    id: button

    property QtObject th
    property url icon
    property string label
    property real size: 44

    signal clicked()

    activeFocusOnTab: true
    implicitWidth: Math.max(size, caption.implicitWidth)
    implicitHeight: size + caption.anchors.topMargin + caption.implicitHeight

    Keys.onReturnPressed: button.clicked()
    Keys.onEnterPressed: button.clicked()
    Keys.onSpacePressed: button.clicked()

    Glass {
        id: disc
        th: button.th
        anchors.horizontalCenter: parent.horizontalCenter
        width: button.size
        height: button.size
        radius: width / 2
        hovered: area.containsMouse
        pressed: area.pressed
        focusRing: button.activeFocus
        scale: area.pressed ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: 90 } }

        Icon {
            anchors.centerIn: parent
            width: Math.round(button.size * 0.46)
            height: width
            source: button.icon
            color: button.th.fg
        }
    }

    Text {
        id: caption
        anchors.top: disc.bottom
        anchors.topMargin: Math.round(7 * button.th.s)
        anchors.horizontalCenter: parent.horizontalCenter
        text: button.label
        color: area.containsMouse || button.activeFocus ? button.th.fg : button.th.fgDim
        font.family: button.th.font
        font.pixelSize: Math.round(12 * button.th.s)
        font.weight: Font.Medium
        Behavior on color { ColorAnimation { duration: 120 } }
        layer.enabled: button.th.textShadow
        layer.effect: MultiEffect {
            shadowEnabled: true
            shadowColor: Qt.rgba(0, 0, 0, 0.45)
            shadowBlur: 0.4
            shadowVerticalOffset: 1
        }
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: button.clicked()
    }
}
