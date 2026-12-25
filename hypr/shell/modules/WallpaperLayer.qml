import QtQuick
import Quickshell
import Quickshell.Wayland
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
}
