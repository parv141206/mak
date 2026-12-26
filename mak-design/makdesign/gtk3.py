"""GTK 3 theme directory (~/.themes/Mak-<Version>/gtk-3.0/{gtk.css,gtk-dark.css}).

GTK 3 has no custom properties or media queries, so each appearance is its own file with
literal values. adw-gtk3 is the base: it already mirrors libadwaita's structure, so GTK 3
and GTK 4 apps start from the same shapes and these overrides bring both to the same macOS
look. Chromium/Electron draw their titlebar buttons and frame colours from this theme too.
"""
import os

from . import chromium
from . import color as C
from .tokens import resolve

px = lambda v: ("%g" % round(float(v), 2)) + "px"  # noqa: E731
ADW_GTK3 = "/usr/share/themes/{}/gtk-3.0/gtk.css"


def _g(m, key):
    if not m.tl_grad:
        return ""
    a, b = m.tl_grad[key]
    return f"background-image: linear-gradient(to bottom, {a}, {b});"


# Every selector adw-gtk3 uses for title buttons (headerbars, default decorations and
# .titlebar boxes such as Thunar's), so ours win on specificity everywhere.
_TB = ["headerbar button.titlebutton", ".titlebar button.titlebutton",
       "headerbar.default-decoration button.titlebutton",
       ".default-decoration.titlebar:not(headerbar) button.titlebutton",
       ".ssd .titlebar.default-decoration button.titlebutton"]


def _sel(suffix="", state="", parent_state=""):
    out = []
    for x in _TB:
        head, _, btn = x.rpartition(" ")
        if parent_state:
            head = head.replace("headerbar", "headerbar" + parent_state, 1) if head.startswith("headerbar") \
                else head.replace(".titlebar", ".titlebar" + parent_state, 1)
        out.append(f"{head} {btn}{state}{suffix}")
    return ", ".join(out)


