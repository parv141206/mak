import QtQuick
import Quickshell
import Quickshell.Io
import qs.services

// IPC targets for keybinds:  qs -p <shell dir> ipc call <target> <function>
// (also: `qs ipc show` lists them). See README.md.
Scope {
    id: ipc
    signal osd(string kind)
    signal switcher(int dir)
    signal switcherCommit()

    IpcHandler {
        target: "spotlight"
        function toggle(): void { Popups.toggleSpotlight(); }
        function open(): void { if (!Popups.spotlightOpen) Popups.toggleSpotlight(); }
        function close(): void { Popups.closeAll(); }
        // open with a query already typed (scripts, launchers)
        function search(text: string): void { Popups.spotlightSeed = text; if (!Popups.spotlightOpen) Popups.toggleSpotlight(); }
    }
    IpcHandler {
        target: "cc"
        function toggle(): void { Popups.toggleCc(); }
        function close(): void { Popups.closeAll(); }
    }
    IpcHandler {
        target: "menu"
        function apple(): void { Popups.toggleMenu("apple", null); }
        function about(): void { Popups.openDialog("about", null); }
        function close(): void { Popups.closeAll(); }
    }
    IpcHandler {
        target: "switcher"
        function next(): void { ipc.switcher(1); }
        function prev(): void { ipc.switcher(-1); }
        function commit(): void { ipc.switcherCommit(); }
    }
    IpcHandler {
        target: "lock"
        function lock(): void { Popups.locked = true; }
        function isLocked(): bool { return Popups.locked; }
    }
    IpcHandler {
        target: "osd"
        // show the OSD for the current value (call after changing it in a keybind)
        function volume(): void { ipc.osd("volume"); }
        function brightness(): void { ipc.osd("brightness"); }
        // change + show in one call: step is e.g. 0.05 or -0.05
        function volumeStep(step: real): void { System.setVolume(System.volume + step); ipc.osd("volume"); }
        function brightnessStep(step: real): void { System.setBrightness(System.brightness + step); ipc.osd("brightness"); }
        function mute(): void { System.toggleMute(); ipc.osd("volume"); }
    }
    IpcHandler {
        target: "notifications"
        function dnd(): void { System.dnd = !System.dnd; }
        function clear(): void { Notifs.clearAll(); }
    }
    IpcHandler {
        target: "dock"
        function autohide(): void { Popups.dockAutohide = !Popups.dockAutohide; }
    }
}
