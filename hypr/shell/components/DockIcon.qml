import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services

// One Dock tile: icon, running dot, name tooltip, launch bounce.
Item {
    id: t
    property var item                 // { kind, key, entry, appId }
    property real size: 48
    property real maxSize: 80
    property bool showLabel: false
    property real dotOffset: 4
    readonly property bool isTrash: item?.kind === "trash"
    readonly property var entry: item?.entry ?? null
    readonly property string appId: item?.appId ?? ""
    readonly property bool running: appId !== ""
    signal menuRequested()
    width: size
    height: size

    property bool trashFull: false
    Timer {
        running: t.isTrash
        interval: 10000
        repeat: true
        triggeredOnStart: true
        onTriggered: trashCheck.running = true
    }
    Process {
        id: trashCheck
        command: ["sh", "-c", "ls -A \"${XDG_DATA_HOME:-$HOME/.local/share}/Trash/files\" 2>/dev/null | head -c 1"]
        stdout: StdioCollector { onStreamFinished: t.trashFull = text.length > 0 }
    }

    Image {
        id: img
        width: t.size
        height: t.size
        y: -t.bounce
        source: t.isTrash ? Apps.iconPath(t.trashFull ? "user-trash-full" : "user-trash")
                          : Apps.iconPath(t.entry?.icon || t.appId)
        // render at the magnified size so it stays crisp while growing
        sourceSize: Qt.size(t.maxSize * 2, t.maxSize * 2)
        smooth: true
        mipmap: true
        asynchronous: false   // icon-theme lookups are not reliable off the GUI thread
        opacity: ma.pressed ? 0.75 : 1
    }

    // running indicator
    Rectangle {
        visible: t.running
        width: 4; height: 4; radius: 2
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.bottom
        anchors.topMargin: t.dotOffset - 2
        color: Theme.dark ? Qt.rgba(1, 1, 1, 0.62) : Qt.rgba(0, 0, 0, 0.5)
    }

    // name tooltip above the icon
    Item {
        id: tip
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: img.top
        anchors.bottomMargin: 10
        width: label.implicitWidth + 22
        height: 26
        opacity: t.showLabel && ma.containsMouse ? 1 : 0
        visible: opacity > 0
        Behavior on opacity { NumberAnimation { duration: 120 } }
        Rectangle {
            anchors.fill: parent
            radius: Theme.version === "mojave" ? 5 : 9
            color: Theme.tooltipBg
            border.width: 0.5
            border.color: Theme.dark ? Qt.rgba(1, 1, 1, 0.12) : Qt.rgba(0, 0, 0, 0.1)
        }
        Text {
            id: label
            anchors.centerIn: parent
            text: t.isTrash ? "Trash" : (t.entry?.name ?? Apps.nameFor(t.appId))
            color: Theme.tooltipFg
            font.family: Theme.fontText
            font.pixelSize: 13
            font.weight: Font.Medium
        }
    }

    // ── bounce on launch ────────────────────────────────────────────
    property real bounce: 0
    property bool launching: false
    SequentialAnimation {
        id: bounceAnim
        loops: Animation.Infinite
        NumberAnimation { target: t; property: "bounce"; to: t.size * 0.42; duration: 300; easing.type: Easing.OutQuad }
        NumberAnimation { target: t; property: "bounce"; to: 0; duration: 300; easing.type: Easing.InQuad }
        PauseAnimation { duration: 60 }
    }
    function stopBounce() {
        launching = false;
        bounceAnim.loops = 1;   // finish the current hop, then rest
    }
    onRunningChanged: if (running && launching) stopBounce()
    Timer { id: bounceTimeout; interval: 6000; onTriggered: t.stopBounce() }
    property bool held: false
    // the Dock menu's Open / New Window go through here so the icon bounces too
    function launch() {
        if (!entry) return;
        Apps.launch(entry);
        if (!running) {
            launching = true;
            bounceAnim.loops = Animation.Infinite;
            bounceAnim.restart();
            bounceTimeout.restart();
        }
    }
    Connections {
        target: Popups
        function onLaunchFromDock(key) { if (key === t.item?.key) t.launch(); }
    }

    MouseArea {
        id: ma
        anchors.fill: img
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        // macOS: right-click, or press and hold, opens the app's Dock menu
        pressAndHoldInterval: 550
        onPressAndHold: m => { if (m.button === Qt.LeftButton) { t.held = true; t.menuRequested(); } }
        onPressed: m => { t.held = false; if (m.button === Qt.RightButton) t.menuRequested(); }
        onClicked: m => {
            if (m.button === Qt.RightButton || t.held) return;
            if (t.isTrash) {
                Quickshell.execDetached(["gio", "open", "trash:///"]);
                return;
            }
            if (m.button === Qt.LeftButton && t.running && Hypr.focusApp(t.appId)) return;
            t.launch();
        }
    }
}
