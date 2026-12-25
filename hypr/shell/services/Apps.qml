pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme

// Desktop entry helpers: app id → entry / name / icon, launching, fuzzy search.
Singleton {
    id: root

    // manual fixes for app ids whose desktop file name does not match
    readonly property var aliases: ({
        "code-url-handler": "code", "Code": "code", "google-chrome": "google-chrome",
        "org.gnome.nautilus": "org.gnome.Nautilus", "ghostty": "com.mitchellh.ghostty"
    })

    function entryFor(appId) {
        if (!appId) return null;
        const id = aliases[appId] ?? appId;
        return DesktopEntries.byId(id) ?? DesktopEntries.heuristicLookup(id) ?? null;
    }

    function nameFor(appId) {
        const e = entryFor(appId);
        if (e && e.name) return e.name;
        if (!appId) return "";
        const last = appId.split(".").pop();
        return last.charAt(0).toUpperCase() + last.slice(1);
    }

    function iconFor(appId) {
        const e = entryFor(appId);
        return iconPath(e?.icon || appId);
    }

    // ── icons ───────────────────────────────────────────────────────
    // Resolved to files by tools/icon-lookup.py (Qt's theme lookup in Quickshell starts
    // returning the fallback icon after a while). name -> absolute path ("" = not found).
    property var icons: ({})
    property var queue: []
    readonly property string theme: Theme.iconTheme

    function iconPath(name) {
        if (!name) name = "application-x-executable";
        if (name.startsWith("/")) return "file://" + name;
        if (name.startsWith("file://") || name.startsWith("image://")) return name;
        const p = icons[name];
        if (p === undefined) { request(name); return ""; }
        if (p !== "") return "file://" + p;
        const fb = icons["application-x-executable"];
        return fb ? "file://" + fb : "";
    }
    function request(name) {
        if (queue.includes(name)) return;
        queue.push(name);
        lookupTimer.restart();
    }
    Timer {
        id: lookupTimer
        interval: 16
        onTriggered: root.runLookup()
    }
    function runLookup() {
        if (lookup.running || queue.length === 0 || !theme) { if (queue.length) lookupTimer.restart(); return; }
        const names = queue.slice(0, 400);
        queue = queue.slice(names.length);
        lookup.command = ["python3", "-I", Quickshell.shellDir + "/tools/icon-lookup.py", theme, "application-x-executable", ...names];
        lookup.running = true;
    }
    Process {
        id: lookup
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const r = JSON.parse(text);
                    const m = Object.assign({}, root.icons, r);
                    root.icons = m;
                } catch (e) { console.warn("mak icons:", e); }
                if (root.queue.length) lookupTimer.restart();
            }
        }
    }
    // preload every app icon in one go; re-resolve when the theme changes
    onThemeChanged: {
        icons = {};
        queue = [];
        for (const e of DesktopEntries.applications.values) if (e.icon) request(e.icon);
        for (const n of ["user-trash", "user-trash-full", "dialog-information"]) request(n);
    }

    function launch(entry) {
        if (!entry) return;
        // Run through Hyprland so the app is not a child of the shell (survives shell reloads)
        // and gets Hyprland's environment.
        const cmd = (entry.command ?? []).filter(a => a !== "");
        if (cmd.length === 0) { entry.execute(); return; }
        Quickshell.execDetached({ command: cmd, workingDirectory: entry.workingDirectory || Quickshell.env("HOME") });
    }

    // ── search ──────────────────────────────────────────────────────
    readonly property var visibleApps: DesktopEntries.applications.values.filter(e => !e.noDisplay)

    // fuzzy score: prefix > word prefix > substring > subsequence
    function score(entry, q) {
        const n = (entry.name || "").toLowerCase();
        if (!q) return 0;
        if (n === q) return 1000;
        if (n.startsWith(q)) return 800 - n.length;
        const words = n.split(/[\s\-_.]+/);
        if (words.some(w => w.startsWith(q))) return 600 - n.length;
        if (n.includes(q)) return 400 - n.indexOf(q);
        const extra = [entry.genericName, ...(entry.keywords ?? []), entry.id].join(" ").toLowerCase();
        if (extra.includes(q)) return 250;
        // subsequence
        let i = 0, gaps = 0, last = -1;
        for (let c = 0; c < n.length && i < q.length; c++) {
            if (n[c] === q[i]) { if (last >= 0) gaps += c - last - 1; last = c; i++; }
        }
        if (i === q.length) return 150 - gaps * 3;
        return -1;
    }

    function search(query, limit) {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        const out = [];
        for (const e of visibleApps) {
            const s = score(e, q);
            if (s > 0) out.push({ entry: e, score: s });
        }
        out.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
        return out.slice(0, limit ?? 8).map(o => o.entry);
    }
}
