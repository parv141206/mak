pragma ComponentBehavior: Bound

import QtQuick
import qs.theme

// macOS menu: glass panel with rows, separators, shortcuts, blue selection.
// items: [{ text, shortcut?, action?: function, separator?: bool, enabled?: bool,
//          checked?: bool (tick in a left gutter), submenu?: bool (chevron; the owner opens it) }]
// Keyboard: Up/Down to move, Return to activate, Esc closes (handled by the owner).
Glass {
    id: menu
    property var items: []
    property int current: -1
    property real minWidth: 220
    property int held: -1                 // row kept highlighted (its submenu is open)
    readonly property bool hasChecks: items.some(i => i.checked !== undefined)
    readonly property real gutter: hasChecks ? 14 : 0
    signal activated(int index)
    function rowY(i) { const r = rep.itemAt(i); return r ? col.y + r.y : 0; }

    radius: Theme.menuRadius
    fillColor: Theme.menuFill
    shadowBlur: 24
    shadowY: 6
    width: Math.max(minWidth, col.implicitWidth)
    height: col.implicitHeight + Theme.menuRowInset * 2 + (Theme.version === "mojave" ? 8 : 0)

    function move(d) {
        let i = current;
        for (let n = 0; n < items.length; n++) {
            i = (i + d + items.length) % items.length;
            if (!items[i].separator && items[i].enabled !== false) { current = i; return; }
        }
    }
    function trigger(i) {
        const it = items[i];
        if (!it || it.separator || it.enabled === false || it.submenu) return;
        activated(i);
        if (it.action) it.action();
    }

    Column {
        id: col
        y: Theme.menuRowInset + (Theme.version === "mojave" ? 4 : 0)
        width: parent.width

        Repeater {
            id: rep
            model: menu.items
            delegate: Item {
                id: row
                required property var modelData
                required property int index
                readonly property bool sep: modelData.separator === true
                readonly property bool enabledItem: modelData.enabled !== false
                readonly property bool hot: (menu.current === index || menu.held === index) && !sep && enabledItem
                width: col.width
                implicitWidth: label.implicitWidth + menu.gutter + (shortcut.text ? shortcut.implicitWidth + 40 : 0) + (modelData.submenu ? 34 : 0) + 20 + Theme.menuRowInset * 2
                height: sep ? (Theme.version === "mojave" ? 10 : 11) : Theme.menuRowH

                Rectangle {
                    visible: row.sep
                    anchors.verticalCenter: parent.verticalCenter
                    x: Theme.version === "mojave" ? 0 : 14
                    width: parent.width - x * 2
                    height: 1
                    color: Theme.menuSeparator
                }
                Rectangle {
                    visible: row.hot
                    anchors.fill: parent
                    anchors.leftMargin: Theme.menuRowInset
                    anchors.rightMargin: Theme.menuRowInset
                    radius: Theme.menuRowRadius
                    color: Theme.menuSelection
                }
                Symbol {
                    visible: !row.sep && row.modelData.checked === true
                    x: Theme.menuRowInset + 7
                    anchors.verticalCenter: parent.verticalCenter
                    name: "check"
                    size: 12
                    color: row.hot ? "white" : Theme.label
                }
                Symbol {
                    visible: !row.sep && row.modelData.submenu === true
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.menuRowInset + 8
                    anchors.verticalCenter: parent.verticalCenter
                    name: "chevron.right"
                    size: 11
                    color: row.hot ? "white" : Theme.label2
                }
                Text {
                    id: label
                    visible: !row.sep
                    x: Theme.menuRowInset + 10 + menu.gutter
                    anchors.verticalCenter: parent.verticalCenter
                    text: row.modelData.text ?? ""
                    color: row.hot ? "white" : (row.enabledItem ? Theme.label : Theme.label3)
                    font.family: Theme.fontText
                    font.pixelSize: Theme.version === "mojave" ? 14 : 13
                    font.weight: Theme.version === "mojave" ? Font.Normal : Font.Medium
                    font.letterSpacing: -0.1
                }
                Text {
                    id: shortcut
                    visible: !row.sep && text !== ""
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.menuRowInset + 10
                    anchors.verticalCenter: parent.verticalCenter
                    text: row.modelData.shortcut ?? ""
                    color: row.hot ? Qt.rgba(1, 1, 1, 0.75) : Theme.label2
                    font.family: Theme.fontText
                    font.pixelSize: 13
                }
                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    enabled: !row.sep
                    onEntered: menu.current = row.enabledItem ? row.index : -1
                    onExited: if (menu.current === row.index) menu.current = -1
                    onClicked: menu.trigger(row.index)
                }
            }
        }
    }
}
