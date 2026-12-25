# mak-hypr shell (Quickshell)

The macOS desktop for the Hyprland session: menu bar, Dock, Control Center, Spotlight,
notifications, OSD, ⌘Tab switcher, Mission Control–style overview, lock screen and
wallpaper. It follows the GNOME mak rice (read-only): design version (Tahoe / Golden Gate
/ Mojave), light/dark, accent, menu bar logo, Dock icon size, favourites and wallpaper.

## Run

    hypr/shell/run                 # = qs -p hypr/shell, with the GNOME icon theme and no reload popup

`run` sets `QS_ICON_THEME` from `org.gnome.desktop.interface icon-theme` and
`QS_NO_RELOAD_POPUP=1`, then `exec qs -p <dir>`. Needs quickshell ≥ 0.3 (Qt 6.9+ for
`RectangularShadow`), Hyprland, `brightnessctl`, `gsettings`, `python3`, SF Pro (or Inter).

## IPC (for keybinds)

    qs -p <shell dir> ipc call <target> <function> [args]

| target          | functions |
|-----------------|-----------|
| `spotlight`     | `toggle`, `open`, `close` |
| `cc`            | `toggle`, `close` (Control Center) |
| `menu`          | `apple` (logo menu), `about`, `close` |
| `switcher`      | `next`, `prev`, `commit` — releasing Super/Alt also commits; Esc cancels |
| `overview`      | `toggle`, `open`, `close` |
| `lock`          | `lock`, `isLocked` |
| `osd`           | `volume`, `brightness` (show current value), `volumeStep <real>`, `brightnessStep <real>`, `mute` |
| `notifications` | `dnd` (toggle Do Not Disturb), `clear` |
| `dock`          | `autohide` (toggle; or start with `MAK_DOCK_AUTOHIDE=1`) |
| `theme`         | `set <version> <light\|dark>` (runtime override, "" "" = follow GNOME), `get` |

## Layer namespaces

| namespace           | layer      | compositor rule |
|---------------------|------------|-----------------|
| `mak-wallpaper`     | background | none |
| `mak-bar`           | top        | hyprglass `mak-bar` (alpha mask) |
| `quickshell:dock`   | top        | hyprglass `mak-dock`, **region** mask: only the plate (its `BackgroundEffect` blur region) is glass. The Quickintosh-patched plugin draws this namespace as an analytic rounded plate (r 24) |
| `mak-menu`, `mak-cc`, `mak-spotlight`, `mak-notifications`, `mak-osd`, `mak-switcher` | overlay | hyprglass `mak-ui` / `mak-menu`, **contour** mask at 0.03, `no_anim` (the shell animates) |
| `mak-overview`      | overlay    | `no_anim`, **no blur** (the shell draws its own blurred wallpaper backdrop so it fades smoothly) |
| `mak-lock`          | session lock | — |

Liquid glass is drawn by hyprglass (presets in `compositor/hyprland.lua`). Like Tahoe it
is mostly clear: a small blur (dock 3 px, Control Center 5 px, menus/Spotlight 7 px, x2
passes) plus a saturation lift, so what is behind stays recognisable, and a lens rim
(`edge_height` 18-24 over an 11-14 px edge) that visibly bends it toward the edges.
Windows are opaque (no whole-window opacity); glass shows only behind apps' own
translucent backgrounds. Over it a `Glass`
item is only a clear fill (7-10 % alpha, just above the 0.03 contour cutoff, so the
compositor traces each shape) plus the Tahoe rim drawn by
`shaders/glass.frag`, and no QML shadow (it would be traced as glass). Without the plugin
`Glass` falls back to a frosted tint for Hyprland's blur with its own lensing band; the precompiled `glass.frag.qsb` is committed
(rebuild: `/usr/lib/qt6/bin/qsb --glsl "100 es,120,150" --hlsl 50 --msl 12 -o shaders/glass.frag.qsb shaders/glass.frag`).

## Dock menu

Right-click (or press and hold) a Dock icon: the app's windows (tick = focused), Open /
New Window, Options › Keep in Dock (running) or Remove from Dock (not running), Show All
Windows (the overview filtered to that app), Quit (closes the app's windows). It is a
`mak-menu` overlay (`modules/DockMenu.qml`), so it gets the menu glass. Favourites are
GNOME's `org.gnome.shell favorite-apps`, shared with the GNOME session's dash.

## Animation timings

Shell popovers: 280 ms OutBack(1.1) scale from the anchor + 196 ms OutCubic fade in,
150 ms InCubic/InQuad out (`components/PopupLayer.qml`); Spotlight 220 ms in; Dock menus
140 ms; notifications slide in on a 460 ms OutBack(0.6) spring and leave in 240 ms.
Compositor (windows, desktops, fades): see the table at the top of the animations block in
`compositor/hyprland.lua`.

## Lock screen safety

The session unlocks only when PAM (service `login`) reports success. If the shell dies
while locked, Hyprland keeps the session locked (ext-session-lock). Recovery: switch to a
TTY (Ctrl+Alt+F3), log in, and either restart the shell and lock/unlock again
(`hypr/shell/run &` then `qs -p <dir> ipc call lock lock`) or end the session with
`hyprctl dispatch 'hl.dsp.exit()'`.

## Testing switches

- `MAK_SHELL_DRYRUN=1` — power/session actions, Wi-Fi/Bluetooth toggles, joins and
  device connects, the default sound output, volume, brightness, Keep Awake, Dock
  favourites (Keep in Dock / Remove) and the dark-mode gsettings write are logged instead
  of performed. The UI still flips (simulated local state), and when the machine has no
  Bluetooth devices or sound outputs a few fake ones are listed, so every panel can be
  judged without touching NetworkManager, BlueZ or PipeWire.
- `MAK_LOCK_STUB=1` — the lock screen uses a stub instead of PAM: `test` unlocks,
  anything else fails (to test the UI without real passwords).
- `MAK_THEME_VERSION`, `MAK_THEME_DARK`, `MAK_WALLPAPER` — override what is read from GNOME.
  `MAK_THEME_DARK=1|0` also sets the compositor's glass theme (`hyprland.lua`).
- The shell follows the rice's design version (`org.gnome.shell.extensions.mak
  design-version`) live, and it can be picked in the Control Center (Design row). The
  design sets the palette here and the GTK/libadwaita/Chromium theme through the design
  engine; the shell's geometry and glass are Tahoe's for all three designs.

## Files

- `shell.qml` — entry; `modules/` — one file per surface; `components/` — Glass, Symbol
  (vector SF-style glyphs), menus, buttons; `services/` — Theme-independent state
  (apps/icons, Hyprland, system, notifications, popups, wallpaper); `theme/` — tokens.
- `theme/tokens.json` is generated from `mak-design/` by `tools/gen-tokens.py`.
- App icons are resolved by `tools/icon-lookup.py` (GNOME icon theme → inherits → hicolor).

The SDF edge-glow idea in `shaders/glass.frag` is inspired by Quickintosh's LiquidGlass
shader (GPL-3.0).
