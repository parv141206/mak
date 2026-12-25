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
    property bool dockAutohide: Quickshell.env("MAK_DOCK_AUTOHIDE") === "1"

    function closeAll() {
        ccOpen = false;
        spotlightOpen = false;
        menuOpen = "";
        dialog = "";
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
