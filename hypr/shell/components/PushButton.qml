import QtQuick
import qs.theme

// macOS push button (alert style): rounded, accent fill when primary.
Item {
    id: b
    property string text: ""
    property bool primary: false
    signal clicked()
    implicitWidth: label.implicitWidth + 32
    implicitHeight: Theme.version === "mojave" ? 24 : 30

    Rectangle {
        anchors.fill: parent
        radius: Theme.version === "mojave" ? 5 : height / 2
        color: b.primary ? Theme.accent : (Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(0, 0, 0, 0.07))
        Rectangle {
            anchors.fill: parent
            radius: parent.radius
            color: ma.pressed ? Qt.rgba(0, 0, 0, 0.15) : "transparent"
        }
    }
    Text {
        id: label
        anchors.centerIn: parent
        text: b.text
        color: b.primary ? "white" : Theme.label
        font.family: Theme.fontText
        font.pixelSize: 13
        font.weight: Font.Medium
    }
    MouseArea {
        id: ma
        anchors.fill: parent
        onClicked: b.clicked()
    }
}
