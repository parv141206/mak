pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.theme
import qs.services
import qs.components

// macOS Dock (namespace quickshell:dock): GNOME favourites + running apps, magnification,
// running dots, bounce on launch, trash. Autohide is off by default (it then reserves
// its space); `qs ipc call dock autohide` toggles it at runtime.
PanelWindow {
    id: dock
    required property var modelData
    screen: modelData

    // ── metrics (Tahoe: plate ≈ 1.5 × icon art, r = 24, 7 px above the screen edge) ──
    // the rice's icon size, shrunk to fit the screen when there are many apps
    readonly property int nApps: items.filter(i => i.kind !== "sep").length
    readonly property int nSeps: items.length - nApps
    readonly property real fitIcon: (width - 64) / (0.44 + nApps * 1.1 + 0.45 * nSeps)
    // Tahoe proportions: never below 48 px (the GNOME rice often runs a smaller dock)
    readonly property real icon: Math.max(28, Math.min(Math.max(48, Theme.dockIcon), Math.floor(fitIcon)))
    readonly property real maxScale: 1.6
    readonly property real spacing: Math.round(icon * 0.12)
    readonly property real padH: Math.round(icon * 0.25)
    readonly property real padV: Math.round(icon * 0.25)
    readonly property real bottomGap: 7
    readonly property real dockH: icon + padV * 2
    readonly property real headroom: icon * (maxScale - 1) + 48   // magnified icons + tooltip
    readonly property real sepW: Math.round(icon * 0.45)
    // corner radius of the plate; hyprglass draws the quickshell:dock region with r = 24
    readonly property real plateRadius: Theme.version === "mojave" ? 12 : 24

    readonly property bool autohide: Popups.dockAutohide
    property bool revealed: !autohide || dock.hovering || Popups.menuOpen !== "" || overlapFree
    property bool overlapFree: true
    readonly property real hideOffset: revealed ? 0 : dockH + bottomGap + 4

    anchors { bottom: true; left: true; right: true }
    implicitHeight: dockH + bottomGap + headroom
    exclusiveZone: autohide ? 0 : dockH + bottomGap
    color: "transparent"
    WlrLayershell.layer: WlrLayer.Top
    // "quickshell:dock": the (Quickintosh-patched) hyprglass gives this namespace, in region
    // mode, an analytic rounded plate (r 24) built from the blur region below, so only the
    // plate is glass: icons, dots and tooltips keep their own alpha.
    WlrLayershell.namespace: "quickshell:dock"
    BackgroundEffect.blurRegion: plateRegion
    Region {
        id: plateRegion
        // one pixel of bleed: hyprglass anti-aliases its plate just inside the region
        x: Math.round(bg.x) - 1
        y: Math.round(bg.y) - 1
        width: Math.round(bg.width) + 2
        height: Math.round(bg.height) + 2
        // Quickshell does not always resend a changed blur region: republish it
        onXChanged: republish.restart()
        onWidthChanged: republish.restart()
        onYChanged: republish.restart()
    }
    Timer {
        id: republish
        interval: 0
        onTriggered: { dock.BackgroundEffect.blurRegion = null; dock.BackgroundEffect.blurRegion = plateRegion; }
    }

    // input only over the dock (plus the magnified area while hovering), so the empty
    // part of the surface never eats clicks meant for windows
    mask: Region {
        item: dock.hovering ? magArea : (dock.revealed ? baseArea : edgeArea)
    }
    Item { id: baseArea; x: bg.x; y: bg.y; width: bg.width; height: bg.height + dock.bottomGap }
    Item { id: magArea; x: bg.x - dock.icon; y: 0; width: bg.width + dock.icon * 2; height: dock.height }
    Item { id: edgeArea; x: 0; y: dock.height - 2; width: dock.width; height: 2 }

    // ── model ───────────────────────────────────────────────────────
    property var favorites: []
    Process {
        id: favGet
        running: true
        command: ["gsettings", "get", "org.gnome.shell", "favorite-apps"]
        stdout: StdioCollector {
            onStreamFinished: {
                const ids = (text.match(/'([^']+)'/g) ?? []).map(s => s.slice(1, -1));
                dock.favorites = ids;
            }
        }
    }
    Process {
        running: true
        command: ["gsettings", "monitor", "org.gnome.shell", "favorite-apps"]
        stdout: SplitParser { onRead: _ => favGet.running = true }
    }
    // dry-run: gsettings is not written, so take the new list straight from the menu
    Connections {
        target: System
        function onFavoritesWritten(ids) { if (System.dryRun) dock.favorites = ids; }
    }

    // items: { kind: "app"|"sep"|"trash", key, entry, appId }
    readonly property var items: {
        // depend on the entry list: a rescan replaces (and destroys) entry objects
        const all = DesktopEntries.applications.values;
        const out = [];
        const keys = [];
        for (const fav of favorites) {
            const id = fav.replace(/\.desktop$/, "");
            const e = DesktopEntries.byId(id);
            if (!e) continue;
            keys.push(e.id.toLowerCase());
            out.push({ kind: "app", key: e.id.toLowerCase(), entry: e, appId: "" });
        }
        const extra = [];
        for (const appId of Hypr.runningIds) {
            const k = Hypr.keyFor(appId);
            const i = keys.indexOf(k);
            if (i >= 0) { out[i].appId = appId; continue; }
            if (extra.some(x => x.key === k)) continue;
            extra.push({ kind: "app", key: k, entry: Apps.entryFor(appId), appId: appId });
        }
        if (extra.length) out.push({ kind: "sep", key: "sep1" }, ...extra);
        out.push({ kind: "sep", key: "sep2" }, { kind: "trash", key: "trash" });
        return out;
    }

    // ── magnification ───────────────────────────────────────────────
    property real hoverX: -1000      // mouse x in base-layout coordinates
    property real hoverAmt: dock.hovering ? 1 : 0
    Behavior on hoverAmt { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }

    function baseWidth(kind) { return kind === "sep" ? sepW : icon; }
    // base-layout centre of item i
    function baseCentre(i) {
        let x = padH;
        for (let k = 0; k < i; k++) x += baseWidth(items[k]?.kind) + spacing;
        return x + baseWidth(items[i]?.kind) / 2;
    }
    readonly property real baseTotal: {
        let w = padH * 2;
        for (let k = 0; k < items.length; k++) w += baseWidth(items[k].kind) + (k ? spacing : 0);
        return w;
    }
    function scaleAt(centre) {
        if (hoverAmt <= 0) return 1;
        const d = Math.abs(hoverX - centre);
        const W = icon * 3.2;
        if (d >= W) return 1;
        const f = (Math.cos(Math.PI * d / W) + 1) / 2;
        return 1 + (maxScale - 1) * f * hoverAmt;
    }

    // ── background ──────────────────────────────────────────────────
    Glass {
        id: bg
        width: row.width
        height: dock.dockH
        x: (dock.width - width) / 2
        y: dock.height - dock.bottomGap - height + dock.hideOffset
        Behavior on y { NumberAnimation { duration: 320; easing.type: Easing.OutQuint } }
        radius: dock.plateRadius
        smoothing: 0
        traced: false
        // with hyprglass the plate is (almost) clear: the compositor does tint, blur,
        // refraction and the specular rim; without it, a frosted tint for Hyprland's blur
        fillColor: Theme.dockTint
        liquidFill: Theme.dockClear
        // over hyprglass its bevel and specular light draw the rim (a QML line would not
        // sit exactly on the compositor's rounded plate)
        borderColor: Theme.compositorGlass ? Qt.rgba(0, 0, 0, 0) : Theme.glassHair
        rim: Theme.compositorGlass ? 0 : (Theme.dark ? 0.75 : 1)
        shadowStrength: 0.7
        shadowBlur: 22
        shadowY: 5
    }

    // the all-round light edge of Tahoe's dock (hyprglass' bevel lights one side only)
    Glass {
        visible: Theme.compositorGlass
        x: bg.x + dock.rimInset; y: bg.y + dock.rimInset
        width: bg.width - 2 * dock.rimInset; height: bg.height - 2 * dock.rimInset
        radius: dock.plateRadius - dock.rimInset
        smoothing: 0
        shadow: false
        traced: false
        fillColor: Qt.rgba(0, 0, 0, 0)
        liquidFill: Qt.rgba(0, 0, 0, 0)
        borderColor: Theme.glassEdge
        rim: Theme.dark ? 0.8 : 1
    }
    property real rimInset: 0

    // hover tracking: a passive handler on the whole surface; the input mask limits it
    // to the dock (and the magnified area while hovering)
    HoverHandler {
        id: hh
        onPointChanged: {
            const baseLeft = (dock.width - dock.baseTotal) / 2;
            dock.hoverX = hovered ? point.position.x - baseLeft : -1000;
        }
        onHoveredChanged: if (!hovered) dock.hoverX = -1000
    }
    readonly property bool hovering: hh.hovered

    // ── icons ───────────────────────────────────────────────────────
    Row {
        id: row
        anchors.horizontalCenter: parent.horizontalCenter
        y: bg.y + dock.padV
        height: dock.icon
        spacing: dock.spacing
        leftPadding: dock.padH
        rightPadding: dock.padH

        Repeater {
            model: ScriptModel { values: dock.items; objectProp: "key" }
            delegate: Item {
                id: cell
                required property var modelData
                required property int index
                readonly property real s: dock.scaleAt(dock.baseCentre(index))
                readonly property bool isSep: modelData.kind === "sep"
                width: isSep ? dock.sepW : dock.icon * s
                height: dock.icon

                // separator
                Rectangle {
                    visible: cell.isSep
                    anchors.centerIn: parent
                    width: 1
                    height: dock.icon * 0.82
                    color: Theme.dark ? Qt.rgba(1, 1, 1, 0.22) : Qt.rgba(0, 0, 0, 0.16)
                }

                DockIcon {
                    visible: !cell.isSep
                    item: cell.modelData
                    size: dock.icon * cell.s
                    maxSize: dock.icon * dock.maxScale
                    anchors.bottom: parent.bottom
                    anchors.horizontalCenter: parent.horizontalCenter
                    showLabel: dock.hoverAmt > 0.5 && Popups.dockMenu === null
                    dotOffset: dock.padV * 0.5
                    onMenuRequested: Popups.openDockMenu(cell.modelData, cell.mapToItem(null, cell.width / 2, 0).x,
                                                         dock.bottomGap + dock.dockH + 8, dock.favorites, dock.screen)
                }
            }
        }
    }

    // ── autohide: hide while a window overlaps the dock area ─────────
    Connections {
        target: Hyprland
        enabled: dock.autohide
        function onRawEvent(ev) {
            if (/^(openwindow|closewindow|movewindow|changefloatingmode|fullscreen|workspace|activewindow|resizewindow)/.test(ev.name))
                overlapDebounce.restart();
        }
    }
    onAutohideChanged: overlap.running = autohide
    Timer { id: overlapDebounce; interval: 120; onTriggered: overlap.running = true }
    Process {
        id: overlap
        command: ["hyprctl", "-j", "clients"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const cl = JSON.parse(text);
                    const top = dock.screen.y + dock.screen.height - dock.dockH - dock.bottomGap;
                    const l = dock.screen.x + bg.x, r = l + bg.width;
                    const ws = Hyprland.monitorFor(dock.screen)?.activeWorkspace?.id;
                    dock.overlapFree = !cl.some(c => c.mapped && !c.hidden && c.workspace?.id === ws
                        && (c.at[1] + c.size[1]) > top && c.at[0] < r && (c.at[0] + c.size[0]) > l);
                } catch (e) { dock.overlapFree = true; }
            }
        }
    }
}
