import QtQuick
import QtQuick.Effects
import "components"

// mak — macOS-style login screen for SDDM (Qt 6).
// Every look-and-feel value comes from theme.conf (overridden by theme.conf.user); see the comments there.
Item {
    id: root

    width: 1920
    height: 1080

    // ------------------------------------------------------------------ configuration
    QtObject {
        id: theme

        // raw config value as a trimmed string, or undefined. QSettings turns unquoted "a, b" into a list:
        // join it back so "dddd, d MMMM" works quoted or not.
        function raw(key) {
            const v = config[key];
            if (v === undefined || v === null)
                return undefined;
            if (typeof v === "object" && typeof v.length === "number")
                return Array.prototype.join.call(v, ", ").trim();
            return String(v).trim();
        }
        function str(key, def) {
            const v = raw(key);
            return v === undefined || v === "" ? def : v;
        }
        function bool(key, def) {
            const v = raw(key);
            if (v === undefined || v === "")
                return def;
            if (/^(true|yes|on|1)$/i.test(v)) return true;
            if (/^(false|no|off|0)$/i.test(v)) return false;
            return def;
        }
        function num(key, def, lo, hi) {
            const n = parseFloat(raw(key));
            if (isNaN(n))
                return def;
            return Math.max(lo, Math.min(hi, n));
        }
        function col(key, def) {
            const v = str(key, "");
            return /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) || /^[a-z]{3,24}$/i.test(v) ? v : def;
        }
        function oneOf(key, def, allowed) {
            const v = str(key, def).toLowerCase();
            return allowed.indexOf(v) >= 0 ? v : def;
        }
        // first installed family from a comma/pipe separated list
        function pickFont(list, def) {
            const installed = Qt.fontFamilies();
            const lower = installed.map(f => f.toLowerCase());
            const wanted = String(list).split(/[,|]/);
            for (let i = 0; i < wanted.length; ++i) {
                const name = wanted[i].trim().replace(/^["']|["']$/g, "").toLowerCase();
                if (name === "")
                    continue;
                const at = lower.indexOf(name);
                if (at >= 0)
                    return installed[at];
            }
            return def;
        }
        function weight(key, def) {
            const v = str(key, "").toLowerCase().replace(/[\s_-]/g, "");
            const names = { thin: 100, hairline: 100, ultralight: 200, extralight: 200, light: 300, regular: 400, normal: 400,
                            medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, heavy: 800, black: 900 };
            if (names[v] !== undefined)
                return names[v];
            const n = parseInt(v);
            return isNaN(n) ? def : Math.max(100, Math.min(900, n));
        }
        // absolute path, file:// URI or path relative to the theme directory -> URL
        function fileUrl(p) {
            p = String(p || "").trim();
            if (p === "")
                return "";
            if (/^[a-z][a-z0-9+.-]*:/i.test(p))
                return p;
            if (p.charAt(0) === "/")
                return "file://" + p.split("/").map(encodeURIComponent).join("/");
            return Qt.resolvedUrl(p.split("/").map(encodeURIComponent).join("/"));
        }
        function asset(name) { return Qt.resolvedUrl("assets/" + name); }

        // scale: 1.0 at 1920x1080 logical pixels (HiDPI scaling is already applied by Qt)
        readonly property real s: Math.max(0.8, Math.min(root.width / 1920, root.height / 1080))

        readonly property string style: oneOf("Style", "tahoe", ["tahoe", "goldengate", "mojave"])
        readonly property bool dark: oneOf("Appearance", "dark", ["dark", "light"]) === "dark"
        readonly property color accent: col("Accent", "#0a84ff")

        readonly property string font: pickFont(str("FontFamily", "") + ",SF Pro Display,SF Pro Text,SF Pro,Inter,Cantarell,Noto Sans,DejaVu Sans",
                                                Qt.application.font.family)
        readonly property string clockFont: pickFont(str("ClockFontFamily", "") + ",SF Pro Rounded," + font, font)

        readonly property bool clock24: oneOf("ClockFormat", "12h", ["12h", "24h"]) === "24h"
        readonly property bool showSeconds: bool("ShowSeconds", false)
        readonly property string dateFormat: str("DateFormat", "dddd, d MMMM")
        readonly property var locale: Qt.locale(str("Locale", ""))
        readonly property real clockSize: num("ClockSize", 150, 40, 600) * s
        readonly property int clockWeight: weight("ClockWeight", 600)
        readonly property string clockPosition: oneOf("ClockPosition", "top", ["top", "center"])
        readonly property string greeting: str("Greeting", "")

        readonly property real avatarSize: Math.round(num("AvatarSize", 88, 40, 256) * s)
        readonly property string placeholder: str("PasswordPlaceholder", "Enter Password")
        readonly property string hint: str("HintText", "")

        readonly property bool showSessions: bool("ShowSessionPicker", true)
        readonly property bool showPower: bool("ShowPowerButtons", true)
        readonly property bool showSwitcher: bool("ShowUserSwitcher", true)
        readonly property bool showLayout: bool("ShowKeyboardLayout", true)

        readonly property url background: fileUrl(str("Background", "assets/background.svg"))
        readonly property real blur: num("BlurRadius", 100, 0, 256)
        readonly property real dim: { const d = num("Dim", 0.25, 0, 100); return d > 1 ? d / 100 : d; }

        // palette
        readonly property color fg: dark ? "#ffffff" : "#1d1d1f"
        readonly property color fgDim: dark ? Qt.rgba(1, 1, 1, 0.74) : Qt.rgba(0, 0, 0, 0.62)
        readonly property color fgFaint: dark ? Qt.rgba(1, 1, 1, 0.52) : Qt.rgba(0, 0, 0, 0.42)
        readonly property color danger: dark ? "#ff8a80" : "#c4001a"
        readonly property bool textShadow: dark && root.effectsOk

        // glass by style: tahoe = clear and pill-round with a sheen, goldengate = in between, mojave = flatter,
        // more opaque, small radius
        readonly property real glassAlpha: style === "mojave" ? (dark ? 0.5 : 0.78) : style === "goldengate" ? (dark ? 0.2 : 0.5) : (dark ? 0.14 : 0.4)
        readonly property color glassTint: style === "mojave" && dark ? Qt.rgba(0.13, 0.13, 0.15, 1) : Qt.rgba(1, 1, 1, 1)
        readonly property color glass: Qt.rgba(glassTint.r, glassTint.g, glassTint.b, glassAlpha)
        readonly property color glassHover: Qt.rgba(glassTint.r, glassTint.g, glassTint.b, Math.min(1, glassAlpha + (style === "mojave" && dark ? 0.12 : 0.08)))
        readonly property color glassPressed: Qt.rgba(glassTint.r, glassTint.g, glassTint.b, Math.min(1, glassAlpha + 0.16))
        readonly property color glassBorder: style === "tahoe" ? Qt.rgba(1, 1, 1, dark ? 0.26 : 0.7)
                                           : style === "goldengate" ? Qt.rgba(1, 1, 1, dark ? 0.16 : 0.55)
                                           : (dark ? Qt.rgba(1, 1, 1, 0.09) : Qt.rgba(0, 0, 0, 0.1))
        readonly property color glassBorderStrong: dark ? Qt.rgba(1, 1, 1, 0.5) : Qt.rgba(0, 0, 0, 0.25)
        readonly property real sheen: style === "tahoe" ? (dark ? 0.1 : 0.35) : 0
        readonly property color button: dark ? Qt.rgba(1, 1, 1, 0.18) : Qt.rgba(0, 0, 0, 0.08)
        readonly property color buttonHover: dark ? Qt.rgba(1, 1, 1, 0.28) : Qt.rgba(0, 0, 0, 0.14)
        readonly property color buttonPressed: dark ? Qt.rgba(1, 1, 1, 0.36) : Qt.rgba(0, 0, 0, 0.2)

        function radius(h) {
            return style === "tahoe" ? h / 2 : style === "goldengate" ? Math.min(h / 2, h * 0.3) : Math.min(h / 2, 6 * s);
        }
        readonly property real panelRadius: style === "tahoe" ? 22 * s : style === "goldengate" ? 14 * s : 7 * s
    }

    // ------------------------------------------------------------------ users and sessions
    Repeater {
        id: users
        model: userModel
        delegate: Item {
            required property string name
            required property string realName
            required property string icon
        }
    }
    Repeater {
        id: sessions
        model: sessionModel
        delegate: Item {
            required property string name
        }
    }

    readonly property bool isPrimary: primaryScreen
    readonly property bool effectsOk: GraphicsInfo.api !== GraphicsInfo.Software
    property int userIndex: Math.max(0, userModel.lastIndex)
    property int sessionIndex: Math.max(0, sessionModel.lastIndex)
    property bool otherUser: false // "Other…" picked: type a user name
    readonly property bool manualUser: users.count === 0 || otherUser
    readonly property Item currentUser: !manualUser && userIndex < users.count ? users.itemAt(userIndex) : null
    readonly property string loginName: manualUser ? usernameField.text.trim() : (currentUser ? currentUser.name : "")
    readonly property string displayName: currentUser ? (currentUser.realName.trim() || currentUser.name) : ""
    readonly property string sessionName: sessionIndex < sessions.count && sessions.itemAt(sessionIndex) ? sessions.itemAt(sessionIndex).name : ""
    readonly property bool avatarsAllowed: userModel.disableAvatarsThreshold <= 0 || users.count <= userModel.disableAvatarsThreshold

    property bool busy: false
    property bool succeeded: false
    property string errorText: ""
    property string infoText: ""
    property bool sessionMenuOpen: false
    property bool switcherOpen: false

    readonly property var layouts: keyboard.layouts || []
    readonly property string layoutName: {
        const l = layouts[keyboard.currentLayout];
        return l ? String(l.shortName || l.longName || "").toUpperCase() : "";
    }

    function focusInput() {
        if (!isPrimary || switcherOpen || sessionMenuOpen)
            return;
        if (manualUser && usernameField.text.trim() === "")
            usernameField.input.forceActiveFocus();
        else
            passwordField.input.forceActiveFocus();
    }

    function login() {
        if (busy || succeeded)
            return;
        if (loginName === "") {
            usernameField.input.forceActiveFocus();
            return;
        }
        closeOverlays();
        errorText = "";
        infoText = "";
        busy = true;
        sddm.login(loginName, passwordField.text, sessionIndex);
    }

    function pickUser(i) {
        if (i >= 0 && i < users.count) {
            userIndex = i;
            otherUser = false;
        } else {
            otherUser = true;
            usernameField.text = "";
        }
        passwordField.text = "";
        errorText = "";
        infoText = "";
        switcherOpen = false;
        focusInput();
    }

    function openSwitcher() {
        sessionMenuOpen = false;
        switcherOpen = true;
        userList.currentIndex = manualUser ? users.count : userIndex;
        userList.forceActiveFocus();
    }

    function closeOverlays() {
        const wasOpen = sessionMenuOpen || switcherOpen;
        sessionMenuOpen = false;
        switcherOpen = false;
        if (wasOpen)
            focusInput();
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            root.busy = false;
            passwordField.text = "";
            root.errorText = root.infoText !== "" ? root.infoText : "Incorrect password";
            root.infoText = "";
            shake.restart();
            root.focusInput();
        }
        function onLoginSucceeded() {
            root.busy = false;
            root.succeeded = true;
        }
        function onInformationMessage(message) {
            root.infoText = message;
        }
    }

    property date now: new Date()
    Timer {
        interval: 1000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: root.now = new Date()
    }

    // ------------------------------------------------------------------ scene
    Rectangle {
        anchors.fill: parent
        color: "black"
    }

    Background {
        id: background
        anchors.fill: parent
        th: theme
        source: theme.background
        fallbackSource: theme.asset("background.svg")
        blurRadius: theme.blur
        dim: theme.dim
        dimColor: theme.dark ? "black" : "white"
        opacity: 0
        NumberAnimation on opacity { to: 1; duration: 700; easing.type: Easing.OutCubic }
    }

    Item {
        id: content
        anchors.fill: parent
        opacity: 0
        property real lift: 14 * theme.s

        states: State {
            name: "gone"
            when: root.succeeded
            PropertyChanges { content.opacity: 0 }
        }

        SequentialAnimation {
            running: true
            PauseAnimation { duration: 150 }
            ParallelAnimation {
                NumberAnimation { target: content; property: "opacity"; to: 1; duration: 650; easing.type: Easing.OutCubic }
                NumberAnimation { target: content; property: "lift"; to: 0; duration: 750; easing.type: Easing.OutCubic }
            }
        }
        Behavior on opacity {
            enabled: root.succeeded
            NumberAnimation { duration: 350; easing.type: Easing.InCubic }
        }

        // click on empty space: close menus, or put the caret back in the field
        MouseArea {
            anchors.fill: parent
            onClicked: {
                if (root.sessionMenuOpen || root.switcherOpen)
                    root.closeOverlays();
                else
                    root.focusInput();
            }
        }

        Clock {
            id: clock
            th: theme
            now: root.now
            anchors.horizontalCenter: parent.horizontalCenter
            y: (theme.clockPosition === "center" ? Math.round(root.height * 0.36 - height / 2)
                                              : Math.round(root.height * 0.075)) + content.lift
        }

        // ---------------------------------------------------------- login form (primary screen only)
        Item {
            id: form
            visible: root.isPrimary
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: bottomRow.visible ? bottomRow.top : parent.bottom
            anchors.bottomMargin: Math.round((bottomRow.visible ? 44 : 64) * theme.s) - content.lift
            width: Math.max(fieldColumn.width, identity.width)
            height: identity.height + fieldColumn.height

            // who: avatar + name, or the user list when switching
            Item {
                id: identity
                anchors.horizontalCenter: parent.horizontalCenter
                width: Math.max(theme.avatarSize, nameText.width)
                height: theme.avatarSize + Math.round(12 * theme.s) + nameText.height + Math.round(16 * theme.s)
                opacity: root.switcherOpen ? 0 : 1
                visible: opacity > 0
                Behavior on opacity { NumberAnimation { duration: 180 } }

                Avatar {
                    id: avatar
                    th: theme
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: theme.avatarSize
                    height: theme.avatarSize
                    iconPath: root.currentUser && root.avatarsAllowed ? root.currentUser.icon : ""
                    displayName: root.manualUser ? root.loginName : root.displayName
                }
                Text {
                    id: nameText
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.top: avatar.bottom
                    anchors.topMargin: Math.round(12 * theme.s)
                    width: Math.min(implicitWidth, root.width * 0.6)
                    horizontalAlignment: Text.AlignHCenter
                    elide: Text.ElideRight
                    text: root.manualUser ? (root.loginName !== "" ? root.loginName : "Other User") : root.displayName
                    color: theme.fg
                    font.family: theme.font
                    font.pixelSize: Math.round(17 * theme.s)
                    font.weight: Font.DemiBold
                    layer.enabled: theme.textShadow
                    layer.effect: MultiEffect {
                        shadowEnabled: true
                        shadowColor: Qt.rgba(0, 0, 0, 0.4)
                        shadowBlur: 0.5
                        shadowVerticalOffset: 1
                    }
                }
            }

            Column {
                id: fieldColumn
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.top: identity.bottom
                spacing: Math.round(10 * theme.s)
                opacity: root.switcherOpen ? 0.35 : 1
                enabled: !root.switcherOpen
                Behavior on opacity { NumberAnimation { duration: 180 } }

                InputPill {
                    id: usernameField
                    th: theme
                    visible: root.manualUser
                    width: Math.round(260 * theme.s)
                    height: Math.round(36 * theme.s)
                    password: false
                    showSubmit: false
                    placeholder: "Name"
                    busy: root.busy
                    onSubmitted: {
                        if (text.trim() !== "")
                            passwordField.input.forceActiveFocus();
                    }
                    onEdited: root.errorText = ""
                    onEscaped: root.closeOverlays()
                }

                Item {
                    width: passwordField.width
                    height: passwordField.height
                    InputPill {
                        id: passwordField
                        th: theme
                        width: Math.round(260 * theme.s)
                        height: Math.round(36 * theme.s)
                        password: true
                        placeholder: theme.placeholder
                        busy: root.busy
                        capsLock: keyboard.capsLock
                        onSubmitted: root.login()
                        onEdited: root.errorText = ""
                        onEscaped: {
                            root.errorText = "";
                            root.closeOverlays();
                        }
                        transform: Translate { id: shakeOffset }
                    }
                }

                Text {
                    id: hintLine
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: Math.min(implicitWidth, root.width * 0.8)
                    horizontalAlignment: Text.AlignHCenter
                    elide: Text.ElideRight
                    readonly property bool isError: root.errorText !== ""
                    text: root.errorText !== "" ? root.errorText
                        : root.infoText !== "" ? root.infoText
                        : keyboard.capsLock ? "Caps Lock is on"
                        : theme.hint
                    // keep the line's height when empty so nothing jumps
                    opacity: text !== "" ? 1 : 0
                    color: isError ? theme.danger : theme.fgDim
                    font.family: theme.font
                    font.pixelSize: Math.round(12.5 * theme.s)
                    font.weight: isError ? Font.DemiBold : Font.Medium
                    Behavior on opacity { NumberAnimation { duration: 150 } }
                    layer.enabled: theme.textShadow
                    layer.effect: MultiEffect {
                        shadowEnabled: true
                        shadowColor: Qt.rgba(0, 0, 0, 0.5)
                        shadowBlur: 0.4
                        shadowVerticalOffset: 1
                    }
                }
            }

            SequentialAnimation {
                id: shake
                readonly property real d: 12 * theme.s
                NumberAnimation { target: shakeOffset; property: "x"; to: -shake.d; duration: 50; easing.type: Easing.OutQuad }
                NumberAnimation { target: shakeOffset; property: "x"; to: shake.d; duration: 80; easing.type: Easing.InOutQuad }
                NumberAnimation { target: shakeOffset; property: "x"; to: -shake.d * 0.7; duration: 75; easing.type: Easing.InOutQuad }
                NumberAnimation { target: shakeOffset; property: "x"; to: shake.d * 0.45; duration: 70; easing.type: Easing.InOutQuad }
                NumberAnimation { target: shakeOffset; property: "x"; to: -shake.d * 0.2; duration: 60; easing.type: Easing.InOutQuad }
                NumberAnimation { target: shakeOffset; property: "x"; to: 0; duration: 55; easing.type: Easing.OutQuad }
            }
        }

        // user list (switch user)
        ListView {
            id: userList
            visible: root.isPrimary && opacity > 0
            opacity: root.switcherOpen ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: 180 } }
            enabled: root.switcherOpen
            readonly property real cell: Math.round(Math.max(theme.avatarSize * 0.8, 72 * theme.s) + 40 * theme.s)
            anchors.horizontalCenter: parent.horizontalCenter
            y: form.y + identity.y + identity.height - height
            width: Math.min(count * cell, root.width - 160 * theme.s)
            height: Math.round(theme.avatarSize * 0.8 + 52 * theme.s)
            orientation: ListView.Horizontal
            interactive: contentWidth > width
            clip: true
            keyNavigationWraps: true
            highlightMoveDuration: 120
            model: users.count + 1 // every user, then "Other…"
            delegate: Item {
                id: entry
                required property int index
                readonly property bool isOther: index >= users.count
                readonly property Item user: isOther ? null : users.itemAt(index)
                readonly property string title: isOther ? "Other…" : (user ? (user.realName.trim() || user.name) : "")
                width: userList.cell
                height: userList.height

                Avatar {
                    id: entryAvatar
                    th: theme
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: Math.round(6 * theme.s)
                    width: Math.round(theme.avatarSize * 0.8)
                    height: width
                    iconPath: entry.user && root.avatarsAllowed ? entry.user.icon : ""
                    displayName: entry.isOther ? "" : entry.title
                    selected: userList.activeFocus && userList.currentIndex === entry.index
                    hovered: entryArea.containsMouse
                }
                Text {
                    anchors.top: entryAvatar.bottom
                    anchors.topMargin: Math.round(9 * theme.s)
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: parent.width - 8 * theme.s
                    horizontalAlignment: Text.AlignHCenter
                    elide: Text.ElideRight
                    text: entry.title
                    color: theme.fg
                    font.family: theme.font
                    font.pixelSize: Math.round(13 * theme.s)
                    font.weight: Font.Medium
                }
                MouseArea {
                    id: entryArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.pickUser(entry.index)
                }
            }
            Keys.onReturnPressed: root.pickUser(currentIndex)
            Keys.onEnterPressed: root.pickUser(currentIndex)
            Keys.onSpacePressed: root.pickUser(currentIndex)
            Keys.onEscapePressed: root.closeOverlays()
            Keys.onTabPressed: root.closeOverlays()
            Keys.onBacktabPressed: root.closeOverlays()
        }

        // ---------------------------------------------------------- bottom row: switch user + power
        Row {
            id: bottomRow
            visible: root.isPrimary && children.length > 0 && width > 0
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Math.round(34 * theme.s) - content.lift
            spacing: Math.round(30 * theme.s)

            CircleButton {
                th: theme
                visible: theme.showSwitcher && users.count > 1
                size: Math.round(44 * theme.s)
                icon: root.switcherOpen ? theme.asset("chevron-left.svg") : theme.asset("users.svg")
                label: root.switcherOpen ? "Back" : "Switch User"
                onClicked: root.switcherOpen ? root.closeOverlays() : root.openSwitcher()
            }
            CircleButton {
                th: theme
                visible: theme.showPower && sddm.canSuspend
                size: Math.round(44 * theme.s)
                icon: theme.asset("sleep.svg")
                label: "Sleep"
                onClicked: sddm.suspend()
            }
            CircleButton {
                th: theme
                visible: theme.showPower && sddm.canReboot
                size: Math.round(44 * theme.s)
                icon: theme.asset("restart.svg")
                label: "Restart"
                onClicked: sddm.reboot()
            }
            CircleButton {
                th: theme
                visible: theme.showPower && sddm.canPowerOff
                size: Math.round(44 * theme.s)
                icon: theme.asset("shutdown.svg")
                label: "Shut Down"
                onClicked: sddm.powerOff()
            }
        }

        // ---------------------------------------------------------- session picker (bottom left)
        PillButton {
            id: sessionPill
            th: theme
            visible: root.isPrimary && theme.showSessions && sessions.count > 0
            anchors.left: parent.left
            anchors.leftMargin: Math.round(28 * theme.s)
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Math.round(30 * theme.s) - content.lift
            icon: theme.asset("session.svg")
            text: root.sessionName
            chevron: sessions.count > 1
            open: root.sessionMenuOpen
            maxTextWidth: Math.round(280 * theme.s)
            onClicked: {
                if (sessions.count < 2)
                    return;
                if (root.sessionMenuOpen) {
                    root.closeOverlays();
                } else {
                    root.switcherOpen = false;
                    root.sessionMenuOpen = true;
                    sessionList.currentIndex = root.sessionIndex;
                    sessionList.forceActiveFocus();
                }
            }
        }

        // ---------------------------------------------------------- keyboard layout (top right)
        PillButton {
            id: layoutPill
            th: theme
            visible: root.isPrimary && theme.showLayout && root.layouts.length > 1 && root.layoutName !== ""
            anchors.right: parent.right
            anchors.rightMargin: Math.round(24 * theme.s)
            anchors.top: parent.top
            anchors.topMargin: Math.round(20 * theme.s)
            icon: theme.asset("keyboard.svg")
            text: root.layoutName
            onClicked: keyboard.currentLayout = (keyboard.currentLayout + 1) % root.layouts.length
        }

        // ---------------------------------------------------------- session menu
        Glass {
            id: sessionMenu
            th: theme
            visible: opacity > 0
            opacity: root.sessionMenuOpen ? 1 : 0
            scale: root.sessionMenuOpen ? 1 : 0.96
            transformOrigin: Item.BottomLeft
            Behavior on opacity { NumberAnimation { duration: 140 } }
            Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
            color: theme.dark ? Qt.rgba(0.12, 0.12, 0.14, 0.72) : Qt.rgba(1, 1, 1, 0.82)
            radius: Math.min(theme.panelRadius, 14 * theme.s)
            anchors.left: sessionPill.left
            anchors.bottom: sessionPill.top
            anchors.bottomMargin: Math.round(8 * theme.s)
            readonly property real rowH: Math.round(32 * theme.s)
            readonly property real padding: Math.round(6 * theme.s)
            width: Math.min(Math.max(sessionPill.width, sessionList.widest + 2 * padding + 52 * theme.s), root.width * 0.5)
            height: Math.min(sessions.count * rowH, root.height * 0.5) + 2 * padding

            MouseArea { anchors.fill: parent } // swallow clicks between rows

            ListView {
                id: sessionList
                anchors.fill: parent
                anchors.margins: sessionMenu.padding
                clip: true
                model: sessionModel
                boundsBehavior: Flickable.StopAtBounds
                keyNavigationWraps: true
                property real widest: 0
                highlightMoveDuration: 0
                highlight: Rectangle {
                    radius: Math.min(theme.panelRadius, 14 * theme.s) - sessionMenu.padding / 2
                    color: theme.accent
                    opacity: 0.9
                }
                delegate: Item {
                    id: sessionRow
                    required property int index
                    required property string name
                    width: sessionList.width
                    height: sessionMenu.rowH
                    readonly property bool current: ListView.isCurrentItem
                    Icon {
                        anchors.left: parent.left
                        anchors.leftMargin: Math.round(9 * theme.s)
                        anchors.verticalCenter: parent.verticalCenter
                        width: Math.round(14 * theme.s)
                        height: width
                        visible: sessionRow.index === root.sessionIndex
                        source: theme.asset("check.svg")
                        color: sessionRow.current ? "white" : theme.fg
                    }
                    Text {
                        id: sessionLabel
                        anchors.left: parent.left
                        anchors.leftMargin: Math.round(30 * theme.s)
                        anchors.right: parent.right
                        anchors.rightMargin: Math.round(10 * theme.s)
                        anchors.verticalCenter: parent.verticalCenter
                        text: sessionRow.name
                        elide: Text.ElideRight
                        color: sessionRow.current ? "white" : theme.fg
                        font.family: theme.font
                        font.pixelSize: Math.round(13 * theme.s)
                        Component.onCompleted: sessionList.widest = Math.max(sessionList.widest, implicitWidth)
                    }
                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        onEntered: sessionList.currentIndex = sessionRow.index
                        onClicked: {
                            root.sessionIndex = sessionRow.index;
                            root.closeOverlays();
                        }
                    }
                }
                Keys.onReturnPressed: { root.sessionIndex = currentIndex; root.closeOverlays(); }
                Keys.onEnterPressed: { root.sessionIndex = currentIndex; root.closeOverlays(); }
                Keys.onSpacePressed: { root.sessionIndex = currentIndex; root.closeOverlays(); }
                Keys.onEscapePressed: root.closeOverlays()
                Keys.onTabPressed: root.closeOverlays()
                Keys.onBacktabPressed: root.closeOverlays()
            }
        }
    }

    Keys.onEscapePressed: root.closeOverlays()

    Component.onCompleted: focusInput()
    // the window is not always active yet when the scene completes
    Timer {
        interval: 250
        running: true
        onTriggered: root.focusInput()
    }
}
