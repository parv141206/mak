import QtQuick

// Glass text field: the password pill (dots, caps-lock badge, round arrow that appears once something is typed,
// spinner while authenticating) or, with password: false, the manual username field.
FocusScope {
    id: pill

    property QtObject th
    property bool password: true
    property string placeholder
    property bool busy: false
    property bool capsLock: false
    property bool showSubmit: password
    property alias text: field.text
    property alias input: field

    signal submitted()
    signal escaped()
    signal edited()

    implicitWidth: 260
    implicitHeight: 36

    Glass {
        id: bg
        th: pill.th
        anchors.fill: parent
        radius: pill.th.radius(height)
        hovered: hover.containsMouse
        focusRing: false
        border.color: field.activeFocus ? pill.th.glassBorderStrong : pill.th.glassBorder
    }

    MouseArea {
        id: hover
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.IBeamCursor
        onClicked: field.forceActiveFocus()
    }

    readonly property real pad: Math.round(height * 0.42)
    readonly property real btn: Math.round(height - 8 * pill.th.s)
    readonly property bool submitShown: pill.showSubmit && (field.text.length > 0 || pill.busy)

    TextInput {
        id: field
        anchors.left: parent.left
        anchors.leftMargin: pill.pad
        anchors.right: trailing.left
        anchors.rightMargin: 6 * pill.th.s
        anchors.verticalCenter: parent.verticalCenter
        focus: true
        activeFocusOnTab: true
        clip: true
        readOnly: pill.busy
        echoMode: pill.password ? TextInput.Password : TextInput.Normal
        passwordCharacter: "\u25CF"
        passwordMaskDelay: 0
        inputMethodHints: pill.password ? (Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase | Qt.ImhHiddenText)
                                        : (Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase)
        color: pill.th.fg
        selectionColor: pill.th.accent
        selectedTextColor: "white"
        font.family: pill.th.font
        font.pixelSize: Math.round(pill.height * (pill.password && text.length > 0 ? 0.34 : 0.4))
        font.letterSpacing: pill.password && text.length > 0 ? 2 * pill.th.s : 0
        verticalAlignment: TextInput.AlignVCenter
        cursorDelegate: Rectangle {
            width: Math.max(1, Math.round(1.6 * pill.th.s))
            color: pill.th.accent
            visible: field.activeFocus && !pill.busy
            SequentialAnimation on opacity {
                loops: Animation.Infinite
                running: field.activeFocus && !pill.busy
                NumberAnimation { to: 0; duration: 0 }
                PauseAnimation { duration: 500 }
                NumberAnimation { to: 1; duration: 0 }
                PauseAnimation { duration: 500 }
            }
        }
        onAccepted: pill.submitted()
        onTextEdited: pill.edited()
        Keys.onEscapePressed: event => {
            if (field.text.length > 0) field.text = "";
            pill.escaped();
            event.accepted = true;
        }
    }

    Text {
        anchors.left: field.left
        anchors.right: field.right
        anchors.verticalCenter: parent.verticalCenter
        visible: field.text.length === 0 && !field.preeditText
        text: pill.placeholder
        color: pill.th.fgFaint
        elide: Text.ElideRight
        font.family: pill.th.font
        font.pixelSize: Math.round(pill.height * 0.4)
    }

    // right side: caps-lock badge, then the arrow / spinner
    Row {
        id: trailing
        anchors.right: parent.right
        anchors.rightMargin: (parent.height - pill.btn) / 2
        anchors.verticalCenter: parent.verticalCenter
        spacing: 6 * pill.th.s
        layoutDirection: Qt.LeftToRight

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.round(pill.height * 0.44)
            height: width
            visible: pill.password && pill.capsLock
            source: pill.th.asset("capslock.svg")
            color: pill.th.fgDim
        }

        Item {
            id: submitSlot
            anchors.verticalCenter: parent.verticalCenter
            width: pill.submitShown ? pill.btn : (pill.capsLock && pill.password ? 0 : pill.pad - (pill.height - pill.btn) / 2)
            height: pill.btn
            Behavior on width { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }

            Rectangle {
                id: submit
                anchors.centerIn: parent
                width: pill.btn
                height: pill.btn
                radius: pill.th.radius(height)
                antialiasing: true
                opacity: pill.submitShown ? 1 : 0
                scale: pill.submitShown ? 1 : 0.6
                visible: opacity > 0.01
                color: submitArea.pressed ? pill.th.buttonPressed : submitArea.containsMouse ? pill.th.buttonHover : pill.th.button
                border.width: 1
                border.color: pill.th.glassBorder
                Behavior on opacity { NumberAnimation { duration: 160 } }
                Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutBack } }

                Icon {
                    anchors.centerIn: parent
                    width: Math.round(parent.width * 0.6)
                    height: width
                    visible: !pill.busy
                    source: pill.th.asset("arrow-right.svg")
                    color: pill.th.fg
                }
                Icon {
                    id: spinner
                    anchors.centerIn: parent
                    width: Math.round(parent.width * 0.68)
                    height: width
                    visible: pill.busy
                    source: pill.th.asset("spinner.svg")
                    color: pill.th.fg
                    RotationAnimation on rotation {
                        running: pill.busy
                        from: 0
                        to: 360
                        duration: 800
                        loops: Animation.Infinite
                    }
                }
                MouseArea {
                    id: submitArea
                    anchors.fill: parent
                    enabled: pill.submitShown && !pill.busy
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: pill.submitted()
                }
            }
        }
    }
}
