pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.theme
import qs.services

// Mission Control–style overview (namespace mak-overview): live thumbnails of the windows
// on the current workspace fly from where they are into a grid over a dimmed, blurred
// backdrop, and fly back on close. Click a window to focus it; click empty space or Esc
// closes. `overview toggle` (3-finger swipe up).
//
// Blur: the compositor rule for mak-overview should be `blur = true` WITHOUT ignore_alpha
// and WITH Hyprland's layer fade, so the backdrop blur fades in/out with the layer instead
// of popping (the shell animates the thumbnails and the dim itself).
PanelWindow {
    id: ov
    required property var ipc
    screen: Quickshell.screens.find(s => s.name === Hyprland.focusedMonitor?.name) ?? Quickshell.screens[0] ?? null

    property bool open: false
    property real progress: 0
    property var wins: []        // [{ address, appId, title, x, y, w, h, toplevel }]
    property bool loading: false

    NumberAnimation on progress {
        id: anim
        running: false
        duration: 340
        easing.type: Easing.OutCubic
        onFinished: if (!ov.open) ov.mapped = false
    }
    property bool mapped: false

    visible: mapped
    color: "transparent"
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "mak-overview"
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    IpcHandler {
        target: "overview"
        function toggle(): void { ov.open ? ov.hide() : ov.show(); }
        function open(): void { ov.show(); }
        function close(): void { ov.hide(); }
    }

    // App Exposé: only this app's windows (from the Dock menu's "Show All Windows")
    property string appFilter: ""
    Connections {
        target: Popups
        function onExposeApp(appId) { ov.show(appId); }
    }

    function show(appId) {
        if (open || loading) return;
        appFilter = appId ?? "";
        Popups.closeAll();
        loading = true;
        clients.running = true;
    }
    function hide(focusAddr) {
        if (!open) return;
        open = false;
        anim.stop();
        anim.from = progress;
        anim.to = 0;
        anim.duration = 280;
        anim.easing.type = Easing.InOutCubic;
        anim.start();
        if (focusAddr)
            Hyprland.dispatch(Hyprland.usingLua ? "hl.dsp.focus({window=\"address:" + focusAddr + "\"})" : "focuswindow address:" + focusAddr);
    }

    Process {
        id: clients
        command: ["hyprctl", "-j", "clients"]
        stdout: StdioCollector {
            onStreamFinished: {
                ov.loading = false;
                let list = [];
                try { list = JSON.parse(text); } catch (e) { list = []; }
                const mon = Hyprland.focusedMonitor;
                const ws = mon?.activeWorkspace?.id;
                const tops = Hyprland.toplevels.values;
                const norm = a => String(a ?? "").replace(/^0x/, "");
                ov.wins = list.filter(c => c.mapped && !c.hidden && c.workspace?.id === ws
                                           && (ov.appFilter === "" || c.class === ov.appFilter))
                    .map(c => ({
                        address: c.address, appId: c.class, title: c.title,
                        x: c.at[0] - (mon?.x ?? 0), y: c.at[1] - (mon?.y ?? 0), w: c.size[0], h: c.size[1],
                        toplevel: tops.find(t => norm(t.address) === norm(c.address))?.wayland ?? null
                    }));
                ov.layout();
                ov.mapped = true;
                ov.open = true;
                anim.stop();
                anim.from = 0;
                anim.to = 1;
                anim.duration = 360;
                anim.easing.type = Easing.OutCubic;
                anim.start();
                keys.forceActiveFocus();
            }
        }
    }

    // grid slots: rows of equal height, each window fit inside its cell, never enlarged
    property var slots: []
    onWidthChanged: if (open) layout()
    function layout() {
        const n = wins.length;
        const out = [];
        if (n === 0) { slots = out; return; }
        const top = Theme.barHeight + 50, bottom = 110, side = 60;
        // the surface may not be sized yet on first open: use the screen
        const sw = width > 0 ? width : (screen?.width ?? 1280), sh = height > 0 ? height : (screen?.height ?? 720);
        const W = sw - side * 2, H = sh - top - bottom;
        const cols = Math.ceil(Math.sqrt(n * (W / H) / 1.5));
        const rows = Math.ceil(n / cols);
        const cw = W / cols, ch = H / rows;
        for (let i = 0; i < n; i++) {
            const r = Math.floor(i / cols);
            const inRow = r === rows - 1 ? n - r * cols : cols;
            const c = i - r * cols;
            const w = wins[i];
            const s = Math.min(1, (cw * 0.86) / w.w, (ch * 0.80) / w.h);
            const rowLeft = side + (W - inRow * cw) / 2;
            out.push({ x: rowLeft + c * cw + (cw - w.w * s) / 2, y: top + r * ch + (ch - w.h * s) / 2, s: s });
        }
        slots = out;
    }

    // backdrop: the wallpaper, blurred and dimmed, drawn by the shell so it fades in
    // smoothly with the gesture (no compositor blur popping in). It covers the real
    // windows while the thumbnails, which start exactly on top of them, fly to the grid.
    Item {
        anchors.fill: parent
        opacity: ov.progress
        visible: opacity > 0
        Image {
            id: wall
            anchors.fill: parent
            source: Wallpaper.source
            fillMode: Image.PreserveAspectCrop
            sourceSize: Qt.size(ov.width / 2, ov.height / 2)   // blurred anyway: half size is plenty
            asynchronous: true
            visible: false
        }
        MultiEffect {
            anchors.fill: parent
            source: wall
            blurEnabled: true
            blur: 0.55
            blurMax: 48
            saturation: 0.15
        }
        Rectangle { anchors.fill: parent; color: Qt.rgba(0, 0, 0, Theme.dark ? 0.3 : 0.18) }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: ov.open
        Keys.onEscapePressed: ov.hide()
        MouseArea { anchors.fill: parent; onClicked: ov.hide() }
    }

    Text {
        visible: ov.wins.length === 0
        anchors.centerIn: parent
        opacity: ov.progress
        text: "No Windows"
        color: Qt.rgba(1, 1, 1, 0.8)
        font.family: Theme.fontDisplay
        font.pixelSize: 22
        font.weight: Font.Medium
    }

    Repeater {
        model: ov.wins
        delegate: Item {
            id: thumb
            required property var modelData
            required property int index
            readonly property var slot: ov.slots[index] ?? { x: modelData.x, y: modelData.y, s: 1 }
            readonly property real p: ov.progress
            x: modelData.x + (slot.x - modelData.x) * p
            y: modelData.y + (slot.y - modelData.y) * p
            width: modelData.w * (1 + (slot.s - 1) * p)
            height: modelData.h * (1 + (slot.s - 1) * p)

            Rectangle {
                anchors.fill: parent
                anchors.margins: -4
                radius: Theme.windowRadius + 4
                color: "transparent"
                border.width: 3
                border.color: Theme.accent
                opacity: hover.containsMouse && ov.open ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: 120 } }
            }
            RectangularShadow {
                anchors.fill: parent
                radius: Theme.windowRadius
                blur: 30
                offset.y: 8
                color: Qt.rgba(0, 0, 0, 0.35 * ov.progress)
            }
            ScreencopyView {
                id: shot
                anchors.fill: parent
                captureSource: ov.mapped ? thumb.modelData.toplevel : null
                live: true
                layer.enabled: true
                layer.effect: MultiEffect {
                    maskEnabled: true
                    maskSource: roundMask
                    maskThresholdMin: 0.5
                    maskSpreadAtMin: 1.0
                }
            }
            Item {
                id: roundMask
                anchors.fill: parent
                layer.enabled: true
                visible: false
                Rectangle { anchors.fill: parent; radius: Theme.windowRadius; color: "black" }
            }
            Rectangle {
                // label under the window while hovered
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.top: parent.bottom
                anchors.topMargin: 10
                width: lbl.implicitWidth + 20
                height: 24
                radius: 12
                color: Qt.rgba(0, 0, 0, 0.45)
                opacity: hover.containsMouse && ov.open ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: 120 } }
                Text {
                    id: lbl
                    anchors.centerIn: parent
                    text: Apps.nameFor(thumb.modelData.appId)
                    color: "white"
                    font.family: Theme.fontText
                    font.pixelSize: 12
                    font.weight: Font.Medium
                }
            }
            MouseArea {
                id: hover
                anchors.fill: parent
                hoverEnabled: true
                onClicked: ov.hide(thumb.modelData.address)
            }
        }
    }
}
