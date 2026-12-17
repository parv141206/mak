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


def css(m, accent="default"):
    dark = m.mode == "dark"
    frame = PALETTES.get(accent, {}).get("dark" if dark else "light") or C.css(m.window_bg)
    frame_bd = frame if accent in PALETTES else C.css(m.window_bg_inactive)
    win = ["window.background.chromium", "window.background.brave"]
    hb = [w + " headerbar.header-bar.titlebar" for w in win]
    hb_any = [f"{w}{h}" for w in win for h in ("", " headerbar", " headerbar.titlebar", " headerbar.header-bar.titlebar")]
    btn = [h + " button.titlebutton" for h in hb]

    def sel(suffix="", state=""):
        return ",\n".join(f"{b}{state}{suffix}" for b in btn)

    d, gap = m.tl_d, m.tl_gap
    return f"""
/* ── Chromium / Brave / Electron (VS Code) GTK frame ─────────────────────── */
{",\n".join(hb_any)} {{ background-color: {frame}; background-image: none; box-shadow: none; border: none; }}
{",\n".join(w + ":backdrop headerbar.header-bar.titlebar" for w in win)} {{ background-color: {frame_bd}; }}
{",\n".join(hb)} {{ min-height: {m.titlebar_h_plain:g}px; padding: 0 {max(m.tl_left_plain - gap / 2, 0):g}px; }}
{",\n".join(h + " .title" for h in hb)} {{ font-weight: {m.title_weight_bar}; color: {C.css(m.label)}; }}
{sel()} {{
  min-width: {d:g}px; min-height: {d:g}px; padding: 0; margin: 0 {max(gap - 6, 0) / 2:g}px;  /* Chrome adds ~6px between caption buttons */
  border-radius: 999px; border: none; box-shadow: inset 0 0 0 0.5px {C.css(m.tl_border)};
  background-repeat: no-repeat; background-position: center; background-size: {d:g}px {d:g}px;
  color: transparent; font-size: 0; -gtk-icon-source: none; -gtk-icon-shadow: none;
}}
{sel(" image")} {{ opacity: 0; min-width: 0; min-height: 0; margin: 0; padding: 0; }}
{sel(state=".close")} {{ {_g(m, "close", m.tl_close)} }}
{sel(state=".minimize")} {{ {_g(m, "min", m.tl_min)} }}
{sel(state=".maximize")} {{ {_g(m, "zoom", m.tl_zoom)} }}
{sel(state=":active")} {{ box-shadow: inset 0 0 0 20px rgba(0,0,0,0.18); }}
{sel(state=":backdrop:not(:hover)")},
{",\n".join(w + ":backdrop headerbar.header-bar.titlebar button.titlebutton:not(:hover)" for w in win)} {{
  background-color: {C.css(m.tl_inactive)}; background-image: none; box-shadow: none;
}}
"""
