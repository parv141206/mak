import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

// macOS-style volume / brightness OSD (namespace mak-osd): a small glass pill under the
// menu bar at the top right (Tahoe/Golden Gate), or the classic centred square (Mojave).
// Shown via IPC (`osd volume` / `osd brightness`) after a key changes the value, and
// automatically when the sink volume changes.
PanelWindow {
    id: osd
    required property var modelData
    required property var ipc
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]
    readonly property bool classic: Theme.version === "mojave"

    property string kind: "volume"
    property bool shown: false
    property real progress: shown ? 1 : 0
    Behavior on progress { NumberAnimation { duration: osd.shown ? 160 : 320; easing.type: Easing.OutCubic } }

    visible: primary && progress > 0
    color: "transparent"
    anchors { top: !classic; right: !classic; bottom: classic }
    margins { top: 6; right: 8; bottom: classic ? 140 : 0 }
    implicitWidth: classic ? 200 : 300
    implicitHeight: classic ? 200 : 62
    exclusionMode: ExclusionMode.Normal
    exclusiveZone: 0
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "mak-osd"
    mask: Region {}   // never takes input

    readonly property real value: kind === "volume" ? (System.muted ? 0 : System.volume) : System.brightness
    readonly property string icon: kind === "volume" ? (System.muted || System.volume <= 0.001 ? "speaker.slash" : "speaker") : "sun"

    function show(k) {
        kind = k;
        if (k === "brightness") System.refreshBrightness();
        shown = true;
        hideTimer.restart();
    }
    Timer { id: hideTimer; interval: 1600; onTriggered: osd.shown = false }

    Connections {
        target: osd.ipc
        function onOsd(k) { osd.show(k); }
    }
    // volume changed by anything (keys, other apps): show it, but not at startup
    property bool armed: false
    Timer { running: true; interval: 1500; onTriggered: osd.armed = true }
    Connections {
        target: System
        function onVolumeChanged() { if (osd.armed && System.hasAudio && !Popups.ccOpen) osd.show("volume"); }
        function onMutedChanged() { if (osd.armed && System.hasAudio && !Popups.ccOpen) osd.show("volume"); }
    }

    // ── Tahoe / Golden Gate: pill ───────────────────────────────────
    Glass {
        visible: !osd.classic
        width: 290
        height: 52
        anchors.right: parent.right
        // below any notification banners (they share the top-right corner)
        y: 2 + Math.min(Notifs.banners.count, 4) * 92 - 10 * (1 - osd.progress)
        Behavior on y { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
        opacity: osd.progress
        radius: 26
        fillColor: Theme.tahoe ? Theme.glassTint : (Theme.dark ? Qt.rgba(0.13, 0.13, 0.14, 0.6) : Qt.rgba(0.97, 0.97, 0.98, 0.66))
        shadowBlur: 20
        shadowY: 5

        Text {
            x: 18; y: 8
            text: osd.kind === "volume" ? "Sound" : "Display"
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 12
            font.weight: Font.DemiBold
        }
        Symbol {
            x: 16
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 7
            size: 16
            name: osd.icon
            color: Theme.label2
        }
        Rectangle {
            id: track
            x: 40
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 13
            width: parent.width - 40 - 18
            height: 5
            radius: 2.5
            color: Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(0, 0, 0, 0.1)
            Rectangle {
                height: parent.height
                radius: parent.radius
                width: parent.width * Math.max(0, Math.min(1, osd.value))
                color: Theme.dark ? "white" : Qt.rgba(0, 0, 0, 0.72)
                Behavior on width { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
            }
        }
    }

    // ── Mojave: centred rounded square ──────────────────────────────
    Glass {
        visible: osd.classic
        anchors.fill: parent
        opacity: osd.progress
        radius: 18
        fillColor: Theme.dark ? Qt.rgba(0.12, 0.12, 0.12, 0.55) : Qt.rgba(0.9, 0.9, 0.9, 0.6)
        shadow: false
        Symbol {
            anchors.centerIn: parent
            anchors.verticalCenterOffset: -14
            size: 96
            name: osd.icon
            level: osd.kind === "volume" ? (osd.value <= 0.01 ? 0 : osd.value < 0.34 ? 1 : osd.value < 0.67 ? 2 : 3) : -1
            color: Theme.dark ? Qt.rgba(1, 1, 1, 0.85) : Qt.rgba(0, 0, 0, 0.7)
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 22
            spacing: 2
            Repeater {
                model: 16
                delegate: Rectangle {
                    required property int index
                    width: 8; height: 7
                    color: index < Math.round(osd.value * 16) ? (Theme.dark ? Qt.rgba(1, 1, 1, 0.9) : Qt.rgba(0, 0, 0, 0.75)) : (Theme.dark ? Qt.rgba(1, 1, 1, 0.18) : Qt.rgba(0, 0, 0, 0.15))
                }
            }
        }
    }
}
