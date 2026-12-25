-- mak-hypr: macOS-style Hyprland session (Hyprland 0.57, Lua config).
--
-- Installed to ~/.local/share/mak-hypr/compositor/hyprland.lua and started by
-- `mak-hyprland` with --config, so it never touches ~/.config/hypr.
--
-- Liquid glass comes from the hyprglass plugin (GPL-3.0, github.com/hyprnux/hyprglass),
-- built with patches from Quickintosh (GPL-3.0, quickintosh.github.io); the window
-- rules and layer setup follow Quickintosh's modules/hyprland-lua/hyprland.lua.
--
-- Rule: nothing in here may raise. A Lua error aborts the whole file and Hyprland
-- falls into emergency mode with no bindings, so anything optional is pcall'd.

local HOME    = os.getenv("HOME")
local MAK     = os.getenv("MAK_HYPR_DIR") or (HOME .. "/.local/share/mak-hypr")
local BIN     = MAK .. "/bin"

local function readable(path)
    local f = io.open(path, "r")
    if f then f:close(); return true end
    return false
end

-- Light or dark, as GNOME/mak has it (bin/mak-hypr-session-start reloads on change).
local DARK = true
pcall(function()
    local h = io.popen("gsettings get org.gnome.desktop.interface color-scheme 2>/dev/null")
    if h then
        local v = h:read("*a") or ""; h:close()
        DARK = not v:find("prefer%-light")
    end
end)
-- test override (the nested sandbox): MAK_THEME_DARK=1|0
if os.getenv("MAK_THEME_DARK") == "1" then DARK = true elseif os.getenv("MAK_THEME_DARK") == "0" then DARK = false end

-- shell IPC (falls back quietly when the shell or the target is not there)
local function ipc(target, fn)
    return BIN .. "/mak-hypr-ipc " .. target .. " " .. fn
end

------------------------------------------------------------------------------
-- Environment
------------------------------------------------------------------------------
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("MAK_HYPR_DIR", MAK)
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("QT_QPA_PLATFORMTHEME", "gtk3")
hl.env("QT_WAYLAND_DISABLE_WINDOWDECORATION", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "auto")
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("_JAVA_AWT_WM_NONREPARENTING", "1")
-- Cursor: the launcher exports the GNOME cursor theme/size (gsettings); keep a default.
local cursorTheme = os.getenv("XCURSOR_THEME") or "MacTahoe-cursors"
local cursorSize  = os.getenv("XCURSOR_SIZE") or "24"
hl.env("XCURSOR_THEME", cursorTheme)
hl.env("XCURSOR_SIZE", cursorSize)
hl.env("HYPRCURSOR_THEME", cursorTheme)
hl.env("HYPRCURSOR_SIZE", cursorSize)

------------------------------------------------------------------------------
-- Monitors (MAK_HYPR_MODE only exists for the nested test sandbox)
------------------------------------------------------------------------------
hl.monitor({
    output   = "",
    mode     = os.getenv("MAK_HYPR_MODE") or "highrr",
    position = "auto",
    scale    = os.getenv("MAK_HYPR_SCALE") or "1",
})

