pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Hyprland

// Window/app state from the compositor.
Singleton {
    id: root

    readonly property var toplevels: ToplevelManager.toplevels.values
    readonly property var active: ToplevelManager.activeToplevel
    readonly property string activeAppId: (active && active.activated) ? (active.appId ?? "") : ""
    readonly property string activeAppName: (DesktopEntries.applications.values.length, activeAppId ? Apps.nameFor(activeAppId) : "Finder")

    // app ids with at least one window, in first-seen order
    readonly property var runningIds: {
        const seen = [];
        for (const t of toplevels) {
            const id = t.appId ?? "";
            if (id && !seen.includes(id)) seen.push(id);
        }
        return seen;
    }

    function windowsOf(appId) {
        return toplevels.filter(t => (t.appId ?? "") === appId);
    }

    // canonical key used to match a running window to a pinned desktop entry
    function keyFor(appId) {
        const e = Apps.entryFor(appId);
        return (e?.id ?? appId ?? "").toLowerCase();
    }

    // focus the app; if it is already focused, cycle through its windows
    function focusApp(appId) {
        const wins = windowsOf(appId);
        if (wins.length === 0) return false;
        let idx = wins.indexOf(active);
        const next = idx >= 0 ? wins[(idx + 1) % wins.length] : wins[0];
        next.activate();
        return true;
    }

    function dispatch(cmd) { Hyprland.dispatch(cmd); }
}
