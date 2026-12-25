//@ pragma IgnoreSystemSettings
//@ pragma Env QT_QUICK_FLICKABLE_WHEEL_DECELERATION=10000
import QtQuick
import Quickshell
import qs.modules

// mak-hypr shell: macOS (Tahoe / Golden Gate / Mojave) desktop for Hyprland.
// Run: qs -p ~/projects/mak/hypr/shell
ShellRoot {
    Ipc { id: shellIpc }
    Switcher { ipc: shellIpc }
    Overview { ipc: shellIpc }
    Lock {}

    Variants {
        model: Quickshell.screens
        delegate: Component {
            Scope {
                id: perScreen
                required property var modelData
                WallpaperLayer { modelData: perScreen.modelData }
                Bar { modelData: perScreen.modelData }
                Dock { modelData: perScreen.modelData }
                AppleMenu { modelData: perScreen.modelData }
                DockMenu { modelData: perScreen.modelData }
                ControlCenter { modelData: perScreen.modelData }
                Spotlight { modelData: perScreen.modelData }
                Notifications { modelData: perScreen.modelData }
                Osd { modelData: perScreen.modelData; ipc: shellIpc }
            }
        }
    }
}
