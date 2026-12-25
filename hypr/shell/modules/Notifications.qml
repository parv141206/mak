pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.Notifications
import qs.theme
import qs.services
import qs.components

// macOS notification banners (namespace mak-notifications), top-right under the menu
// bar. Slide in from the right, auto-dismiss (paused while hovered), click = default
// action, hover shows the close button and action buttons.
PanelWindow {
    id: win
    required property var modelData
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]

    // stay mapped a moment after the last banner so its slide-out can finish
    property bool linger: false
    Connections {
        target: Notifs.banners
        function onCountChanged() { if (Notifs.banners.count === 0) { win.linger = true; lingerTimer.restart(); } }
    }
    Timer { id: lingerTimer; interval: 400; onTriggered: win.linger = false }
    visible: primary && (Notifs.banners.count > 0 || linger)
    anchors { top: true; right: true }
    margins { top: 6; right: 8 }
    implicitWidth: Theme.notifWidth + 40
    implicitHeight: Math.max(1, list.contentHeight + 40)
    exclusionMode: ExclusionMode.Normal
    exclusiveZone: 0
    color: "transparent"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "mak-notifications"

    // only the banners take input
    mask: Region { item: list.contentItem }

    ListView {
        id: list
        x: 20
        y: 4
        width: Theme.notifWidth
        height: contentHeight
        spacing: 8
        interactive: false
        model: Notifs.banners

        add: Transition {
            ParallelAnimation {
                // macOS banners arrive on a soft spring (a hair of overshoot) and leave faster
                NumberAnimation { property: "x"; from: Theme.notifWidth + 30; to: 0; duration: 460; easing.type: Easing.OutBack; easing.overshoot: 0.6 }
                NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 180; easing.type: Easing.OutCubic }
            }
        }
        remove: Transition {
            ParallelAnimation {
                NumberAnimation { property: "x"; to: Theme.notifWidth + 30; duration: 240; easing.type: Easing.InCubic }
                NumberAnimation { property: "opacity"; to: 0; duration: 240; easing.type: Easing.InQuad }
            }
        }
        displaced: Transition {
            NumberAnimation { properties: "y"; duration: 300; easing.type: Easing.OutCubic }
        }

        delegate: Item {
            id: banner
            required property int nid
            required property double time
            required property int index
            readonly property var n: Notifs.byId[nid] ?? null
            readonly property bool hovered: hover.hovered
            // left icon: the app icon, else the app's desktop entry icon, else the
            // notification image (notify-send -i), else a generic icon
            readonly property var entry: n ? Apps.entryFor(n.desktopEntry || n.appName) : null
            readonly property bool imageAsIcon: !!n && !n.appIcon && !entry?.icon && (n.image ?? "") !== ""
            readonly property string iconSource: !n ? "" : (n.appIcon ? Apps.iconPath(n.appIcon)
                : entry?.icon ? Apps.iconPath(entry.icon)
                : imageAsIcon ? n.image : Apps.iconPath("dialog-information"))
            width: list.width
            height: Math.max(68, content.implicitHeight + 26) + (actionsRow.visible ? actionsRow.height + 8 : 0)

            // auto-dismiss: 5 s (critical/resident stay), paused while hovered
            Timer {
                running: banner.n !== null && !banner.hovered && banner.n.urgency !== NotificationUrgency.Critical && !banner.n.resident
                interval: banner.n && banner.n.expireTimeout > 0 ? Math.max(3000, banner.n.expireTimeout) : 5000
                onTriggered: Notifs.hide(banner.nid)
            }

            HoverHandler { id: hover }

            Glass {
                id: card
                anchors.fill: parent
                // Tahoe's banners are much rounder than Sequoia's 16
                radius: Theme.tahoe ? 24 : Theme.notifRadius
                fillColor: Theme.tahoe ? (Theme.dark ? Qt.rgba(0.07, 0.07, 0.08, 0.44) : Qt.rgba(0.99, 0.99, 1, 0.48)) : (Theme.dark ? Qt.rgba(0.14, 0.14, 0.15, 0.62) : Qt.rgba(0.97, 0.97, 0.98, 0.66))
                shadowBlur: 22
                shadowY: 6
            }
            MouseArea {
                anchors.fill: parent
                onClicked: Notifs.invoke(banner.nid)
            }

            // app icon
            Image {
                id: appIcon
                x: 14
                y: Math.round(Math.min(16, (banner.height - height) / 2))
                width: 36; height: 36
                sourceSize: Qt.size(64, 64)
                source: banner.iconSource
            }

            Column {
                id: content
                anchors.left: appIcon.right
                anchors.leftMargin: 10
                anchors.right: image.visible ? image.left : parent.right
                anchors.rightMargin: 12
                y: 13
                spacing: 2
                Item {
                    width: parent.width
                    height: title.implicitHeight
                    Text {
                        id: title
                        anchors.left: parent.left
                        anchors.right: when.left
                        anchors.rightMargin: 6
                        elide: Text.ElideRight
                        text: banner.n?.summary || banner.n?.appName || ""
                        color: Theme.label
                        font.family: Theme.fontText
                        font.pixelSize: 13
                        font.weight: Font.Bold
                    }
                    Text {
                        id: when
                        anchors.right: parent.right
                        text: "now"
                        color: Theme.label2
                        font.family: Theme.fontText
                        font.pixelSize: 11
                    }
                }
                Text {
                    width: parent.width
                    visible: text !== ""
                    text: banner.n?.body ?? ""
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: 4
                    elide: Text.ElideRight
                    color: Theme.label
                    font.family: Theme.fontText
                    font.pixelSize: 13
                }
            }

            Image {
                id: image
                // skip when the "image" is just the app icon again (notify-send -i)
                visible: (banner.n?.image ?? "") !== "" && status === Image.Ready && !banner.imageAsIcon
                anchors.right: parent.right
                anchors.rightMargin: 12
                y: 14
                width: 40; height: 40
                source: banner.n?.image ?? ""
                sourceSize: Qt.size(80, 80)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
            }

            // action buttons (hover)
            Row {
                id: actionsRow
                readonly property var acts: (banner.n?.actions ?? []).filter(a => a.identifier !== "default")
                visible: acts.length > 0
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 10
                spacing: 6
                height: 24
                Repeater {
                    model: actionsRow.acts
                    delegate: Item {
                        id: act
                        required property var modelData
                        width: actText.implicitWidth + 20
                        height: 24
                        Rectangle {
                            anchors.fill: parent
                            radius: height / 2
                            color: actMa.pressed ? Theme.fill2 : (Theme.dark ? Qt.rgba(1, 1, 1, 0.12) : Qt.rgba(0, 0, 0, 0.06))
                        }
                        Text {
                            id: actText
                            anchors.centerIn: parent
                            text: act.modelData.text
                            color: Theme.label
                            font.family: Theme.fontText
                            font.pixelSize: 12
                            font.weight: Font.Medium
                        }
                        MouseArea { id: actMa; anchors.fill: parent; onClicked: Notifs.invoke(banner.nid, act.modelData) }
                    }
                }
            }

            // close button (hover), top-left like macOS
            Rectangle {
                x: -2; y: -2
                width: 20; height: 20; radius: 10
                opacity: banner.hovered ? 1 : 0
                visible: opacity > 0
                Behavior on opacity { NumberAnimation { duration: 120 } }
                color: Theme.dark ? "#4a4a4c" : "#f2f2f2"
                border.width: 0.5
                border.color: Theme.dark ? Qt.rgba(1, 1, 1, 0.15) : Qt.rgba(0, 0, 0, 0.15)
                Symbol { anchors.centerIn: parent; name: "xmark"; size: 9; weight: 1.4; color: Theme.label2 }
                MouseArea { anchors.fill: parent; onClicked: Notifs.dismiss(banner.nid) }
            }
        }
    }
}
