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
    readonly property bool hasAudio: sink !== null && sink.audio !== null
    readonly property real volume: hasAudio ? sink.audio.volume : 0
    readonly property bool muted: hasAudio ? sink.audio.muted : false

    function setVolume(v) {
        if (!hasAudio) return;
        sink.audio.muted = false;
        sink.audio.volume = Math.max(0, Math.min(1, v));
    }
    // output devices (real sinks, not app streams) for the Control Center's Sound panel
    readonly property var sinks: Pipewire.nodes.values.filter(n => n.isSink && !n.isStream && n.audio)
    function setSink(node) {
        if (dryRun) { console.info("mak dry-run: default sink", node?.name); return; }
        Pipewire.preferredDefaultAudioSink = node;
    }
    function openSoundSettings() { run(["sh", "-c", "command -v pavucontrol >/dev/null && exec pavucontrol || exec gnome-control-center sound"]); }
    function toggleMute() { if (hasAudio) sink.audio.muted = !sink.audio.muted; }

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
    readonly property bool wifiEnabled: Networking.wifiEnabled
    readonly property var wifiNetwork: wifiDevice ? (wifiDevice.networks.values.find(n => n.connected) ?? null) : null
    readonly property string wifiName: wifiNetwork?.name ?? ""
    readonly property real wifiStrength: wifiNetwork?.signalStrength ?? 0
    readonly property bool wiredConnected: wiredDevice?.connected ?? false
    function toggleWifi() {
        if (dryRun) { console.info("mak dry-run: wifi toggle"); return; }
        Networking.wifiEnabled = !Networking.wifiEnabled;
    }

    readonly property var btAdapter: Bluetooth.defaultAdapter
    readonly property bool btEnabled: btAdapter?.enabled ?? false
    readonly property var btConnected: btAdapter ? btAdapter.devices.values.filter(d => d.connected) : []
    function toggleBluetooth() {
        if (dryRun) { console.info("mak dry-run: bluetooth toggle"); return; }
        if (btAdapter) btAdapter.enabled = !btAdapter.enabled;
    }

    function toggleBtDevice(dev) {
        if (!dev) return;
        if (dryRun) { console.info("mak dry-run: bluetooth", dev.connected ? "disconnect" : "connect", dev.address); return; }
        if (dev.connected) dev.disconnect(); else dev.connect();
    }
    function openBluetoothSettings() { run(["sh", "-c", "command -v blueman-manager >/dev/null && exec blueman-manager || exec gnome-control-center bluetooth"]); }

    // ── focus / keep awake ───────────────────────────────────────────
    property bool dnd: false
    property bool keepAwake: false
    Process {
        running: root.keepAwake && !root.dryRun
        command: ["systemd-inhibit", "--what=idle:sleep", "--who=mak", "--why=Keep Awake (Control Center)", "sleep", "infinity"]
    }

    // ── appearance ───────────────────────────────────────────────────
    // The one gsettings write the shell does, and only when the user clicks the toggle.
    function setDarkMode(dark) {
        run(["gsettings", "set", "org.gnome.desktop.interface", "color-scheme", dark ? "prefer-dark" : "prefer-light"]);
    }

    // ── session ──────────────────────────────────────────────────────
    // MAK_SHELL_DRYRUN=1 logs power/session actions instead of running them (testing).
    readonly property bool dryRun: Quickshell.env("MAK_SHELL_DRYRUN") === "1"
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
