import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.UPower
import qs.theme
import qs.services
import qs.components

// macOS menu bar (namespace mak-bar): logo menu, bold active app name, status items,
// Control Center, clock. Frosted: a light tint over the compositor blur, text colour
// picked from the wallpaper brightness like macOS.
PanelWindow {
    id: bar
    required property var modelData
    screen: modelData
    anchors { top: true; left: true; right: true }
    implicitHeight: Theme.barHeight
    exclusiveZone: Theme.barHeight
    color: "transparent"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.namespace: "mak-bar"

    // dark text only when light mode AND the wallpaper behind is light
    readonly property bool darkText: !Theme.dark && Wallpaper.lightBehindBar
    readonly property color fg: darkText ? Qt.rgba(0, 0, 0, 0.85) : "white"
    readonly property color pill: darkText ? Qt.rgba(0, 0, 0, 0.1) : Qt.rgba(1, 1, 1, 0.22)

    Rectangle {
        anchors.fill: parent
        // frosted: above the layer's ignore_alpha (0.2) so the compositor blurs it
        color: bar.darkText ? Qt.rgba(1, 1, 1, 0.34) : (Theme.dark ? Qt.rgba(0.11, 0.11, 0.12, 0.30) : Qt.rgba(0.16, 0.16, 0.18, 0.24))
        Behavior on color { ColorAnimation { duration: Theme.durMed } }
    }

    // ── left ─────────────────────────────────────────────────────────
    Row {
        id: left
        anchors.left: parent.left
        anchors.leftMargin: 8
        height: parent.height
        spacing: 0

        BarButton {
            id: logoBtn
            padding: 11
            pillColor: bar.pill
            active: Popups.menuOpen === "apple" && Popups.menuScreen === bar.screen
            onClicked: Popups.toggleMenu("apple", bar.screen)
            Logo { size: 15; color: bar.fg; anchors.verticalCenter: parent?.verticalCenter }
        }
        BarButton {
            padding: 9
            pillColor: bar.pill
            Text {
                text: Hypr.activeAppName
                color: bar.fg
                font.family: Theme.fontText
                font.pixelSize: 13
                font.weight: Font.Bold
                font.letterSpacing: -0.1
                renderType: Text.NativeRendering
                anchors.verticalCenter: parent?.verticalCenter
            }
        }
    }

    // ── right ────────────────────────────────────────────────────────
    Row {
        anchors.right: parent.right
        anchors.rightMargin: 8
        height: parent.height
        spacing: 0

        BarButton {
            visible: UPower.displayDevice?.isLaptopBattery ?? false
            pillColor: bar.pill
            padding: 8
            Text {
                text: Math.round((UPower.displayDevice?.percentage ?? 0) * 100) + "%"
                color: bar.fg
                font.family: Theme.fontText
                font.pixelSize: 12
                font.weight: Theme.menubarWeight
                anchors.verticalCenter: parent?.verticalCenter
            }
            Battery {
                level: UPower.displayDevice?.percentage ?? 0
                charging: UPower.displayDevice?.state === UPowerDeviceState.Charging || UPower.displayDevice?.state === UPowerDeviceState.FullyCharged
                color: bar.fg
                anchors.verticalCenter: parent?.verticalCenter
            }
        }
        BarButton {
            pillColor: bar.pill
            padding: 8
            onClicked: Popups.toggleCc(bar.screen)
            Symbol {
                name: System.wifiEnabled ? "wifi" : "wifi.slash"
                size: 17
                color: bar.fg
                level: System.wifiName ? (System.wifiStrength > 0.66 ? 3 : System.wifiStrength > 0.33 ? 2 : 1) : (System.wifiEnabled ? 0 : -1)
                anchors.verticalCenter: parent?.verticalCenter
            }
        }
        BarButton {
            visible: System.hasAudio
            pillColor: bar.pill
            padding: 8
            onClicked: Popups.toggleCc(bar.screen)
            Symbol {
                name: System.muted ? "speaker.slash" : "speaker"
                size: 17
                color: bar.fg
                level: System.volume <= 0.01 ? 0 : System.volume < 0.34 ? 1 : System.volume < 0.67 ? 2 : 3
                anchors.verticalCenter: parent?.verticalCenter
            }
        }
        BarButton {
            pillColor: bar.pill
            padding: 8
            active: Popups.spotlightOpen
            onClicked: Popups.toggleSpotlight(bar.screen)
            Symbol { name: "magnifier"; size: 15; color: bar.fg; anchors.verticalCenter: parent?.verticalCenter }
        }
        BarButton {
            pillColor: bar.pill
            padding: 8
            active: Popups.ccOpen && Popups.menuScreen === bar.screen
            onClicked: Popups.toggleCc(bar.screen)
            Symbol { name: "control"; size: 16; color: bar.fg; anchors.verticalCenter: parent?.verticalCenter }
        }
        BarButton {
            pillColor: bar.pill
            padding: 8
            Text {
                text: Qt.formatDateTime(clock.date, "ddd MMM d") + "\u2002" + Qt.formatDateTime(clock.date, "h:mm AP")
                color: bar.fg
                font.family: Theme.fontText
                font.pixelSize: 13
                font.weight: Theme.menubarWeight
                font.features: { "tnum": 1 }
                anchors.verticalCenter: parent?.verticalCenter
            }
        }
    }

    SystemClock { id: clock; precision: SystemClock.Minutes }
}
