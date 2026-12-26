"""GTK 4 / libadwaita stylesheet (~/.config/gtk-4.0/mak.css).

libadwaita loads ~/.config/gtk-4.0/gtk.css at USER priority, above its own stylesheet, so
these rules win without !important. Mode-dependent values are CSS custom properties set in
:root and re-set under @media (prefers-color-scheme: dark), so switching appearance
restyles every running app live. Geometry is the same in both modes and is written inline.
"""
from . import chromium
from . import gtk3
from . import color as C
from .tokens import resolve

px = lambda v: ("%g" % round(float(v), 2)) + "px"  # noqa: E731


def _w(weight):
    """CSS font-weight GTK accepts (SF Pro's 510/590/860 → nearest named step)."""
    return max(100, min(900, int(round(weight / 100.0)) * 100))


def _vars(m):
    p = m.palette
    c = C.css
    return {
        # libadwaita's palette → Apple system colours (accent-color picks from these)
        "--accent-blue": p["blue"], "--accent-teal": p["teal"], "--accent-green": p["green"],
        "--accent-yellow": p["yellow"], "--accent-orange": p["orange"], "--accent-red": p["red"],
        "--accent-pink": p["pink"], "--accent-purple": p["purple"], "--accent-slate": p["gray"],
        "--destructive-bg-color": p["red"], "--destructive-fg-color": "#ffffff", "--destructive-color": p["red"],
        "--success-bg-color": p["green"], "--success-fg-color": "#ffffff", "--success-color": p["green"],
        "--warning-bg-color": p["orange"], "--warning-fg-color": "#ffffff", "--warning-color": p["orange"],
        "--error-bg-color": p["red"], "--error-fg-color": "#ffffff", "--error-color": p["red"],
        "--window-bg-color": c(m.window_bg), "--window-fg-color": c(m.label),
        "--view-bg-color": c(m.content_bg), "--view-fg-color": c(m.label),
        "--headerbar-bg-color": c(m.window_bg), "--headerbar-fg-color": c(m.label),
        "--headerbar-border-color": c(m.label), "--headerbar-backdrop-color": c(m.window_bg_inactive),
        "--headerbar-shade-color": "transparent", "--headerbar-darker-shade-color": c(m.separator),
        "--sidebar-bg-color": c(m.sidebar_bg), "--sidebar-fg-color": c(m.label),
        "--sidebar-backdrop-color": c(m.sidebar_bg), "--sidebar-border-color": c(m.sidebar_border),
        "--sidebar-shade-color": "transparent",
        "--secondary-sidebar-bg-color": c(m.content_bg), "--secondary-sidebar-fg-color": c(m.label),
        "--secondary-sidebar-backdrop-color": c(m.content_bg),
        "--secondary-sidebar-border-color": c(m.separator), "--secondary-sidebar-shade-color": "transparent",
        "--card-bg-color": c(m.group_bg), "--card-fg-color": c(m.label), "--card-shade-color": c(m.separator),
        "--dialog-bg-color": c(m.window_bg), "--dialog-fg-color": c(m.label),
        "--popover-bg-color": c(m.popover_solid), "--popover-fg-color": c(m.label),
        "--popover-shade-color": "transparent",
        "--thumbnail-bg-color": c(m.control_bg), "--thumbnail-fg-color": c(m.label),
        "--overview-bg-color": c(m.under_page_bg), "--overview-fg-color": c(m.label),
        "--shade-color": c(m.separator), "--scrollbar-outline-color": "transparent",
        "--border-color": c(m.separator),
        # mak's own
        "--mak-label": c(m.label), "--mak-label2": c(m.label2), "--mak-label3": c(m.label3),
        "--mak-title": c(m.title_color), "--mak-subtitle": c(m.subtitle_color),
        "--mak-separator": c(m.separator), "--mak-fill": c(m.fill), "--mak-fill2": c(m.fill2), "--mak-fill3": c(m.fill3),
        "--mak-window-shadow": gtk3.CSD_SHADOW_DARK if m.mode == "dark" else gtk3.CSD_SHADOW, "--mak-window-shadow-inactive": m.window_shadow_inactive,
        "--mak-window-border": c(m.window_border),
        "--mak-tl-close": m.tl_close, "--mak-tl-min": m.tl_min, "--mak-tl-zoom": m.tl_zoom,
        **{f"--mak-tl-{k}-img": (f"linear-gradient(to bottom, {a}, {b})" if m.tl_grad else "none")
           for k, (a, b) in (m.tl_grad or {"close": (0, 0), "min": (0, 0), "zoom": (0, 0)}).items()},
        "--mak-tl-inactive": c(m.tl_inactive), "--mak-tl-border": c(m.tl_border),
        "--mak-tb-bg": c(m.tb_bg), "--mak-tb-shadow": m.tb_shadow, "--mak-tb-fg": c(m.tb_icon_color),
        "--mak-tb-sel": c(m.tb_sel), "--mak-tb-sep": c(m.tb_separator),
        "--mak-sidebar": c(m.sidebar_bg), "--mak-sidebar-shadow": m.sidebar_shadow,
        "--mak-sidebar-border": c(m.sidebar_border),
        "--mak-sidebar-sel": c(m.sidebar_sel), "--mak-sidebar-header": c(m.sidebar_header_fg),
        "--mak-btn-bg": c(m.btn_bg), "--mak-btn-fg": c(m.btn_fg), "--mak-btn-shadow": m.btn_shadow,
        "--mak-btn-pressed": c(m.btn_pressed), "--mak-btn-on": c(m.btn_on), "--mak-btn-prominent": m.btn_prominent,
        "--mak-btn-destructive-bg": c(m.btn_destructive_bg), "--mak-btn-destructive-fg": c(m.btn_destructive_fg),
        "--mak-field-bg": c(m.field_bg), "--mak-field-border": c(m.field_border),
        "--mak-search-bg": c(m.search_bg), "--mak-placeholder": c(m.placeholder),
        "--mak-focus": c(m.focus_ring),
        "--mak-seg-track": c(m.seg_track), "--mak-seg-sel": c(m.seg_sel), "--mak-seg-sel-fg": c(m.seg_sel_fg),
        "--mak-seg-sep": c(m.seg_sep),
        "--mak-switch-off": c(m.switch_off), "--mak-knob": c(m.knob_fill), "--mak-knob-shadow": m.knob_shadow,
        "--mak-check-bg": c(m.check_bg), "--mak-check-border": c(m.check_border),
        "--mak-slider-track": c(m.slider_track_bg), "--mak-scroll-thumb": c(m.scroll_thumb),
        "--mak-menu-bg": c(m.menu_solid), "--mak-menu-sep": c(m.menu_sep), "--mak-menu-sel": m.menu_sel,
        "--mak-menu-shortcut": c(m.menu_shortcut), "--mak-menu-header": c(m.menu_header),
        "--mak-menu-submenu": c(m.menu_submenu_bg),
        "--mak-menu-highlight": c(m.mat_menu.highlight), "--mak-menu-shadow": m.menu_shadow,
        "--mak-popover-bg": c(m.popover_solid), "--mak-popover-shadow": m.mat_popover.shadow,
        "--mak-tooltip-bg": c(m.tooltip_bg), "--mak-tooltip-fg": c(m.tooltip_fg),
        "--mak-group-bg": c(m.group_bg), "--mak-group-border": c(m.group_border), "--mak-form-sep": c(m.form_sep),
        "--mak-sel-unfocused": c(m.sel_unfocused), "--mak-alt-row": c(m.alt_row), "--mak-row-hover": "rgba(255,255,255,0.07)" if m.mode == "dark" else "rgba(0,0,0,0.055)",
        "--mak-alert-cancel-bg": c(m.alert_cancel_bg), "--mak-alert-cancel-fg": c(m.alert_cancel_fg),
        "--mak-alert-preferred": m.alert_preferred, "--mak-alert-shadow": m.alert_shadow,
    }


