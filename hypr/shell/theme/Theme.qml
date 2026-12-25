pragma Singleton
pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io

// Design tokens for the shell. Follows the GNOME mak rice settings (read only):
//   design version  org.gnome.shell.extensions.mak design-version  (tahoe | goldengate | mojave)
//   appearance      org.gnome.desktop.interface color-scheme      (prefer-dark → dark)
//   accent          org.gnome.desktop.interface accent-color
// Falls back to Tahoe light. MAK_THEME_VERSION / MAK_THEME_DARK env vars and the
// `theme` IPC target override them (used for testing without touching gsettings).
Singleton {
    id: root

    readonly property string schemaDir: Quickshell.env("HOME") + "/.local/share/gnome-shell/extensions/mak@local/schemas"

    // ── raw settings ──────────────────────────────────────────────
    property string gsVersion: ""
    property string gsScheme: ""
    property string gsAccent: ""
    property string logoName: "apple"     // the GNOME rice's menu bar logo (topbar-apple-icon)
    property string overrideVersion: Quickshell.env("MAK_THEME_VERSION") || ""
    property string overrideDark: Quickshell.env("MAK_THEME_DARK") || ""

    // design: the rice's design version (tahoe | goldengate | mojave), followed live. It
    // picks the palette (accent, labels, tints) here and the GTK/libadwaita/Chromium theme
    // through the design engine. The Hyprland shell keeps one geometry and material for
    // all three, the liquid-glass Tahoe one (floating dock, module Control Center, capsule
    // Spotlight, clear bar), so `version`, which every geometry check reads, stays "tahoe".
    readonly property var designs: ["tahoe", "goldengate", "mojave"]
    readonly property string design: {
        const v = overrideVersion || gsVersion;
        return designs.includes(v) ? v : "tahoe";
    }
    readonly property string version: "tahoe"
    readonly property bool dark: overrideDark !== "" ? (overrideDark === "1" || overrideDark === "dark") : gsScheme === "prefer-dark"

    property var all: ({})
    readonly property var t: all[version] ?? all["tahoe"] ?? null           // geometry
    readonly property var td: all[design] ?? t                              // palette
    readonly property var m: td ? (dark ? td.dark : td.light) : null
    readonly property bool ready: t !== null

    // ── colours ───────────────────────────────────────────────────
    readonly property var palette: m?.palette ?? ({})
    readonly property color accent: {
        const map = { blue: "blue", teal: "teal", green: "green", yellow: "yellow", orange: "orange", red: "red", pink: "pink", purple: "purple", slate: "gray" };
        const name = map[gsAccent] ?? "blue";
        return palette[name] ?? (dark ? "#0091ff" : "#0088ff");
    }
    readonly property color label: m?.label ?? (dark ? "#ffffff" : "#d9000000")
    readonly property color label2: m?.label2 ?? (dark ? "#8cffffff" : "#80000000")
    readonly property color label3: m?.label3 ?? (dark ? "#40ffffff" : "#40000000")
    readonly property color separator: m?.separator ?? (dark ? "#14ffffff" : "#1a000000")
    readonly property color fill: m?.fill ?? (dark ? "#12ffffff" : "#0d000000")
    readonly property color fill2: m?.fill2 ?? (dark ? "#14ffffff" : "#14000000")
    readonly property color red: palette.red ?? "#ff3b30"
    readonly property color green: palette.green ?? "#34c759"
    readonly property color orange: palette.orange ?? "#ff9500"

    // glass surfaces (popovers, CC, spotlight, notifications)
    readonly property color glassFill: m?.glass?.fill ?? (dark ? "#a6121212" : "#b2fafafa")
    readonly property color glassBorder: m?.glass?.border ?? (dark ? "#1fffffff" : "#0f000000")
    readonly property color menuFill: m?.menu?.fill ?? glassFill
    readonly property color menuSeparator: m?.menu?.separator ?? separator
    readonly property color hudFill: m?.hud?.fill ?? glassFill
    readonly property color dockFill: m?.dock?.bg ?? (dark ? "#a61a1a1a" : "#66fafafa")
    readonly property color dockBorder: m?.dock?.border ?? (dark ? "#29ffffff" : "#d9ffffff")
    readonly property color tooltipBg: m?.tooltip?.bg ?? (dark ? "#cc262626" : "#b8f6f6f6")
    readonly property color tooltipFg: m?.tooltip?.fg ?? (dark ? "#f5ffffff" : "#4c4c4c")
    readonly property color controlBg: m?.control_bg ?? fill
    readonly property color sliderTrack: m?.slider_track ?? fill
    // Tahoe liquid glass: a low-alpha tint over the compositor's blur/refraction. Kept
    // above the glass mask threshold (0.2) so hyprglass / Hyprland blur picks the body up.
    readonly property bool tahoe: version === "tahoe"
    readonly property color glassTint: tahoe ? (dark ? Qt.rgba(0.06, 0.06, 0.07, 0.34) : Qt.rgba(0.99, 0.99, 1, 0.32))
                                             : (dark ? Qt.rgba(0.12, 0.12, 0.13, 0.62) : Qt.rgba(0.97, 0.97, 0.98, 0.66))
    readonly property color glassHair: dark ? Qt.rgba(0, 0, 0, 0.30) : Qt.rgba(0, 0, 0, 0.05)
    // the dock: same glass, a touch clearer in light mode (Tahoe's dock shows the wallpaper)
    readonly property color dockTint: tahoe ? (dark ? Qt.rgba(0.06, 0.06, 0.07, 0.30) : Qt.rgba(0.99, 0.99, 1, 0.26)) : dockFill
    // over hyprglass the dock plate is clear glass: the compositor tints and lights it
    readonly property color dockClear: Qt.rgba(1, 1, 1, 0.0)
    // the light edge of clear glass (a hairline under the specular rim)
    // the outermost pixel of liquid glass: a faint dark hairline (the specular line sits
    // just inside it, drawn by glass.frag), so the glass separates from bright backdrops
    readonly property color glassEdge: dark ? Qt.rgba(0, 0, 0, 0.08) : Qt.rgba(0, 0, 0, 0.05)
    // Control Center modules / panels over hyprglass (contour mode, mask threshold 0.02):
    // just enough alpha for the compositor to trace the shape, the glass does the rest
    readonly property color clearFill: dark ? Qt.rgba(0, 0, 0, 0.07) : Qt.rgba(1, 1, 1, 0.10)
    readonly property color ccFill: compositorGlass ? clearFill : glassTint
    // a control sitting on clear glass (off circle in a pill, list icon disc)
    readonly property color glassControl: dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(1, 1, 1, 0.45)
    readonly property color glassHover: dark ? Qt.rgba(1, 1, 1, 0.08) : Qt.rgba(1, 1, 1, 0.35)
    // a control (circle, pill) that sits on glass, off state
    readonly property color controlOff: dark ? Qt.rgba(1, 1, 1, 0.10) : Qt.rgba(1, 1, 1, 0.42)
    readonly property color controlOffHover: dark ? Qt.rgba(1, 1, 1, 0.16) : Qt.rgba(1, 1, 1, 0.6)
    // Control Center module tiles sit on the glass as lighter/darker glass
    readonly property color tileFill: dark ? Qt.rgba(1, 1, 1, 0.08) : Qt.rgba(1, 1, 1, 0.55)
    readonly property color tileBorder: dark ? Qt.rgba(1, 1, 1, 0.07) : Qt.rgba(1, 1, 1, 0.7)

    // ── glass renderer parameters (from the design engine's shell_glass) ─────────
    readonly property var sg: t?.shell_glass ?? ({ rim: 0.55, displacement: 20 })
    readonly property real glassRim: sg.rim ?? 0.55
    readonly property real glassBand: Math.min(1, (sg.displacement ?? 20) / 20)
    readonly property real glassBandWidth: 6 + (sg.displacement ?? 20) * 0.6
    readonly property real cornerSmoothing: version === "mojave" ? 0 : 1

    // ── metrics ───────────────────────────────────────────────────
    readonly property real barHeight: t?.menubar?.height ?? 30
    readonly property real barItemRadius: t?.menubar?.item_radius ?? 13
    readonly property real barItemPad: t?.menubar?.item_pad ?? 10
    readonly property real menuRadius: t?.menu?.radius ?? 13
    readonly property real menuRowH: t?.menu?.row_h ?? 24
    readonly property real menuRowRadius: t?.menu?.row_radius ?? 8
    readonly property real menuRowInset: version === "mojave" ? 0 : 5
    readonly property real popoverRadius: t?.popover?.radius ?? 20
    readonly property real notifRadius: t?.notification?.radius ?? 16
    readonly property real notifWidth: t?.notification?.width ?? 344
    readonly property real dockRadius: version === "mojave" ? 12 : 22
    property string iconTheme: ""         // GNOME icon theme (app icons are resolved by Apps)
    property real dockIcon: 48            // the GNOME rice dock icon size (icon-size)
    readonly property real windowRadius: t?.window?.radius ?? 16
    readonly property color menuSelection: design === "goldengate" || (design === "tahoe" && gsAccent === "blue") ? "#0069f9" : accent

    // ── type ──────────────────────────────────────────────────────
    readonly property string fontText: "SF Pro Text"
    readonly property string fontDisplay: "SF Pro Display"
    readonly property real fontSize: 13
    readonly property int menubarWeight: version === "mojave" ? Font.Normal : (version === "goldengate" ? Font.DemiBold : Font.Medium)

    // ── motion ────────────────────────────────────────────────────
    readonly property int durFast: 140
    readonly property int durMed: 240
    readonly property int durSlow: 380

    // ── choosing a design (Control Center) ───────────────────────
    // Writes the rice's design-version; the design engine then re-themes the apps and the
    // shell follows through the gsettings monitor below. Dry-run: simulated locally.
    readonly property bool dryRun: Quickshell.env("MAK_SHELL_DRYRUN") === "1"
    function setDesign(v) {
        if (!designs.includes(v)) return;
        if (dryRun) { console.info("mak dry-run: design-version", v); overrideVersion = v; return; }
        overrideVersion = "";   // a pick from the Control Center wins over an IPC/env override
        Quickshell.execDetached(["gsettings", "--schemadir", schemaDir, "set", "org.gnome.shell.extensions.mak", "design-version", v]);
    }

    // ── loading ───────────────────────────────────────────────────
    FileView {
        path: Qt.resolvedUrl("tokens.json")
        onLoaded: {
            try { root.all = JSON.parse(text()); } catch (e) { console.warn("mak theme: bad tokens.json", e); }
        }
    }

    function refresh() { getter.running = true; }

    // Is hyprglass refracting the shell layers? Then Glass skips its own lensing band.
    property bool compositorGlass: Quickshell.env("MAK_COMPOSITOR_GLASS") === "1"
    Process {
        id: pluginCheck
        running: true
        command: ["sh", "-c", "hyprctl plugin list 2>/dev/null | grep -qi hyprglass && echo 1 || echo 0"]
        stdout: StdioCollector { onStreamFinished: if (text.trim() === "1") root.compositorGlass = true }
    }
    // the compositor may load the plugin after the shell starts
    Timer { interval: 4000; running: !root.compositorGlass; repeat: true; property int n: 0
        onTriggered: { if (++n > 4) stop(); pluginCheck.running = true; } }

    Process {
        id: getter
        running: true
        command: ["sh", "-c",
            "gsettings --schemadir \"$1\" get org.gnome.shell.extensions.mak design-version 2>/dev/null || echo ''; " +
            "gsettings get org.gnome.desktop.interface color-scheme 2>/dev/null || echo ''; " +
            "gsettings get org.gnome.desktop.interface accent-color 2>/dev/null || echo ''; " +
            "gsettings --schemadir \"$1\" get org.gnome.shell.extensions.mak topbar-apple-icon 2>/dev/null || echo ''; " +
            "gsettings --schemadir \"$1\" get org.gnome.shell.extensions.mak icon-size 2>/dev/null || echo ''; " +
            "gsettings get org.gnome.desktop.interface icon-theme 2>/dev/null || echo ''", "sh", root.schemaDir]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.split("\n").map(s => s.trim().replace(/^'|'$/g, ""));
                root.gsVersion = l[0] ?? "";
                root.gsScheme = l[1] ?? "";
                root.gsAccent = l[2] ?? "";
                root.logoName = l[3] || "apple";
                const icon = Number(l[4]);
                root.dockIcon = icon >= 24 && icon <= 96 ? icon : 48;
                root.iconTheme = l[5] || Quickshell.env("QS_ICON_THEME") || "hicolor";
            }
        }
    }

    // live updates: `gsettings monitor` prints a line on every change
    Process {
        running: true
        command: ["sh", "-c", "gsettings monitor org.gnome.desktop.interface & gsettings --schemadir \"$1\" monitor org.gnome.shell.extensions.mak design-version & gsettings --schemadir \"$1\" monitor org.gnome.shell.extensions.mak topbar-apple-icon & gsettings --schemadir \"$1\" monitor org.gnome.shell.extensions.mak icon-size & wait", "sh", root.schemaDir]
        stdout: SplitParser { onRead: _ => debounce.restart() }
    }
    Timer { id: debounce; interval: 150; onTriggered: root.refresh() }

    IpcHandler {
        target: "theme"
        // theme set <tahoe|goldengate|mojave|""> <light|dark|"">  (runtime override, not persisted)
        function set(version: string, appearance: string): void {
            root.overrideVersion = version;
            root.overrideDark = appearance;
        }
        function get(): string { return root.design + " " + (root.dark ? "dark" : "light"); }
    }
}
