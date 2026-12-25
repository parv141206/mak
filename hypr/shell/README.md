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
| `mak-bar`, `mak-dock` | top      | `blur`, `ignore_alpha 0.2` |
| `mak-menu`, `mak-cc`, `mak-spotlight`, `mak-notifications`, `mak-osd`, `mak-switcher` | overlay | `blur`, `ignore_alpha 0.2`, `no_anim` (the shell animates) |
| `mak-overview`      | overlay    | `no_anim`, **no blur** (the shell draws its own blurred wallpaper backdrop so it fades smoothly) |
| `mak-lock`          | session lock | — |

Glass surfaces keep their soft shadows under alpha 0.2 so `ignore_alpha 0.2` blurs only the
glass body. `shaders/glass.frag` adds the liquid-glass edge (lensing band, specular rim,
hairline) on top of the compositor blur; the precompiled `glass.frag.qsb` is committed
(rebuild: `/usr/lib/qt6/bin/qsb --glsl "100 es,120,150" --hlsl 50 --msl 12 -o shaders/glass.frag.qsb shaders/glass.frag`).

## Lock screen safety

The session unlocks only when PAM (service `login`) reports success. If the shell dies
while locked, Hyprland keeps the session locked (ext-session-lock). Recovery: switch to a
TTY (Ctrl+Alt+F3), log in, and either restart the shell and lock/unlock again
(`hypr/shell/run &` then `qs -p <dir> ipc call lock lock`) or end the session with
`hyprctl dispatch 'hl.dsp.exit()'`.

## Testing switches

- `MAK_SHELL_DRYRUN=1` — power/session actions, Wi-Fi/Bluetooth toggles, brightness,
  Keep Awake and the dark-mode gsettings write are logged instead of performed.
- `MAK_LOCK_STUB=1` — the lock screen uses a stub instead of PAM: `test` unlocks,
  anything else fails (to test the UI without real passwords).
- `MAK_THEME_VERSION`, `MAK_THEME_DARK`, `MAK_WALLPAPER` — override what is read from GNOME.

## Files

- `shell.qml` — entry; `modules/` — one file per surface; `components/` — Glass, Symbol
  (vector SF-style glyphs), menus, buttons; `services/` — Theme-independent state
  (apps/icons, Hyprland, system, notifications, popups, wallpaper); `theme/` — tokens.
- `theme/tokens.json` is generated from `mak-design/` by `tools/gen-tokens.py`.
- App icons are resolved by `tools/icon-lookup.py` (GNOME icon theme → inherits → hicolor).

The SDF edge-glow idea in `shaders/glass.frag` is inspired by Quickintosh's LiquidGlass
shader (GPL-3.0).
