pragma Singleton
pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io

// Wi-Fi networks for the Control Center's Wi-Fi panel, through nmcli (NetworkManager).
// networks: [{ ssid, signal 0-100, secure, active, known }], strongest first, one row per
// SSID. Scanning and listing are read-only; connect/disconnect/radio changes are logged
// instead of run with MAK_SHELL_DRYRUN=1.
Singleton {
    id: root

    property var networks: []
    property var known: []            // saved connection names (802-11-wireless)
    property bool scanning: false
    property bool enabled: true       // radio state (nmcli radio wifi)
    property string connecting: ""    // ssid being joined
    property string error: ""         // last join error, shown under the row
    readonly property bool dryRun: Quickshell.env("MAK_SHELL_DRYRUN") === "1"
    readonly property var active: networks.find(n => n.active) ?? null

    // nmcli -t escapes ':' inside fields as '\:'
    function splitTerse(line) {
        const out = [];
        let cur = "";
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (c === "\\" && i + 1 < line.length) { cur += line[++i]; continue; }
            if (c === ":") { out.push(cur); cur = ""; continue; }
            cur += c;
        }
        out.push(cur);
        return out;
    }

    function refresh(rescan) {
        if (list.running) return;
        scanning = rescan === true;
        list.command = ["nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi", "list", "--rescan", rescan ? "yes" : "auto"];
        list.running = true;
        knownProc.running = true;
        radio.running = true;
    }

    Process {
        id: list
        stdout: StdioCollector {
            onStreamFinished: {
                const by = {};
                for (const line of text.split("\n")) {
                    if (!line) continue;
                    const f = root.splitTerse(line);
                    const ssid = f[1] ?? "";
                    if (!ssid) continue;   // hidden networks
                    const n = { ssid: ssid, signal: Number(f[2]) || 0, secure: (f[3] ?? "").trim() !== "" && f[3] !== "--", active: f[0] === "*" };
                    const old = by[ssid];
                    if (!old || n.active || (!old.active && n.signal > old.signal)) by[ssid] = n;
                }
                const all = Object.values(by);
                for (const n of all) n.known = root.known.includes(n.ssid);
                all.sort((a, b) => (b.active - a.active) || (b.known - a.known) || (b.signal - a.signal));
                root.networks = all;
                root.scanning = false;
            }
        }
        onExited: root.scanning = false
    }
    Process {
        id: knownProc
        command: ["nmcli", "-t", "-f", "NAME,TYPE", "connection", "show"]
        stdout: StdioCollector {
            onStreamFinished: {
                root.known = text.split("\n").map(l => root.splitTerse(l)).filter(f => f[1] === "802-11-wireless").map(f => f[0]);
                root.networks = root.networks.map(n => Object.assign({}, n, { known: root.known.includes(n.ssid) }));
            }
        }
    }
    Process {
        id: radio
        command: ["nmcli", "radio", "wifi"]
        stdout: StdioCollector { onStreamFinished: root.enabled = text.trim() === "enabled" }
    }

    // ── actions ───────────────────────────────────────────────────────
    function setEnabled(on) {
        if (dryRun) { console.info("mak dry-run: nmcli radio wifi", on ? "on" : "off"); enabled = on; return; }
        Quickshell.execDetached(["nmcli", "radio", "wifi", on ? "on" : "off"]);
        enabled = on;
        Qt.callLater(() => refresh(false));
    }
    // password "" for open or saved networks
    function connect(ssid, password) {
        error = "";
        connecting = ssid;
        const known_ = known.includes(ssid);
        const cmd = known_ && !password ? ["nmcli", "connection", "up", "id", ssid]
                  : ["nmcli", "dev", "wifi", "connect", ssid].concat(password ? ["password", password] : []);
        if (dryRun) {
            console.info("mak dry-run:", JSON.stringify(cmd.map(a => a === password && password ? "••••" : a)));
            joinDone.restart();
            return;
        }
        join.command = cmd;
        join.running = true;
    }
    // dry-run: pretend the join worked so the panel shows the new network as current
    Timer {
        id: joinDone
        interval: 900
        onTriggered: {
            const ssid = root.connecting;
            root.networks = root.networks.map(n => Object.assign({}, n, { active: n.ssid === ssid, known: n.known || n.ssid === ssid }));
            root.connecting = "";
        }
    }
    Process {
        id: join
        stderr: StdioCollector { id: joinErr }
        onExited: code => {
            if (code !== 0) root.error = (joinErr.text.trim().split("\n").pop() || "Could not join the network.").replace(/^Error: /, "");
            root.connecting = "";
            root.refresh(false);
        }
    }
    function disconnect(ssid) {
        if (dryRun) { console.info("mak dry-run: nmcli connection down id", ssid); return; }
        Quickshell.execDetached(["nmcli", "connection", "down", "id", ssid]);
        Qt.callLater(() => refresh(false));
    }
    function openSettings() {
        const cmd = ["sh", "-c", "command -v nm-connection-editor >/dev/null && exec nm-connection-editor || exec gnome-control-center wifi"];
        if (dryRun) { console.info("mak dry-run: Wi-Fi Settings"); return; }
        Quickshell.execDetached(cmd);
    }
}
