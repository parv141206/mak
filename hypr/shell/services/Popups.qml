pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Hyprland

// Which shell popups are open. One place so opening one closes the others.
Singleton {
    id: root
    property bool ccOpen: false
    property bool spotlightOpen: false
    property string spotlightSeed: ""      // query to pre-fill on the next open
    property string menuOpen: ""          // "" | "apple" | ...
    property var menuScreen: null
    property bool switcherOpen: false
    property string dialog: ""            // "" | "about" | "restart" | "shutdown" | "logout"
    property bool locked: false
    // Persist the lock across shell restarts: if this process dies or is restarted while
    // locked, mak-hypr-shell sees the marker and re-locks with the new process (Hyprland
    // keeps the session locked meanwhile; misc.allow_session_lock_restore lets us take over).
    readonly property string lockMarker: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/mak-hypr-locked"
    onLockedChanged: Quickshell.execDetached(locked ? ["touch", lockMarker] : ["rm", "-f", lockMarker])
    property bool dockAutohide: Quickshell.env("MAK_DOCK_AUTOHIDE") === "1"
    // the Dock's right-click menu: { item, cx (x of the icon centre on its screen), bottom
    // (gap from the screen bottom to the menu), favorites (desktop ids) } or null
    property var dockMenu: null
    // App Exposé ("Show All Windows" in the Dock menu); the overview listens
    signal exposeApp(string appId)
    signal launchFromDock(string key)

    function closeAll() {
        ccOpen = false;
        spotlightOpen = false;
        menuOpen = "";
        dialog = "";
        dockMenu = null;
    }
    function openDockMenu(item, cx, bottom, favorites, screen) {
        closeAll();
        menuScreen = screen ?? focusedScreen();
        dockMenu = { item: item, cx: cx, bottom: bottom, favorites: favorites };
    }
    function openDialog(name, screen) {
        closeAll();
        menuScreen = screen ?? menuScreen ?? focusedScreen();
        dialog = name;
    }
    // screen: where to open (null = the focused monitor)
    function toggleCc(screen) { const o = !ccOpen; closeAll(); menuScreen = screen ?? focusedScreen(); ccOpen = o; }
    function toggleSpotlight(screen) { const o = !spotlightOpen; closeAll(); menuScreen = screen ?? focusedScreen(); spotlightOpen = o; }
    function focusedScreen() {
        const name = Hyprland.focusedMonitor?.name;
        return Quickshell.screens.find(s => s.name === name) ?? null;
    }
    function toggleMenu(name, screen) {
        const o = menuOpen === name ? "" : name;
        closeAll();
        menuScreen = screen ?? focusedScreen();
        menuOpen = o;
    }
}
