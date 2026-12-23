import QtQuick
import QtQuick.Effects

// A white single-colour SVG from assets/, tinted to `color`.
Item {
    id: icon

    property url source
    property color color: "white"

    // the software renderer has no shader effects: show the plain (white) SVG there
    readonly property bool fx: GraphicsInfo.api !== GraphicsInfo.Software

    implicitWidth: 16
    implicitHeight: 16

    Image {
        id: img
        anchors.fill: parent
        source: icon.source
        sourceSize: Qt.size(Math.ceil(icon.width * 2), Math.ceil(icon.height * 2))
        fillMode: Image.PreserveAspectFit
        smooth: true
        visible: !icon.fx
    }
    MultiEffect {
        anchors.fill: img
        visible: icon.fx
        source: img
        colorization: 1.0
        colorizationColor: icon.color
    }
}
