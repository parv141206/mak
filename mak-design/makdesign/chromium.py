"""Chromium / Chrome / Brave / Electron (VS Code) title bars.

With `--enable-features=WaylandWindowDecorations` (Chrome, Brave, VS Code via
~/.config/*-flags.conf) or VS Code's `"window.titleBarStyle": "native"`, these apps draw
their frame with the GTK 3 theme, inside `window.background.chromium`. Their title buttons
then tile and repeat unless they get dedicated rules; this module emits those, from the
same tokens as everything else. The frame colour can be overridden with mak's
`chromium-topbar-accent` key (palettes carried over from the old theme manager).
"""
from . import color as C

# name -> frame colour per appearance (from mak-app/theme_manager.py)
PALETTES = {'slate': {'dark': '#2b303c', 'light': '#e2e8f0'},
 'blue': {'dark': '#1a365d', 'light': '#dbeafe'},
 'navy': {'dark': '#0f172a', 'light': '#cbd5e1'},
 'teal': {'dark': '#0d403c', 'light': '#ccfbf1'},
 'mint': {'dark': '#164e3f', 'light': '#dcfce7'},
 'purple': {'dark': '#3b1e54', 'light': '#f3e8ff'},
 'rose': {'dark': '#4c1d32', 'light': '#ffe4e6'},
 'peach': {'dark': '#4a2417', 'light': '#ffedd5'},
 'amber': {'dark': '#452d0a', 'light': '#fef3c7'},
 'midnight': {'dark': '#08080a', 'light': '#1e1e24'}}


def _g(m, key, flat):
    if not m.tl_grad:
        return f"background-color: {flat}; background-image: none;"
    a, b = m.tl_grad[key]
    return f"background-color: {flat}; background-image: linear-gradient(to bottom, {a}, {b});"


def _dot(m, color, d):
    """Chrome makes caption buttons 16px and paints the background over the whole button, so
    draw the light as a d-px dot centred inside it. Fade into a transparent copy of the same
    colour (not black-transparent) so the anti-aliased rim has no dark fringe."""
    r = d / 2
    p = C.parse(color) if isinstance(color, str) else None
    clear = f"rgba({p[0]:.0f},{p[1]:.0f},{p[2]:.0f},0)" if p else "transparent"
    return (f"background-color: transparent; background-image: radial-gradient(circle {r:g}px at center, "
            f"{color} {r - 0.6:g}px, {clear} {r + 0.6:g}px); background-size: 100% 100%; background-clip: border-box;")