------------------------------------------------------------------------------
-- Look & feel
------------------------------------------------------------------------------
hl.config({
    input = {
        kb_layout     = "us",
        follow_mouse  = 1,
        mouse_refocus = false,
        float_switch_override_focus = 0,
        sensitivity   = 0,
        touchpad = {
            natural_scroll       = true,
            tap_to_click         = true,
            clickfinger_behavior = true, -- two-finger click = right click, like macOS
            disable_while_typing = true,
            scroll_factor        = 0.6,
        },
    },
    gestures = {
        workspace_swipe_distance           = 600,
        workspace_swipe_cancel_ratio       = 0.2,
        workspace_swipe_min_speed_to_force = 8,
        workspace_swipe_create_new         = true,
        workspace_swipe_direction_lock     = true,
        workspace_swipe_forever            = false,
    },
    cursor = {
        inactive_timeout = 0,
        no_warps         = true,
        hide_on_key_press = false,
    },
    general = {
        gaps_in          = 6,
        gaps_out         = 12,
        border_size      = 0,     -- macOS has no coloured borders
        layout           = "dwindle",
        resize_on_border = true,
        extend_border_grab_area = 12,
        hover_icon_on_border    = true,
        snap = { enabled = true, window_gap = 8, monitor_gap = 12 },
    },
    dwindle = {
        preserve_split = true,
    },
    decoration = {
        rounding         = 12,
        rounding_power   = 2.0,
        active_opacity   = 1.0,
        inactive_opacity = 1.0,
        fullscreen_opacity = 1.0,
        dim_inactive     = false,
        dim_special      = 0,
        -- macOS: big, soft, low-alpha drop shadow that sits below the window.
        shadow = {
            enabled        = true,
            range          = 60,
            render_power   = 2,
            offset         = "0 16",
            color          = "rgba(00000088)",
            color_inactive = "rgba(00000048)",
            scale          = 1.0,
        },
        -- Hyprland's own blur is only the fallback for surfaces hyprglass does not
        -- cover (popups, IMEs, layers it excludes). Glass replaces it on windows.
        -- 2 passes x size 6 with new_optimizations keeps it cheap; xray off so
        -- floating panels show the real content behind them.
        blur = {
            enabled           = true,
            size              = 4,
            passes            = 2,
            new_optimizations = true,
            xray              = false,
            noise             = 0.012,
            contrast          = 0.95,
            brightness        = 1.0,
            vibrancy          = 0.2,
            vibrancy_darkness = 0.2,
            popups            = true,
            popups_ignorealpha = 0.4,
            special           = false,
        },
    },
    animations = { enabled = true },
    misc = {
        disable_hyprland_logo    = true,
        disable_splash_rendering = true,
        force_default_wallpaper  = 0,
        background_color         = "rgb(1c1c1e)",
        mouse_move_enables_dpms  = true,
        key_press_enables_dpms   = true,
        focus_on_activate        = true,
        animate_manual_resizes   = false,
        animate_mouse_windowdragging = false,
        disable_autoreload       = true,   -- we reload explicitly; no inotify churn
        -- a restarted shell may take over the lock from one that died while locked
        -- (otherwise the screen stays on Hyprland's "lock client died" fallback)
        allow_session_lock_restore = true,
    },
    binds = {
        allow_workspace_cycles = true,
    },
    xwayland = {
        force_zero_scaling = true,
    },
    render = {
        direct_scanout   = 2,      -- fullscreen games/video skip composition
        send_content_type = true,
    },
    ecosystem = {
        no_update_news   = true,
        no_donation_nag  = true,
    },
})

------------------------------------------------------------------------------
-- Animations, timed against macOS (speed is in 100 ms units):
--   window open    260 ms  popin 90% on macSpring: fast start, ~3% overshoot, like
--                          AppKit's window-open spring (response ~0.3 s, damping ~0.85)
--   window close   150 ms  popin 94% on macClose (ease-in): macOS closes faster than it opens
--   window move    300 ms  macOut (easeOutQuint)
--   desktop switch 380 ms  slide on macSpace: Spaces' critically-damped swipe
--   fades          200 ms in (macOut) / 140 ms out (macClose)
--   layers         200 ms in / 140 ms out, fade. The shell's own popovers (Control
--                  Center, Spotlight, menus, notifications ...) are excluded below with
--                  no_anim and animate in QML: spring scale from the anchor, 280 ms
--                  OutBack(1.1) in, 150 ms InCubic out.
------------------------------------------------------------------------------
hl.curve("macOut",    { type = "bezier", points = { {0.22, 1.0},  {0.36, 1.0} } })   -- easeOutQuint
hl.curve("macSpring", { type = "bezier", points = { {0.18, 1.0},  {0.32, 1.035} } }) -- spring, ~3% overshoot
hl.curve("macSpace",  { type = "bezier", points = { {0.32, 0.72}, {0.0, 1.0} } })    -- Spaces / Mission Control
hl.curve("macIn",     { type = "bezier", points = { {0.4, 0.0},   {0.2, 1.0} } })
hl.curve("macClose",  { type = "bezier", points = { {0.32, 0.0},  {0.67, 0.0} } })   -- easeInCubic
hl.curve("linear",    { type = "bezier", points = { {0.0, 0.0},   {1.0, 1.0} } })

