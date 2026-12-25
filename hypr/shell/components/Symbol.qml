import QtQuick
import QtQuick.Shapes
import qs.theme

// Vector glyphs in the spirit of SF Symbols, drawn with Qt Quick Shapes so they stay
// crisp at any size and take any colour (no icon theme or recolouring pass needed).
// `name` picks a glyph from the table below; `svgPath` + `viewBox` draw a custom one.
Item {
    id: s
    property string name: ""
    property color color: Theme.label
    property real size: 16
    property real weight: 1          // stroke weight multiplier
    property int level: -1           // for wifi/volume: how many parts are "on" (-1 = all)
    property color dimColor: Qt.rgba(color.r, color.g, color.b, color.a * 0.3)
    property string svgPath: ""
    property real viewBox: 24
    implicitWidth: size
    implicitHeight: size

    // parts: [d, mode, strokeWidth, levelIndex]   mode: "f" fill (even-odd), "s" stroke
    readonly property var glyphs: ({
        "wifi": [["M12 19.6 L8.7 16.2 A4.7 4.7 0 0 1 15.3 16.2 Z", "f", 0, 0],
                 ["M6.6 12.9 A7.7 7.7 0 0 1 17.4 12.9", "s", 2.3, 1],
                 ["M3.6 9.6 A12 12 0 0 1 20.4 9.6", "s", 2.3, 2]],
        "wifi.slash": [["M12 19.6 L8.7 16.2 A4.7 4.7 0 0 1 15.3 16.2 Z", "f", 0, 0],
                       ["M6.6 12.9 A7.7 7.7 0 0 1 17.4 12.9", "s", 2.3, 1],
                       ["M3.6 9.6 A12 12 0 0 1 20.4 9.6", "s", 2.3, 2],
                       ["M4 4 L20 20", "s", 2.2, -1]],
        "bluetooth": [["M7 7.6 L17 16.4 L12 21 V3 L17 7.6 L7 16.4", "s", 2, -1]],
        "person": [["M8.4 7.6 A3.6 3.6 0 1 0 15.6 7.6 A3.6 3.6 0 1 0 8.4 7.6 Z", "f", 0, -1],
                   ["M4.6 20.2 C5.2 15.8 8.2 13.6 12 13.6 C15.8 13.6 18.8 15.8 19.4 20.2 Z", "f", 0, -1]],
        "bed": [["M3.2 5.5 V19", "s", 2, -1], ["M3.2 15 H20.8 V19", "s", 2, -1],
                ["M5.6 9.6 H9.8 V13.4 H5.6 Z", "f", 0, -1],
                ["M11.2 9.6 H17.6 A3.2 3.2 0 0 1 20.8 12.8 V13.4 H11.2 Z", "f", 0, -1]],
        "briefcase": [["M3.6 8 H20.4 V19.2 H3.6 Z", "s", 2, -1], ["M9 8 V5.2 H15 V8", "s", 2, -1], ["M3.6 12.6 H20.4", "s", 1.6, -1]],
        "moon": [["M20.5 14.6 A8.6 8.6 0 1 1 9.4 3.5 A7 7 0 0 0 20.5 14.6 Z", "f", 0, -1]],
        "cup": [["M5 9 H16 V13.5 A5.2 5.2 0 0 1 10.8 18.7 H10.2 A5.2 5.2 0 0 1 5 13.5 Z", "s", 1.9, -1],
                ["M16 10.2 H17.4 A2.5 2.5 0 0 1 17.4 15.2 H15.6", "s", 1.9, -1],
                ["M4 21 H17", "s", 1.9, -1],
                ["M8.5 3.4 Q9.6 4.8 8.5 6.2 M12.3 3.4 Q13.4 4.8 12.3 6.2", "s", 1.6, -1]],
        "sun": [["M12 8.2 A3.8 3.8 0 1 1 11.99 8.2 Z", "f", 0, -1],
                ["M12 2.2 V4.3 M12 19.7 V21.8 M2.2 12 H4.3 M19.7 12 H21.8 M5.1 5.1 L6.6 6.6 M17.4 17.4 L18.9 18.9 M5.1 18.9 L6.6 17.4 M17.4 6.6 L18.9 5.1", "s", 1.9, -1]],
        "sun.small": [["M12 9 A3 3 0 1 1 11.99 9 Z", "f", 0, -1],
                ["M12 4.5 V5.8 M12 18.2 V19.5 M4.5 12 H5.8 M18.2 12 H19.5 M6.7 6.7 L7.6 7.6 M16.4 16.4 L17.3 17.3 M6.7 17.3 L7.6 16.4 M16.4 7.6 L17.3 6.7", "s", 1.6, -1]],
        "speaker": [["M3 9.2 H6.8 L11.6 5 V19 L6.8 14.8 H3 Z", "f", 0, -1],
                    ["M14.6 9.3 A3.9 3.9 0 0 1 14.6 14.7", "s", 1.9, 0],
                    ["M17 6.9 A7.2 7.2 0 0 1 17 17.1", "s", 1.9, 1],
                    ["M19.4 4.5 A10.5 10.5 0 0 1 19.4 19.5", "s", 1.9, 2]],
        "speaker.slash": [["M3 9.2 H6.8 L11.6 5 V19 L6.8 14.8 H3 Z", "f", 0, -1],
                          ["M15 9.2 L20.6 14.8 M20.6 9.2 L15 14.8", "s", 1.9, -1]],
        "magnifier": [["M10.4 4 A6.4 6.4 0 1 1 10.39 4 Z", "s", 2.1, -1], ["M15.2 15.2 L20.4 20.4", "s", 2.4, -1]],
        "play": [["M7.2 4.6 Q7.2 3.6 8.1 4.1 L19.6 11.2 Q20.4 12 19.6 12.8 L8.1 19.9 Q7.2 20.4 7.2 19.4 Z", "f", 0, -1]],
        "pause": [["M6.2 4.5 H10.2 V19.5 H6.2 Z M13.8 4.5 H17.8 V19.5 H13.8 Z", "f", 0, -1]],
        "forward": [["M2.8 6 V18 L11.4 12 Z M11.8 6 V18 L20.4 12 Z", "f", 0, -1]],
        "backward": [["M21.2 6 V18 L12.6 12 Z M12.2 6 V18 L3.6 12 Z", "f", 0, -1]],
        "chevron.right": [["M9 5 L16 12 L9 19", "s", 2.2, -1]],
        "chevron.down": [["M5.5 9 L12 15.5 L18.5 9", "s", 2.2, -1]],
        "check": [["M5 12.5 L10 17.5 L19 7", "s", 2.4, -1]],
        "lock": [["M7.5 10.5 V8 A4.5 4.5 0 0 1 16.5 8 V10.5", "s", 2.1, -1],
                 ["M5 11.6 Q5 10.4 6.2 10.4 H17.8 Q19 10.4 19 11.6 V19.8 Q19 21 17.8 21 H6.2 Q5 21 5 19.8 Z", "f", 0, -1]],
        "power": [["M12 3 V11.5", "s", 2.2, -1], ["M7.2 6.2 A7.6 7.6 0 1 0 16.8 6.2", "s", 2.2, -1]],
        "restart": [["M19.2 12 A7.2 7.2 0 1 1 16.8 6.6", "s", 2.1, -1], ["M17.6 2.8 L17.3 7.2 L12.9 6.9", "s", 2.1, -1]],
        "logout": [["M14 4 H6.5 Q5 4 5 5.5 V18.5 Q5 20 6.5 20 H14", "s", 2, -1], ["M10 12 H20.5 M17 8.5 L20.5 12 L17 15.5", "s", 2, -1]],
        "screenshot": [["M4 8.5 V6 Q4 4 6 4 H8.5 M15.5 4 H18 Q20 4 20 6 V8.5 M20 15.5 V18 Q20 20 18 20 H15.5 M8.5 20 H6 Q4 20 4 18 V15.5", "s", 1.8, -1],
                       ["M8 10 H9.5 L10.4 8.7 H13.6 L14.5 10 H16 V15.6 H8 Z", "s", 1.5, -1],
                       ["M12 11.2 A1.7 1.7 0 1 1 11.99 11.2 Z", "f", 0, -1]],
        "appearance": [["M12 3.4 A8.6 8.6 0 1 1 11.99 3.4 Z", "s", 1.9, -1],
                       ["M12 3.4 A8.6 8.6 0 0 0 12 20.6 Z", "f", 0, -1]],
        "gear": [["M12 8.6 A3.4 3.4 0 1 1 11.99 8.6 Z", "s", 2, -1],
                 ["M10.3 2.8 H13.7 L14.2 5.3 L16.3 6.5 L18.7 5.6 L20.4 8.6 L18.5 10.2 V12.6 L20.4 14.4 L18.7 17.4 L16.3 16.5 L14.2 17.7 L13.7 20.2 H10.3 L9.8 17.7 L7.7 16.5 L5.3 17.4 L3.6 14.4 L5.5 12.8 V10.4 L3.6 8.6 L5.3 5.6 L7.7 6.5 L9.8 5.3 Z", "s", 1.7, -1]],
        "info": [["M12 2.5 A9.5 9.5 0 1 1 11.99 2.5 Z", "s", 1.8, -1], ["M12 10.8 V17", "s", 2.2, -1], ["M12 6.6 A1.3 1.3 0 1 1 11.99 6.6 Z", "f", 0, -1]],
        "bell": [["M12 3 A6 6 0 0 1 18 9 V13.6 L20 17 H4 L6 13.6 V9 A6 6 0 0 1 12 3 Z", "f", 0, -1], ["M9.6 19 A2.4 2.4 0 0 0 14.4 19 Z", "f", 0, -1]],
        "xmark": [["M6 6 L18 18 M18 6 L6 18", "s", 2.2, -1]],
        "display": [["M3.5 4.5 H20.5 Q21.5 4.5 21.5 5.5 V15.5 Q21.5 16.5 20.5 16.5 H3.5 Q2.5 16.5 2.5 15.5 V5.5 Q2.5 4.5 3.5 4.5 Z", "s", 1.8, -1], ["M8 20.2 H16 M12 16.5 V20", "s", 1.8, -1]],
        "airplane": [["M10.2 3.6 Q12 1.8 13.8 3.6 V9.3 L21 13.6 V15.8 L13.8 13.6 V18.4 L16.2 20.2 V21.8 L12 20.6 L7.8 21.8 V20.2 L10.2 18.4 V13.6 L3 15.8 V13.6 L10.2 9.3 Z", "f", 0, -1]],
        "control": [["M6.8 3.4 H17.2 A4.1 4.1 0 0 1 17.2 11.6 H6.8 A4.1 4.1 0 0 1 6.8 3.4 Z M6.8 5.2 A2.3 2.3 0 0 0 6.8 9.8 H17.2 A2.3 2.3 0 0 0 17.2 5.2 Z M16.6 5.7 A1.8 1.8 0 1 1 16.59 5.7 Z", "f", 0, -1],
                    ["M6.8 12.4 H17.2 A4.1 4.1 0 0 1 17.2 20.6 H6.8 A4.1 4.1 0 0 1 6.8 12.4 Z M6.8 14.2 A2.3 2.3 0 0 0 6.8 18.8 H17.2 A2.3 2.3 0 0 0 17.2 14.2 Z M7.4 14.7 A1.8 1.8 0 1 1 7.39 14.7 Z", "f", 0, -1]],
        "trash": [["M4 6.5 H20 M9.5 6.5 V4.5 Q9.5 3.5 10.5 3.5 H13.5 Q14.5 3.5 14.5 4.5 V6.5", "s", 1.8, -1],
                  ["M6 6.5 L7 19.5 Q7.1 20.8 8.4 20.8 H15.6 Q16.9 20.8 17 19.5 L18 6.5", "s", 1.8, -1]],
        "headphones": [["M4.2 15.5 V12.4 A7.8 7.8 0 0 1 19.8 12.4 V15.5", "s", 1.9, -1],
                       ["M3.4 14.2 Q3.4 13.2 4.4 13.2 H7.4 V20.6 H5.4 Q3.4 20.6 3.4 18.6 Z M20.6 14.2 Q20.6 13.2 19.6 13.2 H16.6 V20.6 H18.6 Q20.6 20.6 20.6 18.6 Z", "f", 0, -1]],
        "keyboard": [["M3.8 6.5 H20.2 Q21.5 6.5 21.5 7.8 V16.2 Q21.5 17.5 20.2 17.5 H3.8 Q2.5 17.5 2.5 16.2 V7.8 Q2.5 6.5 3.8 6.5 Z", "s", 1.7, -1],
                     ["M6 9.6 H7.4 M9.4 9.6 H10.8 M12.8 9.6 H14.2 M16.2 9.6 H17.6 M6 12.2 H7.4 M9.4 12.2 H10.8 M12.8 12.2 H14.2 M16.2 12.2 H17.6 M8 14.8 H16", "s", 1.5, -1]],
        "mouse": [["M12 3 Q18 3 18 9.2 V14.8 Q18 21 12 21 Q6 21 6 14.8 V9.2 Q6 3 12 3 Z", "s", 1.8, -1], ["M12 6.2 V9.8", "s", 1.8, -1]],
        "airplay": [["M7.3 17.4 A7.2 7.2 0 1 1 16.7 17.4", "s", 1.8, -1], ["M9.5 14.6 A3.5 3.5 0 1 1 14.5 14.6", "s", 1.8, -1],
                    ["M12 14.2 L16.4 20.6 H7.6 Z", "f", 0, -1]],
        "music": [["M9 17.5 A2.8 2.8 0 1 1 8.99 17.5 Z M9 17.6 V5.5 L19 3.5 V15.4", "s", 1.8, -1], ["M19 15.5 A2.8 2.8 0 1 1 18.99 15.5 Z", "s", 1.8, -1]],
        "apple": [["M17.6 12.7 C17.6 10.1 19.7 8.9 19.8 8.8 C18.6 7.1 16.8 6.9 16.2 6.8 C14.6 6.7 13.2 7.7 12.4 7.7 C11.6 7.7 10.4 6.8 9.1 6.8 C7.4 6.9 5.9 7.8 5 9.3 C3.3 12.3 4.6 16.6 6.2 19 C7 20.1 7.9 21.4 9.1 21.4 C10.3 21.3 10.7 20.6 12.2 20.6 C13.6 20.6 14 21.4 15.2 21.4 C16.5 21.4 17.3 20.2 18.1 19.1 C19 17.8 19.4 16.6 19.4 16.5 C19.4 16.5 17.6 15.8 17.6 12.7 Z M15.1 5.2 C15.8 4.4 16.2 3.3 16.1 2.2 C15.2 2.2 14.1 2.8 13.4 3.6 C12.8 4.3 12.2 5.4 12.4 6.5 C13.4 6.6 14.4 6 15.1 5.2 Z", "f", 0, -1]]
    })

    readonly property var parts: svgPath !== "" ? [[svgPath, "f", 0, -1]] : (glyphs[name] ?? [])

    // one Shape per part (a Shape holds a static list of ShapePaths)
    Item {
        width: s.viewBox
        height: s.viewBox
        scale: s.size / s.viewBox
        transformOrigin: Item.TopLeft
        x: (s.width - s.size) / 2
        y: (s.height - s.size) / 2

        Repeater {
            model: s.parts
            delegate: Shape {
                id: part
                required property var modelData
                readonly property bool on: s.level < 0 || modelData[3] < 0 || modelData[3] < s.level
                readonly property bool filled: modelData[1] === "f"
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    fillRule: ShapePath.OddEvenFill
                    fillColor: part.filled ? (part.on ? s.color : s.dimColor) : "transparent"
                    strokeColor: part.filled ? "transparent" : (part.on ? s.color : s.dimColor)
                    strokeWidth: part.filled ? -1 : part.modelData[2] * s.weight
                    capStyle: ShapePath.RoundCap
                    joinStyle: ShapePath.RoundJoin
                    PathSvg { path: part.modelData[0] }
                }
            }
        }
    }
}