def _block(sel, props):
    return "%s {\n%s\n}\n" % (sel, "\n".join("  %s: %s;" % kv for kv in props.items()))


def emit(version, prefs=None):
    L = resolve(version, "light", prefs)
    D = resolve(version, "dark", prefs)
    m = L  # geometry is mode-independent
    out = ["/* mak-design: %s (macOS %s). Generated from Apple's macOS UI kit tokens — edit tokens, not this file. */\n"
           % (version, m.macos),
           # With mak's corner effect on, the compositor alone rounds the window and draws its
           # 1px edge; GTK painting its own antialiased curve under it made the edge uneven
           # round the corners (worst in light mode). So GTK paints square corners.
           _block(":root", {**_vars(L), "--window-radius": "0px" if (prefs or {}).get("corners") else px(m.window_radius)}),
           "@media (prefers-color-scheme: dark) {\n" + _block(":root", _vars(D)) + "}\n"]

    tl_pad = max((m.tl_d - 8) / 2, 0)
    h, r = m.btn_h["regular"], m.btn_radius["regular"]
    fh, fr = m.field_h["regular"], m.field_radius["regular"]
    tbh = m.tb_btn_h
    sk = (m.slider_knob_h - m.slider_track) / 2
    # headerbar left padding puts the first traffic light tl_left from the window (or sidebar) edge
    # (the floating-sidebar value applies only to header bars inside the sidebar; a header
    # bar at the window edge — no sidebar, e.g. Showtime/Loupe — keeps the full inset)
    hb_left_plain = max(m.tl_left - 1, 4)
    hb_left = max(m.tl_left - m.sidebar_inset - 1, 4) if m.sidebar_floating else hb_left_plain
    sidebar_hb = (f".sidebar-pane headerbar, .sidebar-pane toolbarview > .top-bar headerbar "
                  f"{{ padding-left: {px(hb_left)}; }}" if hb_left != hb_left_plain else "")
    sep_v = (m.menu_sep_h - 1) / 2
    row_pad = m.menu_text_x - m.menu_row_inset
    fw, cw, mw = _w(m.title_weight_bar), _w(m.control_weight), _w(m.menu_weight)
    zebra_inset = 0 if m.list_sel_radius == 0 else 10  # Mojave: classic edge-to-edge stripes

    out.append(f"""
/* ── type ─────────────────────────────────────────────────────────────── */
window, popover, tooltip {{ font-family: "{m.font_family}", "SF Pro Text", "Inter", sans-serif; }}
.title-1 {{ font-size: {px(m.type_scale["large_title"])}; font-weight: 700; }}
.title-2 {{ font-size: {px(m.type_scale["title1"])}; font-weight: 700; }}
.title-3 {{ font-size: {px(m.type_scale["title2"])}; font-weight: 700; }}
.title-4 {{ font-size: {px(m.type_scale["title3"])}; font-weight: 700; }}
.heading {{ font-weight: {_w(m.headline_weight)}; }}
.caption, .caption-heading {{ font-size: {px(m.font_small)}; }}
.dimmed, .dim-label {{ opacity: 1; color: var(--mak-label2); }}

/* ── windows ──────────────────────────────────────────────────────────── */
window.csd {{
  border-radius: var(--window-radius); box-shadow: var(--mak-window-shadow);
  outline: none;  /* the compositor's corner effect draws the edge, on the same curve as its clip */
}}
window.csd:backdrop {{ box-shadow: var(--mak-window-shadow); }}  /* constant extents: no buffer realloc on focus */
window.csd.fullscreen {{ --window-radius: 0px; outline: none; box-shadow: none; }}
window.dialog-window, window.messagedialog {{ --window-radius: {"0px" if (prefs or {}).get("corners") else px(m.window_radius_sheet)}; }}

/* ── titlebar / toolbar: no strip, items float as glass capsules ─────── */
headerbar, toolbarview > .top-bar headerbar, headerbar.flat {{
  min-height: {px(m.titlebar_h)}; background: transparent; box-shadow: none;
  padding: 0 {px(max(m.tl_left - 1, 6))} 0 {px(hb_left_plain)};
}}
{sidebar_hb}
/* X11 windows (kitty, xterm…) get their frame from mutter-x11-frames: a plain, compact
   titlebar like a macOS window without a toolbar. */
/* The client covers the frame below the titlebar, so the frame's own outline would only
   show along the titlebar: leave the edge to the compositor's corner effect, which draws
   it evenly round the whole window. */
.ssd-frame, window.ssd-frame, window.csd.ssd-frame, window.ssd-frame:backdrop, window.csd.ssd-frame:backdrop {{ outline: none; box-shadow: none; }}
.ssd-frame headerbar, headerbar.default-decoration {{
  min-height: {px(m.titlebar_h_plain)}; padding-top: 0; padding-bottom: 0;
}}
/* mutter-x11-frames: the visible bar starts ~3px below the frame's top (the top resize
   strip is clipped away), so lights and title sat high. Re-centre them in what shows. */
.ssd-frame headerbar {{ padding-top: 3px; }}
.ssd-frame headerbar .title, headerbar.default-decoration .title {{ font-weight: {m.title_weight_bar}; }}
toolbarview > .top-bar, toolbarview > .top-bar.raised, toolbarview > .bottom-bar.raised {{
  background: transparent; box-shadow: none;
}}
toolbarview > .top-bar.raised headerbar {{ box-shadow: none; }}
headerbar .title, headerbar windowtitle .title {{
  font-size: {px(m.title_size)}; font-weight: {fw}; color: var(--mak-title);
}}
headerbar windowtitle .subtitle {{ font-size: {px(m.font_small)}; font-weight: {cw}; color: var(--mak-subtitle); }}
headerbar:backdrop .title {{ color: var(--mak-label3); }}

/* traffic lights: {px(m.tl_d)} circles, {px(m.tl_gap)} apart */
windowcontrols {{ border-spacing: {px(m.tl_gap)}; margin: 0; }}
windowcontrols > button, headerbar.default-decoration windowcontrols > button,
headerbar windowcontrols > button {{
  min-width: 0; min-height: 0; padding: 0; margin: 0; background: none; box-shadow: none; border-radius: 999px;
}}
windowcontrols > button > image, headerbar.default-decoration windowcontrols > button > image {{
  -gtk-icon-size: 8px; padding: {px(tl_pad)}; border-radius: 999px; color: transparent;
  box-shadow: inset 0 0 0 0.5px var(--mak-tl-border); transition: none;
}}
/* Pin the dots' size for every headerbar kind. Plain GTK4 windows (Transmission: the
   default decoration, image-button controls) otherwise grew them to 30px. */
window headerbar windowcontrols > button.image-button:not(.mak-x):not(.mak-y),
window headerbar windowcontrols > button:not(.mak-x):not(.mak-y) {{
  min-width: 0; min-height: 0; padding: 0; margin: 0;
}}
window headerbar windowcontrols > button:not(.mak-x):not(.mak-y) > image:not(.mak-x) {{
  -gtk-icon-size: 8px; min-width: 8px; min-height: 8px; padding: {px(tl_pad)}; margin: 0;
}}
windowcontrols > button.close > image {{ background-color: var(--mak-tl-close); background-image: var(--mak-tl-close-img); }}
windowcontrols > button.minimize > image {{ background-color: var(--mak-tl-min); background-image: var(--mak-tl-min-img); }}
windowcontrols > button.maximize > image {{ background-color: var(--mak-tl-zoom); background-image: var(--mak-tl-zoom-img); }}
windowcontrols:hover > button > image {{ color: rgba(0, 0, 0, 0.55); }}
windowcontrols > button:active > image {{ filter: brightness(0.85); }}
/* inactive: GTK4 apps flag the whole window :backdrop; Chrome/Electron (which render these
   nodes themselves) flag only the button, so match the button too */
windowcontrols:backdrop:not(:hover) > button > image,
windowcontrols:not(:hover) > button:backdrop:not(:hover) > image {{ background-color: var(--mak-tl-inactive); background-image: none; box-shadow: none; }}
windowcontrols > button:hover > image {{ color: rgba(0, 0, 0, 0.55); }}

/* ── toolbar items. One model for both versions:
   - a lone button / menubutton / dropdown is one capsule ({px(tbh)} high)
   - a linked box or a splitbutton is ONE capsule; its children are transparent
     {px(m.tb_cell)} cells that show a pill only on hover / press / checked
   `:not(.mak-x)` lifts our selectors above libadwaita's
   `.linked:not(.vertical) > button:not(:first-child)`, which otherwise squares one side. */
headerbar button:not(.mak-x), headerbar menubutton > button:not(.mak-x),
headerbar dropdown > button:not(.mak-x) {{
  min-height: {px(tbh)}; min-width: {px(m.tb_btn_minw)}; padding: 0 {px(10)}; margin: 0;
  border-radius: 999px; border: none; outline: none; color: var(--mak-tb-fg); font-weight: {cw};
  {"background-color: var(--mak-tb-bg); box-shadow: var(--mak-tb-shadow);" if m.tb_capsule else "background-color: transparent; box-shadow: none;"}
  background-image: none; transition: background-color 120ms ease-out;
}}
headerbar button.image-button:not(.mak-x), headerbar menubutton.image-button > button:not(.mak-x),
headerbar menubutton > button.image-button:not(.mak-x) {{ padding: 0; min-width: {px(tbh)}; }}

/* groups: the container is the capsule */
headerbar .linked:not(.vertical):not(.mak-x), headerbar splitbutton:not(.mak-x) {{
  border-radius: 999px; padding: 0 {px((tbh - m.tb_cell) / 2)}; border-spacing: {px(m.tb_pitch - m.tb_cell)};
  {"background-color: var(--mak-tb-bg); box-shadow: var(--mak-tb-shadow);" if m.tb_capsule else ""}
}}
headerbar .linked:not(.vertical) > button:not(.mak-x):not(.mak-y),
headerbar .linked:not(.vertical) > menubutton > button:not(.mak-x):not(.mak-y),
headerbar .linked:not(.vertical) > dropdown > button:not(.mak-x):not(.mak-y),
headerbar splitbutton > button:not(.mak-x):not(.mak-y),
headerbar splitbutton > menubutton > button:not(.mak-x):not(.mak-y) {{
  min-height: {px(m.tb_cell)}; min-width: {px(m.tb_cell)}; margin: {px((tbh - m.tb_cell) / 2)} 0;
  padding: 0 {px(4)}; border-radius: 999px; background-color: transparent; box-shadow: none; border: none;
}}
headerbar splitbutton > separator, headerbar .linked:not(.vertical) > separator {{
  min-width: 0; margin: 0; background: none; opacity: 0;
}}

/* states: same overlay everywhere, so hover never changes a shape */
headerbar button:hover:not(.mak-x), headerbar menubutton > button:hover:not(.mak-x),
headerbar dropdown > button:hover:not(.mak-x) {{ background-image: linear-gradient(var(--mak-fill3), var(--mak-fill3)); }}
headerbar button:active:not(.mak-x), headerbar menubutton > button:active:not(.mak-x),
headerbar dropdown > button:active:not(.mak-x) {{ background-image: linear-gradient(var(--mak-fill2), var(--mak-fill2)); }}
headerbar button:checked:not(.mak-x), headerbar menubutton > button:checked:not(.mak-x) {{
  background-image: linear-gradient(var(--mak-tb-sel), var(--mak-tb-sel));
}}
headerbar button:disabled:not(.mak-x) {{ opacity: 0.35; background-image: none; }}
headerbar button.suggested-action:not(.mak-x) {{ background-color: var(--accent-bg-color); color: var(--accent-fg-color); }}
headerbar:backdrop button:not(.mak-x), headerbar:backdrop menubutton > button:not(.mak-x) {{ color: var(--mak-label3); }}

/* traffic lights never take toolbar styling (no hover pill behind them) */
headerbar windowcontrols > button:not(.mak-x):not(.mak-y),
headerbar windowcontrols > button:hover:not(.mak-x):not(.mak-y),
headerbar windowcontrols > button:active:not(.mak-x):not(.mak-y),
headerbar windowcontrols > button:checked:not(.mak-x):not(.mak-y),
headerbar windowcontrols > button:backdrop:not(.mak-x):not(.mak-y),
windowcontrols > button:hover, windowcontrols > button:active {{
  min-width: 0; min-height: 0; padding: 0; margin: 0; border: none; outline: none;
  background: none; background-color: transparent; background-image: none; box-shadow: none;
}}

headerbar entry, headerbar searchentry, headerbar spinbutton {{
  min-height: {px(tbh)}; border-radius: 999px; background: var(--mak-tb-bg); box-shadow: var(--mak-tb-shadow);
  outline: none; padding: 0 12px;
}}
headerbar searchentry {{ min-width: {px(m.tb_search_w)}; }}
headerbar > windowhandle > box > box.start > *, headerbar > windowhandle > box > box.end > * {{ margin: 0 {px(m.tb_spacing / 2)}; }}
headerbar windowcontrols {{ margin: 0 {px(m.tb_spacing / 2)} 0 0; }}

/* ── sidebars ─────────────────────────────────────────────────────────── */
.sidebar-pane, .sidebar-pane:dir(ltr), .sidebar-pane:dir(rtl), .sidebar-pane.end:dir(ltr) {{
  background-color: var(--mak-sidebar);
  {("margin: %s; border-radius: %s; box-shadow: var(--mak-sidebar-shadow);" % (px(m.sidebar_inset), px(m.sidebar_radius)))
   if m.sidebar_floating else "box-shadow: inset -1px 0 var(--mak-sidebar-border);"}
}}
.sidebar-pane:backdrop {{ background-color: var(--mak-sidebar); }}
.sidebar-pane headerbar, .sidebar-pane toolbarview > .top-bar headerbar {{ background: transparent; }}
.navigation-sidebar {{ background: transparent; padding: 0 {px(m.sidebar_row_inset)}; }}
.navigation-sidebar > row, .navigation-sidebar > listview > row, placessidebar row, stacksidebar row {{
  min-height: {px(m.sidebar_row_h)}; border-radius: {px(m.sidebar_row_radius)};
  padding: 0 {px(m.sidebar_content_inset - m.sidebar_row_inset)}; margin: 0;
  font-size: {px(m.sidebar_row_font)}; font-weight: {cw};
}}
.navigation-sidebar > row:hover {{ background-color: transparent; }}
.navigation-sidebar > row:selected, .navigation-sidebar > row:selected:hover, .navigation-sidebar > listview > row:selected,
placessidebar row:selected, stacksidebar row:selected {{ background-color: var(--mak-sidebar-sel); color: var(--mak-label); }}
.navigation-sidebar > row image, placessidebar row image.sidebar-icon {{
  -gtk-icon-size: {px(min(m.sidebar_icon - 4, 20))};
  {"color: var(--accent-color);" if m.sidebar_icon_tinted else "color: var(--mak-label);"}
}}
.navigation-sidebar > row:selected image, placessidebar row:selected image.sidebar-icon {{ color: var(--accent-color); }}
.navigation-sidebar .heading, .navigation-sidebar > row.header label, placessidebar .heading,
.navigation-sidebar > row:not(.activatable) label.heading {{
  font-size: {px(m.sidebar_header_size)}; font-weight: {_w(m.sidebar_header_weight)}; color: var(--mak-sidebar-header);
}}

/* ── buttons: flat fills, no border, Medium labels ───────────────────── */
button {{
  min-height: {px(h)}; padding: 0 {px(m.btn_pad["regular"] - 4)}; border-radius: {px(r)};
  background-color: var(--mak-btn-bg); color: var(--mak-btn-fg); box-shadow: var(--mak-btn-shadow);
  font-weight: {cw};
}}
button:hover {{ background-image: linear-gradient(var(--mak-fill3), var(--mak-fill3)); }}
button:active {{ background-image: linear-gradient(var(--mak-btn-pressed), var(--mak-btn-pressed)); }}
button:checked {{ background-color: var(--mak-btn-on); }}
button:disabled {{ opacity: 0.45; }}
button.flat, button.image-button.flat, menubutton.flat > button {{ background: transparent; box-shadow: none; }}
/* Colour swatches (GNOME Settings accent picker & co.) carry their colour in --accent-bg-color:
   the generic button fill above would turn them all grey. */
button.accent-button, button.accent-button:hover, button.accent-button:checked, button.accent-button:active {{
  background: var(--accent-bg-color); background-clip: content-box; padding: 3px; border-radius: 9999px;
  min-width: 24px; min-height: 24px; box-shadow: none; border: none; outline: none;
}}
button.accent-button:checked {{ box-shadow: 0 0 0 3px var(--accent-bg-color); }}
button.flat:hover, menubutton.flat > button:hover {{ background-color: var(--mak-fill3); }}
button.flat:checked, menubutton.flat > button:checked {{ background-color: var(--mak-btn-on); }}
button.suggested-action, button.default, menubutton.suggested-action > button {{
  background-color: var(--mak-btn-prominent); color: #ffffff;
}}
window:backdrop button.suggested-action {{ background-color: var(--mak-btn-on); color: var(--mak-btn-fg); }}
button.destructive-action {{ background-color: var(--mak-btn-destructive-bg); color: var(--mak-btn-destructive-fg); }}
button.pill {{ min-height: {px(m.btn_h["xlarge"])}; padding: 0 {px(m.btn_pad["xlarge"] + 8)}; border-radius: {px(m.btn_radius["xlarge"])}; }}
button.circular {{ border-radius: 999px; min-width: {px(h)}; padding: 0; }}
button.osd, button.opaque {{ border-radius: 999px; }}
.linked:not(.vertical) > button, .linked:not(.vertical) > menubutton > button {{ border-radius: 0; }}
.linked:not(.vertical) > :first-child, .linked:not(.vertical) > :first-child > button {{
  border-top-left-radius: {px(r)}; border-bottom-left-radius: {px(r)};
}}
.linked:not(.vertical) > :last-child, .linked:not(.vertical) > :last-child > button {{
  border-top-right-radius: {px(r)}; border-bottom-right-radius: {px(r)};
}}
dropdown > button, combobox > box > button.combo, menubutton:not(.flat) > button.popup {{ padding: 0 {px(m.btn_pad["small"])}; }}

/* segmented controls: selected segment is solid accent */
stackswitcher, toggle-group, .linked.segmented {{
  background: var(--mak-seg-track); border-radius: {px(m.seg_radius)}; padding: 0; box-shadow: none; min-height: {px(m.seg_h)};
}}
stackswitcher > button, toggle-group > toggle {{
  min-height: {px(m.seg_h)}; border-radius: {px(m.seg_radius)}; background: transparent; box-shadow: none; font-weight: {cw};
}}
stackswitcher > button:checked, toggle-group > toggle:checked {{ background: var(--mak-seg-sel); color: var(--mak-seg-sel-fg); }}
toggle-group > separator {{ background: var(--mak-seg-sep); margin: {px((m.seg_h - 12) / 2)} 0; min-width: 1px; }}

/* ── text fields ──────────────────────────────────────────────────────── */
entry, spinbutton, passwordentry {{
  min-height: {px(fh)}; border-radius: {px(fr)}; padding: 0 {px(m.field_pad)};
  background-color: var(--mak-field-bg); box-shadow: 0 0 0 1px var(--mak-field-border);
}}
searchentry, entry.search {{
  min-height: {px(m.search_h)}; border-radius: 999px; padding: 0 10px;
  background-color: var(--mak-search-bg); box-shadow: 0 0 0 1px var(--mak-field-border);
}}
entry:focus-within, spinbutton:focus-within, searchentry:focus-within, passwordentry:focus-within {{
  outline: {px(m.focus_w)} solid var(--mak-focus); outline-offset: 0;
}}
/* Fields inside bars (Files' location/search, toolbar search) are clipped to the bar:
   an outside ring loses its top and bottom. Draw the ring just inside the edge there. */
searchentry:focus-within, headerbar entry:focus-within, headerbar searchentry:focus-within,
toolbarview > .top-bar entry:focus-within, toolbarview > .top-bar searchentry:focus-within,
searchbar entry:focus-within, searchbar searchentry:focus-within,
.linked > entry:focus-within, .nautilus-query-editor:focus-within {{
  outline: none;
  box-shadow: inset 0 0 0 {px(m.focus_w)} var(--mak-focus);
}}
entry > text > placeholder, searchentry > text > placeholder {{ color: var(--mak-placeholder); }}
entry > text > selection, textview > text > selection {{ background-color: color-mix(in srgb, var(--accent-bg-color) 30%, transparent); }}

/* ── switches (pill knob), checks, radios ─────────────────────────────── */
switch {{
  min-width: {px(m.switch_w - 2 * m.knob_inset - m.knob_w)}; min-height: {px(m.knob)}; padding: {px(m.knob_inset)};
  border-radius: 999px; border: none; background-color: var(--mak-switch-off); box-shadow: inset 0 0 1px var(--mak-check-border);
}}
switch:checked {{ background-color: var(--accent-bg-color); box-shadow: none; }}
switch > slider {{
  min-width: {px(m.knob_w)}; min-height: {px(m.knob)}; margin: 0; border-radius: 999px;
  background: var(--mak-knob); box-shadow: var(--mak-knob-shadow);
}}
switch > image {{ opacity: 0; }}
switch:disabled {{ opacity: 0.45; }}
checkbutton > check, checkbutton > radio, treeview.view check, treeview.view radio {{
  min-width: {px(m.check)}; min-height: {px(m.check)}; padding: 0; margin: 0 5px 0 0;
  border-radius: {px(m.check_radius)}; -gtk-icon-size: {px(max(m.check - 4, 8))};
  background-color: var(--mak-check-bg); box-shadow: inset 0 0 0 0.5px var(--mak-check-border);
}}
checkbutton > radio, treeview.view radio {{ border-radius: 999px; }}
checkbutton > check:checked, checkbutton > radio:checked, checkbutton > check:indeterminate,
treeview.view check:checked, treeview.view radio:checked {{
  background-color: var(--accent-bg-color); color: #ffffff; box-shadow: none;
}}

/* ── sliders (pill knob) / progress ───────────────────────────────────── */
scale > trough {{ min-height: {px(m.slider_track)}; border-radius: 999px; background-color: var(--mak-slider-track); }}
scale.vertical > trough {{ min-width: {px(m.slider_track)}; }}
scale > trough > highlight {{ border-radius: 999px; background-color: var(--accent-bg-color); }}
scale > trough > slider {{
  min-width: {px(m.slider_knob_w)}; min-height: {px(m.slider_knob_h)}; margin: {px(-sk)} {px(-m.slider_knob_w / 2)};
  border-radius: 999px; background: var(--mak-knob); box-shadow: var(--mak-knob-shadow);
}}
scale.vertical > trough > slider {{
  min-width: {px(m.slider_knob_h)}; min-height: {px(m.slider_knob_w)}; margin: {px(-m.slider_knob_w / 2)} {px(-sk)};
}}
progressbar > trough, levelbar > trough {{ min-height: {px(m.progress_h)}; border-radius: 999px; background-color: var(--mak-slider-track); }}
progressbar > trough > progress {{ min-height: {px(m.progress_h)}; border-radius: 999px; background-color: var(--accent-bg-color); }}

/* ── menus & popovers ─────────────────────────────────────────────────── */
popover.menu > contents, popover.menu.background > contents {{
  border-radius: {px(m.menu_radius)}; padding: {px(m.menu_pad_v)} {px(m.menu_row_inset)};
  background-color: var(--mak-menu-bg); box-shadow: var(--mak-menu-shadow), inset 0 0 0 0.5px var(--mak-menu-highlight);
}}
popover.menu > arrow {{ background: none; border: none; box-shadow: none; }}
popover.menu modelbutton, popover.menu .menu-item {{
  min-height: {px(m.menu_row_h)}; padding: 0 {px(row_pad)}; border-radius: {px(m.menu_row_radius)};
  font-size: {px(m.menu_font)}; font-weight: {mw}; letter-spacing: -0.2px;
}}
popover.menu modelbutton:hover, popover.menu modelbutton:selected, popover.menu modelbutton:focus {{
  background-color: var(--mak-menu-sel); color: #ffffff;
}}
popover.menu modelbutton:hover accelerator, popover.menu modelbutton:selected accelerator {{ color: rgba(255,255,255,0.8); }}
popover.menu modelbutton accelerator {{ color: var(--mak-menu-shortcut); font-weight: 400; }}
popover.menu modelbutton:checked:not(:hover) {{ background-color: var(--mak-menu-submenu); }}
popover.menu separator {{ margin: {px(sep_v)} {px(row_pad)}; background-color: var(--mak-menu-sep); min-height: 1px; }}
popover.menu .title, popover.menu label.title {{ font-size: 10px; font-weight: 700; color: var(--mak-menu-header); }}
popover > contents {{
  border-radius: {px(m.popover_radius)}; background-color: var(--mak-popover-bg);
  box-shadow: var(--mak-popover-shadow), inset 0 0 0 0.5px var(--mak-menu-highlight);
}}
popover > arrow {{ background-color: var(--mak-popover-bg); }}
popover.menu listview > row, popover.menu list > row, dropdown popover listview > row, combobox popover listview > row {{
  min-height: {px(m.menu_row_h)}; border-radius: {px(m.menu_row_radius)}; padding: 0 {px(row_pad - 4)};
}}
dropdown popover listview > row:selected, dropdown popover listview > row:hover, popover.menu listview > row:hover {{
  background-color: var(--mak-menu-sel); color: #ffffff;
}}

/* ── dialogs / alerts ─────────────────────────────────────────────────── */
dialog.floating sheet, dialog-host > dialog.floating > sheet {{ border-radius: {px(m.dialog_radius)}; }}
dialog.alert.floating sheet, window.dialog-window.alert {{
  border-radius: {px(m.alert_radius)}; min-width: {px(m.alert_w)}; box-shadow: var(--mak-alert-shadow);
}}
dialog.alert .message-area {{ padding: {px(m.alert_pad + 4)} {px(m.alert_pad + 6)} {px(m.alert_pad)}; border-spacing: 10px; }}
dialog.alert .message-area .title-2, dialog.alert .message-area .heading {{ font-size: 13px; font-weight: 700; }}
dialog.alert .message-area .body {{ font-size: 13px; }}
dialog.alert .response-area {{ padding: 0 {px(m.alert_pad)} {px(m.alert_pad)}; border-spacing: {px(m.alert_btn_gap)}; }}
dialog.alert .response-area > button {{
  min-height: {px(m.alert_btn_h)}; border-radius: {px(m.alert_btn_radius)}; margin: 0;
  background-color: var(--mak-alert-cancel-bg); color: var(--mak-alert-cancel-fg); box-shadow: none; font-weight: {cw};
}}
dialog.alert .response-area > button.suggested {{ background-color: var(--mak-alert-preferred); color: #ffffff; }}
dialog.alert .response-area > button.destructive {{ background-color: var(--mak-btn-destructive-bg); color: var(--mak-btn-destructive-fg); }}
dialog.alert .response-area separator {{ min-width: 0; min-height: 0; background: none; }}

/* ── forms / lists / cards ────────────────────────────────────────────── */
list.boxed-list, list.content, preferencesgroup list.boxed-list {{
  border-radius: {px(m.group_radius)}; background-color: var(--mak-group-bg); box-shadow: inset 0 0 0 0.5px var(--mak-group-border);
}}
.boxed-list-separate > row {{ border-radius: {px(m.group_radius)}; background-color: var(--mak-group-bg); }}
list.boxed-list > row, list.content > row {{ min-height: {px(m.form_row_h)}; background: transparent; }}
list.boxed-list > row:first-child {{ border-top-left-radius: {px(m.group_radius)}; border-top-right-radius: {px(m.group_radius)}; }}
list.boxed-list > row:last-child {{ border-bottom-left-radius: {px(m.group_radius)}; border-bottom-right-radius: {px(m.group_radius)}; }}
list.boxed-list > row:not(:last-child), list.content > row:not(:last-child) {{ border-bottom: none; box-shadow: none; }}
list.boxed-list > separator, list.content > separator {{ margin: 0 {px(m.form_sep_inset)}; background-color: var(--mak-form-sep); }}
list.boxed-list > row.activatable:hover {{ background-color: var(--mak-fill3); }}
preferencesgroup > box > box.header .heading, preferencesgroup .title {{ font-size: 13px; font-weight: 700; }}
.card, button.card {{ border-radius: {px(m.group_radius)}; background-color: var(--mak-group-bg); box-shadow: inset 0 0 0 0.5px var(--mak-group-border); }}
listview > row, columnview > listview > row, list > row, gridview > child {{ border-radius: {px(m.list_sel_radius)}; }}
/* Finder-style zebra rows in every table view (Files list view, file chooser, …).
 * GTK keeps the parity tied to the item while scrolling, so the stripes don't swap. */
columnview > listview > row:nth-child(even) {{ background-color: var(--mak-alt-row); }}
columnview > listview > row.activatable:hover:not(:selected) {{ background-color: var(--mak-row-hover); }}
.nautilus-list-view columnview {{ padding-left: {px(zebra_inset)}; padding-right: {px(zebra_inset)}; }}
.nautilus-list-view columnview > listview {{ margin-left: -{px(zebra_inset)}; margin-right: -{px(zebra_inset)}; border-spacing: 0; padding-top: 4px; }}
.nautilus-list-view columnview > listview > row {{ margin-left: {px(zebra_inset)}; margin-right: {px(zebra_inset)}; border-radius: {px(m.list_sel_radius)}; }}
.nautilus-list-view .nautilus-view-cell {{ padding-top: 4px; padding-bottom: 4px; }}
.nautilus-list-view.compact .nautilus-view-cell {{ padding-top: 2px; padding-bottom: 2px; }}
columnview > listview > row:selected, listview > row:selected, gridview > child:selected, treeview.view:selected {{
  background-color: var(--accent-bg-color); color: #ffffff;
}}
columnview > listview > row:selected:backdrop, listview > row:selected:backdrop, gridview > child:selected:backdrop {{
  background-color: var(--mak-sel-unfocused); color: inherit;
}}
columnview > listview > row {{ min-height: {px(m.list_row_h)}; }}
columnview > header > button {{
  min-height: 28px; background: transparent; box-shadow: none; border-radius: 0; font-weight: {cw}; color: var(--mak-label2);
}}

/* ── tabs ─────────────────────────────────────────────────────────────── */
tabbar .box {{ background: transparent; box-shadow: none; padding: 4px 8px; }}
tabbar tab {{ min-height: 28px; border-radius: 999px; margin: 0 2px; }}
tabbar tab:selected {{ background-color: var(--mak-tb-bg); box-shadow: var(--mak-tb-shadow); }}
tabbar tab:hover:not(:selected) {{ background-color: var(--mak-fill3); }}

/* ── tooltips / scrollbars / misc ─────────────────────────────────────── */
tooltip.background, tooltip {{
  border-radius: {px(m.tooltip_radius)}; background-color: var(--mak-tooltip-bg); color: var(--mak-tooltip-fg);
  box-shadow: 0 1px 3px rgba(0,0,0,0.2), 0 0 0 0.5px rgba(0,0,0,0.1);
}}
tooltip > box {{ padding: {px(m.tooltip_pad_v)} {px(m.tooltip_pad)}; }}
tooltip label {{ font-size: {px(m.tooltip_font)}; font-weight: {cw}; }}
scrollbar > range > trough {{ background: transparent; }}
scrollbar > range > trough > slider {{
  min-width: {px(m.scroll_w)}; min-height: {px(m.scroll_w)}; border-radius: 999px;
  background-color: var(--mak-scroll-thumb); border: 3px solid transparent; margin: -3px;
}}
scrollbar.overlay-indicator:not(.hovering) > range > trough > slider {{ min-width: 3px; min-height: 3px; }}
banner > revealer > widget {{ background-color: var(--mak-fill3); }}
toast {{ border-radius: 999px; }}
.osd.toolbar, .osd > .toolbar {{ border-radius: 999px; }}
""")
    if version == "tahoe":
        out.append(_tahoe(L, D))
    if (prefs or {}).get("window_glass"):
        out.append(_window_glass(version, L, D))
    # Chrome (GTK 4 since ~M140) draws its WaylandWindowDecorations frame with this stylesheet.
    acc = (prefs or {}).get("chromium_accent", "default")
    out.append(chromium.css(L, acc))
    out.append("@media (prefers-color-scheme: dark) {\n" + chromium.css(D, acc) + "}\n")
    return "".join(out)


