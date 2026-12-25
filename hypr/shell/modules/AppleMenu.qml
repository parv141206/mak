pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components

// The logo menu (About, System Settings, Sleep, Restart, Shut Down, Lock, Log Out) plus
// the About panel and the macOS confirmation alerts, on one overlay (namespace mak-menu).
PopupLayer {
    id: layer
    required property var modelData
    screen: modelData
    readonly property bool mine: Popups.menuScreen === null ? true : Popups.menuScreen === modelData
    readonly property bool menuShown: Popups.menuOpen === "apple" && mine
    readonly property bool dialogShown: Popups.dialog !== "" && mine
    open: menuShown || dialogShown
    namespace: "mak-menu"
    grabKeyboard: true
    openDuration: 120
    closeDuration: 160
    onDismissed: Popups.closeAll()

    // remember what was showing so the fade-out keeps its content
    property string shownDialog: ""
    Connections {
        target: Popups
        function onDialogChanged() { if (Popups.dialog !== "") layer.shownDialog = Popups.dialog; }
    }

    Item {
        anchors.fill: parent
        focus: true
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Escape) { Popups.closeAll(); e.accepted = true; return; }
            if (layer.menuShown) {
                if (e.key === Qt.Key_Down) { menu.move(1); e.accepted = true; }
                else if (e.key === Qt.Key_Up) { menu.move(-1); e.accepted = true; }
                else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { menu.trigger(menu.current); e.accepted = true; }
            } else if (layer.dialogShown && (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)) {
                alert.confirm(); e.accepted = true;
            }
        }
    }

    // ── the menu ─────────────────────────────────────────────────────
    MenuPanel {
        id: menu
        x: 8
        y: Theme.barHeight + (Theme.version === "mojave" ? 0 : 4)
        visible: layer.menuShown || (opacity > 0 && layer.shownDialog === "")
        opacity: layer.menuShown ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: layer.menuShown ? 90 : 180 } }
        minWidth: 240
        onVisibleChanged: if (visible) current = -1
        items: [
            { text: "About This PC", action: () => Popups.openDialog("about") },
            { separator: true },
            { text: "System Settings…", action: () => { Popups.closeAll(); System.openSettings(); } },
            { separator: true },
            { text: "Sleep", action: () => { Popups.closeAll(); System.sleep(); } },
            { text: "Restart…", action: () => Popups.openDialog("restart") },
            { text: "Shut Down…", action: () => Popups.openDialog("shutdown") },
            { separator: true },
            { text: "Lock Screen", shortcut: "⌃⌘Q", action: () => { Popups.closeAll(); Popups.locked = true; } },
            { text: "Log Out " + System.displayName + "…", shortcut: "⇧⌘Q", action: () => Popups.openDialog("logout") }
        ]
        // swallow clicks so they don't reach the dismiss area
        MouseArea { anchors.fill: parent; z: -1; onPressed: m => m.accepted = true }
    }

    // ── confirmation alert ───────────────────────────────────────────
    Glass {
        id: alert
        readonly property var texts: ({
            restart: ["Are you sure you want to restart your computer now?", "Restart"],
            shutdown: ["Are you sure you want to shut down your computer now?", "Shut Down"],
            logout: ["Are you sure you want to quit all applications and log out now?", "Log Out"]
        })
        readonly property var cur: texts[layer.shownDialog] ?? null
        visible: cur !== null && opacity > 0
        opacity: layer.dialogShown && cur !== null ? 1 : 0
        scale: layer.dialogShown ? 1 : 0.94
        Behavior on opacity { NumberAnimation { duration: 160 } }
        Behavior on scale { NumberAnimation { duration: 220; easing.type: Easing.OutBack; easing.overshoot: 1.4 } }
        width: 260
        height: alertCol.implicitHeight + 36
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -parent.height * 0.12
        radius: Theme.version === "mojave" ? 10 : 26
        fillColor: Theme.dark ? Qt.rgba(0.16, 0.16, 0.17, 0.82) : Qt.rgba(0.97, 0.97, 0.97, 0.84)
        shadowBlur: 40
        shadowY: 12
        MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }

        function confirm() {
            const d = layer.shownDialog;
            Popups.closeAll();
            if (d === "restart") System.restart();
            else if (d === "shutdown") System.shutdown();
            else if (d === "logout") System.logout();
        }

        Column {
            id: alertCol
            anchors.horizontalCenter: parent.horizontalCenter
            y: 22
            width: parent.width - 32
            spacing: 10
            Logo {
                size: 46
                color: Theme.label
                anchors.horizontalCenter: parent.horizontalCenter
            }
            Text {
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.WordWrap
                text: alert.cur?.[0] ?? ""
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 13
                font.weight: Font.Bold
            }
            Text {
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.WordWrap
                text: "Any unsaved changes in open apps may be lost."
                color: Theme.label2
                font.family: Theme.fontText
                font.pixelSize: 11
            }
            Item { width: 1; height: 4 }
            Row {
                spacing: 8
                anchors.horizontalCenter: parent.horizontalCenter
                PushButton { width: (alertCol.width - 8) / 2; text: "Cancel"; onClicked: Popups.closeAll() }
                PushButton { width: (alertCol.width - 8) / 2; text: alert.cur?.[1] ?? ""; primary: true; onClicked: alert.confirm() }
            }
        }
    }

    // ── About This PC ────────────────────────────────────────────────
    property var about: ({})
    Process {
        id: aboutProc
        running: layer.shownDialog === "about"
        command: ["sh", "-c", ". /etc/os-release 2>/dev/null; echo \"${PRETTY_NAME:-Linux}\"; uname -r; " +
            "grep -m1 'model name' /proc/cpuinfo | cut -d: -f2- | sed 's/^ *//'; " +
            "awk '/MemTotal/{printf \"%.0f GB\\n\", $2/1048576}' /proc/meminfo; cat /etc/hostname 2>/dev/null || hostname"]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.split("\n");
                layer.about = { os: l[0], kernel: l[1], cpu: l[2], mem: l[3], host: l[4] };
            }
        }
    }
    Glass {
        id: aboutPanel
        visible: opacity > 0
        opacity: layer.dialogShown && layer.shownDialog === "about" ? 1 : 0
        scale: opacity > 0.99 ? 1 : 0.96 + opacity * 0.04
        Behavior on opacity { NumberAnimation { duration: 200 } }
        width: 300
        height: aboutCol.implicitHeight + 56
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -parent.height * 0.08
        radius: Theme.version === "mojave" ? 10 : 26
        fillColor: Theme.dark ? Qt.rgba(0.14, 0.14, 0.15, 0.86) : Qt.rgba(0.98, 0.98, 0.98, 0.88)
        shadowBlur: 40
        shadowY: 12
        MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }

        Column {
            id: aboutCol
            anchors.horizontalCenter: parent.horizontalCenter
            y: 30
            width: parent.width - 48
            spacing: 6
            Logo { size: 72; color: Theme.label; anchors.horizontalCenter: parent.horizontalCenter }
            Item { width: 1; height: 8 }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                text: layer.about.host || "This PC"
                color: Theme.label
                font.family: Theme.fontDisplay
                font.pixelSize: 22
                font.weight: Font.Bold
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                text: layer.about.os ?? ""
                color: Theme.label2
                font.family: Theme.fontText
                font.pixelSize: 11
            }
            Item { width: 1; height: 10 }
            Repeater {
                model: [["Chip", layer.about.cpu], ["Memory", layer.about.mem], ["Kernel", layer.about.kernel], ["Desktop", "Hyprland · mak " + Theme.version]]
                delegate: Row {
                    required property var modelData
                    spacing: 8
                    anchors.horizontalCenter: parent?.horizontalCenter
                    Text { width: 70; horizontalAlignment: Text.AlignRight; text: parent.modelData[0]; color: Theme.label; font.family: Theme.fontText; font.pixelSize: 11; font.weight: Font.DemiBold }
                    Text { width: 170; elide: Text.ElideRight; text: parent.modelData[1] ?? ""; color: Theme.label2; font.family: Theme.fontText; font.pixelSize: 11 }
                }
            }
            Item { width: 1; height: 12 }
            PushButton {
                anchors.horizontalCenter: parent.horizontalCenter
                width: 120
                text: "More Info…"
                onClicked: { Popups.closeAll(); System.openSettings(); }
            }
        }
    }
}
