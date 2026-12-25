pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// The Dock's right-click menu (namespace mak-menu, so it gets the menu glass): the app's
// open windows, Open / New Window, Options › Keep in Dock, Show All Windows, Quit.
// It opens above the icon, centred on it, like macOS.
PopupLayer {
    id: layer
    required property var modelData
    screen: modelData
    readonly property var dm: Popups.dockMenu
    readonly property bool mine: dm !== null && (Popups.menuScreen === null || Popups.menuScreen === modelData)
    open: mine
    namespace: "mak-menu"
    grabKeyboard: true
    openDuration: 140
    closeDuration: 160
    onDismissed: Popups.closeAll()

    // keep the last menu while fading out
    property var shown: null
    onDmChanged: if (dm !== null) { shown = dm; subOpen = false; menu.current = -1; }

    readonly property var item: shown?.item ?? null
    readonly property bool isTrash: item?.kind === "trash"
    readonly property var entry: item?.entry ?? null
    readonly property string appId: item?.appId ?? ""
    readonly property string appName: isTrash ? "Trash" : (entry?.name ?? Apps.nameFor(appId))
    readonly property var wins: appId !== "" ? Hypr.windowsOf(appId) : []
    readonly property string favId: entry ? entry.id + ".desktop" : ""
    readonly property var favs: shown?.favorites ?? []
    readonly property bool pinned: favId !== "" && favs.includes(favId)

    function launch() { Popups.closeAll(); Popups.launchFromDock(item?.key ?? ""); }
    function quit() {
        Popups.closeAll();
        for (const w of wins) w.close();
    }
    function togglePinned() {
        Popups.closeAll();
        if (favId === "") return;
        System.setFavorites(pinned ? favs.filter(f => f !== favId) : favs.concat([favId]));
    }

    readonly property var items: {
        if (!item) return [];
        if (isTrash) return [
            { text: "Open", action: () => { Popups.closeAll(); System.run(["gio", "open", "trash:///"]); } }
        ];
        const out = [];
        for (const w of wins)
            out.push({ text: w.title || appName, checked: w === Hypr.active, action: () => { Popups.closeAll(); w.activate(); } });
        if (wins.length) out.push({ separator: true });
        out.push({ text: wins.length ? "New Window" : "Open", enabled: entry !== null, action: () => layer.launch() });
        out.push({ separator: true });
        out.push({ text: "Options", submenu: true, enabled: favId !== "" });
        if (wins.length) {
            out.push({ separator: true });
            out.push({ text: "Show All Windows", action: () => { const id = layer.appId; Popups.closeAll(); Popups.exposeApp(id); } });
            out.push({ separator: true });
            out.push({ text: "Quit", action: () => layer.quit() });
        }
        return out;
    }
    readonly property int optIndex: items.findIndex(i => i.submenu === true)

    property bool subOpen: false
    Connections {
        target: menu
        function onCurrentChanged() {
            if (menu.current === layer.optIndex && layer.optIndex >= 0) layer.subOpen = true;
            else if (menu.current !== -1) layer.subOpen = false;
        }
    }

    Item {
        anchors.fill: parent
        focus: true
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Escape) {
                if (layer.subOpen) layer.subOpen = false; else Popups.closeAll();
                e.accepted = true;
            } else if (layer.subOpen && (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)) {
                sub.trigger(Math.max(0, sub.current)); e.accepted = true;
            } else if (e.key === Qt.Key_Down) { menu.move(1); e.accepted = true; }
            else if (e.key === Qt.Key_Up) { menu.move(-1); e.accepted = true; }
            else if (e.key === Qt.Key_Right && menu.current === layer.optIndex) { layer.subOpen = true; sub.current = 0; e.accepted = true; }
            else if (e.key === Qt.Key_Left) { layer.subOpen = false; e.accepted = true; }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { menu.trigger(menu.current); e.accepted = true; }
        }
    }

    MenuPanel {
        id: menu
        items: layer.items
        held: layer.subOpen ? layer.optIndex : -1
        minWidth: 200
        x: Math.round(Math.max(8, Math.min(layer.width - width - 8, (layer.shown?.cx ?? 0) - width / 2)))
        y: Math.round(layer.height - (layer.shown?.bottom ?? 80) - height)
        opacity: layer.progress
        // macOS dock menus grow a touch out of the icon
        transform: Scale {
            origin.x: menu.width / 2
            origin.y: menu.height
            xScale: 0.96 + 0.04 * layer.pop
            yScale: 0.96 + 0.04 * layer.pop
        }
        MouseArea { anchors.fill: parent; z: -1; onPressed: m => m.accepted = true }
    }

    // Options ›
    MenuPanel {
        id: sub
        visible: layer.subOpen && layer.open
        // as macOS: a running app gets the Keep in Dock tick; a pinned app that is not
        // running gets Remove from Dock
        items: layer.wins.length
            ? [{ text: "Keep in Dock", checked: layer.pinned, action: () => layer.togglePinned() }]
            : [{ text: "Remove from Dock", action: () => layer.togglePinned() }]
        minWidth: 180
        readonly property bool fitsRight: menu.x + menu.width + width - 6 < layer.width
        x: fitsRight ? menu.x + menu.width - 6 : menu.x - width + 6
        y: Math.round(menu.y + menu.rowY(layer.optIndex) - Theme.menuRowInset)
        onVisibleChanged: if (visible) current = -1
        MouseArea { anchors.fill: parent; z: -1; onPressed: m => m.accepted = true }
    }
}
