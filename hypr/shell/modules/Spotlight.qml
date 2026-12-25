pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// Spotlight (namespace mak-spotlight): glass search field, fuzzy app search, calculator.
// Up/Down select, Return launches (or copies a calculation), Esc closes.
PopupLayer {
    id: sp
    required property var modelData
    screen: modelData
    readonly property bool primary: Quickshell.screens.length === 0 || modelData === Quickshell.screens[0]
    readonly property bool mine: Popups.menuScreen ? Popups.menuScreen === modelData : primary
    open: Popups.spotlightOpen && mine
    namespace: "mak-spotlight"
    grabKeyboard: true
    openDuration: 220
    closeDuration: 150
    onDismissed: Popups.closeAll()

    onOpenChanged: {
        if (open) {
            input.text = Popups.spotlightSeed;
            Popups.spotlightSeed = "";
            sel = 0;
            input.forceActiveFocus();
        }
    }

    property int sel: 0
    readonly property string query: input.text
    readonly property var calc: evaluate(query)
    readonly property var apps: Apps.search(query, 8)
    // rows: [{ kind: "calc", value } | { kind: "app", entry }]
    readonly property var rows: {
        const r = [];
        if (calc !== null) r.push({ kind: "calc", value: calc });
        for (const e of apps) r.push({ kind: "app", entry: e });
        return r;
    }
    onRowsChanged: sel = 0

    // calculator: only digits, operators, parentheses and a few math names reach eval
    function evaluate(q) {
        let s = q.trim().replace(/^=/, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "");
        if (!s || !/[\d)]/.test(s) || !/[-+*/^%(]/.test(s)) return null;
        if (!/^(?:[\d.\s+\-*/%^()]|sqrt|pi|sin|cos|tan|log|ln|abs|e)+$/.test(s)) return null;
        s = s.replace(/\^/g, "**").replace(/\bpi\b/g, "Math.PI").replace(/\bsqrt\b/g, "Math.sqrt")
             .replace(/\bsin\b/g, "Math.sin").replace(/\bcos\b/g, "Math.cos").replace(/\btan\b/g, "Math.tan")
             .replace(/\blog\b/g, "Math.log10").replace(/\bln\b/g, "Math.log").replace(/\babs\b/g, "Math.abs")
             .replace(/\be\b/g, "Math.E");
        try {
            const v = Function("\"use strict\"; return (" + s + ");")();
            if (typeof v !== "number" || !isFinite(v)) return null;
            return Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(6) : String(+v.toPrecision(12));
        } catch (e) { return null; }
    }

    function activate(i) {
        const r = rows[i];
        if (!r) return;
        if (r.kind === "app") {
            Apps.launch(r.entry);
        } else if (r.kind === "calc") {
            Quickshell.clipboardText = r.value;
        }
        Popups.closeAll();
    }

    // One piece of glass: the search capsule, which grows downward into the results
    // list (Tahoe). Field 58px, 680px wide, 22px query text.
    readonly property real fieldH: 58
    readonly property real rowH: 44
    readonly property int maxRows: 8
    readonly property real listH: rows.length > 0 ? Math.min(rows.length, maxRows) * rowH + 16 : 0

    Item {
        id: box
        width: Math.min(680, sp.width - 80)
        height: glass.height
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.round(sp.height * 0.24)
        opacity: sp.progress
        scale: 0.96 + 0.04 * sp.progress
        transformOrigin: Item.Top

        Glass {
            id: glass
            width: parent.width
            height: sp.fieldH + (sp.listH > 0 ? sp.listH + 1 : 0)
            Behavior on height { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
            radius: Theme.version === "mojave" ? 12 : (sp.listH > 0 ? 28 : sp.fieldH / 2)
            Behavior on radius { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
            fillColor: Theme.tahoe ? (Theme.dark ? Qt.rgba(0.07, 0.07, 0.08, 0.42) : Qt.rgba(0.99, 0.99, 1, 0.42)) : Theme.glassTint
            borderColor: Theme.glassHair
            shadowBlur: 40
            shadowY: 14
            shadowStrength: 1.4
            MouseArea { anchors.fill: parent; onPressed: m => { m.accepted = true; input.forceActiveFocus(); } }
        }

        Item {
            id: field
            width: parent.width
            height: sp.fieldH

            Symbol {
                id: mag
                x: 22
                anchors.verticalCenter: parent.verticalCenter
                name: "magnifier"
                size: 22
                color: Theme.label2
            }
            TextInput {
                id: input
                anchors.left: mag.right
                anchors.leftMargin: 12
                anchors.right: parent.right
                anchors.rightMargin: 22
                anchors.verticalCenter: parent.verticalCenter
                color: Theme.label
                selectionColor: Qt.rgba(Theme.accent.r, Theme.accent.g, Theme.accent.b, 0.35)
                selectedTextColor: Theme.label
                font.family: Theme.fontDisplay
                font.pixelSize: 22
                font.weight: Font.Normal
                clip: true
                focus: sp.open
                Text {
                    visible: input.text === ""
                    text: "Spotlight Search"
                    color: Theme.label3
                    font: input.font
                    anchors.verticalCenter: parent.verticalCenter
                }
                Keys.onPressed: e => {
                    if (e.key === Qt.Key_Escape) { Popups.closeAll(); e.accepted = true; }
                    else if (e.key === Qt.Key_Down || (e.key === Qt.Key_Tab && !(e.modifiers & Qt.ShiftModifier))) { sp.sel = Math.min(sp.rows.length - 1, sp.sel + 1); e.accepted = true; }
                    else if (e.key === Qt.Key_Up || e.key === Qt.Key_Backtab) { sp.sel = Math.max(0, sp.sel - 1); e.accepted = true; }
                    else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { sp.activate(sp.sel); e.accepted = true; }
                }
            }
        }

        // hairline between the field and the results
        Rectangle {
            visible: sp.listH > 0
            y: sp.fieldH
            x: 18
            width: parent.width - 36
            height: 1
            color: Theme.separator
            opacity: Theme.dark ? 1 : 0.6
        }

        ListView {
            id: list
            y: sp.fieldH + 1
            width: parent.width
            height: sp.listH
            clip: true
            topMargin: 8
            bottomMargin: 8
            interactive: false
            model: sp.rows
            currentIndex: sp.sel
            delegate: Item {
                id: rowItem
                required property var modelData
                required property int index
                readonly property bool cur: index === sp.sel
                width: list.width
                height: sp.rowH
                Rectangle {
                    anchors.fill: parent
                    anchors.leftMargin: 8
                    anchors.rightMargin: 8
                    radius: Theme.version === "mojave" ? 6 : 12
                    color: Qt.rgba(Theme.accent.r, Theme.accent.g, Theme.accent.b, 0.88)
                    opacity: rowItem.cur ? 1 : 0
                }
                Image {
                    id: rowIcon
                    x: 20
                    anchors.verticalCenter: parent.verticalCenter
                    width: 30; height: 30
                    visible: rowItem.modelData.kind === "app"
                    source: visible ? Apps.iconPath(rowItem.modelData.entry?.icon) : ""
                    sourceSize: Qt.size(60, 60)
                }
                Rectangle {
                    x: 20
                    anchors.verticalCenter: parent.verticalCenter
                    width: 30; height: 30; radius: 8
                    visible: rowItem.modelData.kind === "calc"
                    color: Theme.dark ? Qt.rgba(1, 1, 1, 0.14) : Qt.rgba(1, 1, 1, 0.7)
                    Text { anchors.centerIn: parent; text: "="; color: Theme.label; font.pixelSize: 18; font.weight: Font.DemiBold }
                }
                Text {
                    anchors.left: parent.left
                    anchors.leftMargin: 62
                    anchors.right: kindLabel.left
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    elide: Text.ElideRight
                    text: rowItem.modelData.kind === "calc" ? rowItem.modelData.value : (rowItem.modelData.entry?.name ?? "")
                    color: rowItem.cur ? "white" : Theme.label
                    font.family: Theme.fontText
                    font.pixelSize: rowItem.modelData.kind === "calc" ? 18 : 14
                    font.weight: rowItem.modelData.kind === "calc" ? Font.DemiBold : Font.Medium
                }
                Text {
                    id: kindLabel
                    anchors.right: parent.right
                    anchors.rightMargin: 22
                    anchors.verticalCenter: parent.verticalCenter
                    text: rowItem.modelData.kind === "calc" ? "Calculator · Return to copy" : (rowItem.index === (sp.calc !== null ? 1 : 0) ? "Top Hit" : "Application")
                    color: rowItem.cur ? Qt.rgba(1, 1, 1, 0.8) : Theme.label2
                    font.family: Theme.fontText
                    font.pixelSize: 12
                }
                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    // follow real pointer motion only, so a resting pointer does not steal the selection
                    onPositionChanged: sp.sel = rowItem.index
                    onClicked: sp.activate(rowItem.index)
                }
            }
        }
    }
}
