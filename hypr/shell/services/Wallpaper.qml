pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme

// The user's GNOME wallpaper (read only) and its overall brightness, which picks the
// menu bar text colour the way macOS does (dark text over light wallpapers).
Singleton {
    id: root
    property string uriLight: ""
    property string uriDark: ""
    readonly property string override_: Quickshell.env("MAK_WALLPAPER") || ""
    readonly property string source: override_ !== "" ? override_ : ((Theme.dark && uriDark) ? uriDark : uriLight)

    function refresh() { getter.running = true; }

    Process {
        id: getter
        running: true
        command: ["sh", "-c", "gsettings get org.gnome.desktop.background picture-uri; gsettings get org.gnome.desktop.background picture-uri-dark"]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.split("\n").map(s => s.trim().replace(/^'|'$/g, ""));
                root.uriLight = l[0] ?? "";
                root.uriDark = l[1] ?? "";
            }
        }
    }
    Process {
        running: true
        command: ["gsettings", "monitor", "org.gnome.desktop.background"]
        stdout: SplitParser { onRead: _ => debounce.restart() }
    }
    Timer { id: debounce; interval: 200; onTriggered: root.refresh() }

    // average colour of the top of the wallpaper (where the menu bar sits)
    property real topLuminance: 0.3
    ColorQuantizer {
        id: cq
        source: root.source.startsWith("/") ? "file://" + root.source : root.source
        depth: 0
        rescaleSize: 48
        onColorsChanged: {
            if (colors.length > 0) {
                const c = colors[0];
                root.topLuminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
            }
        }
    }
    readonly property bool lightBehindBar: topLuminance > 0.62
}
