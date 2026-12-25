pragma Singleton
pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import Quickshell.Bluetooth
import Quickshell.Networking
import Quickshell.Hyprland

// System state + actions used by the bar, Control Center and OSD.
Singleton {
    id: root

    // ── user ─────────────────────────────────────────────────────────
    readonly property string userName: Quickshell.env("USER") || "user"
    property string realName: ""
    property string avatar: ""

    Process {
        running: true
        command: ["sh", "-c", "getent passwd \"$USER\" | cut -d: -f5 | cut -d, -f1; for f in /var/lib/AccountsService/icons/\"$USER\" \"$HOME/.face\" \"$HOME/.face.icon\"; do [ -r \"$f\" ] && { echo \"$f\"; break; }; done"]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.split("\n");
                root.realName = (l[0] ?? "").trim();
                root.avatar = (l[1] ?? "").trim();
            }
        }
    }
    readonly property string displayName: realName || (userName.charAt(0).toUpperCase() + userName.slice(1))

    // ── audio ────────────────────────────────────────────────────────
    readonly property PwNode sink: Pipewire.defaultAudioSink
    PwObjectTracker { objects: [root.sink] }
    readonly property bool realAudio: sink !== null && sink.audio !== null
    readonly property bool hasAudio: realAudio || dryRun
    readonly property real volume: dryRun ? dryVolume : (realAudio ? sink.audio.volume : 0)
    readonly property bool muted: dryRun ? dryMuted : (realAudio ? sink.audio.muted : false)

    function setVolume(v) {
        if (dryRun) { dryMuted = false; dryVolume = Math.max(0, Math.min(1, v)); return; }
        if (!hasAudio) return;
        sink.audio.muted = false;
        sink.audio.volume = Math.max(0, Math.min(1, v));
    }
    // output devices (real sinks, not app streams) for the Control Center's Sound panel
    readonly property var realSinks: Pipewire.nodes.values.filter(n => n.isSink && !n.isStream && n.audio)
    readonly property var sinks: dryRun && realSinks.length === 0 ? fakeSinks : realSinks
    // the output the Sound panel ticks (dry-run: the simulated choice)
    readonly property var activeSink: dryRun ? (drySink ?? sinks[0] ?? null) : sink
    function setSink(node) {
        if (dryRun) { console.info("mak dry-run: default sink", node?.name); drySink = node; return; }
        Pipewire.preferredDefaultAudioSink = node;
    }
    function openSoundSettings() { run(["sh", "-c", "command -v pavucontrol >/dev/null && exec pavucontrol || exec gnome-control-center sound"]); }
    function toggleMute() {
        if (dryRun) { dryMuted = !dryMuted; return; }
        if (realAudio) sink.audio.muted = !sink.audio.muted;
    }

    // ── brightness (brightnessctl) ───────────────────────────────────
    property real brightness: 0.5
    property bool hasBrightness: false
    Process {
        id: brGet
        running: true
        command: ["brightnessctl", "-m"]
        stdout: StdioCollector {
            onStreamFinished: {
                const f = text.trim().split("\n")[0]?.split(",") ?? [];
                if (f.length >= 5) {
                    root.hasBrightness = true;
                    root.brightness = Number(f[2]) / Number(f[4]);
                }
            }
        }
    }
    Process { id: brSet }
    function setBrightness(v) {
        v = Math.max(0.01, Math.min(1, v));
        brightness = v;
        if (dryRun) return;
        brSet.command = ["brightnessctl", "-q", "set", Math.round(v * 100) + "%"];
        brSet.running = true;
    }
    function refreshBrightness() { brGet.running = true; }

    // ── network / bluetooth (system bus; reading is passive) ─────────
    readonly property var wifiDevice: Networking.devices.values.find(d => d.type === DeviceType.Wifi) ?? null
    readonly property var wiredDevice: Networking.devices.values.find(d => d.type === DeviceType.Wired) ?? null
    readonly property bool wifiEnabled: dryRun && dryWifi !== null ? dryWifi : Networking.wifiEnabled
    readonly property var wifiNetwork: wifiDevice ? (wifiDevice.networks.values.find(n => n.connected) ?? null) : null
    readonly property string wifiName: wifiNetwork?.name ?? ""
    readonly property real wifiStrength: wifiNetwork?.signalStrength ?? 0
    readonly property bool wiredConnected: wiredDevice?.connected ?? false
    function toggleWifi() {
        if (dryRun) { console.info("mak dry-run: wifi toggle"); dryWifi = !wifiEnabled; return; }
        Networking.wifiEnabled = !Networking.wifiEnabled;
    }

    readonly property var btAdapter: Bluetooth.defaultAdapter
    readonly property bool btEnabled: dryRun && dryBt !== null ? dryBt : (btAdapter?.enabled ?? false)
    // paired/connected devices; dry-run without real ones shows a simulated set
    readonly property var realBtDevices: btAdapter ? btAdapter.devices.values.filter(d => d.paired || d.connected) : []
    readonly property var btDevices: !btEnabled ? [] : (dryRun && realBtDevices.length === 0 ? fakeBt : realBtDevices)
    readonly property var btConnected: btDevices.filter(d => btIsConnected(d))
    // dry-run keeps simulated connections per address; real devices are never touched
    property var dryConn: ({})
    function btIsConnected(d) { return dryRun && dryConn[d.address] !== undefined ? dryConn[d.address] : d.connected; }
    function toggleBluetooth() {
        if (dryRun) { console.info("mak dry-run: bluetooth toggle"); dryBt = !btEnabled; return; }
        if (btAdapter) btAdapter.enabled = !btAdapter.enabled;
    }

    function toggleBtDevice(dev) {
        if (!dev) return;
        if (dryRun) {
            const on = btIsConnected(dev);
            console.info("mak dry-run: bluetooth", on ? "disconnect" : "connect", dev.address);
            const m = Object.assign({}, dryConn);
            m[dev.address] = !on;
            dryConn = m;
            return;
        }
        if (dev.connected) dev.disconnect(); else dev.connect();
    }
    function openBluetoothSettings() { run(["sh", "-c", "command -v blueman-manager >/dev/null && exec blueman-manager || exec gnome-control-center bluetooth"]); }

    // ── focus / keep awake ───────────────────────────────────────────
    property bool dnd: false
    // Focus: which mode is on (all of them silence notification banners, like DND)
    property string focusMode: ""
    readonly property var focusModes: [
        { name: "Do Not Disturb", icon: "moon", color: "#5e5ce6" },
        { name: "Personal", icon: "person", color: "#bf5af2" },
        { name: "Work", icon: "briefcase", color: "#30b0c7" },
        { name: "Sleep", icon: "bed", color: "#3cc2a5" }
    ]
    readonly property var focusInfo: focusModes.find(m => m.name === focusMode) ?? focusModes[0]
    function setFocus(name) {
        if (focusMode === name || name === "") { focusMode = ""; dnd = false; }
        else { focusMode = name; dnd = true; }
    }
    onDndChanged: { if (!dnd) focusMode = ""; else if (focusMode === "") focusMode = "Do Not Disturb"; }
    function openFocusSettings() { run(["gnome-control-center", "notifications"]); }
    property bool keepAwake: false
    Process {
        running: root.keepAwake && !root.dryRun
        command: ["systemd-inhibit", "--what=idle:sleep", "--who=mak", "--why=Keep Awake (Control Center)", "sleep", "infinity"]
    }

    // ── dock favourites (shared with GNOME's dash: org.gnome.shell favorite-apps) ──
    signal favoritesWritten(var ids)
    function setFavorites(ids) {
        const v = "[" + ids.map(i => "'" + String(i).replace(/'/g, "") + "'").join(", ") + "]";
        run(["gsettings", "set", "org.gnome.shell", "favorite-apps", v]);
        favoritesWritten(ids);
    }

    // ── appearance ───────────────────────────────────────────────────
    // The one gsettings write the shell does, and only when the user clicks the toggle.
    function setDarkMode(dark) {
        run(["gsettings", "set", "org.gnome.desktop.interface", "color-scheme", dark ? "prefer-dark" : "prefer-light"]);
    }

    // ── session ──────────────────────────────────────────────────────
    // MAK_SHELL_DRYRUN=1 logs power/session actions instead of running them (testing).
    readonly property bool dryRun: Quickshell.env("MAK_SHELL_DRYRUN") === "1"

    // Dry-run simulation: toggles flip local state (nothing reaches NetworkManager, BlueZ or
    // PipeWire) so the UI can be judged; fake devices stand in when the machine has none.
    property var dryWifi: null
    property var dryBt: null
    property real dryVolume: 0.62
    property bool dryMuted: false
    property var drySink: null
    property var fakeBt: [
        { fake: true, name: "AirPods Pro", icon: "audio-headphones", address: "F0:00:00:00:00:01", paired: true, connected: true, batteryAvailable: true, battery: 0.82, state: 1 },
        { fake: true, name: "Magic Keyboard", icon: "input-keyboard", address: "F0:00:00:00:00:02", paired: true, connected: false, batteryAvailable: false, battery: 0, state: 0 },
        { fake: true, name: "MX Master 3S", icon: "input-mouse", address: "F0:00:00:00:00:03", paired: true, connected: false, batteryAvailable: false, battery: 0, state: 0 }
    ]
    readonly property var fakeSinks: [
        { fake: true, name: "alsa_output.speakers", description: "Built-in Speakers" },
        { fake: true, name: "bluez_output.airpods", description: "AirPods Pro" },
        { fake: true, name: "alsa_output.hdmi", description: "LG UltraFine (HDMI)" }
    ]
    function run(cmd) {
        if (dryRun) { console.info("mak dry-run:", JSON.stringify(cmd)); return; }
        Quickshell.execDetached(cmd);
    }
    function sleep() { run(["systemctl", "suspend"]); }
    function restart() { run(["systemctl", "reboot"]); }
    function shutdown() { run(["systemctl", "poweroff"]); }
    function logout() {
        if (dryRun) { console.info("mak dry-run: logout"); return; }
        Hyprland.dispatch(Hyprland.usingLua ? "hl.dsp.exit()" : "exit");
    }
    function openSettings() {
        run(["python3", Quickshell.shellDir + "/../../mak-app/main.py"]);
    }
}
