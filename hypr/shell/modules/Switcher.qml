pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.theme
import qs.services
import qs.components

// ⌘Tab app switcher (namespace mak-switcher): a glass row of app icons in most-recently
// used order. `switcher next|prev` (keybinds) opens it / moves the selection; releasing
// the modifier (or Return / click) switches, Esc cancels.
PanelWindow {
    id: sw
    required property var ipc
    screen: Quickshell.screens.find(s => s.name === Hyprland.focusedMonitor?.name) ?? Quickshell.screens[0] ?? null

    property bool open: false
    property var apps: []        // [{ appId, address, name }]
    property int sel: 0
    property int pending: 0      // steps requested before the window list arrived
    property bool loading: false

    visible: open
    color: "transparent"
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "mak-switcher"
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    Connections {
        target: sw.ipc
        function onSwitcher(dir) { sw.step(dir); }
        function onSwitcherCommit() { sw.commit(); }
    }

    function step(dir) {
        if (!open && !loading) {
            loading = true;
            commitWhenLoaded = false;
            pending = dir;
            clients.running = true;
            return;
        }
        if (loading) { pending += dir; return; }
        if (apps.length) sel = (sel + dir + apps.length) % apps.length;
    }

    property bool commitWhenLoaded: false
    function commit() {
        if (loading) { commitWhenLoaded = true; return; }   // quick tap: switch straight away
        if (!open) return;
        const a = apps[sel];
        close();
        if (!a) return;
        Hyprland.dispatch(Hyprland.usingLua ? "hl.dsp.focus({window=\"address:" + a.address + "\"})" : "focuswindow address:" + a.address);
    }
    function close() { open = false; loading = false; commitWhenLoaded = false; }

    Process {
        id: clients
        command: ["hyprctl", "-j", "clients"]
        stdout: StdioCollector {
            onStreamFinished: {
                let list = [];
                try { list = JSON.parse(text); } catch (e) { list = []; }
                // one entry per app, ordered by its most recently focused window
                list = list.filter(c => c.mapped && c.class).sort((a, b) => a.focusHistoryID - b.focusHistoryID);
                const seen = {};
                const out = [];
                for (const c of list) {
                    const key = Hypr.keyFor(c.class);
                    if (seen[key]) continue;
                    seen[key] = true;
                    out.push({ appId: c.class, address: c.address, name: Apps.nameFor(c.class) });
                }
                sw.apps = out;
                sw.loading = false;
                if (out.length < 1) return;
                // first press selects the previous app, like macOS
                sw.sel = (sw.pending % out.length + out.length) % out.length;
                sw.open = true;
                if (sw.commitWhenLoaded) { sw.commitWhenLoaded = false; sw.commit(); return; }
                keys.forceActiveFocus();
            }
        }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: sw.open
        Keys.onReleased: e => {
            if (e.key === Qt.Key_Meta || e.key === Qt.Key_Super_L || e.key === Qt.Key_Super_R || e.key === Qt.Key_Alt) {
                sw.commit();
                e.accepted = true;
            }
        }
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Escape) { sw.close(); e.accepted = true; }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { sw.commit(); e.accepted = true; }
            else if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab) { sw.step(1); e.accepted = true; }
            else if (e.key === Qt.Key_Left || e.key === Qt.Key_Backtab) { sw.step(-1); e.accepted = true; }
        }
        // a click outside cancels
        MouseArea { anchors.fill: parent; onPressed: sw.close() }
    }

    readonly property real cell: Math.min(112, (width - 80) / Math.max(1, apps.length))
    readonly property real iconSize: cell * 0.78

    Glass {
        id: panel
        anchors.centerIn: parent
        width: row.width + 24
        height: sw.cell + 24 + 26
        radius: Theme.version === "mojave" ? 18 : 30
        fillColor: Theme.tahoe ? (Theme.dark ? Qt.rgba(0.07, 0.07, 0.08, 0.4) : Qt.rgba(0.99, 0.99, 1, 0.38)) : (Theme.dark ? Qt.rgba(0.13, 0.13, 0.14, 0.6) : Qt.rgba(0.95, 0.95, 0.96, 0.62))
        shadowBlur: 36
        shadowY: 10
        scale: sw.open ? 1 : 0.96
        Behavior on scale { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
        MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }

        Row {
            id: row
            x: 12
            y: 12
            Repeater {
                model: sw.apps
                delegate: Item {
                    id: tile
                    required property var modelData
                    required property int index
                    width: sw.cell
                    height: sw.cell
                    Rectangle {
                        anchors.fill: parent
                        radius: Theme.version === "mojave" ? 12 : 22
                        color: Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(0, 0, 0, 0.09)
                        visible: tile.index === sw.sel
                    }
                    Image {
                        anchors.centerIn: parent
                        width: sw.iconSize
                        height: sw.iconSize
                        sourceSize: Qt.size(sw.iconSize * 2, sw.iconSize * 2)
                        source: Apps.iconFor(tile.modelData.appId)
                        smooth: true
                        mipmap: true
                    }
                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        onEntered: sw.sel = tile.index
                        onClicked: { sw.sel = tile.index; sw.commit(); }
                    }
                }
            }
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 10
            text: sw.apps[sw.sel]?.name ?? ""
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 13
            font.weight: Font.Medium
        }
    }
}
