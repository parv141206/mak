pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import qs.theme
import qs.services
import qs.components

// macOS Control Center (namespace mak-cc), laid out like macOS Tahoe: a 4-column grid of
// glass modules (unit u, gap g). Each module is its own piece of liquid glass floating
// over the desktop (Tahoe); Golden Gate / Mojave keep them on one shared glass panel.
//
//   [ Wi-Fi pill      ] [ Now Playing  ]
//   ( BT )  ( Awake )   [              ]
//   [ Focus pill      ] ( Dark ) ( Lock )
//   [ Display slider                   ]
//   [ Sound slider                     ]
//   ( Shot ) ( Settings ) ( Log Out ) ( Power )
//
// Opens under the menu bar at the right edge; Esc or a click outside closes it.
PopupLayer {
    id: cc
    required property var modelData
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]
    readonly property bool mine: Popups.menuScreen ? Popups.menuScreen === modelData : primary
    open: Popups.ccOpen && mine
    namespace: "mak-cc"
    grabKeyboard: true
    openDuration: 300
    closeDuration: 180
    onDismissed: Popups.closeAll()
    onOpenChanged: if (open) System.refreshBrightness()

    // grid
    readonly property real u: 68                       // one cell
    readonly property real g: 12                       // gap
    readonly property real cols2: u * 2 + g            // a half-width module
    readonly property real gridW: u * 4 + g * 3
    readonly property bool floating: Theme.tahoe       // Tahoe: modules float as separate glass
    readonly property real panelPad: floating ? 0 : 12
    readonly property real modR: Theme.version === "mojave" ? 12 : (floating ? 26 : 20)

    // module colours: their own glass when floating, a lighter tile on the panel otherwise
    readonly property color modFill: floating ? Theme.glassTint : Theme.tileFill
    readonly property color onCircle: Theme.dark ? "white" : Theme.accent
    readonly property color onGlyph: Theme.dark ? Theme.accent : "white"

    Item {
        anchors.fill: parent
        focus: cc.open
        Keys.onEscapePressed: Popups.closeAll()
    }

    Item {
        id: root
        width: cc.gridW + cc.panelPad * 2
        height: col.implicitHeight + cc.panelPad * 2
        x: parent.width - width - (cc.floating ? 10 : 8)
        y: Theme.barHeight + (cc.floating ? 8 : 6)

        // open: drop in from the menu bar with a soft scale, like macOS
        opacity: cc.progress
        transform: [
            Scale { origin.x: root.width; origin.y: 0; xScale: 0.92 + 0.08 * cc.progress; yScale: xScale },
            Translate { y: -10 * (1 - cc.progress) }
        ]
        // clicks in the gaps between modules do not dismiss
        MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }

        Glass {
            visible: !cc.floating
            anchors.fill: parent
            radius: Theme.version === "mojave" ? 12 : 26
            fillColor: Theme.glassTint
            borderColor: Theme.glassHair
            shadowBlur: 34
            shadowY: 10
        }

        Column {
            id: col
            x: cc.panelPad
            y: cc.panelPad
            width: cc.gridW
            spacing: cc.g

            // ── rows 1-2: Wi-Fi, Bluetooth, Keep Awake | Now Playing ─────
            Row {
                spacing: cc.g
                Column {
                    spacing: cc.g
                    PillToggle {
                        icon: System.wifiEnabled ? "wifi" : "wifi.slash"
                        on: System.wifiEnabled
                        title: "Wi-Fi"
                        subtitle: !System.wifiEnabled ? "Off" : (System.wifiName || (System.wiredConnected ? "Ethernet" : "Not Connected"))
                        onToggled: System.toggleWifi()
                    }
                    Row {
                        spacing: cc.g
                        CircleButton {
                            icon: "bluetooth"
                            on: System.btEnabled
                            tip: "Bluetooth"
                            onClicked: System.toggleBluetooth()
                        }
                        CircleButton {
                            icon: "cup"
                            on: System.keepAwake
                            tip: "Keep Awake"
                            onClicked: System.keepAwake = !System.keepAwake
                        }
                    }
                }
                NowPlaying {}
            }

            // ── row 3: Focus | Dark Mode, Lock ───────────────────────────
            Row {
                spacing: cc.g
                PillToggle {
                    icon: "moon"
                    on: System.dnd
                    onColor: "#5e5ce6"
                    title: "Focus"
                    subtitle: System.dnd ? "Do Not Disturb" : ""
                    onToggled: System.dnd = !System.dnd
                }
                CircleButton {
                    icon: "appearance"
                    on: Theme.dark
                    tip: "Dark Mode"
                    onClicked: System.setDarkMode(!Theme.dark)
                }
                CircleButton {
                    icon: "lock"
                    tip: "Lock Screen"
                    onClicked: { Popups.closeAll(); Popups.locked = true; }
                }
            }

            // ── Display ──────────────────────────────────────────────────
            SliderModule {
                visible: System.hasBrightness
                title: "Display"
                CcSlider {
                    width: parent.width
                    icon: "sun.small"
                    maxIcon: "sun"
                    value: System.brightness
                    onMoved: v => System.setBrightness(v)
                }
            }

            // ── Sound ────────────────────────────────────────────────────
            SliderModule {
                title: "Sound"
                CcSlider {
                    width: parent.width
                    icon: "speaker"
                    iconLevel: 0
                    maxIcon: System.muted ? "speaker.slash" : "speaker"
                    maxIconLevel: 3
                    value: System.muted ? 0 : System.volume
                    enabled: System.hasAudio
                    opacity: System.hasAudio ? 1 : 0.45
                    onMoved: v => System.setVolume(v)
                }
            }

            // ── row: quick actions ───────────────────────────────────────
            Row {
                spacing: cc.g
                CircleButton {
                    icon: "screenshot"
                    tip: "Screenshot"
                    onClicked: { Popups.closeAll(); System.run([Quickshell.shellDir + "/../bin/mak-hypr-screenshot", "area"]); }
                }
                CircleButton {
                    icon: "gear"
                    tip: "Settings"
                    onClicked: { Popups.closeAll(); System.openSettings(); }
                }
                CircleButton {
                    icon: "logout"
                    tip: "Log Out"
                    onClicked: Popups.openDialog("logout", cc.modelData)
                }
                CircleButton {
                    icon: "power"
                    tip: "Shut Down"
                    onClicked: Popups.openDialog("shutdown", cc.modelData)
                }
            }
        }
    }

    // ── building blocks ─────────────────────────────────────────────
    // A module: liquid glass of its own when floating, a lighter tile on the panel otherwise.
    component Module: Item {
        id: mod
        property real radius: cc.modR
        property bool hot: false
        signal clicked()
        Glass {
            anchors.fill: parent
            radius: mod.radius
            fillColor: cc.modFill
            borderColor: cc.floating ? Theme.glassHair : Qt.rgba(0, 0, 0, 0)
            rim: cc.floating ? (Theme.dark ? 0.8 : 1) : 0.35
            shadow: cc.floating
            shadowBlur: 20
            shadowY: 4
            shadowStrength: 0.55
        }
        // hover / press brightening
        Rectangle {
            anchors.fill: parent
            radius: mod.radius
            color: Theme.dark ? "white" : "white"
            opacity: modMa.pressed ? 0.16 : (mod.hot && modMa.containsMouse ? 0.08 : 0)
            Behavior on opacity { NumberAnimation { duration: 120 } }
        }
        MouseArea { id: modMa; anchors.fill: parent; hoverEnabled: true; onClicked: mod.clicked() }
    }

    // Wi-Fi / Focus: a two-cell pill with a round icon, title and status.
    component PillToggle: Module {
        id: pt
        property string icon
        property bool on
        property color onColor: cc.onCircle
        property string title
        property string subtitle
        signal toggled()
        width: cc.cols2
        height: cc.u
        radius: Theme.version === "mojave" ? 12 : height / 2
        hot: true
        onClicked: pt.toggled()
        Rectangle {
            id: dot
            x: (pt.height - width) / 2
            anchors.verticalCenter: parent.verticalCenter
            width: Math.round(pt.height * 0.68); height: width
            radius: width / 2
            color: pt.on ? pt.onColor : Theme.controlOff
            Behavior on color { ColorAnimation { duration: 160 } }
            Symbol {
                anchors.centerIn: parent
                name: pt.icon
                size: Math.round(parent.width * 0.5)
                color: pt.on ? (pt.onColor === cc.onCircle ? cc.onGlyph : "white") : Theme.label
            }
        }
        Column {
            anchors.left: dot.right
            anchors.leftMargin: 10
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            spacing: 1
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: pt.title
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 14
                font.weight: Font.DemiBold
            }
            Text {
                width: parent.width
                visible: text !== ""
                elide: Text.ElideRight
                text: pt.subtitle
                color: Theme.label2
                font.family: Theme.fontText
                font.pixelSize: 12
            }
        }
    }

    // A one-cell round control: accent glyph on white when on, glass when off.
    component CircleButton: Module {
        id: cb
        property string icon
        property bool on: false
        property string tip
        width: cc.u
        height: cc.u
        radius: Theme.version === "mojave" ? 12 : width / 2
        hot: true
        Rectangle {
            anchors.fill: parent
            radius: cb.radius
            color: cc.onCircle
            opacity: cb.on ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: 160 } }
        }
        Symbol {
            anchors.centerIn: parent
            name: cb.icon
            size: 26
            color: cb.on ? cc.onGlyph : Theme.label
        }
    }

    // Display / Sound: full width, title over the slider.
    component SliderModule: Module {
        id: sm
        property string title
        default property alias content: slot.data
        width: cc.gridW
        height: cc.u + 4
        Text {
            x: 16
            y: 13
            text: sm.title
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 14
            font.weight: Font.DemiBold
        }
        Item {
            id: slot
            x: 16
            width: parent.width - 32
            height: 22
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 12
        }
    }

    // Now Playing: a 2x2 module with artwork, title, artist and transport controls.
    component NowPlaying: Module {
        id: np
        width: cc.cols2
        height: cc.cols2
        readonly property var player: Mpris.players.values.find(p => p.isPlaying) ?? Mpris.players.values[0] ?? null
        Rectangle {
            id: art
            x: 16; y: 16
            width: 50; height: 50
            radius: 11
            color: Theme.dark ? Qt.rgba(1, 1, 1, 0.12) : Qt.rgba(1, 1, 1, 0.5)
            clip: true
            Image {
                anchors.fill: parent
                source: np.player?.trackArtUrl ?? ""
                fillMode: Image.PreserveAspectCrop
                sourceSize: Qt.size(92, 92)
                asynchronous: true
                visible: status === Image.Ready
            }
            Symbol {
                anchors.centerIn: parent
                visible: !np.player?.trackArtUrl
                name: "music"
                size: 22
                color: Theme.label2
            }
        }
        Column {
            x: 16
            y: art.y + art.height + 10
            width: parent.width - 32
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: np.player ? (np.player.trackTitle || np.player.identity || "Unknown") : "Not Playing"
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 14
                font.weight: Font.DemiBold
            }
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: np.player ? (np.player.trackArtist || np.player.identity || "") : "Music"
                color: Theme.label2
                font.family: Theme.fontText
                font.pixelSize: 12
            }
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 10
            spacing: 8
            opacity: np.player ? 1 : 0.4
            IconButton { icon: "backward"; onClicked: np.player?.previous() }
            IconButton { icon: np.player?.isPlaying ? "pause" : "play"; big: true; onClicked: np.player?.togglePlaying() }
            IconButton { icon: "forward"; onClicked: np.player?.next() }
        }
    }

    component IconButton: Item {
        id: ib
        property string icon
        property bool big: false
        signal clicked()
        width: 40; height: 34
        Rectangle { anchors.fill: parent; radius: 15; color: Theme.label; opacity: ibm.pressed ? 0.12 : 0 }
        Symbol { anchors.centerIn: parent; name: ib.icon; size: ib.big ? 28 : 24; color: Theme.label }
        MouseArea { id: ibm; anchors.fill: parent; onClicked: ib.clicked() }
    }
}
