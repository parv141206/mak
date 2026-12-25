import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services

// Desktop wallpaper on the background layer (namespace mak-wallpaper). Cross-fades
// when the GNOME wallpaper setting changes.
PanelWindow {
    id: w
    required property var modelData
    screen: modelData
    color: "black"
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Background
    WlrLayershell.namespace: "mak-wallpaper"

    property Image current: a
    function show(src) {
        const next = current === a ? b : a;
        next.source = src;
    }
    Component.onCompleted: show(Wallpaper.source)
    Connections {
        target: Wallpaper
        function onSourceChanged() { w.show(Wallpaper.source); }
    }

    component Layer: Image {
        anchors.fill: parent
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        cache: false
        // decode at screen size: a 6000px JPEG would otherwise cost ~140 MB of texture
        sourceSize: Qt.size(w.width * (w.screen?.devicePixelRatio ?? 1), w.height * (w.screen?.devicePixelRatio ?? 1))
        opacity: w.current === this ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 500; easing.type: Easing.InOutQuad } }
        onStatusChanged: if (status === Image.Ready && source != "") w.current = this
    }
    Layer { id: a }
    Layer { id: b }

    // Menu bar scrim (Tahoe, as in the GNOME rice): the wallpaper darkens ~22% under white
    // glyphs, fading out over ~2.5 bar heights, or brightens ~28% under black glyphs. It is
    // part of the desktop picture, so windows cover it.
    readonly property bool darkText: !Theme.dark && Wallpaper.lightBehindBar
    Rectangle {
        id: scrim
        visible: Theme.version !== "mojave"
        width: parent.width
        height: Theme.barHeight * (w.darkText ? 1.6 : 2.5)
        // white glyphs over a bright sky need more: the scrim deepens with the luminance
        // under the bar (0.22 on dark pictures up to ~0.36 on near-white ones)
        readonly property real dim: 0.22 + 0.4 * Math.max(0, Wallpaper.topLuminance - 0.45)
        gradient: Gradient {
            GradientStop { position: 0; color: w.darkText ? Qt.rgba(1, 1, 1, 0.28) : Qt.rgba(0, 0, 0, scrim.dim) }
            GradientStop { position: 0.45; color: w.darkText ? Qt.rgba(1, 1, 1, 0.12) : Qt.rgba(0, 0, 0, scrim.dim * 0.45) }
            GradientStop { position: 1; color: "transparent" }
        }
    }
}
