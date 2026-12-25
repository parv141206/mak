import QtQuick
import qs.theme

// A menu bar item: content with the macOS selection pill on hover/press/open.
Item {
    id: b
    property bool active: false            // menu open
    property color pillColor: Qt.rgba(1, 1, 1, 0.2)
    property real padding: Theme.barItemPad
    property alias hovered: ma.containsMouse
    default property alias content: row.data
    signal clicked(var mouse)
    implicitWidth: row.implicitWidth + padding * 2
    implicitHeight: parent ? parent.height : 24

    Rectangle {
        anchors.centerIn: parent
        width: parent.width
        height: Math.min(parent.height - 6, 24)
        radius: Math.min(Theme.barItemRadius, height / 2)
        color: b.pillColor
        opacity: b.active || ma.pressed ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 90 } }
    }
    Row {
        id: row
        anchors.centerIn: parent
        spacing: 6
    }
    MouseArea {
        id: ma
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: m => b.clicked(m)
    }
}
