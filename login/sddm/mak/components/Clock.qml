import QtQuick
import QtQuick.Effects

// Date line above a large clock, optional greeting below — the macOS lock-screen header.
Item {
    id: clock

    property QtObject th
    property date now: new Date()

    implicitWidth: column.implicitWidth
    implicitHeight: column.implicitHeight

    function pad(n) { return n < 10 ? "0" + n : String(n); }

    readonly property string timeText: {
        const h = clock.now.getHours();
        const hours = clock.th.clock24 ? clock.pad(h) : String(h % 12 || 12);
        let t = hours + ":" + clock.pad(clock.now.getMinutes());
        if (clock.th.showSeconds)
            t += ":" + clock.pad(clock.now.getSeconds());
        return t;
    }
    readonly property string dateText: clock.now.toLocaleDateString(clock.th.locale, clock.th.dateFormat)

    Column {
        id: column
        anchors.horizontalCenter: parent.horizontalCenter
        spacing: 0

        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            text: clock.dateText
            visible: text !== ""
            color: clock.th.fg
            opacity: 0.92
            font.family: clock.th.font
            font.pixelSize: Math.round(clock.th.clockSize * 0.15)
            font.weight: Font.DemiBold
        }
        Text {
            id: time
            anchors.horizontalCenter: parent.horizontalCenter
            text: clock.timeText
            color: clock.th.fg
            opacity: 0.96
            font.family: clock.th.clockFont
            font.pixelSize: Math.round(clock.th.clockSize)
            font.weight: clock.th.clockWeight
            font.features: { "tnum": 1 }
            // glyph boxes carry a lot of internal leading at this size; pull the lines together
            topPadding: -Math.round(font.pixelSize * 0.1)
            bottomPadding: -Math.round(font.pixelSize * 0.12)
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            text: clock.th.greeting
            visible: text !== ""
            color: clock.th.fgDim
            topPadding: Math.round(clock.th.clockSize * 0.06)
            font.family: clock.th.font
            font.pixelSize: Math.round(clock.th.clockSize * 0.13)
            font.weight: Font.Medium
        }
    }

    layer.enabled: clock.th.textShadow
    layer.effect: MultiEffect {
        shadowEnabled: true
        shadowColor: Qt.rgba(0, 0, 0, 0.35)
        shadowBlur: 0.6
        shadowVerticalOffset: 2
        shadowHorizontalOffset: 0
    }
}
