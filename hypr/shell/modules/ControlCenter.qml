pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import Quickshell.Services.Pipewire
import qs.theme
import qs.services
import qs.components

// macOS Control Center (namespace mak-cc), laid out like macOS Tahoe: a 4-column grid of
// modules (cell u, gap g). On Tahoe every module is its own piece of liquid glass floating
// over the desktop (hyprglass traces each shape: contour mask); Golden Gate / Mojave keep
// them on one shared glass panel.
//
//   [ Wi-Fi      › ] [ Now Playing  ]
//   [ Bluetooth  › ] [              ]
//   [ Focus      › ] ( Dark ) ( Awake )
//   [ Display slider                  ]
//   [ Sound slider               (⊚)  ]
//   ( Lock ) ( Shot ) ( Settings ) ( Power )
//
// The circle of a pill toggles it; the rest of the pill (or a right click) opens its
// panel, which grows out of the module in place: Wi-Fi networks (nmcli), Bluetooth
// devices, sound output. Esc goes back, then closes; a click outside closes.
PopupLayer {
    id: cc
    required property var modelData
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]
    readonly property bool mine: Popups.menuScreen ? Popups.menuScreen === modelData : primary
    open: Popups.ccOpen && mine
    namespace: "mak-cc"
    grabKeyboard: true
    onDismissed: Popups.closeAll()
    onOpenChanged: {
        if (open) {
            System.refreshBrightness();
            Wifi.refresh(false);
        } else {
            detail = "";
        }
    }

    // grid
    readonly property real u: 66                       // one cell (a circle module)
    readonly property real g: 13                       // gap (Tahoe: a fifth of a cell)
    readonly property real cols2: u * 2 + g            // a half-width module
    readonly property real gridW: u * 4 + g * 3
    readonly property bool floating: Theme.tahoe       // Tahoe: modules float as separate glass
    readonly property real panelPad: floating ? 0 : 12
    readonly property real modR: Theme.version === "mojave" ? 12 : (floating ? 24 : 20)

    // module colours: their own (clear) glass when floating, a lighter tile on the panel otherwise
    readonly property color modFill: floating ? Theme.ccFill : Theme.tileFill
    readonly property color onCircle: "white"
    readonly property color onGlyph: Theme.accent

    // ── sub-panels ──────────────────────────────────────────────────
    property string detail: ""          // "" | "wifi" | "bluetooth" | "sound"
    property string shownDetail: ""     // stays set while the panel shrinks back
    property rect detailFrom: Qt.rect(0, 0, cc.cols2, cc.u)
    property real detailFromR: cc.u / 2
    property real dp: detail !== "" ? 1 : 0
    Behavior on dp {
        // grows out of the module with a little overshoot, folds back quicker
        NumberAnimation {
            duration: cc.detail !== "" ? 380 : 230
            easing.type: cc.detail !== "" ? Easing.OutBack : Easing.InOutCubic
            easing.overshoot: 0.7
        }
    }
    onDpChanged: if (dp <= 0.001 && detail === "") shownDetail = ""
    function openDetail(name, item, r) {
        const p = item.mapToItem(stack, 0, 0);
        detailFrom = Qt.rect(p.x, p.y, item.width, item.height);
        detailFromR = r;
        shownDetail = name;
        detail = name;
        if (name === "wifi") Wifi.refresh(true);
    }

    Item {
        anchors.fill: parent
        focus: cc.open
        Keys.onEscapePressed: {
            if (cc.detail !== "") cc.detail = "";
            else Popups.closeAll();
        }
    }

    Item {
        id: root
        width: cc.gridW + cc.panelPad * 2
        height: Math.max(col.implicitHeight, panel.height) + cc.panelPad * 2
        x: parent.width - width - (cc.floating ? 10 : 8)
        y: Theme.barHeight + (cc.floating ? 8 : 6)

        // open: drop out of the menu bar with a soft spring, like macOS
        opacity: Math.min(1, cc.progress * 1.6)
        transform: [
            Scale { origin.x: root.width - 40; origin.y: 0; xScale: 0.9 + 0.1 * cc.pop; yScale: xScale },
            Translate { y: -8 * (1 - cc.pop) }
        ]
        // clicks in the gaps between modules go back from a panel, never dismiss
        MouseArea { anchors.fill: parent; onPressed: m => { m.accepted = true; if (cc.detail !== "") cc.detail = ""; } }

        Glass {
            visible: !cc.floating
            anchors.fill: parent
            radius: Theme.version === "mojave" ? 12 : 26
            fillColor: Theme.glassTint
            borderColor: Theme.glassHair
            shadowBlur: 34
            shadowY: 10
        }

        Item {
            id: stack
            x: cc.panelPad
            y: cc.panelPad
            width: cc.gridW
            height: col.implicitHeight

        Column {
            id: col
            width: cc.gridW
            spacing: cc.g
            opacity: 1 - Math.min(1, cc.dp * 1.5)
            visible: opacity > 0.01
            scale: 1 - 0.04 * Math.min(1, cc.dp)
            transformOrigin: Item.Top

            // ── rows 1-2: Wi-Fi, Bluetooth | Now Playing ─────────────────
            Row {
                spacing: cc.g
                Column {
                    spacing: cc.g
                    PillToggle {
                        id: wifiPill
                        icon: System.wifiEnabled ? "wifi" : "wifi.slash"
                        on: System.wifiEnabled
                        title: "Wi-Fi"
                        subtitle: !System.wifiEnabled ? "Off" : (System.wifiName || (System.wiredConnected ? "Ethernet" : "Not Connected"))
                        onToggled: System.toggleWifi()
                        onOpenPanel: cc.openDetail("wifi", wifiPill, wifiPill.radius)
                    }
                    PillToggle {
                        id: btPill
                        icon: "bluetooth"
                        on: System.btEnabled
                        title: "Bluetooth"
                        subtitle: !System.btEnabled ? "Off" : (System.btConnected.length ? (System.btConnected[0].name || "Connected") : "On")
                        onToggled: System.toggleBluetooth()
                        onOpenPanel: cc.openDetail("bluetooth", btPill, btPill.radius)
                    }
                }
                NowPlaying {}
            }

            // ── row 3: Focus | Dark Mode, Keep Awake ─────────────────────
            Row {
                spacing: cc.g
                PillToggle {
                    id: focusPill
                    icon: System.dnd ? System.focusInfo.icon : "moon"
                    on: System.dnd
                    onColor: System.focusInfo.color
                    onGlyphColor: "white"
                    title: System.dnd ? System.focusMode : "Focus"
                    subtitle: System.dnd ? "On" : ""
                    onToggled: System.dnd = !System.dnd
                    onOpenPanel: cc.openDetail("focus", focusPill, focusPill.radius)
                }
                CircleButton {
                    icon: "appearance"
                    on: Theme.dark
                    tip: "Dark Mode"
                    onClicked: System.setDarkMode(!Theme.dark)
                }
                CircleButton {
                    icon: "cup"
                    on: System.keepAwake
                    tip: "Keep Awake"
                    onClicked: System.keepAwake = !System.keepAwake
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

            // ── Sound (the AirPlay-style button opens the output picker) ─
            SliderModule {
                id: soundMod
                title: "Sound"
                trailing: 34
                onRightClicked: cc.openDetail("sound", soundMod, cc.modR)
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
                SmallCircle {
                    parent: soundMod
                    z: 5
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 10
                    icon: "airplay"
                    onClicked: cc.openDetail("sound", soundMod, cc.modR)
                }
            }

            // ── Design: the rice's three designs (palette + app themes) ─
            DesignModule {}

            // ── row: quick actions ───────────────────────────────────────
            Row {
                spacing: cc.g
                CircleButton {
                    icon: "lock"
                    tip: "Lock Screen"
                    onClicked: { Popups.closeAll(); Popups.locked = true; }
                }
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
                    icon: "power"
                    tip: "Shut Down"
                    onClicked: Popups.openDialog("shutdown", cc.modelData)
                }
            }
        }

        // ── the open panel: grows from its module to the full width ─────
        Item {
            id: panel
            readonly property real t: cc.dp
            readonly property real fullH: Math.max(cc.u, (panelLoader.item?.implicitHeight ?? 200) + 2)
            visible: cc.shownDetail !== "" && t > 0.001
            x: cc.detailFrom.x * (1 - t)
            y: cc.detailFrom.y * (1 - t)
            width: cc.detailFrom.width + (cc.gridW - cc.detailFrom.width) * t
            height: Math.max(0, cc.detailFrom.height + (fullH - cc.detailFrom.height) * t)
            MouseArea { anchors.fill: parent; onPressed: m => m.accepted = true }
            Glass {
                anchors.fill: parent
                radius: Math.min(height / 2, cc.detailFromR + (22 - cc.detailFromR) * Math.min(1, panel.t))
                fillColor: cc.modFill
                borderColor: Theme.compositorGlass ? Theme.glassEdge : Theme.glassHair
                rim: Theme.dark ? 0.8 : 1
                shadow: !Theme.compositorGlass
                shadowBlur: 24
                shadowY: 6
                shadowStrength: 0.7
            }
            Loader {
                id: panelLoader
                width: cc.gridW
                // content keeps its final size and is revealed by the growing glass
                clip: false
                opacity: Math.max(0, Math.min(1, (panel.t - 0.35) / 0.5))
                sourceComponent: cc.shownDetail === "wifi" ? wifiPanel
                               : cc.shownDetail === "bluetooth" ? btPanel
                               : cc.shownDetail === "sound" ? soundPanel
                               : cc.shownDetail === "focus" ? focusPanel : null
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
        readonly property bool hovered: modMa.containsMouse
        signal clicked()
        signal rightClicked()
        Glass {
            anchors.fill: parent
            radius: mod.radius
            fillColor: cc.modFill
            borderColor: cc.floating ? (Theme.compositorGlass ? Theme.glassEdge : Theme.glassHair) : Qt.rgba(0, 0, 0, 0)
            rim: cc.floating ? (Theme.dark ? 0.8 : 1) : 0.35
            // over hyprglass a QML shadow would be traced as part of the glass shape
            shadow: cc.floating && !Theme.compositorGlass
            shadowBlur: 20
            shadowY: 4
            shadowStrength: 0.55
        }
        // hover / press brightening
        Rectangle {
            anchors.fill: parent
            radius: mod.radius
            color: "white"
            opacity: modMa.pressed ? 0.14 : (mod.hot && modMa.containsMouse ? 0.06 : 0)
            Behavior on opacity { NumberAnimation { duration: 140 } }
        }
        MouseArea {
            id: modMa
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onClicked: m => m.button === Qt.RightButton ? mod.rightClicked() : mod.clicked()
        }
    }

    // Wi-Fi / Bluetooth / Focus: a two-cell pill. The circle toggles; the label opens the panel.
    component PillToggle: Module {
        id: pt
        property string icon
        property bool on
        property color onColor: cc.onCircle
        property color onGlyphColor: cc.onGlyph
        property string title
        property string subtitle
        property bool chevron: true
        signal toggled()
        signal openPanel()
        width: cc.cols2
        height: cc.u
        radius: Theme.version === "mojave" ? 12 : height / 2
        hot: true
        onClicked: pt.openPanel()
        onRightClicked: pt.openPanel()
        Rectangle {
            id: dot
            x: (pt.height - width) / 2
            anchors.verticalCenter: parent.verticalCenter
            width: Math.round(pt.height * 0.6); height: width
            radius: width / 2
            color: pt.on ? pt.onColor : Theme.glassControl
            Behavior on color { ColorAnimation { duration: 180 } }
            scale: dotMa.pressed ? 0.92 : 1
            Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutBack } }
            Symbol {
                anchors.centerIn: parent
                name: pt.icon
                size: Math.round(parent.width * 0.52)
                color: pt.on ? pt.onGlyphColor : Theme.label
            }
            MouseArea { id: dotMa; anchors.fill: parent; anchors.margins: -3; onClicked: pt.toggled() }
        }
        Column {
            anchors.left: dot.right
            anchors.leftMargin: 9
            anchors.right: parent.right
            anchors.rightMargin: pt.chevron && pt.hovered ? 24 : 12
            anchors.verticalCenter: parent.verticalCenter
            spacing: 0
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: pt.title
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 14
                font.weight: Font.DemiBold
                font.letterSpacing: -0.15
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
        Symbol {
            id: chev
            // macOS shows no chevron; a hint appears on hover that the pill opens a panel
            visible: pt.chevron
            opacity: pt.hovered ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: 150 } }
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            name: "chevron.right"
            size: 11
            weight: 1.3
            color: Theme.label2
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
            Behavior on opacity { NumberAnimation { duration: 180 } }
        }
        Symbol {
            anchors.centerIn: parent
            name: cb.icon
            size: 25
            color: cb.on ? cc.onGlyph : Theme.label
        }
    }

    // a small glass disc with a glyph (Sound's output button)
    component SmallCircle: Item {
        id: sc
        property string icon
        signal clicked()
        width: 26; height: 26
        Rectangle {
            anchors.fill: parent
            radius: width / 2
            color: scMa.containsMouse ? Theme.controlOffHover : Theme.glassControl
            Behavior on color { ColorAnimation { duration: 120 } }
        }
        Symbol { anchors.centerIn: parent; name: sc.icon; size: 16; color: Theme.label }
        MouseArea { id: scMa; anchors.fill: parent; hoverEnabled: true; onClicked: sc.clicked() }
    }

    // Display / Sound: full width, title over the slider.
    component SliderModule: Module {
        id: sm
        property string title
        property real trailing: 0
        default property alias content: slot.data
        width: cc.gridW
        height: cc.u + 2
        Text {
            x: 16
            y: 12
            text: sm.title
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 14
            font.weight: Font.DemiBold
            font.letterSpacing: -0.15
        }
        Item {
            id: slot
            x: 16
            width: parent.width - 32 - sm.trailing
            height: 22
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 12
        }
    }

    // Design picker: one swatch per design, the current one ringed and ticked. Picking one
    // writes design-version (Theme.setDesign); apps re-theme through the design engine.
    component DesignModule: Module {
        id: dm
        width: cc.gridW
        height: cc.u + 10
        readonly property var names: ({ tahoe: "Tahoe", goldengate: "Golden Gate", mojave: "Mojave" })
        readonly property var swatch: ({ tahoe: ["#2f6df6", "#8f5be8"], goldengate: ["#f0a04b", "#c8435a"], mojave: ["#2a2b4f", "#c7865a"] })
        Text {
            x: 16
            y: 12
            text: "Design"
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 14
            font.weight: Font.DemiBold
            font.letterSpacing: -0.15
        }
        Row {
            x: 14
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 11
            spacing: 8
            Repeater {
                model: Theme.designs
                delegate: Item {
                    id: sw
                    required property string modelData
                    readonly property bool cur: Theme.design === modelData
                    width: (cc.gridW - 28 - 16) / 3
                    height: 30
                    Rectangle {
                        anchors.fill: parent
                        radius: 9
                        gradient: Gradient {
                            orientation: Gradient.Horizontal
                            GradientStop { position: 0; color: dm.swatch[sw.modelData][0] }
                            GradientStop { position: 1; color: dm.swatch[sw.modelData][1] }
                        }
                        border.width: sw.cur ? 2 : 0
                        border.color: "white"
                        opacity: swMa.containsMouse || sw.cur ? 1 : 0.82
                    }
                    Row {
                        anchors.centerIn: parent
                        spacing: 4
                        Symbol { visible: sw.cur; name: "check"; size: 10; color: "white"; anchors.verticalCenter: parent.verticalCenter }
                        Text {
                            text: dm.names[sw.modelData]
                            color: "white"
                            font.family: Theme.fontText
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            style: Text.Raised
                            styleColor: Qt.rgba(0, 0, 0, 0.25)
                        }
                    }
                    MouseArea { id: swMa; anchors.fill: parent; hoverEnabled: true; onClicked: Theme.setDesign(sw.modelData) }
                }
            }
        }
    }

    // Now Playing: a 2x2 module with artwork, title, artist and transport controls.
    component NowPlaying: Module {
        id: np
        width: cc.cols2
        height: cc.u * 2 + cc.g
        readonly property var player: Mpris.players.values.find(p => p.isPlaying) ?? Mpris.players.values[0] ?? null
        Rectangle {
            id: art
            x: 14; y: 14
            width: 46; height: 46
            radius: 10
            color: Theme.glassControl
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
            x: 14
            y: art.y + art.height + 9
            width: parent.width - 28
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: np.player ? (np.player.trackTitle || np.player.identity || "Unknown") : "Not Playing"
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 14
                font.weight: Font.DemiBold
                font.letterSpacing: -0.15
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
            anchors.bottomMargin: 8
            spacing: 6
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
        Symbol { anchors.centerIn: parent; name: ib.icon; size: ib.big ? 26 : 22; color: Theme.label }
        MouseArea { id: ibm; anchors.fill: parent; onClicked: ib.clicked() }
    }

    // ── panel pieces (macOS menu style rows) ────────────────────────
    component PanelHeader: Item {
        id: ph
        property string title
        property bool hasSwitch: false
        property bool checked: false
        signal toggled()
        width: cc.gridW
        height: 46
        Text {
            x: 16
            anchors.verticalCenter: parent.verticalCenter
            text: ph.title
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 15
            font.weight: Font.Bold
            font.letterSpacing: -0.2
        }
        MacSwitch {
            visible: ph.hasSwitch
            anchors.right: parent.right
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            checked: ph.checked
            onToggled: ph.toggled()
        }
    }
    component MacSwitch: Item {
        id: sw
        property bool checked: false
        signal toggled()
        width: 38; height: 22
        Rectangle {
            anchors.fill: parent
            radius: height / 2
            color: sw.checked ? Theme.accent : (Theme.dark ? Qt.rgba(1, 1, 1, 0.2) : Qt.rgba(0, 0, 0, 0.12))
            Behavior on color { ColorAnimation { duration: 180 } }
        }
        Rectangle {
            width: 18; height: 18; radius: 9
            y: 2
            x: sw.checked ? sw.width - width - 2 : 2
            Behavior on x { NumberAnimation { duration: 220; easing.type: Easing.OutBack; easing.overshoot: 1.2 } }
            color: "white"
            border.width: 0.5
            border.color: Qt.rgba(0, 0, 0, 0.12)
        }
        MouseArea { anchors.fill: parent; anchors.margins: -4; onClicked: sw.toggled() }
    }
    component PanelSection: Text {
        x: 16
        height: 26
        verticalAlignment: Text.AlignBottom
        bottomPadding: 3
        color: Theme.label2
        font.family: Theme.fontText
        font.pixelSize: 12
        font.weight: Font.DemiBold
    }
    component PanelSep: Rectangle {
        x: 14
        width: cc.gridW - 28
        height: 1
        color: Theme.dark ? Qt.rgba(1, 1, 1, 0.12) : Qt.rgba(0, 0, 0, 0.1)
    }
    // a row with a round glyph disc, a name, an optional detail and trailing glyph
    component PanelRow: Item {
        id: pr
        property string icon
        property int level: -1
        property bool active: false
        property string text
        property string detail
        property string trailing: ""      // glyph name on the right ("lock", "check")
        property color activeColor: Theme.accent
        property bool busy: false
        signal clicked()
        width: cc.gridW
        height: 36
        Rectangle {
            anchors.fill: parent
            anchors.leftMargin: 6
            anchors.rightMargin: 6
            radius: 9
            color: Theme.glassHover
            opacity: prMa.containsMouse ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: 100 } }
        }
        Rectangle {
            id: disc
            x: 14
            anchors.verticalCenter: parent.verticalCenter
            width: 26; height: 26; radius: 13
            color: pr.active ? pr.activeColor : Theme.glassControl
            Symbol {
                anchors.centerIn: parent
                name: pr.icon
                level: pr.level
                size: 15
                color: pr.active ? "white" : Theme.label
            }
            // joining: a spinning arc on the disc
            Rectangle {
                visible: pr.busy
                anchors.fill: parent
                radius: width / 2
                color: "transparent"
                border.width: 2
                border.color: Theme.accent
                opacity: 0.7
                RotationAnimation on rotation { running: pr.busy; from: 0; to: 360; duration: 900; loops: Animation.Infinite }
            }
        }
        Column {
            anchors.left: disc.right
            anchors.leftMargin: 10
            anchors.right: trail.left
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            Text {
                width: parent.width
                elide: Text.ElideRight
                text: pr.text
                color: Theme.label
                font.family: Theme.fontText
                font.pixelSize: 13
                font.weight: pr.active ? Font.DemiBold : Font.Medium
            }
            Text {
                width: parent.width
                visible: pr.detail !== ""
                elide: Text.ElideRight
                text: pr.detail
                color: Theme.label2
                font.family: Theme.fontText
                font.pixelSize: 11
            }
        }
        Symbol {
            id: trail
            anchors.right: parent.right
            anchors.rightMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            visible: pr.trailing !== ""
            name: pr.trailing
            size: pr.trailing === "check" ? 14 : 12
            color: pr.trailing === "check" ? Theme.label : Theme.label2
        }
        MouseArea { id: prMa; anchors.fill: parent; hoverEnabled: true; onClicked: pr.clicked() }
    }
    // a plain "Settings…" row at the bottom of a panel
    component PanelLink: Item {
        id: pl
        property string text
        signal clicked()
        width: cc.gridW
        height: 32
        Rectangle {
            anchors.fill: parent
            anchors.leftMargin: 6
            anchors.rightMargin: 6
            radius: 9
            color: Theme.glassHover
            opacity: plMa.containsMouse ? 1 : 0
        }
        Text {
            x: 16
            anchors.verticalCenter: parent.verticalCenter
            text: pl.text
            color: Theme.label
            font.family: Theme.fontText
            font.pixelSize: 13
            font.weight: Font.Medium
        }
        MouseArea { id: plMa; anchors.fill: parent; hoverEnabled: true; onClicked: pl.clicked() }
    }

    // ── Wi-Fi panel ─────────────────────────────────────────────────
    Component {
        id: wifiPanel
        Column {
            id: wp
            width: cc.gridW
            bottomPadding: 6
            property string asking: ""          // secured network waiting for a password
            readonly property var others: Wifi.networks.filter(n => !n.active)
            function strength(s) { return s >= 67 ? 3 : (s >= 34 ? 2 : 1); }
            function pick(n) {
                if (n.active) return;
                if (n.secure && !n.known) { wp.asking = wp.asking === n.ssid ? "" : n.ssid; return; }
                wp.asking = "";
                Wifi.connect(n.ssid, "");
            }

            PanelHeader {
                title: "Wi-Fi"
                hasSwitch: true
                checked: System.wifiEnabled
                onToggled: System.toggleWifi()
            }
            PanelSep {}
            PanelSection { visible: System.wifiEnabled && Wifi.active !== null; text: "Known Network" }
            PanelRow {
                visible: System.wifiEnabled && Wifi.active !== null
                icon: "wifi"
                level: wp.strength(Wifi.active?.signal ?? 0)
                active: true
                text: Wifi.active?.ssid ?? ""
                trailing: Wifi.active?.secure ? "lock" : ""
                onClicked: {}
            }
            Item {
                visible: System.wifiEnabled
                width: cc.gridW
                height: 26
                PanelSection { text: "Other Networks"; anchors.bottom: parent.bottom }
                Text {
                    anchors.right: parent.right
                    anchors.rightMargin: 16
                    anchors.bottom: parent.bottom
                    bottomPadding: 3
                    visible: Wifi.scanning
                    text: "Scanning…"
                    color: Theme.label3
                    font.family: Theme.fontText
                    font.pixelSize: 11
                }
            }
            Flickable {
                visible: System.wifiEnabled
                width: cc.gridW
                height: Math.min(contentHeight, 36 * 7)
                contentHeight: others.implicitHeight
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: others
                    width: cc.gridW
                    Repeater {
                        model: wp.others
                        delegate: Column {
                            id: netRow
                            required property var modelData
                            width: cc.gridW
                            PanelRow {
                                icon: "wifi"
                                level: wp.strength(netRow.modelData.signal)
                                text: netRow.modelData.ssid
                                detail: Wifi.error && Wifi.connecting === "" && wp.asking === netRow.modelData.ssid ? Wifi.error : ""
                                trailing: netRow.modelData.secure ? "lock" : ""
                                busy: Wifi.connecting === netRow.modelData.ssid
                                onClicked: wp.pick(netRow.modelData)
                            }
                            // password entry, inline under the network
                            Item {
                                width: cc.gridW
                                height: wp.asking === netRow.modelData.ssid ? 40 : 0
                                clip: true
                                Behavior on height { NumberAnimation { duration: 220; easing.type: Easing.OutCubic } }
                                Rectangle {
                                    id: field
                                    x: 50
                                    y: 4
                                    width: cc.gridW - 50 - 64
                                    height: 28
                                    radius: 8
                                    color: Theme.dark ? Qt.rgba(0, 0, 0, 0.25) : Qt.rgba(1, 1, 1, 0.7)
                                    border.width: 1
                                    border.color: pw.activeFocus ? Theme.accent : (Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(0, 0, 0, 0.12))
                                    TextInput {
                                        id: pw
                                        anchors.fill: parent
                                        anchors.leftMargin: 9
                                        anchors.rightMargin: 9
                                        verticalAlignment: TextInput.AlignVCenter
                                        echoMode: TextInput.Password
                                        color: Theme.label
                                        font.family: Theme.fontText
                                        font.pixelSize: 13
                                        clip: true
                                        focus: wp.asking === netRow.modelData.ssid
                                        onFocusChanged: if (focus) forceActiveFocus()
                                        Keys.onReturnPressed: join.clicked()
                                        Keys.onEscapePressed: wp.asking = ""
                                        Text {
                                            anchors.verticalCenter: parent.verticalCenter
                                            visible: pw.text === ""
                                            text: "Password"
                                            color: Theme.label3
                                            font: pw.font
                                        }
                                    }
                                }
                                Rectangle {
                                    id: join
                                    signal clicked()
                                    anchors.left: field.right
                                    anchors.leftMargin: 8
                                    y: 4
                                    width: 48; height: 28; radius: 8
                                    color: pw.text.length >= 8 ? Theme.accent : Theme.glassControl
                                    Text {
                                        anchors.centerIn: parent
                                        text: "Join"
                                        color: pw.text.length >= 8 ? "white" : Theme.label2
                                        font.family: Theme.fontText
                                        font.pixelSize: 13
                                        font.weight: Font.DemiBold
                                    }
                                    onClicked: if (pw.text.length >= 8) { Wifi.connect(netRow.modelData.ssid, pw.text); pw.text = ""; }
                                    MouseArea { anchors.fill: parent; onClicked: join.clicked() }
                                }
                            }
                        }
                    }
                }
            }
            Item { width: 1; height: 6 }
            PanelSep {}
            Item { width: 1; height: 5 }
            PanelLink { text: "Wi-Fi Settings…"; onClicked: { Popups.closeAll(); Wifi.openSettings(); } }
        }
    }

    // ── Bluetooth panel ─────────────────────────────────────────────
    Component {
        id: btPanel
        Column {
            id: bp
            width: cc.gridW
            bottomPadding: 6
            readonly property var devices: System.btDevices
            function glyph(d) {
                const i = d.icon ?? "";
                if (/audio|headset|headphone/.test(i)) return "headphones";
                if (/keyboard/.test(i)) return "keyboard";
                if (/mouse|input-tablet/.test(i)) return "mouse";
                return "bluetooth";
            }
            PanelHeader {
                title: "Bluetooth"
                hasSwitch: true
                checked: System.btEnabled
                onToggled: System.toggleBluetooth()
            }
            PanelSep {}
            PanelSection { text: bp.devices.length ? "Devices" : "No Devices" }
            Repeater {
                model: bp.devices
                delegate: PanelRow {
                    required property var modelData
                    icon: bp.glyph(modelData)
                    active: System.btIsConnected(modelData)
                    text: modelData.name || modelData.deviceName || modelData.address
                    detail: active ? ("Connected" + (modelData.batteryAvailable ? " · " + Math.round(modelData.battery * 100) + "%" : "")) : ""
                    busy: modelData.state === 2 || modelData.state === 3   // connecting / disconnecting
                    onClicked: System.toggleBtDevice(modelData)
                }
            }
            Item { width: 1; height: 6 }
            PanelSep {}
            Item { width: 1; height: 5 }
            PanelLink { text: "Bluetooth Settings…"; onClicked: { Popups.closeAll(); System.openBluetoothSettings(); } }
        }
    }

    // ── Focus panel ─────────────────────────────────────────────────
    Component {
        id: focusPanel
        Column {
            width: cc.gridW
            bottomPadding: 6
            PanelHeader { title: "Focus" }
            PanelSep {}
            Item { width: 1; height: 4 }
            Repeater {
                model: System.focusModes
                delegate: PanelRow {
                    required property var modelData
                    icon: modelData.icon
                    active: System.focusMode === modelData.name
                    activeColor: modelData.color
                    text: modelData.name
                    detail: active ? "On" : ""
                    onClicked: System.setFocus(modelData.name)
                }
            }
            Item { width: 1; height: 6 }
            PanelSep {}
            Item { width: 1; height: 5 }
            PanelLink { text: "Focus Settings…"; onClicked: { Popups.closeAll(); System.openFocusSettings(); } }
        }
    }

    // ── Sound panel ─────────────────────────────────────────────────
    Component {
        id: soundPanel
        Column {
            id: sp
            width: cc.gridW
            bottomPadding: 6
            PanelHeader { title: "Sound" }
            Item {
                width: cc.gridW
                height: 34
                CcSlider {
                    x: 16
                    width: parent.width - 32
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "speaker"
                    iconLevel: 0
                    maxIcon: System.muted ? "speaker.slash" : "speaker"
                    maxIconLevel: 3
                    value: System.muted ? 0 : System.volume
                    enabled: System.hasAudio
                    onMoved: v => System.setVolume(v)
                }
            }
            PanelSep {}
            PanelSection { text: "Output" }
            Repeater {
                model: System.sinks
                delegate: PanelRow {
                    required property var modelData
                    readonly property string name: modelData.description || modelData.nickname || modelData.name
                    icon: /head|buds|pods|airdopes/i.test(name) ? "headphones" : (/hdmi|displayport/i.test(name) ? "display" : "speaker")
                    level: 3
                    active: System.activeSink !== null && System.activeSink.name === modelData.name
                    text: name
                    trailing: active ? "check" : ""
                    onClicked: System.setSink(modelData)
                }
            }
            Item { width: 1; height: 6 }
            PanelSep {}
            Item { width: 1; height: 5 }
            PanelLink { text: "Sound Settings…"; onClicked: { Popups.closeAll(); System.openSoundSettings(); } }
        }
    }
}