hl.animation({ leaf = "global",        enabled = true, speed = 3,   bezier = "macOut" })
hl.animation({ leaf = "windowsIn",     enabled = true, speed = 2.6, bezier = "macSpring", style = "popin 90%" })
hl.animation({ leaf = "windowsOut",    enabled = true, speed = 1.5, bezier = "macClose",  style = "popin 94%" })
hl.animation({ leaf = "windowsMove",   enabled = true, speed = 3.0, bezier = "macOut" })
hl.animation({ leaf = "fadeIn",        enabled = true, speed = 2.0, bezier = "macOut" })
hl.animation({ leaf = "fadeOut",       enabled = true, speed = 1.4, bezier = "macClose" })
hl.animation({ leaf = "fadeSwitch",    enabled = true, speed = 2.0, bezier = "macOut" })
hl.animation({ leaf = "fadeShadow",    enabled = true, speed = 2.0, bezier = "macOut" })
hl.animation({ leaf = "fadeDim",       enabled = true, speed = 2.0, bezier = "macOut" })
hl.animation({ leaf = "fadeDpms",      enabled = true, speed = 4,   bezier = "macOut" })
hl.animation({ leaf = "layersIn",      enabled = true, speed = 2.0, bezier = "macOut",   style = "fade" })
hl.animation({ leaf = "layersOut",     enabled = true, speed = 1.4, bezier = "macClose", style = "fade" })
hl.animation({ leaf = "fadeLayersIn",  enabled = true, speed = 2.0, bezier = "macOut" })
hl.animation({ leaf = "fadeLayersOut", enabled = true, speed = 1.4, bezier = "macClose" })
hl.animation({ leaf = "workspaces",    enabled = true, speed = 3.8, bezier = "macSpace", style = "slide" })
hl.animation({ leaf = "specialWorkspace", enabled = true, speed = 3.0, bezier = "macSpace", style = "slidevert" })
hl.animation({ leaf = "border",        enabled = false })
hl.animation({ leaf = "borderangle",   enabled = false })
hl.animation({ leaf = "zoomFactor",    enabled = true, speed = 3,   bezier = "macOut" })

------------------------------------------------------------------------------
-- Plugins (never fatal)
------------------------------------------------------------------------------
local pluginLog = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/mak-hypr-plugins.log"
local function loadPlugin(name)
    local path = MAK .. "/plugins/" .. name .. ".so"
    if not readable(path) then return false end
    local ok, err = pcall(function() hl.plugin.load(path) end)
    if not ok then
        local f = io.open(pluginLog, "a")
        if f then f:write(os.date("%F %T "), name, ": ", tostring(err), "\n"); f:close() end
    end
    return ok
end

local noGlass = os.getenv("MAK_HYPR_NO_GLASS") == "1"
if not noGlass then loadPlugin("hyprglass") end
loadPlugin("hyprbars")

