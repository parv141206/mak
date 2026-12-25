pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import qs.theme
import qs.services
import qs.components

// macOS Control Center (namespace mak-cc): connectivity block, Focus, appearance and
// lock tiles, Display and Sound sliders, Now Playing. Opens under the menu bar at the
// right edge; Esc or a click outside closes it.
PopupLayer {
    id: cc
    required property var modelData
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]
    readonly property bool mine: Popups.menuScreen ? Popups.menuScreen === modelData : primary
    open: Popups.ccOpen && mine
    namespace: "mak-cc"
    grabKeyboard: true
    openDuration: 280
    closeDuration: 180
    onDismissed: Popups.closeAll()
    onOpenChanged: if (open) System.refreshBrightness()

    readonly property real tileR: Theme.version === "mojave" ? 10 : (Theme.version === "goldengate" ? 18 : 20)
    readonly property real gap: 10

    Item {
        anchors.fill: parent
        focus: cc.open
        Keys.onEscapePressed: Popups.closeAll()
    }

    Glass {
        id: panel
        width: 320
        height: col.implicitHeight + cc.gap * 2
        x: parent.width - width - 8
        y: Theme.barHeight + 6
        radius: Theme.version === "mojave" ? 12 : 26
        fillColor: Theme.dark ? Qt.rgba(0.12, 0.12, 0.13, 0.55) : Qt.rgba(0.96, 0.96, 0.97, 0.55)
        shadowBlur: 36
        shadowY: 10

        // open: drop in from the menu bar with a soft scale, like macOS
        opacity: cc.progress
        transform: [
            Scale { origin.x: panel.width; origin.y: 0; xScale: 0.94 + 0.06 * cc.progress; yScale: xScale },
            Translate { y: -8 * (1 - cc.progress) }
        ]
        MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }

        Column {
            id: col
            x: cc.gap
            y: cc.gap
            width: parent.width - cc.gap * 2
            spacing: cc.gap

            // ── row 1: connectivity | focus + small tiles ───────────
            Row {
                spacing: cc.gap
                width: parent.width
                Tile {
                    id: conn
                    width: (parent.width - cc.gap) / 2
                    height: 140
                    Column {
                        anchors.fill: parent
                        anchors.margins: 10
                        spacing: 8
                        ToggleRow {
                            icon: System.wifiEnabled ? "wifi" : "wifi.slash"
                            on: System.wifiEnabled
                            title: "Wi-Fi"
                            subtitle: !System.wifiEnabled ? "Off" : (System.wifiName || (System.wiredConnected ? "Ethernet" : "Not Connected"))
                            onToggled: System.toggleWifi()
                        }
                        ToggleRow {
                            icon: "bluetooth"
                            on: System.btEnabled
                            title: "Bluetooth"
                            subtitle: !System.btAdapter ? "Unavailable" : (!System.btEnabled ? "Off" : (System.btConnected.length ? System.btConnected[0].name : "On"))
                            onToggled: System.toggleBluetooth()
                        }
                        ToggleRow {
                            icon: "cup"
                            on: System.keepAwake
                            title: "Keep Awake"
                            subtitle: System.keepAwake ? "On" : "Off"
                            onToggled: System.keepAwake = !System.keepAwake
                        }
                    }
                }
                Column {
                    id: rc
                    width: (parent.width - cc.gap) / 2
                    spacing: cc.gap
                    Tile {
                        width: parent.width
                        height: 65
                        onClicked: System.dnd = !System.dnd
                        Row {
                            anchors.verticalCenter: parent.verticalCenter
                            x: 10
                            spacing: 8
                            Circle { icon: "moon"; on: System.dnd; onColor: "#5e5ce6"; onToggled: System.dnd = !System.dnd }
                            Column {
                                anchors.verticalCenter: parent.verticalCenter
                                Text { text: "Focus"; color: Theme.label; font.family: Theme.fontText; font.pixelSize: 13; font.weight: Font.DemiBold }
                                Text { text: System.dnd ? "Do Not Disturb" : "Off"; color: Theme.label2; font.family: Theme.fontText; font.pixelSize: 11 }
                            }
                        }
                    }
                    Row {
                        spacing: cc.gap
                        SmallTile {
                            width: (rc.width - cc.gap) / 2
                            icon: "moon"
                            label: "Dark Mode"
                            on: Theme.dark
                            onClicked: System.setDarkMode(!Theme.dark)
                        }
                        SmallTile {
                            width: (rc.width - cc.gap) / 2
                            icon: "lock"
                            label: "Lock"
                            on: false
                            onClicked: { Popups.closeAll(); Popups.locked = true; }
                        }
                    }
                }
            }

            // ── Display ─────────────────────────────────────────────
            Tile {
                width: parent.width
                height: 62
                visible: System.hasBrightness
                Column {
                    anchors.fill: parent
                    anchors.margins: 10
                    spacing: 8
                    Text { text: "Display"; color: Theme.label; font.family: Theme.fontText; font.pixelSize: 13; font.weight: Font.DemiBold }
                    CcSlider {
                        width: parent.width
                        icon: "sun.small"
                        value: System.brightness
                        onMoved: v => System.setBrightness(v)
                    }
                }
            }

            // ── Sound ───────────────────────────────────────────────
            Tile {
                width: parent.width
                height: 62
                Column {
                    anchors.fill: parent
                    anchors.margins: 10
                    spacing: 8
                    Text { text: "Sound"; color: Theme.label; font.family: Theme.fontText; font.pixelSize: 13; font.weight: Font.DemiBold }
                    CcSlider {
                        width: parent.width
                        icon: System.muted ? "speaker.slash" : "speaker"
                        iconLevel: System.volume <= 0.01 ? 0 : System.volume < 0.34 ? 1 : System.volume < 0.67 ? 2 : 3
                        value: System.muted ? 0 : System.volume
                        enabled: System.hasAudio
                        opacity: System.hasAudio ? 1 : 0.5
                        onMoved: v => System.setVolume(v)
                    }
                }
            }

            // ── Now Playing ─────────────────────────────────────────
            Tile {
                id: np
                width: parent.width
                height: 64
                readonly property var player: Mpris.players.values.find(p => p.isPlaying) ?? Mpris.players.values[0] ?? null
                Rectangle {
                    id: art
                    x: 10
                    anchors.verticalCenter: parent.verticalCenter
                    width: 44; height: 44
                    radius: 8
                    color: Theme.dark ? Qt.rgba(1, 1, 1, 0.1) : Qt.rgba(0, 0, 0, 0.06)
                    clip: true
                    Image {
                        anchors.fill: parent
                        source: np.player?.trackArtUrl ?? ""
                        fillMode: Image.PreserveAspectCrop
                        sourceSize: Qt.size(88, 88)
                        asynchronous: true
                        visible: status === Image.Ready
                    }
                    Symbol {
                        anchors.centerIn: parent
                        visible: !np.player?.trackArtUrl
                        name: "music"
                        size: 20
                        color: Theme.label3
                    }
                }
                Column {
                    anchors.left: art.right
                    anchors.leftMargin: 10
                    anchors.right: controls.left
                    anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    Text {
                        width: parent.width
                        elide: Text.ElideRight
                        text: np.player ? (np.player.trackTitle || np.player.identity || "Unknown") : "Not Playing"
                        color: Theme.label
                        font.family: Theme.fontText
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    Text {
                        width: parent.width
                        elide: Text.ElideRight
                        visible: text !== ""
                        text: np.player?.trackArtist ?? ""
                        color: Theme.label2
                        font.family: Theme.fontText
                        font.pixelSize: 11
                    }
                }
                Row {
                    id: controls
                    anchors.right: parent.right
                    anchors.rightMargin: 10
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4
                    opacity: np.player ? 1 : 0.35
                    IconButton { icon: "backward"; onClicked: np.player?.previous() }
                    IconButton { icon: np.player?.isPlaying ? "pause" : "play"; onClicked: np.player?.togglePlaying() }
                    IconButton { icon: "forward"; onClicked: np.player?.next() }
                }
            }
        }
    }

    // ── building blocks ─────────────────────────────────────────────
    component Tile: Item {
        id: tile
        signal clicked()
        Rectangle {
            anchors.fill: parent
            radius: cc.tileR
            color: Theme.tileFill
            border.width: 0.5
            border.color: Theme.tileBorder
        }
        MouseArea { anchors.fill: parent; onClicked: tile.clicked() }
    }

    component Circle: Item {
        id: circ
        property string icon
        property bool on
        property color onColor: Theme.accent
        signal toggled()
        width: 28; height: 28
        Rectangle {
            anchors.fill: parent
            radius: width / 2
            color: circ.on ? circ.onColor : (Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(0, 0, 0, 0.08))
            Behavior on color { ColorAnimation { duration: 140 } }
        }
        Symbol { anchors.centerIn: parent; name: circ.icon; size: 15; color: circ.on ? "white" : Theme.label }
        MouseArea { anchors.fill: parent; onClicked: circ.toggled() }
    }

    component ToggleRow: Row {
        id: tr
        property string icon
        property bool on
        property string title
        property string subtitle
        signal toggled()
        spacing: 8
        width: parent?.width ?? 0
        Circle { icon: tr.icon; on: tr.on; onToggled: tr.toggled() }
        Column {
            anchors.verticalCenter: parent.verticalCenter
            width: tr.width - 36
            Text { text: tr.title; color: Theme.label; font.family: Theme.fontText; font.pixelSize: 12; font.weight: Font.DemiBold }
            Text { width: parent.width; elide: Text.ElideRight; text: tr.subtitle; color: Theme.label2; font.family: Theme.fontText; font.pixelSize: 11 }
        }
    }

    component SmallTile: Item {
        id: st
        property string icon
        property string label
        property bool on
        signal clicked()
        height: 65
        Rectangle {
            anchors.fill: parent
            radius: cc.tileR
            color: st.on ? Theme.accent : Theme.tileFill
            border.width: 0.5
            border.color: Theme.tileBorder
            Behavior on color { ColorAnimation { duration: 160 } }
        }
        Symbol { anchors.centerIn: parent; anchors.verticalCenterOffset: -6; name: st.icon; size: 18; color: st.on ? "white" : Theme.label }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 6
            text: st.label
            color: st.on ? "white" : Theme.label2
            font.family: Theme.fontText
            font.pixelSize: 9
            font.weight: Font.Medium
        }
        MouseArea { anchors.fill: parent; onClicked: st.clicked() }
    }

    component IconButton: Item {
        id: ib
        property string icon
        signal clicked()
        width: 26; height: 26
        Rectangle { anchors.fill: parent; radius: 13; color: ibm.pressed ? Theme.fill2 : "transparent" }
        Symbol { anchors.centerIn: parent; name: ib.icon; size: 15; color: Theme.label }
        MouseArea { id: ibm; anchors.fill: parent; onClicked: ib.clicked() }
    }
}
