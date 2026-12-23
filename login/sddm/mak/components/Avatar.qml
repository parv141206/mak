import QtQuick
import QtQuick.Effects

// Round user picture. Falls back to the user's initials on a grey gradient (like macOS) when there is no
// readable picture, and to a silhouette when there is no name either (manual login).
Item {
    id: avatar

    property QtObject th
    property string iconPath
    property string displayName
    property bool selected: false
    property bool hovered: false

    readonly property string initials: {
        const words = avatar.displayName.trim().split(/[\s._-]+/).filter(w => w.length > 0);
        if (words.length === 0)
            return "";
        const first = words[0].charAt(0);
        const last = words.length > 1 ? words[words.length - 1].charAt(0) : "";
        return (first + last).toUpperCase();
    }
    // sddm hands out its generic face when the user has none; the initials look better than that silhouette
    // (the round mask needs shader effects, missing in the software renderer)
    readonly property bool usable: GraphicsInfo.api !== GraphicsInfo.Software && iconPath !== "" && iconPath.replace(/^file:\/\//, "").indexOf("/usr/share/sddm/faces/") !== 0
    readonly property bool hasImage: usable && img.status === Image.Ready

    implicitWidth: 96
    implicitHeight: 96

    Rectangle {
        id: fallback
        anchors.fill: parent
        radius: width / 2
        visible: !avatar.hasImage
        antialiasing: true
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#a9a9b0" }
            GradientStop { position: 1.0; color: "#69696f" }
        }
        Text {
            anchors.centerIn: parent
            visible: avatar.initials !== ""
            text: avatar.initials
            color: "white"
            font.family: avatar.th.font
            font.pixelSize: Math.round(parent.height * 0.4)
            font.weight: Font.Medium
        }
        Icon {
            anchors.centerIn: parent
            visible: avatar.initials === ""
            width: parent.width * 0.5
            height: width
            source: avatar.th.asset("user.svg")
            color: "white"
        }
    }

    Image {
        id: img
        anchors.fill: parent
        source: avatar.usable ? avatar.th.fileUrl(avatar.iconPath) : ""
        sourceSize: Qt.size(Math.ceil(avatar.width * 2), Math.ceil(avatar.height * 2))
        fillMode: Image.PreserveAspectCrop
        asynchronous: false
        cache: false
        smooth: true
        mipmap: true
        visible: false
    }
    Rectangle {
        id: mask
        width: img.width
        height: img.height
        radius: width / 2
        color: "black"
        antialiasing: true
        visible: false
        layer.enabled: true
        layer.smooth: true
    }
    MultiEffect {
        anchors.fill: img
        source: img
        visible: avatar.hasImage
        maskEnabled: true
        maskSource: mask
        maskThresholdMin: 0.5
        maskSpreadAtMin: 1.0
    }

    // hairline edge, accent ring when selected / hovered in the user list
    Rectangle {
        anchors.fill: parent
        anchors.margins: avatar.selected || avatar.hovered ? -4 * avatar.th.s : 0
        radius: width / 2
        color: "transparent"
        antialiasing: true
        border.width: avatar.selected || avatar.hovered ? Math.max(2, Math.round(2.5 * avatar.th.s)) : 1
        border.color: avatar.selected ? avatar.th.accent : avatar.hovered ? avatar.th.glassBorderStrong : Qt.rgba(1, 1, 1, 0.22)
        Behavior on anchors.margins { NumberAnimation { duration: 120 } }
    }
}