def css(m, accent="default"):
    dark = m.mode == "dark"
    if accent == "accent":
        # Follow the system accent: near-black with a subtle hint of it in dark mode, a
        # faint wash in light mode; the unfocused window keeps an even quieter tint.
        over = "#000000" if dark else "#ffffff"
        base, base_bd = C.flatten(m.window_bg, over), C.flatten(m.window_bg_inactive, over)
        if dark:
            base, base_bd = C.hex6(C.mix(base, "#000000", 0.25)), C.hex6(C.mix(base_bd, "#000000", 0.2))
        t, t_bd = (0.15, 0.08) if dark else (0.10, 0.05)
        frame = C.hex6(C.mix(base, m.accent, t))
        frame_bd = C.hex6(C.mix(base_bd, m.accent, t_bd))
    elif isinstance(accent, str) and accent.startswith("#") and C.parse(accent):
        # A colour picked in the settings app; unfocused windows fade it towards the window.
        frame = C.hex6(accent)
        frame_bd = C.hex6(C.mix(frame, C.flatten(m.window_bg_inactive, "#000000" if dark else "#ffffff"), 0.45))
    else:
        frame = PALETTES.get(accent, {}).get("dark" if dark else "light") or C.css(m.window_bg)
        frame_bd = frame if accent in PALETTES else C.css(m.window_bg_inactive)
    win = ["window.background.chromium", "window.background.brave"]
    hb = [w + " headerbar.header-bar.titlebar" for w in win]
    hb_any = [f"{w}{h}" for w in win for h in ("", " headerbar", " headerbar.titlebar", " headerbar.header-bar.titlebar")]
    btn = [h + " button.titlebutton" for h in hb]

    def sel(suffix="", state=""):
        return ",\n".join(f"{b}{state}{suffix}" for b in btn)

    d, gap = m.tl_d, m.tl_gap
    # Chrome makes every caption button 16px wide and adds ~6px between them; pull the
    # buttons together with (negative) margins so dot pitch = d + gap, and pad the bar so the
    # first dot sits tl_left_plain from the edge — exactly like kitty / GTK titlebars.
    CB, CGAP = 16, 6
    cb_m = (gap - CGAP - (CB - d)) / 2
    hb_h = m.titlebar_h_plain if m.version == "mojave" else max(m.titlebar_h_plain, 32)
    cb_mr = 8  # breathing room after the zoom light (PWA app icon / title)
    cb_ml = 2 * cb_m - cb_mr
    hb_pad = max(max(m.tl_left_plain, 18) - 1 - cb_ml - (CB - d) / 2, 0)
    # Chrome reads the selection colour by drawing GTK's `selection` background onto a clear
    # surface: a translucent tint comes out nearly invisible. Give it a solid accent wash.
    page = C.flatten(m.content_bg, "#000000" if dark else "#ffffff")
    sel_bg = C.hex6(C.mix(page, m.accent, 0.45 if dark else 0.32))
    sel_fg = C.css(m.label)
    return f"""
/* ── Chromium selection (text fields, omnibox, page text) ─────────────── */
selection.chromium, selection.chromium:focus, .chromium selection, .chromium selection:focus,
textview.view.chromium text.chromium selection.chromium, label.chromium selection.chromium {{
  background-color: {sel_bg}; color: {sel_fg};
}}
/* ── Chromium / Brave / Electron (VS Code) GTK frame ─────────────────────── */
{",\n".join(hb_any)} {{ background-color: {frame}; background-image: none; box-shadow: none; border: none; }}
{",\n".join(w + ":backdrop headerbar.header-bar.titlebar" for w in win)},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop" for w in win)} {{ background-color: {frame_bd}; }}
{",\n".join(hb)} {{ min-height: {hb_h:g}px; padding: 0 {hb_pad:g}px; }}
{",\n".join(h + " .title" for h in hb)} {{ font-weight: {m.title_weight_bar}; color: {C.css(m.label)}; }}
{sel()} {{
  min-width: {d:g}px; min-height: {hb_h - 2:g}px; padding: 0; margin: 0 {cb_mr:g}px 0 {cb_ml:g}px;  /* pull left only: the last button keeps its right edge, so PWA icons don't overlap */
  border-radius: 999px; border: none; box-shadow: none; outline: none;
  background-repeat: no-repeat; background-position: center;
  color: transparent; font-size: 0; -gtk-icon-source: none; -gtk-icon-shadow: none;
}}
{sel(" image")},
{sel(" image", ":backdrop")},
{sel(" image", ":hover")},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop button.titlebutton image" for w in win)},
{",\n".join(w + ":backdrop headerbar.header-bar.titlebar button.titlebutton image" for w in win)} {{
  opacity: 0; min-width: 0; min-height: 0; margin: 0; padding: 0; -gtk-icon-size: {d:g}px;
  background: none; background-color: transparent; background-image: none; box-shadow: none; color: transparent; -gtk-icon-source: none;
}}
{sel(state=".close")} {{ {_dot(m, m.tl_close, d)} }}
{sel(state=".minimize")} {{ {_dot(m, m.tl_min, d)} }}
{sel(state=".maximize")} {{ {_dot(m, m.tl_zoom, d)} }}
{sel(state=".close:active")} {{ {_dot(m, C.hex6(C.mix(m.tl_close, "#000000", 0.2)), d)} }}
{sel(state=".minimize:active")} {{ {_dot(m, C.hex6(C.mix(m.tl_min, "#000000", 0.2)), d)} }}
{sel(state=".maximize:active")} {{ {_dot(m, C.hex6(C.mix(m.tl_zoom, "#000000", 0.2)), d)} }}
{sel(state=":backdrop:not(:hover)")},
{",\n".join(w + ":backdrop headerbar.header-bar.titlebar button.titlebutton:not(:hover)" for w in win)},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop button.titlebutton:not(:hover)" for w in win)},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop button.titlebutton.close:not(:hover)" for w in win)},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop button.titlebutton.minimize:not(:hover)" for w in win)},
{",\n".join(w + " headerbar.header-bar.titlebar:backdrop button.titlebutton.maximize:not(:hover)" for w in win)} {{
  {_dot(m, C.css(m.tl_inactive), d)} box-shadow: none;
}}
"""
