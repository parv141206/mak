import QtQuick

// Small glass pill: icon + text (+ chevron). Used for the session picker and the keyboard layout badge.
Item {
    id: pillButton

    property QtObject th
    property url icon
    property string text
    property bool chevron: false
    property bool open: false
    property real maxTextWidth: 260

    signal clicked()

    activeFocusOnTab: true
    implicitHeight: Math.round(30 * th.s)
    implicitWidth: row.implicitWidth + 2 * Math.round(12 * th.s)

    Keys.onReturnPressed: pillButton.clicked()
    Keys.onEnterPressed: pillButton.clicked()
    Keys.onSpacePressed: pillButton.clicked()

    Glass {
        th: pillButton.th
        anchors.fill: parent
        radius: pillButton.th.radius(height)
        hovered: area.containsMouse || pillButton.open
        pressed: area.pressed
        focusRing: pillButton.activeFocus
    }

    Row {
        id: row
        anchors.centerIn: parent
        spacing: Math.round(7 * pillButton.th.s)

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.round(pillButton.height * 0.5)
            height: width
            source: pillButton.icon
            color: pillButton.th.fgDim
        }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, pillButton.maxTextWidth)
            text: pillButton.text
            elide: Text.ElideRight
            color: pillButton.th.fg
            font.family: pillButton.th.font
            font.pixelSize: Math.round(13 * pillButton.th.s)
            font.weight: Font.Medium
        }
        Icon {
            anchors.verticalCenter: parent.verticalCenter
            visible: pillButton.chevron
            width: Math.round(pillButton.height * 0.42)
            height: width
            source: pillButton.th.asset("chevron-up.svg")
            color: pillButton.th.fgDim
            rotation: pillButton.open ? 180 : 0
            Behavior on rotation { NumberAnimation { duration: 160 } }
        }
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: pillButton.clicked()
    }
}
