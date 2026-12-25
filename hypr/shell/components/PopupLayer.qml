import QtQuick
import Quickshell
import Quickshell.Wayland

// Full-screen transparent overlay that hosts a popup (menu, Control Center, Spotlight).
// A click anywhere outside the popup content dismisses it, like macOS. `progress`
// animates 0 → 1 on open; the surface is unmapped once it is back at 0.
PanelWindow {
    id: p
    property bool open: false
    property string namespace: "mak-popup"
    property bool grabKeyboard: false
    property int openDuration: 260
    property int closeDuration: 170
    property real progress: open ? 1 : 0
    signal dismissed()

    Behavior on progress {
        NumberAnimation {
            duration: p.open ? p.openDuration : p.closeDuration
            easing.type: p.open ? Easing.OutCubic : Easing.InCubic
        }
    }

    visible: open || progress > 0
    color: "transparent"
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: namespace
    WlrLayershell.keyboardFocus: open && grabKeyboard ? WlrKeyboardFocus.Exclusive : (open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None)

    MouseArea {
        anchors.fill: parent
        enabled: p.open
        acceptedButtons: Qt.AllButtons
        onPressed: p.dismissed()
    }
}