------------------------------------------------------------------------------
-- Liquid glass (hyprglass)
------------------------------------------------------------------------------
pcall(function()
    local hg = hl.plugin and hl.plugin.hyprglass
    if not hg then error("hyprglass not loaded") end

    hg.config({
        enabled             = true,
        default_theme       = DARK and "dark" or "light",
        default_preset      = "mak",
        manage_window_blur  = true,   -- glass replaces Hyprland blur on windows
        skip_opaque_windows = true,   -- no GPU work under fully opaque windows
        blur_fold           = true,
        xray                = false,  -- real see-through glass, not a wallpaper sheet
        layers  = { enabled = true, mask_threshold = 0.08, live_resample = true, live_resample_fps = 60 },
        windows = { background_cache = true, live_resample = true, live_resample_fps = 60 },
    })

    -- Behind translucent window backgrounds (terminals, sidebars): a light frost so text
    -- in front stays readable, a soft rim, no tint so the app's own colours stay true.
    hg.preset("mak", {
        inherits          = "pomme",
        blur_strength     = 0.9,
        refraction_strength = 0.5,
        bevel_strength    = 0.0,
        specular_strength = 0.18,
        edge_thickness_px = 10,
        dark  = { brightness = 0.95, contrast = 1.0, saturation = 1.2, tint_color = 0x00000000 },
        light = { brightness = 1.04, contrast = 1.0, saturation = 1.15, tint_color = 0x00000000 },
    })
    -- Control Center modules and the OSD: clear glass like the Dock, a little more frost.
    hg.preset("mak-ui", {
        inherits            = "pomme",
        blur_strength       = 0.42,
        blur_iterations     = 2,
        refraction_strength = 0.9,
        edge_thickness_px   = 11,
        edge_height         = 18,
        fresnel_reflection  = 0.0,
        chromatic_aberration = 0.15,
        specular_strength   = 1.0,
        bevel_strength      = 0.0,
        fresnel_strength    = 0.4,
        dark  = { brightness = 0.98, contrast = 0.95, saturation = 1.3, vibrancy = 0.1, tint_color = 0x1a1a1e1c },
        light = { brightness = 1.05, contrast = 0.95, saturation = 1.25, vibrancy = 0.1, tint_color = 0xffffff30 },
    })
    -- The Dock: Tahoe's clear liquid glass. A 3 px blur so what is behind stays legible, a
    -- 14 px lens rim (edge_height 24) that visibly bends it toward the edge, specular light
    -- and a saturation lift. Measured against Apple's Tahoe press images.
    hg.preset("mak-dock", {
        inherits            = "pomme",
        blur_strength       = 0.25,
        blur_iterations     = 2,
        refraction_strength = 0.9,
        edge_thickness_px   = 14,
        edge_height         = 24,
        fresnel_reflection  = 0.0,
        chromatic_aberration = 0.15,
        specular_strength   = 1.0,
        bevel_strength      = 0.0,
        fresnel_strength    = 0.4,
        dark  = { brightness = 1.0, contrast = 0.95, saturation = 1.3, vibrancy = 0.1, tint_color = 0x2a2a3020 },
        light = { brightness = 1.05, contrast = 0.95, saturation = 1.25, vibrancy = 0.1, tint_color = 0xffffff26 },
    })
    -- Menus, Spotlight, notifications, the switcher: the same glass, frosted more so text
    -- on it stays legible over any wallpaper (macOS' "regular" glass).
    hg.preset("mak-menu", {
        inherits            = "pomme",
        blur_strength       = 0.6,
        blur_iterations     = 2,
        refraction_strength = 0.75,
        edge_thickness_px   = 12,
        edge_height         = 18,
        fresnel_reflection  = 0.0,
        chromatic_aberration = 0.12,
        specular_strength   = 1.0,
        bevel_strength      = 0.0,
        fresnel_strength    = 0.35,
        dark  = { brightness = 0.86, contrast = 0.92, saturation = 1.3, vibrancy = 0.1, tint_color = 0x1c1c1e6a },
        light = { brightness = 1.06, contrast = 0.92, saturation = 1.25, vibrancy = 0.1, tint_color = 0xf6f6f87a },
    })
    -- The menu bar is see-through on macOS 26: barely any glass.
    hg.preset("mak-bar", {
        inherits          = "subtle",
        blur_strength     = 0.35,
        refraction_strength = 0.2,
        bevel_strength    = 0.0,
        specular_strength = 0.0,
        dark  = { brightness = 1.0, contrast = 1.0, tint_color = 0x00000000 },
        light = { brightness = 1.0, contrast = 1.0, tint_color = 0x00000000 },
    })

    -- Shell layers (namespaces owned by hypr/shell). Listing them whitelists them.
    hg.layer("mak-bar",           { preset = "mak-bar", mask_mode = "alpha",   mask_threshold = 0.05 })
    -- The dock: glass only in its blur region (the plate), drawn by the patched plugin as an
    -- analytic rounded box for the "quickshell:dock" namespace.
    hg.layer("quickshell:dock",   { preset = "mak-dock", mask_mode = "region", live_resample = true })
    -- Control Center: each module is traced as its own glass shape. The shell fills them
    -- at ~7-10% alpha (and draws no shadow), so the cutoff sits just under that.
    hg.layer("mak-cc",            { preset = "mak-ui",  mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-spotlight",     { preset = "mak-menu", mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-notifications", { preset = "mak-menu", mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-osd",           { preset = "mak-ui", mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-switcher",      { preset = "mak-menu", mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-menu",          { preset = "mak-menu", mask_mode = "contour", mask_threshold = 0.03 })
    hg.layer("mak-overview",      { exclude = true })   -- draws its own blurred backdrop
    hg.layer("mak-lock",          { exclude = true })
    hg.layer("hyprpicker",        { exclude = true })
    hg.layer("selection",         { exclude = true })   -- slurp
end)

-- Without the plugin, give the shell layers Hyprland's (cheaper) blur instead.
for _, ns in ipairs({ "mak-bar", "quickshell:dock", "mak-cc", "mak-spotlight", "mak-notifications", "mak-osd", "mak-switcher", "mak-menu" }) do
    hl.layer_rule({
        name = "blur-" .. ns,
        match = { namespace = "^" .. ns .. "$" },
        blur = true,
        ignore_alpha = 0.2,
        blur_popups = true,
    })
end
-- The shell animates its own panels in QML; a second compositor fade looks doubled.
hl.layer_rule({
    name = "mak-shell-owned-animation",
    match = { namespace = "^mak-(cc|spotlight|notifications|osd|switcher|lock|menu|overview)$" },
    no_anim = true,
})
hl.layer_rule({ name = "no-anim-slurp", match = { namespace = "^(selection|hyprpicker)$" }, no_anim = true })

------------------------------------------------------------------------------
-- Title bars with traffic lights (hyprbars). The patched plugin only decorates
-- windows that do not draw their own title bar (no GTK/libadwaita CSD apps).
------------------------------------------------------------------------------
pcall(function()
    local hb = hl.plugin and hl.plugin.hyprbars
    if not hb then error("hyprbars not loaded") end
    hl.config({
        plugin = {
            hyprbars = {
                enabled               = true,
                bar_height            = 28,
                bar_color             = DARK and "rgba(1e1e20c4)" or "rgba(ececefd0)",
                ["col.text"]          = DARK and "rgba(ffffffd0)" or "rgba(000000c8)",
                bar_text_font         = "SF Pro Text",
                bar_text_size         = 10,
                bar_text_weight       = "semibold",
                bar_text_align        = "center",
                bar_title_enabled     = true,
                bar_buttons_alignment = "left",
                bar_padding           = 9,
                bar_button_padding    = 8,
                bar_part_of_window    = true,
                bar_precedence_over_border = true,
                bar_blur              = true,
                icon_on_hover         = true,
                inactive_button_color = DARK and "rgba(5f5f62ff)" or "rgba(cfcfd2ff)",
                on_double_click       = "hyprctl dispatch 'hl.dsp.window.fullscreen({ mode = \"maximized\", action = \"toggle\" })'",
            },
        },
    })
    -- Left to right: close, minimise, zoom (first added sits leftmost).
    hb.add_button({ bg_color = "rgb(ff5f57)", fg_color = "rgba(4d0000c0)", size = 12, icon = "×",
        action = "hyprctl dispatch 'hl.dsp.window.close()'" })
    hb.add_button({ bg_color = "rgb(febc2e)", fg_color = "rgba(5a3a00c0)", size = 12, icon = "−",
        action = "hyprctl dispatch 'hl.dsp.window.move({ workspace = \"special:minimized\", follow = false })'" })
    hb.add_button({ bg_color = "rgb(28c840)", fg_color = "rgba(00400ac0)", size = 12, icon = "+",
        action = "hyprctl dispatch 'hl.dsp.window.fullscreen({ mode = \"maximized\", action = \"toggle\" })'" })
end)
-- No bars on fullscreen windows, dialogs of the shell, or pickers.
hl.window_rule({ name = "bars-off-fullscreen", match = { fullscreen = true }, ["hyprbars:no_bar"] = true })

------------------------------------------------------------------------------
-- Window rules
------------------------------------------------------------------------------
-- Windows are opaque, like on macOS: whole-window opacity also fades the text, which no
-- Mac app does. Glass shows only where an app itself draws a translucent background
-- (kitty/foot/ghostty background_opacity, translucent sidebars of apps that support it);
-- skip_opaque_windows keeps fully opaque windows free of glass work.
hl.window_rule({ name = "glass-default", match = { class = ".*" }, opacity = "1.0 1.0" })

-- Fully opaque, no glass: video, games, image viewers, PiP, screen sharing, fullscreen.
local opaque = {
    "^(mpv|vlc|VLC|io.github.celluloid_player.Celluloid|org.gnome.Totem|org.gnome.Showtime|com.github.rafostar.Clapper|smplayer|haruna)$",
    "^(org.gnome.Loupe|eog|org.gnome.eog|imv|feh|nomacs|qimgv|swayimg|gthumb|org.gnome.gThumb|com.github.weclaw1.ImageRoll)$",
    "^(steam_app_.*|gamescope|steam_proton|Minecraft.*|com.mojang.*|osu!|org.prismlauncher.PrismLauncher|lutris|net.lutris.Lutris|heroic)$",
    "^(gimp|Gimp.*|org.inkscape.Inkscape|krita|org.kde.krita|blender|Blender|darktable|obs|com.obsproject.Studio|org.kde.kdenlive|resolve)$",
    "^(xdg-desktop-portal-hyprland|hyprland-share-picker)$",
}
for i, cls in ipairs(opaque) do
    hl.window_rule({ name = "opaque-" .. i, match = { class = cls }, opacity = "1.0 override 1.0 override", tag = "+hyprglass_disabled" })
end
hl.window_rule({ name = "opaque-pip", match = { title = "^(Picture[- ]in[- ][Pp]icture|Picture in picture)$" },
    opacity = "1.0 override 1.0 override", tag = "+hyprglass_disabled", float = true, pin = true,
    size = "480 270", move = "monitor_w-500 monitor_h-300", keep_aspect_ratio = true, ["hyprbars:no_bar"] = true })
hl.window_rule({ name = "opaque-fullscreen", match = { fullscreen = true }, opacity = "1.0 override 1.0 override", tag = "+hyprglass_disabled" })
hl.window_rule({ name = "opaque-video-content", match = { content = 2 }, opacity = "1.0 override 1.0 override", tag = "+hyprglass_disabled" })
hl.window_rule({ name = "opaque-game-content",  match = { content = 3 }, opacity = "1.0 override 1.0 override", tag = "+hyprglass_disabled" })
hl.window_rule({ name = "opaque-steam-games", match = { class = "^steam$", title = "negative:^(Steam|Friends List|Steam Settings)$" }, opacity = "1.0 1.0" })

-- Float the usual small utility windows, macOS style.
local floaters = {
    "^(pavucontrol|org.pulseaudio.pavucontrol|blueman-manager|nm-connection-editor|org.gnome.Calculator|org.gnome.Characters)$",
    "^(xdg-desktop-portal-gtk|xdg-desktop-portal-gnome|org.freedesktop.impl.portal.desktop.kde|polkit-gnome-authentication-agent-1|hyprpolkitagent)$",
    "^(org.gnome.Settings|gnome-control-center|mak-app|io.github.mak|com.github.mak.*)$",
    "^(nwg-look|qt5ct|qt6ct|kvantummanager|org.gnome.Extensions|file-roller|org.gnome.FileRoller)$",
}
for i, cls in ipairs(floaters) do
    hl.window_rule({ name = "float-" .. i, match = { class = cls }, float = true, center = true })
end
hl.window_rule({ name = "float-dialogs", match = { title = "^(Open File|Open Folder|Save As|Save File|Select.*|Choose.*|File Upload|Preferences|Properties)$" }, float = true, center = true })
hl.window_rule({ name = "float-modal", match = { modal = true }, float = true, center = true })

-- Xwayland drag helpers must never take focus.
hl.window_rule({ name = "fix-xwayland-drags",
    match = { class = "^$", title = "^$", xwayland = true, float = true, fullscreen = false, pin = false },
    no_focus = true, ["hyprbars:no_bar"] = true })

-- Floating-by-default ("macOS mode") toggle: Super+Alt+F flips this rule on/off.
local macFloat = hl.window_rule({ name = "mak-float-everything", match = { class = ".*" }, float = true, center = true, size = "monitor_w*0.62 monitor_h*0.7" })
pcall(function() macFloat:set_enabled(os.getenv("MAK_HYPR_FLOATING") == "1") end)

------------------------------------------------------------------------------
-- Gestures: 3-finger horizontal swipe = switch desktop (macOS Spaces)
------------------------------------------------------------------------------
hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })
hl.gesture({ fingers = 3, direction = "up",   action = function() hl.exec_cmd(ipc("overview", "toggle")) end })
hl.gesture({ fingers = 4, direction = "horizontal", action = "workspace" })

------------------------------------------------------------------------------
-- Key bindings (mirror the GNOME mak rice)
------------------------------------------------------------------------------
local M = "SUPER"
local function bind(keys, dsp, opts) pcall(hl.bind, keys, dsp, opts) end

local function maximizeToggle()
    hl.dispatch(hl.dsp.window.fullscreen({ mode = "maximized", action = "toggle" }))
end

-- Super+Down: un-maximise; if not maximised, float it at a comfortable size.
local function restoreDown()
    local w = hl.get_active_window()
    if not w then return end
    if w.fullscreen and w.fullscreen ~= 0 then
        hl.dispatch(hl.dsp.window.fullscreen({ mode = "maximized", action = "unset" }))
        return
    end
    if not w.floating then
        hl.dispatch(hl.dsp.window.float({ action = "enable" }))
        local m = hl.get_active_monitor()
        if m then
            hl.dispatch(hl.dsp.window.resize({ x = math.floor(m.width * 0.6), y = math.floor(m.height * 0.68), exact = true }))
        end
        hl.dispatch(hl.dsp.window.center())
    else
        hl.dispatch(hl.dsp.window.float({ action = "disable" }))
    end
end

local function toggleFloatingMode()
    local on = not macFloat:is_enabled()
    macFloat:set_enabled(on)
    hl.notification.create({ text = on and "Floating windows (macOS mode)" or "Tiling windows", timeout = 1500, icon = 1 })
end

-- Apps / shell
bind(M .. " + Return",  hl.dsp.exec_cmd("kitty -o linux_display_server=wayland -o background_opacity=0.8"),  { description = "Terminal" })
bind(M .. " + E",       hl.dsp.exec_cmd("nautilus --new-window"),                  { description = "Finder (Files)" })
bind(M .. " + SPACE",   hl.dsp.exec_cmd(ipc("spotlight", "toggle")),              { description = "Spotlight" })
bind(M .. " + A",       hl.dsp.exec_cmd(ipc("cc", "toggle")),                     { description = "Control Center" })
bind(M .. " + N",       hl.dsp.exec_cmd(ipc("notifications", "dnd")),             { description = "Do Not Disturb" })
bind(M .. " + L",       hl.dsp.exec_cmd(BIN .. "/mak-hypr-lock"),                  { description = "Lock screen" })
bind("CTRL + " .. M .. " + Q", hl.dsp.exec_cmd(BIN .. "/mak-hypr-lock"),           { description = "Lock screen (macOS)" })
bind(M .. " + TAB",         hl.dsp.exec_cmd(ipc("switcher", "next")),             { description = "App switcher" })
bind(M .. " + SHIFT + TAB", hl.dsp.exec_cmd(ipc("switcher", "prev")),             { description = "App switcher (back)" })
bind("ALT + TAB",           hl.dsp.exec_cmd(ipc("switcher", "next")),             { description = "App switcher" })
bind("ALT + SHIFT + TAB",   hl.dsp.exec_cmd(ipc("switcher", "prev")),             { description = "App switcher (back)" })
-- Safety net: commit the switcher when the modifier is released (no-op when closed).
bind("SUPER + SUPER_L",     hl.dsp.exec_cmd(ipc("switcher", "commit")),           { release = true })
bind("ALT + ALT_L",         hl.dsp.exec_cmd(ipc("switcher", "commit")),           { release = true })

-- Windows
bind(M .. " + Q",       hl.dsp.window.close(),                                    { description = "Close window" })
bind(M .. " + W",       hl.dsp.window.close(),                                    { description = "Close window" })
bind(M .. " + up",      maximizeToggle,                                           { description = "Maximise" })
bind(M .. " + down",    restoreDown,                                              { description = "Restore / float" })
bind(M .. " + F",       hl.dsp.window.fullscreen({ mode = "fullscreen", action = "toggle" }), { description = "Fullscreen" })
bind("CTRL + " .. M .. " + F", hl.dsp.window.fullscreen({ mode = "fullscreen", action = "toggle" }), { description = "Fullscreen (macOS)" })
bind(M .. " + V",       hl.dsp.window.float({ action = "toggle" }),               { description = "Float / tile window" })
bind(M .. " + ALT + F", toggleFloatingMode,                                       { description = "Floating mode on/off" })
bind(M .. " + M",       hl.dsp.window.move({ workspace = "special:minimized", follow = false }), { description = "Minimise" })
bind(M .. " + SHIFT + M", hl.dsp.workspace.toggle_special("minimized"),           { description = "Show minimised" })
bind(M .. " + J",       hl.dsp.layout("togglesplit"),                             { description = "Toggle split" })
bind(M .. " + left",    hl.dsp.focus({ direction = "left" }),                     { description = "Focus left" })
bind(M .. " + right",   hl.dsp.focus({ direction = "right" }),                    { description = "Focus right" })
bind(M .. " + SHIFT + left",  hl.dsp.window.move({ direction = "l" }),            { description = "Move window left" })
bind(M .. " + SHIFT + right", hl.dsp.window.move({ direction = "r" }),            { description = "Move window right" })
bind(M .. " + SHIFT + up",    hl.dsp.window.move({ direction = "u" }),            { description = "Move window up" })
bind(M .. " + SHIFT + down",  hl.dsp.window.move({ direction = "d" }),            { description = "Move window down" })
bind(M .. " + mouse:272", hl.dsp.window.drag(),   { mouse = true, description = "Move window" })
bind(M .. " + mouse:273", hl.dsp.window.resize(), { mouse = true, description = "Resize window" })

-- Desktops (Spaces)
for i = 1, 9 do
    bind(M .. " + " .. i,            hl.dsp.focus({ workspace = i }),        { description = "Desktop " .. i })
    bind(M .. " + SHIFT + " .. i,    hl.dsp.window.move({ workspace = i }),  { description = "Move to desktop " .. i })
end
bind("CTRL + left",            hl.dsp.focus({ workspace = "m-1" }), { description = "Previous desktop" })
bind("CTRL + right",           hl.dsp.focus({ workspace = "m+1" }), { description = "Next desktop" })
bind(M .. " + CTRL + left",    hl.dsp.focus({ workspace = "r-1" }), { description = "Previous desktop" })
bind(M .. " + CTRL + right",   hl.dsp.focus({ workspace = "r+1" }), { description = "Next desktop" })
bind(M .. " + mouse_down",     hl.dsp.focus({ workspace = "e+1" }), { description = "Next desktop" })
bind(M .. " + mouse_up",       hl.dsp.focus({ workspace = "e-1" }), { description = "Previous desktop" })

-- Screenshots (macOS: Cmd+Shift+3/4/5)
bind(M .. " + SHIFT + 3", hl.dsp.exec_cmd(BIN .. "/mak-hypr-screenshot screen"), { description = "Screenshot: screen" })
bind(M .. " + SHIFT + 4", hl.dsp.exec_cmd(BIN .. "/mak-hypr-screenshot area"),   { description = "Screenshot: area" })
bind(M .. " + SHIFT + 5", hl.dsp.exec_cmd(BIN .. "/mak-hypr-screenshot window"), { description = "Screenshot: window" })
bind("Print",             hl.dsp.exec_cmd(BIN .. "/mak-hypr-screenshot screen"), { description = "Screenshot: screen" })
bind("SHIFT + Print",     hl.dsp.exec_cmd(BIN .. "/mak-hypr-screenshot area"),   { description = "Screenshot: area" })

-- Media keys → change the value, then show the shell's OSD
bind("XF86AudioRaiseVolume",  hl.dsp.exec_cmd(BIN .. "/mak-hypr-media volume-up"),   { locked = true, repeating = true })
bind("XF86AudioLowerVolume",  hl.dsp.exec_cmd(BIN .. "/mak-hypr-media volume-down"), { locked = true, repeating = true })
bind("XF86AudioMute",         hl.dsp.exec_cmd(BIN .. "/mak-hypr-media mute"),        { locked = true })
bind("XF86AudioMicMute",      hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle"), { locked = true })
bind("XF86MonBrightnessUp",   hl.dsp.exec_cmd(BIN .. "/mak-hypr-media brightness-up"),   { locked = true, repeating = true })
bind("XF86MonBrightnessDown", hl.dsp.exec_cmd(BIN .. "/mak-hypr-media brightness-down"), { locked = true, repeating = true })
bind("XF86AudioPlay",  hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
bind("XF86AudioPause", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
bind("XF86AudioNext",  hl.dsp.exec_cmd("playerctl next"),       { locked = true })
bind("XF86AudioPrev",  hl.dsp.exec_cmd("playerctl previous"),   { locked = true })

-- Session
bind(M .. " + SHIFT + R", hl.dsp.reload_config(), { description = "Reload compositor config" })
bind(M .. " + SHIFT + ESCAPE", hl.dsp.exec_cmd(BIN .. "/mak-hypr-shell restart"), { description = "Restart shell" })
bind(M .. " + CTRL + SHIFT + ESCAPE", hl.dsp.exit(), { description = "Log out" })

------------------------------------------------------------------------------
-- Session start (once per Hyprland start, not on reload)
------------------------------------------------------------------------------
hl.on("hyprland.start", function()
    hl.exec_cmd(BIN .. "/mak-hypr-session-start")
    hl.exec_cmd(BIN .. "/mak-hypr-shell login")   -- fresh session: drop any stale lock marker
end)

-- Optional personal overrides that survive reinstalls.
local userOverrides = HOME .. "/.config/mak/hyprland.lua"
if readable(userOverrides) then
    local ok, err = pcall(dofile, userOverrides)
    if not ok then
        local f = io.open(pluginLog, "a")
        if f then f:write(os.date("%F %T "), "user overrides: ", tostring(err), "\n"); f:close() end
    end
end