# Sidebar translucency per version: Tahoe is clearer, Golden Gate more frosted.
GLASS_ALPHA = {"tahoe": {"light": 0.50, "dark": 0.55}, "goldengate": {"light": 0.68, "dark": 0.70},
               "mojave": {"light": 0.85, "dark": 0.88}}


def _window_glass(version, L, D):
    """Translucent sidebars over the compositor's frosted wallpaper (mak windowGlass.js).

    The window background goes clear; toolbar views and content panes stay solid, so only
    sidebars show the glass, as in macOS. Sidebars are full height here: a floating inset
    sidebar would leave bare wallpaper in the gap around it.
    """
    a = GLASS_ALPHA.get(version, GLASS_ALPHA["tahoe"])

    def block(m, mode):
        side = C.css(m.sidebar_bg, a[mode])
        return f"""
window.background.csd:not(.fullscreen), window.background.csd:not(.fullscreen):backdrop {{ background-color: transparent; }}
window.background.csd toolbarview, window.background.csd .content-pane {{ background-color: {C.css(m.window_bg)}; }}
/* X11 frames (kitty, xterm…) are GTK 4 windows too: keep them solid. */
window.ssd-frame, window.csd.ssd-frame, window.ssd-frame:backdrop, window.csd.ssd-frame:backdrop,
window.background.csd.ssd-frame:not(.fullscreen), window.background.csd.ssd-frame:not(.fullscreen):backdrop {{ background-color: {C.css(m.window_bg)}; }}
/* Like macOS, an inactive window's sidebar loses its translucency (and the compositor
   only blurs behind the focused window, which keeps the cost to one blur). */
.sidebar-pane:backdrop, .sidebar-pane:backdrop:dir(ltr), .sidebar-pane:backdrop:dir(rtl) {{ background-color: {C.css(m.sidebar_bg)}; }}
window.background.csd .sidebar-pane toolbarview, window.background.csd .sidebar-pane .content-pane {{ background-color: transparent; }}
.sidebar-pane, .sidebar-pane:backdrop, .sidebar-pane:dir(ltr), .sidebar-pane:dir(rtl), .sidebar-pane.end:dir(ltr) {{
  background-color: {side}; margin: 0; border-radius: 0;
  box-shadow: inset -1px 0 {C.css(m.sidebar_border)};
}}
"""
    return ("/* ── window glass: translucent sidebars ─────────────────────────────── */"
            + block(L, "light") + "@media (prefers-color-scheme: dark) {" + block(D, "dark") + "}\n")


