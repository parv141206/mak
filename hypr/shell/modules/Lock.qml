pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.Pam
import qs.theme
import qs.services
import qs.components

// macOS lock screen on ext-session-lock (WlSessionLock), matching the GNOME mak-lock:
// date over a big clock at the top, avatar + name + frosted pill password field at the
// bottom, shake + "Incorrect password" on failure. PAM service "login".
//
// Safety: the session only unlocks when PAM reports Success (Popups.locked = false).
// If this process dies while locked, Hyprland keeps the session locked (that is the
// ext-session-lock contract). Recovery: switch to a TTY (Ctrl+Alt+F3), log in, then
// either restart the shell and lock/unlock again:
//     qs -p ~/.local/share/mak-hypr/shell ipc call lock lock    (after starting it)
// or end the session:  hyprctl dispatch 'hl.dsp.exit()'.
//
// Testing: MAK_LOCK_STUB=1 replaces PAM with a stub (password "test" unlocks, anything
// else fails) so the UI and the failure path can be tested without real passwords.
Scope {
    id: root
    readonly property bool stub: Quickshell.env("MAK_LOCK_STUB") === "1"

    // shared across all screens' surfaces
    property string status: ""
    property bool busy: false
    property int failures: 0
    signal failed()

    function submit(password) {
        if (busy || password === "") return;
        busy = true;
        status = "";
        if (stub) {
            stubTimer.ok = password === "test";
            stubTimer.restart();
            return;
        }
        pam.pending = password;
        pam.start();
    }
    function onResult(ok) {
        busy = false;
        if (ok) {
            status = "";
            failures = 0;
            Popups.locked = false;
        } else {
            failures++;
            status = "Incorrect password";
            failed();
        }
    }

    Timer {
        id: stubTimer
        property bool ok: false
        interval: 600
        onTriggered: root.onResult(ok)
    }

    PamContext {
        id: pam
        property string pending: ""
        config: "login"
        onResponseRequiredChanged: {
            if (responseRequired && pending !== "") {
                respond(pending);
                pending = "";
            }
        }
        onCompleted: result => { pending = ""; root.onResult(result === PamResult.Success); }
        onError: err => { pending = ""; root.busy = false; root.status = "Authentication error"; root.failed(); }
    }

    WlSessionLock {
        id: lock
        locked: Popups.locked
        onLockedChanged: if (!locked) { root.status = ""; root.busy = false; }

        WlSessionLockSurface {
            id: surface
            color: "black"

            Item {
                id: scene
                anchors.fill: parent
                readonly property bool isPrimary: surface.screen === Quickshell.screens[0]

                // fade the lock in
                opacity: 0
                Component.onCompleted: opacity = 1
                Behavior on opacity { NumberAnimation { duration: 350; easing.type: Easing.OutCubic } }

                Image {
                    id: wall
                    anchors.fill: parent
                    source: Wallpaper.source
                    fillMode: Image.PreserveAspectCrop
                    sourceSize: Qt.size(surface.width, surface.height)
                    asynchronous: true
                    visible: false
                }
                MultiEffect {
                    anchors.fill: parent
                    source: wall
                    blurEnabled: true
                    blur: 0.35
                    blurMax: 48
                    brightness: -0.06
                }

                SystemClock { id: clock; precision: SystemClock.Seconds }

                // ── date + time ────────────────────────────────────────
                Column {
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: Math.round(surface.height * 0.075)
                    spacing: -6
                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: Qt.formatDate(clock.date, "dddd, MMMM d")
                        color: Qt.rgba(1, 1, 1, 0.86)
                        font.family: "Inter Display"
                        font.pixelSize: 24
                        font.weight: Font.DemiBold
                        style: Text.Normal
                    }
                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: Qt.formatTime(clock.date, "h:mm AP").replace(/\s*[AaPp][Mm]$/, "")
                        color: Qt.rgba(1, 1, 1, 0.9)
                        font.family: "Inter Display"
                        font.pixelSize: 124
                        font.weight: Font.DemiBold
                        font.features: { "tnum": 1 }
                    }
                }

                // ── user + password ────────────────────────────────────
                Column {
                    id: user
                    visible: scene.isPrimary
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: Math.round(surface.height * 0.085)
                    spacing: 0

                    Rectangle {
                        id: avatar
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: 64; height: 64; radius: 32
                        color: Qt.rgba(1, 1, 1, 0.22)
                        border.width: 1
                        border.color: Qt.rgba(1, 1, 1, 0.3)
                        clip: true
                        Image {
                            id: face
                            anchors.fill: parent
                            visible: false
                            source: System.avatar ? "file://" + System.avatar : ""
                            fillMode: Image.PreserveAspectCrop
                            sourceSize: Qt.size(128, 128)
                        }
                        MultiEffect {
                            anchors.fill: parent
                            source: face
                            visible: face.status === Image.Ready
                            maskEnabled: true
                            maskSource: circleMask
                        }
                        Item {
                            id: circleMask
                            anchors.fill: parent
                            layer.enabled: true
                            visible: false
                            Rectangle { anchors.fill: parent; radius: width / 2 }
                        }
                        Text {
                            visible: face.status !== Image.Ready
                            anchors.centerIn: parent
                            text: System.displayName.split(" ").map(w => w.charAt(0)).join("").slice(0, 2).toUpperCase()
                            color: "white"
                            font.family: Theme.fontDisplay
                            font.pixelSize: 26
                            font.weight: Font.DemiBold
                        }
                    }
                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        topPadding: 10
                        bottomPadding: 12
                        text: System.displayName
                        color: "white"
                        font.family: Theme.fontText
                        font.pixelSize: 15
                        font.weight: Font.DemiBold
                    }

                    Item {
                        id: field
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: 196
                        height: 30
                        property real shakeX: 0
                        transform: Translate { x: field.shakeX }

                        SequentialAnimation {
                            id: shake
                            NumberAnimation { target: field; property: "shakeX"; to: -14; duration: 50; easing.type: Easing.OutQuad }
                            NumberAnimation { target: field; property: "shakeX"; to: 12; duration: 70 }
                            NumberAnimation { target: field; property: "shakeX"; to: -9; duration: 65 }
                            NumberAnimation { target: field; property: "shakeX"; to: 6; duration: 60 }
                            NumberAnimation { target: field; property: "shakeX"; to: -3; duration: 55 }
                            NumberAnimation { target: field; property: "shakeX"; to: 0; duration: 50 }
                        }
                        Connections {
                            target: root
                            function onFailed() { shake.restart(); pw.text = ""; }
                        }

                        Rectangle {
                            anchors.fill: parent
                            radius: height / 2
                            color: pw.activeFocus ? Qt.rgba(1, 1, 1, 0.25) : Qt.rgba(1, 1, 1, 0.2)
                            border.width: 1
                            border.color: pw.activeFocus ? Qt.rgba(1, 1, 1, 0.32) : Qt.rgba(1, 1, 1, 0.2)
                        }
                        TextInput {
                            id: pw
                            anchors.left: parent.left
                            anchors.leftMargin: 14
                            anchors.right: go.left
                            anchors.rightMargin: 6
                            anchors.verticalCenter: parent.verticalCenter
                            echoMode: TextInput.Password
                            passwordCharacter: "\u25cf"
                            color: "white"
                            selectionColor: Qt.rgba(1, 1, 1, 0.35)
                            font.family: Theme.fontText
                            font.pixelSize: 13
                            font.weight: Font.Medium
                            clip: true
                            focus: scene.isPrimary
                            enabled: !root.busy
                            Component.onCompleted: if (scene.isPrimary) forceActiveFocus()
                            onTextChanged: if (text !== "") root.status = ""
                            onAccepted: root.submit(text)
                            Keys.onEscapePressed: text = ""
                            Text {
                                visible: pw.text === ""
                                anchors.verticalCenter: parent.verticalCenter
                                text: root.busy ? "" : "Enter Password"
                                color: Qt.rgba(1, 1, 1, 0.62)
                                font: pw.font
                            }
                        }
                        // spinner while checking, arrow when there is text
                        Rectangle {
                            id: go
                            anchors.right: parent.right
                            anchors.rightMargin: 4
                            anchors.verticalCenter: parent.verticalCenter
                            width: 22; height: 22; radius: 11
                            color: Qt.rgba(1, 1, 1, 0.85)
                            opacity: pw.text !== "" && !root.busy ? 1 : 0
                            Behavior on opacity { NumberAnimation { duration: 120 } }
                            Symbol { anchors.centerIn: parent; name: "chevron.right"; size: 12; weight: 1.3; color: Qt.rgba(0.16, 0.16, 0.16, 0.9) }
                            MouseArea { anchors.fill: parent; onClicked: root.submit(pw.text) }
                        }
                        Item {
                            anchors.right: parent.right
                            anchors.rightMargin: 8
                            anchors.verticalCenter: parent.verticalCenter
                            width: 14; height: 14
                            visible: root.busy
                            Rectangle {
                                anchors.fill: parent
                                radius: 7
                                color: "transparent"
                                border.width: 2
                                border.color: Qt.rgba(1, 1, 1, 0.3)
                            }
                            Rectangle {
                                width: 4; height: 4; radius: 2
                                color: "white"
                                x: 5 + 5 * Math.cos(spin.angle); y: 5 + 5 * Math.sin(spin.angle)
                            }
                            NumberAnimation on rotation { from: 0; to: 360; duration: 900; loops: Animation.Infinite; running: root.busy }
                            QtObject { id: spin; property real angle: 0 }
                        }
                    }

                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        topPadding: 8
                        text: root.status
                        opacity: root.status !== "" ? 1 : 0
                        Behavior on opacity { NumberAnimation { duration: 150 } }
                        color: Qt.rgba(1, 1, 1, 0.92)
                        font.family: Theme.fontText
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                    }
                }

                // clicking anywhere focuses the field
                MouseArea {
                    anchors.fill: parent
                    z: -1
                    onPressed: if (scene.isPrimary) pw.forceActiveFocus()
                }
            }
        }
    }
}
