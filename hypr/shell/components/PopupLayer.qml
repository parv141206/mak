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
    property int openDuration: 280
    property int closeDuration: 150
    // progress: opacity (quick ease-out in, faster ease-in out);
    // pop: scale/offset with a slight spring overshoot on open, like macOS popovers
    property real progress: open ? 1 : 0
    property real pop: open ? 1 : 0
    signal dismissed()

    Behavior on progress {
        NumberAnimation {
            duration: p.open ? Math.round(p.openDuration * 0.7) : p.closeDuration
            easing.type: p.open ? Easing.OutCubic : Easing.InQuad
        }
    }
    Behavior on pop {
        NumberAnimation {
            duration: p.open ? p.openDuration : p.closeDuration
            easing.type: p.open ? Easing.OutBack : Easing.InCubic
            easing.overshoot: 1.1
        }
    }

    visible: open || progress > 0 || pop > 0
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