def _tahoe(L, D):
    """macOS 26 only: concentric corners, the two-line glass rim, and in-app glass.

    - Radii are concentric: an inset panel's radius is its parent's minus the inset
      (window 26 → floating sidebar 18 at 8px; menu 13 → row 8 at 5px).
    - The rim is two hairlines: a dark one outside (separates the panel from what is under
      it) and a light one just inside (the glass edge). The window's own pair is drawn by
      mak's compositor rim (window-corners/manager/rim.js); GTK draws it for the floating
      sidebar, popovers and the toolbar capsules.
    - GTK 4.24 `backdrop-filter` blurs the window's own content behind a widget. Used on
      small areas only: the toolbar capsules, header bars that sit over content, and the
      40px undershoot bands of scrolled windows (Apple's scroll-edge effect). GTK fixes
      the undershoot band at 40px (UNDERSHOOT_SIZE); an inset shadow gives it a soft
      top edge and the gradient fades it out, so the blur's end is not a hard line.
    """
    m = L
    wr, inset = m.window_radius, m.sidebar_inset
    sr = max(wr - inset, 0) if m.sidebar_floating else 0
    h, fh = m.btn_h["regular"], m.field_h["regular"]
    tbh = m.tb_btn_h                       # 36 (Large toolbar) or 30 (Compact)
    pad = round(tbh * 0.36)                # ~13px text padding at 36
    gap = 12 if tbh >= 34 else 10          # between pills
    gpad = round(tbh * 0.08)               # a group's inner end padding
    cell_w = round(tbh * 1.12)             # a group cell (~40px at 36)

    def mode_vars(m):
        # Toolbar capsules measured on Tahoe dark Finder at 2x: fill ~white 4-6% over the
        # bar, a ~1pt light rim (~12%, a little stronger on top), no drop shadow; the
        # divider in a group is ~10% white and ~55% of the capsule height.
        dark = m.mode == "dark"
        if dark:
            rim_in, rim_out = "rgba(255,255,255,0.10)", "rgba(0,0,0,0.55)"
            side_drop = "0 4px 18px rgba(0,0,0,0.30)"
            edge_shade = "rgba(0,0,0,0.30)"
            pill = "rgba(255,255,255,0.07)"
            # soft: Apple's capsule reads as a fill, the rim is barely there (top-lit)
            pill_rim = ("inset 0 1px rgba(255,255,255,0.07), inset 0 0 0 1px rgba(255,255,255,0.05), "
                        "0 0 0 0.5px rgba(0,0,0,0.14)")
            pill_div, pill_fg = "rgba(255,255,255,0.12)", "rgba(255,255,255,0.80)"
            pill_hover, pill_press = "rgba(255,255,255,0.05)", "rgba(255,255,255,0.10)"
        else:
            rim_in, rim_out = "rgba(255,255,255,0.80)", "rgba(0,0,0,0.09)"
            side_drop = "0 2px 16px rgba(0,0,0,0.06)"
            edge_shade = "rgba(0,0,0,0.06)"
            pill = "rgba(255,255,255,0.72)"
            pill_rim = ("inset 0 1px rgba(255,255,255,0.9), inset 0 0 0 1px rgba(255,255,255,0.35), "
                        "0 0 0 0.5px rgba(0,0,0,0.07), 0 1px 3px rgba(0,0,0,0.04)")
            pill_div, pill_fg = "rgba(0,0,0,0.14)", "rgba(0,0,0,0.72)"
            pill_hover, pill_press = "rgba(0,0,0,0.04)", "rgba(0,0,0,0.08)"
        return {
            "--mak-rim-in": rim_in, "--mak-rim-out": rim_out,
            "--mak-pill": pill, "--mak-pill-rim": pill_rim, "--mak-pill-div": pill_div,
            "--mak-pill-fg": pill_fg, "--mak-pill-hover": pill_hover, "--mak-pill-press": pill_press,
            # over content (overlaid header bars) the capsule is more opaque and blurs
            "--mak-glass": C.css(m.tb_bg, 0.55 if dark else 0.70),
            "--mak-sidebar-rim": f"inset 0 0 0 1px {rim_in}, 0 0 0 0.5px {rim_out}, {side_drop}",
            "--mak-edge-shade": edge_shade,
        }

    def edge(color, to):
        # fade from the surface colour (mostly opaque) to clear across the 40px band
        return (f"linear-gradient(to {to}, color-mix(in srgb, {color} 78%, transparent), "
                f"color-mix(in srgb, {color} 40%, transparent) 45%, color-mix(in srgb, {color} 0%, transparent))")

    sidebar_sel = (".sidebar-pane, .sidebar-pane:dir(ltr), .sidebar-pane:dir(rtl), .sidebar-pane.end:dir(ltr)")
    cells = ("headerbar .linked:not(.vertical) > button:not(.mak-x):not(.mak-y),\n"
             "headerbar .linked:not(.vertical) > menubutton > button:not(.mak-x):not(.mak-y),\n"
             "headerbar .linked:not(.vertical) > dropdown > button:not(.mak-x):not(.mak-y),\n"
             "headerbar splitbutton > button:not(.mak-x):not(.mak-y),\n"
             "headerbar splitbutton > menubutton > button:not(.mak-x):not(.mak-y)")
    return f"""
/* ── Tahoe: concentric corners, two-line rims, in-app glass ─────────────── */
{_block(":root", mode_vars(L))}@media (prefers-color-scheme: dark) {{
{_block(":root", mode_vars(D))}}}

/* windows: the compositor rim draws the window's dark edge + light inner line; GTK adds
   nothing on top (an outline here doubled the light line round the corners). Maximized
   and tiled windows lose the CSD shadow like stock libadwaita. */
window.csd.maximized, window.csd.tiled, window.csd.tiled-top, window.csd.tiled-left,
window.csd.tiled-right, window.csd.tiled-bottom {{ box-shadow: none; outline: none; }}

/* floating sidebar: an inset glass panel, concentric with the window corner
   ({px(wr)} window − {px(inset)} inset = {px(sr)}) */
{sidebar_sel} {{
  margin: {px(inset)}; border-radius: {px(sr)}; box-shadow: var(--mak-sidebar-rim);
}}
.sidebar-pane .sidebar-pane {{ margin: 0; border-radius: 0; box-shadow: none; }}

/* controls: capsules (radius = half the height, so tall custom buttons stay rounded
   rectangles instead of turning into ovals) */
button {{ border-radius: {px(h / 2)}; }}
.linked:not(.vertical) > :first-child, .linked:not(.vertical) > :first-child > button {{
  border-top-left-radius: {px(h / 2)}; border-bottom-left-radius: {px(h / 2)};
}}
.linked:not(.vertical) > :last-child, .linked:not(.vertical) > :last-child > button {{
  border-top-right-radius: {px(h / 2)}; border-bottom-right-radius: {px(h / 2)};
}}
entry, spinbutton, passwordentry {{ border-radius: {px(fh / 2)}; }}
dropdown > button, combobox > box > button.combo {{ border-radius: {px(h / 2)}; }}

/* ── toolbar: Tahoe's capsules. Round-ended pills ({px(tbh)} high) floating in the bar,
   a fill barely lighter than the bar, a thin light rim, no shadow blob. A lone icon
   button is a circle; a group (back|forward, share·tag·more) shares one pill with short
   hairline dividers; icon+chevron menu buttons are one pill. {px(gap)} between pills. */
headerbar button:not(.mak-x), headerbar menubutton > button:not(.mak-x),
headerbar dropdown > button:not(.mak-x),
headerbar .linked:not(.vertical):not(.mak-x), headerbar splitbutton:not(.mak-x),
headerbar entry, headerbar searchentry, headerbar spinbutton {{
  background-color: var(--mak-pill); box-shadow: var(--mak-pill-rim); color: var(--mak-pill-fg);
}}
headerbar button:not(.mak-x), headerbar menubutton > button:not(.mak-x), headerbar dropdown > button:not(.mak-x) {{
  padding: 0 {px(pad)};
}}
headerbar button.image-button:not(.mak-x), headerbar menubutton.image-button > button:not(.mak-x),
headerbar menubutton > button.image-button:not(.mak-x) {{ padding: 0; min-width: {px(tbh)}; }}
/* icon + chevron menu buttons: one pill, not a circle */
headerbar menubutton > button.arrow-button:not(.mak-x), headerbar menubutton.image-button > button.arrow-button:not(.mak-x) {{
  padding: 0 {px(pad - 2)} 0 {px(pad)}; min-width: 0;
}}
headerbar menubutton > button:not(.mak-x) > box {{ border-spacing: 5px; }}
headerbar menubutton > button:not(.mak-x) arrow {{ -gtk-icon-size: 10px; min-width: 10px; min-height: 10px; }}
headerbar > windowhandle box.start > :not(windowcontrols), headerbar > windowhandle box.end > :not(windowcontrols) {{ margin: 0 {px((gap - 6) / 2)}; }}
headerbar .title, headerbar windowtitle .title {{ font-weight: 600; }}
headerbar button:hover:not(.mak-x), headerbar menubutton > button:hover:not(.mak-x),
headerbar dropdown > button:hover:not(.mak-x) {{ background-image: linear-gradient(var(--mak-pill-hover), var(--mak-pill-hover)); }}
headerbar button:active:not(.mak-x), headerbar menubutton > button:active:not(.mak-x),
headerbar button:checked:not(.mak-x), headerbar menubutton > button:checked:not(.mak-x),
headerbar dropdown > button:active:not(.mak-x) {{ background-image: linear-gradient(var(--mak-pill-press), var(--mak-pill-press)); }}
headerbar button.suggested-action:not(.mak-x) {{ background-color: var(--accent-bg-color); color: var(--accent-fg-color); }}
/* cells of a group: part of the group's pill, no fill or rim of their own */
headerbar .linked:not(.vertical):not(.mak-x), headerbar splitbutton:not(.mak-x) {{ padding: 0 {px(gpad)}; border-spacing: 0; }}
{cells} {{
  background-color: transparent; box-shadow: none; backdrop-filter: none; min-width: {px(cell_w)}; padding: 0 {px(4)};
}}
/* the divider: a short hairline at the cell's leading edge (~55% of the pill) */
/* (idle cells are square so the round clip does not eat the hairline; hover rounds them) */
headerbar .linked:not(.vertical) > button:not(:first-child):not(:hover):not(:active):not(:checked):not(.mak-x):not(.mak-y),
headerbar .linked:not(.vertical) > menubutton:not(:first-child) > button:not(:hover):not(:active):not(:checked):not(.mak-x):not(.mak-y),
headerbar splitbutton > menubutton > button:not(:hover):not(:active):not(:checked):not(.mak-x):not(.mak-y) {{
  background-image: image(var(--mak-pill-div)); border-radius: 0;
  background-size: 1px {px(round(tbh * 0.55))}; background-repeat: no-repeat; background-position: left center;
}}
headerbar .linked:not(.vertical) > button:hover:not(.mak-x):not(.mak-y),
headerbar splitbutton > button:hover:not(.mak-x):not(.mak-y),
headerbar splitbutton > menubutton > button:hover:not(.mak-x):not(.mak-y) {{
  background-image: linear-gradient(var(--mak-pill-hover), var(--mak-pill-hover)); background-size: auto;
}}
headerbar .linked:not(.vertical) > button:disabled:not(.mak-x):not(.mak-y) {{ opacity: 1; color: color-mix(in srgb, var(--mak-pill-fg) 40%, transparent); }}
headerbar windowcontrols > button:not(.mak-x):not(.mak-y) {{ box-shadow: none; background-image: none; backdrop-filter: none; }}
/* Files' path bar is one capsule; its crumbs are plain text until hovered */
headerbar .nautilus-pathbar {{ background-color: var(--mak-pill); box-shadow: var(--mak-pill-rim); border-radius: 999px; }}
headerbar .nautilus-pathbar button:not(.mak-x), headerbar .nautilus-pathbar menubutton > button:not(.mak-x) {{
  background-color: transparent; box-shadow: none; padding: 0 8px;
}}
/* header bars laid over content (Loupe, Showtime, any extend-content-to-top-edge view):
   real glass, the content blurred behind each capsule */
.osd headerbar button:not(.mak-x), headerbar.osd button:not(.mak-x),
.osd headerbar menubutton > button:not(.mak-x), headerbar.osd menubutton > button:not(.mak-x),
.osd headerbar .linked:not(.vertical):not(.mak-x), headerbar.osd .linked:not(.vertical):not(.mak-x) {{
  background-color: var(--mak-glass); backdrop-filter: blur(14px);
}}

/* menus and popovers: the same rim pair (light inside, dark outside) */
popover.menu > contents, popover.menu.background > contents {{
  box-shadow: var(--mak-menu-shadow), 0 0 0 0.5px var(--mak-rim-out), inset 0 0 0 1px var(--mak-rim-in);
}}
popover > contents {{
  box-shadow: var(--mak-popover-shadow), 0 0 0 0.5px var(--mak-rim-out), inset 0 0 0 1px var(--mak-rim-in);
}}

/* scroll edge effect: content that scrolls under the top (or bottom) edge is blurred
   and fades into the surface, with a soft shade at the very edge. The bands only show
   while there is more content in that direction. */
scrolledwindow > undershoot.top {{
  background-image: {edge("var(--view-bg-color)", "bottom")};
  backdrop-filter: blur(6px); box-shadow: inset 0 7px 8px -7px var(--mak-edge-shade);
}}
scrolledwindow > undershoot.bottom {{
  background-image: {edge("var(--view-bg-color)", "top")};
  backdrop-filter: blur(6px); box-shadow: inset 0 -7px 8px -7px var(--mak-edge-shade);
}}
.sidebar-pane scrolledwindow > undershoot.top {{ background-image: {edge("var(--mak-sidebar)", "bottom")}; }}
.sidebar-pane scrolledwindow > undershoot.bottom {{ background-image: {edge("var(--mak-sidebar)", "top")}; }}
popover scrolledwindow > undershoot.top {{ background-image: {edge("var(--mak-popover-bg)", "bottom")}; backdrop-filter: none; box-shadow: none; }}
popover scrolledwindow > undershoot.bottom {{ background-image: {edge("var(--mak-popover-bg)", "top")}; backdrop-filter: none; box-shadow: none; }}
"""