def _tl_margin(m):
    """GtkHeaderBar (GTK 3) already spaces its title buttons 6px apart; GTK 3 margins are
    whole pixels, so split the remainder unevenly (left floor, right ceil) to land on the gap."""
    extra = max(m.tl_gap - 6, 0)
    left = int(extra // 2)
    right = int(round(extra - left))
    return f"margin: 0 {right}px 0 {left}px;"


def _tb(m):
    c = C.css
    px = lambda v: f"{float(v):g}px"
    return f"""
{_sel()} {{
  min-width: {px(m.tl_d)}; min-height: {px(m.tl_d)}; padding: 0; {_tl_margin(m)}
  border-radius: 999px; border: none; color: transparent; -gtk-icon-shadow: none;
  box-shadow: inset 0 0 0 0.5px {c(m.tl_border)}; background-image: none;
}}
{_sel(" image")} {{ -gtk-icon-transform: scale(0.55); margin: {px((m.tl_d - 16) / 2)}; color: transparent; }}
{_sel(state=".close")} {{ background-color: {m.tl_close}; {_g(m, "close")} }}
{_sel(state=".minimize")} {{ background-color: {m.tl_min}; {_g(m, "min")} }}
{_sel(state=".maximize")} {{ background-color: {m.tl_zoom}; {_g(m, "zoom")} }}
{_sel(state=":hover", suffix=" image")} {{ color: rgba(0,0,0,0.55); }}
{_sel(state=":backdrop:not(:hover)")} {{ background-color: {c(m.tl_inactive)}; background-image: none; box-shadow: none; }}
"""


def _css(m):
    c = C.css
    tl_pad = max((m.tl_d - 8) / 2, 0)
    h, r = m.btn_h["regular"], m.btn_radius["regular"]
    fh, fr = m.field_h["regular"], m.field_radius["regular"]
    tbh = m.tb_btn_h
    knob_m = (m.switch_h - m.knob) / 2
    sidebar = c(m.sidebar_bg)
    menu = c(m.menu_solid)
    base = ADW_GTK3.format("adw-gtk3-dark" if m.dark else "adw-gtk3")
    if not os.path.exists(base):
        # adw-gtk3 not installed: GTK 3's built-in Adwaita is always there (without a base,
        # menus and labels fall back to white text on our light surfaces)
        base = ("resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained-dark.css" if m.dark
                else "resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained.css")
    tb_shadow = m.tb_shadow
    p = m.palette
    return f"""/* mak-design GTK 3: {m.version} {m.mode}. Generated — edit tokens, not this file. */
@import url("{base}");

@define-color accent_bg_color {m.accent};
@define-color accent_color {m.accent};
@define-color accent_fg_color #ffffff;
@define-color theme_selected_bg_color {m.accent};
@define-color theme_selected_fg_color #ffffff;
@define-color selected_bg_color {m.accent};
@define-color selected_fg_color #ffffff;
@define-color window_bg_color {c(m.window_bg)};
@define-color window_fg_color {c(m.label)};
@define-color theme_bg_color {c(m.window_bg)};
@define-color theme_fg_color {c(m.label)};
@define-color view_bg_color {c(m.content_bg)};
@define-color view_fg_color {c(m.label)};
@define-color theme_base_color {c(m.content_bg)};
@define-color theme_text_color {c(m.label)};
@define-color headerbar_bg_color {c(m.window_bg)};
@define-color headerbar_fg_color {c(m.label)};
@define-color headerbar_backdrop_color {c(m.window_bg_inactive)};
@define-color headerbar_shade_color transparent;
@define-color sidebar_bg_color {c(m.sidebar_bg)};
@define-color card_bg_color {c(m.group_bg)};
@define-color popover_bg_color {menu};
@define-color dialog_bg_color {c(m.window_bg)};
@define-color destructive_bg_color {p["red"]};
@define-color destructive_color {p["red"]};
@define-color success_color {p["green"]};
@define-color warning_color {p["orange"]};
@define-color error_color {p["red"]};
@define-color borders {c(m.separator)};
@define-color unfocused_borders {c(m.separator)};

* {{ outline-color: alpha({m.accent}, 0.5); }}
window, .background {{ font-family: "{m.font_family}", "SF Pro Text", sans-serif; }}

/* windows */
decoration {{ border-radius: {px(m.window_radius)}; box-shadow: {CSD_SHADOW}; }}
/* Same shadow extents in both states: the window corner effect clips the CSD shadow and
   draws its own, so only the size matters, and a size change on focus makes GTK
   reallocate the whole buffer (a frame of half-drawn window on every app switch). */
decoration:backdrop {{ box-shadow: {CSD_SHADOW}; }}
.fullscreen decoration {{ border-radius: 0; }}
window.csd.background, window.csd > .background {{ border-radius: 0 0 {px(m.window_radius)} {px(m.window_radius)}; }}
window.csd.background:not(.titlebar) > menubar, window.csd > menubar {{ border-radius: 0; }}

/* titlebar */
headerbar, .titlebar:not(headerbar) {{
  min-height: {px(m.tb_btn_h)}; border-width: 0; padding: {px((m.titlebar_h - m.tb_btn_h - 4) / 2)} {px(max(round(m.tl_left) - int(max(m.tl_gap - 6, 0) // 2), 6))};
  background: {c(m.window_bg)}; border: none; box-shadow: none;
  border-radius: {px(m.window_radius)} {px(m.window_radius)} 0 0;
}}
headerbar:backdrop {{ background: {c(m.window_bg_inactive)}; }}
.fullscreen headerbar {{ border-radius: 0; }}
headerbar .title {{ font-size: {px(m.title_size)}; font-weight: {m.title_weight_bar}; }}
headerbar .subtitle {{ font-size: {px(m.font_small)}; color: {c(m.label2)}; }}

{_tb(m)}

headerbar button:not(.titlebutton), headerbar .linked > button:not(.titlebutton) {{
  min-height: 16px; min-width: 16px; padding: {px((tbh - 16) / 2)};
  margin-top: 2px; margin-bottom: 2px; border-radius: 999px; border: none; color: {c(m.label)};
  {f"background: {c(m.tb_bg)}; box-shadow: {tb_shadow};" if m.tb_capsule else "background: transparent; box-shadow: none;"}
}}
headerbar .linked:not(.vertical) > button:not(.titlebutton) {{ border-radius: 0; box-shadow: none; }}
headerbar .linked:not(.vertical) > button:first-child {{ border-radius: 999px 0 0 999px; }}
headerbar .linked:not(.vertical) > button:last-child {{ border-radius: 0 999px 999px 0; }}
headerbar entry {{ min-height: {px(tbh - 8)}; border-radius: 999px; background: {c(m.tb_bg)}; box-shadow: {tb_shadow}; border: none; }}

/* sidebars */
.sidebar, placessidebar, stacksidebar, .navigation-sidebar {{ background-color: {sidebar}; border: none; }}
placessidebar row, .navigation-sidebar row, stacksidebar row {{
  min-height: {px(m.sidebar_row_h)}; border-radius: {px(m.sidebar_row_radius)}; margin: 0 {px(max(m.sidebar_row_inset - 8, 2))};
  padding: 0 8px;
}}
placessidebar row:selected, .navigation-sidebar row:selected, stacksidebar row:selected {{
  background-color: {c(m.sidebar_sel)}; color: {c(m.label)};
}}
placessidebar row image.sidebar-icon {{ color: {m.accent if m.sidebar_icon_tinted else c(m.label2)}; }}
placessidebar row:selected image.sidebar-icon {{ color: {m.accent}; }}
paned > separator {{ background: {c(m.separator)}; min-width: 1px; }}

/* buttons */
button {{
  min-height: {px(h - 4)}; padding: 2px {px(m.btn_pad["regular"] - 4)}; border-radius: {px(r)}; font-weight: 500;
  border: none; background-color: {c(m.btn_bg)}; color: {c(m.btn_fg)}; background-image: none; box-shadow: {m.btn_shadow};
}}
button:hover {{ background-image: image({c(m.fill3)}); }}
button:active, button:checked {{ background-image: image({c(m.btn_pressed)}); }}
button.flat, button.flat:backdrop {{ background: transparent; box-shadow: none; }}
button.flat:hover {{ background: {c(m.fill2)}; }}
button.suggested-action, button.default {{ background-color: {m.btn_prominent}; color: #ffffff; box-shadow: none; }}
button.destructive-action {{ background-color: {c(m.btn_destructive_bg)}; color: {c(m.btn_destructive_fg)}; }}
button.circular {{ border-radius: 999px; }}
.linked:not(.vertical) > button {{ border-radius: 0; }}
.linked:not(.vertical) > button:first-child {{ border-radius: {px(r)} 0 0 {px(r)}; }}
.linked:not(.vertical) > button:last-child {{ border-radius: 0 {px(r)} {px(r)} 0; }}
stackswitcher {{ background: {c(m.seg_track)}; border-radius: {px(m.seg_radius)}; padding: 2px; }}
stackswitcher > button {{ background: transparent; box-shadow: none; border-radius: {px(max(m.seg_radius - 2, 0))}; }}
stackswitcher > button:checked {{ background: {c(m.seg_sel)}; color: {c(m.seg_sel_fg)}; box-shadow: none; }}

/* text fields */
entry, spinbutton:not(.vertical) {{
  min-height: {px(fh - 4)}; border-radius: {px(fr)}; padding: 2px {px(m.field_pad)};
  background-color: {c(m.field_bg)}; border: none; box-shadow: inset 0 0 0 1px {c(m.field_border)};
}}
entry.search {{ border-radius: {px(m.search_radius)}; background-color: {c(m.search_bg)}; box-shadow: none; }}
entry:focus {{ box-shadow: 0 0 0 {px(m.focus_w)} alpha({m.accent}, 0.5); }}

/* switches, checks, radios */
switch {{
  min-width: {px(m.switch_w - m.knob_w - 2 * knob_m)}; min-height: {px(m.knob)};
  padding: {px(knob_m)}; border-radius: 999px; border: none; background-color: {c(m.switch_off)};
  font-size: 0; color: transparent; box-shadow: none;
}}
switch:checked {{ background-color: {m.accent}; }}
switch slider {{
  min-width: {px(m.knob_w)}; min-height: {px(m.knob)}; margin: 0; border-radius: 999px; border: none;
  background: {c(m.knob_fill)}; box-shadow: {m.knob_shadow};
}}
check, radio {{
  min-width: {px(m.check)}; min-height: {px(m.check)}; border-radius: {px(m.check_radius)};
  border: none; background-color: {c(m.check_bg)}; box-shadow: inset 0 0 0 0.5px {c(m.check_border)};
}}
radio {{ border-radius: 999px; }}
check:checked, radio:checked, check:indeterminate {{ background-color: {m.accent}; color: #ffffff; box-shadow: none; }}

/* sliders, progress */
scale trough {{ min-height: {px(m.slider_track)}; border-radius: 999px; background-color: {c(m.slider_track_bg)}; border: none; }}
scale highlight {{ border-radius: 999px; background-color: {m.accent}; border: none; }}
scale slider {{
  min-width: {px(m.slider_knob_w)}; min-height: {px(m.slider_knob_h)}; border-radius: 999px; border: none;
  background: {c(m.knob_fill)}; box-shadow: {m.knob_shadow};
  margin: {px(-(m.slider_knob_h - m.slider_track) / 2)} 0;
}}
progressbar trough {{ min-height: {px(m.progress_h)}; border-radius: 999px; background-color: {c(m.slider_track_bg)}; border: none; }}
progressbar progress {{ min-height: {px(m.progress_h)}; border-radius: 999px; background-color: {m.accent}; border: none; }}

/* menus & popovers */
menu, .menu, .context-menu {{
  padding: {px(m.menu_pad_v)} {px(m.menu_row_inset)}; border-radius: {px(m.menu_radius)};
  background-color: {menu}; border: 0.5px solid {c(m.mat_menu.highlight)};
}}
.csd menu, .csd .menu, .csd .context-menu {{ border-radius: {px(m.menu_radius)}; }}
menu, .menu, .context-menu {{ color: {c(m.label)}; }}
menu menuitem label, .menu menuitem label, .context-menu menuitem label {{ color: inherit; }}
menu menuitem:disabled, .menu menuitem:disabled, .context-menu menuitem:disabled {{ color: {c(m.label3)}; }}
menu menuitem, .menu menuitem, .context-menu menuitem {{
  min-height: {px(m.menu_row_h)}; padding: 0 {px(m.menu_row_inset - m.menu_row_inset)}; border-radius: {px(m.menu_row_radius)};
}}
menu menuitem:hover, .menu menuitem:hover, .context-menu menuitem:hover {{ background-color: {m.menu_sel}; color: #ffffff; }}
menu menuitem accelerator {{ color: {c(m.menu_shortcut)}; }}
menu separator, .menu separator {{ margin: {px(m.menu_pad_v)} {px(m.menu_row_inset - m.menu_row_inset)}; background: {c(m.menu_sep)}; }}
popover, popover.background {{
  border-radius: {px(m.popover_radius)}; background-color: {c(m.popover_solid)};
  border: 0.5px solid {c(m.mat_menu.highlight)}; box-shadow: 0 8px 30px rgba(0,0,0,0.18);
}}
popover.menu {{ border-radius: {px(m.menu_radius)}; padding: {px(m.menu_pad_v)} {px(m.menu_row_inset)}; background-color: {menu}; }}
popover.menu modelbutton {{ min-height: {px(m.menu_row_h)}; border-radius: {px(m.menu_row_radius)}; padding: 0 {px(m.menu_row_inset - m.menu_row_inset)}; }}
popover.menu modelbutton:hover {{ background-color: {m.menu_sel}; color: #ffffff; }}

/* dialogs */
messagedialog.csd, .csd.messagedialog {{ border-radius: {px(m.alert_radius)}; }}
messagedialog .dialog-action-area button {{ min-height: {px(m.alert_btn_h - 4)}; border-radius: {px(m.alert_btn_radius)}; }}

/* lists, trees, notebooks */
treeview.view:selected, list row:selected, row:selected, iconview:selected {{ background-color: {m.accent}; color: #ffffff; }}
treeview.view:selected:backdrop, row:selected:backdrop {{ background-color: {c(m.sel_unfocused)}; color: {c(m.label)}; }}
treeview.view header button {{ background: transparent; box-shadow: none; border-radius: 0; color: {c(m.label2)}; font-weight: 400; }}
list, .view, textview text {{ background-color: {c(m.content_bg)}; }}
frame > border, .frame {{ border-radius: {px(m.group_radius)}; border-color: {c(m.group_border)}; }}
notebook > header {{ background: transparent; border: none; box-shadow: none; }}
notebook > header tab {{ min-height: 24px; border-radius: 999px; margin: 4px 2px; padding: 2px 12px; border: none; box-shadow: none; }}
notebook > header tab:checked {{ background: {c(m.btn_bg)}; box-shadow: {m.btn_shadow}; }}

/* tooltips, scrollbars */
tooltip, tooltip.background {{ border-radius: {px(m.tooltip_radius)}; background-color: {c(m.tooltip_bg)}; color: {c(m.tooltip_fg)}; border: none; }}
tooltip * {{ color: {c(m.tooltip_fg)}; }}
scrollbar {{ background: transparent; border: none; }}
scrollbar slider {{ min-width: {px(m.scroll_w)}; min-height: {px(m.scroll_w)}; border-radius: 999px; background-color: {c(m.scroll_thumb)}; border: 2px solid transparent; }}
""" + (_tahoe(m) if m.version == "tahoe" else "")


def _tahoe(m):
    """macOS 26 extras GTK 3 can draw: capsule controls, the toolbar pills' fill and rim,
    and the scroll edge as a gradient only (GTK 3 has no backdrop-filter)."""
    c = C.css
    h, fh = m.btn_h["regular"], m.field_h["regular"]
    bg = c(m.content_bg)
    if m.dark:
        pill, rim = "rgba(255,255,255,0.06)", "inset 0 1px rgba(255,255,255,0.05), inset 0 0 0 1px rgba(255,255,255,0.11)"
        shade = "rgba(0,0,0,0.30)"
    else:
        pill, rim = "rgba(255,255,255,0.72)", "inset 0 0 0 1px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.05)"
        shade = "rgba(0,0,0,0.06)"
    return f"""
/* Tahoe: capsules, toolbar pills, scroll edges */
button {{ border-radius: {px(h / 2)}; }}
.linked:not(.vertical) > button:first-child {{ border-radius: {px(h / 2)} 0 0 {px(h / 2)}; }}
.linked:not(.vertical) > button:last-child {{ border-radius: 0 {px(h / 2)} {px(h / 2)} 0; }}
entry {{ border-radius: {px(fh / 2)}; }}
headerbar button:not(.titlebutton), headerbar .linked > button:not(.titlebutton), headerbar entry {{
  background: {pill}; box-shadow: {rim};
}}
headerbar .linked:not(.vertical) > button:not(.titlebutton) {{ box-shadow: {rim}; }}
scrolledwindow undershoot.top {{
  background: linear-gradient(to bottom, alpha({bg}, 0.85), alpha({bg}, 0.4) 45%, alpha({bg}, 0));
  box-shadow: inset 0 7px 8px -7px {shade}; border: none;
}}
scrolledwindow undershoot.bottom {{
  background: linear-gradient(to top, alpha({bg}, 0.85), alpha({bg}, 0.4) 45%, alpha({bg}, 0));
  box-shadow: inset 0 -7px 8px -7px {shade}; border: none;
}}
"""


# The visible window shadow is drawn by mak's window-corner effect (from the same tokens),
# which clips away whatever the client draws outside the rounded frame. The CSD shadow
# therefore only sizes the buffer and the resize border: keep it small (a 100px CPU blur
# per frame made every redraw and resize slow) and identical in every state.
CSD_SHADOW = "0 2px 10px rgba(0,0,0,0.3), 0 0 0 1px rgba(0,0,0,0.1)"
# macOS dark windows: a near-black outer hairline (the light inner one is the outline).
CSD_SHADOW_DARK = "0 2px 10px rgba(0,0,0,0.3), 0 0 0 1px rgba(0,0,0,0.6)"


def write_theme(version, themes_dir, prefs=None):
    """Write ~/.themes/Mak-<Version>/ and return its name."""
    name = "Mak-" + {"tahoe": "Tahoe", "goldengate": "GoldenGate", "mojave": "Mojave"}.get(version, "Tahoe")
    root = os.path.join(themes_dir, name)
    gtk3 = os.path.join(root, "gtk-3.0")
    os.makedirs(gtk3, exist_ok=True)
    light, dark = resolve(version, "light", prefs), resolve(version, "dark", prefs)
    acc = (prefs or {}).get("chromium_accent", "default")
    with open(os.path.join(gtk3, "gtk.css"), "w", encoding="utf-8") as f:
        f.write(_css(light) + chromium.css(light, acc))
    with open(os.path.join(gtk3, "gtk-dark.css"), "w", encoding="utf-8") as f:
        f.write(_css(dark) + chromium.css(dark, acc))
    # GTK 3 only follows GNOME's dark style through the theme *name*, so also write
    # Mak-<Version>-dark whose gtk.css is the dark variant; apply() picks the name.
    droot = os.path.join(themes_dir, name + "-dark", "gtk-3.0")
    os.makedirs(droot, exist_ok=True)
    with open(os.path.join(droot, "gtk.css"), "w", encoding="utf-8") as f:
        f.write(_css(dark) + chromium.css(dark, acc))
    with open(os.path.join(droot, "gtk-dark.css"), "w", encoding="utf-8") as f:
        f.write(_css(dark) + chromium.css(dark, acc))
    for n in (name, name + "-dark"):
        with open(os.path.join(themes_dir, n, "index.theme"), "w", encoding="utf-8") as f:
            f.write("[Desktop Entry]\nType=X-GNOME-Metatheme\nName=%s\nComment=mak-design %s\nEncoding=UTF-8\n\n"
                    "[X-GNOME-Metatheme]\nGtkTheme=%s\n" % (n, version, n))
    return name
