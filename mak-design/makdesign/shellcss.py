"""GNOME Shell (St) stylesheet generated from the same tokens as the GTK themes.

St differences from GTK CSS: no variables, a single box-shadow, no media queries. So we emit
one file per appearance (shell-light.css / shell-dark.css) and the extension loads the right
one for the current color-scheme.
"""
import re
from . import color as C
from .tokens import resolve


def _one(shadow):
    """St draws only one box-shadow: keep the first, widest layer."""
    if not shadow or shadow == "none":
        return "none"
    # Kit values sometimes carry a note: "0 18px 46px rgba(..) (dark 0 18 48 0.45)".
    shadow = re.sub(r"\s*\((?:dark|light)[^)]*\)\s*$", "", shadow.strip())
    depth, cur, parts = 0, "", []
    for ch in shadow:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    return parts[0]


def _px(v):
    v = float(v)
    return f"{int(v)}px" if v == int(v) else f"{v:g}px"


def emit(version, mode, prefs=None):
    m = resolve(version, mode, prefs)
    dark = mode == "dark"
    acc = m.accent
    p = _px
    # The shell has no backdrop blur behind popups, so translucent fills let windows bleed
    # through. Use the solid material with a hint of transparency instead.
    # One material for every popup surface. With shell glass on (the extension blurs and
    # lenses the backdrop of each of these surfaces) it is the kit's translucent menu
    # material; without glass, the solid one (a translucent fill over an unblurred
    # backdrop just looks dirty).
    glass_on = bool((prefs or {}).get("shell_glass", True))
    solid_bg = C.css(m.menu_solid, 0.97)
    menu_bg = m.mat_menu.fill if glass_on else solid_bg
    pop_bg = menu_bg
    hud_bg = menu_bg

    def sh(shadow):
        # St paints box-shadow under the whole box, so it would darken a translucent fill;
        # with glass on, the glass draws the (shared) shadow outside the shape instead.
        return "none" if glass_on else _one(shadow)
    border = m.mat_menu.border
    # The macOS edge is two hairlines: a dark outer line that separates the panel from
    # whatever is behind it, and a faint light line just inside it.
    inner_edge = None
    if glass_on:
        border = "rgba(0,0,0,0.55)" if dark else "rgba(0,0,0,0.13)"
        inner_edge = "rgba(255,255,255,0.16)" if dark else "rgba(255,255,255,0.55)"
    sel_fg = "#ffffff"
    field_fill = "rgba(255,255,255,0.07)" if dark else "rgba(255,255,255,0.6)"
    field_line = "rgba(255,255,255,0.12)" if dark else "rgba(0,0,0,0.12)"
    row_h = m.menu_row_h
    row_pad_v = max(0.0, (row_h - m.menu_font * 1.25) / 2)
    row_pad_h = max(0.0, m.menu_text_x - m.menu_row_inset)
    label, label2, label3 = m.label, m.label2, m.label3
    sep = m.menu_sep
    if glass_on:
        # translucent like macOS (black ~10% / white ~11%), so it sits *in* the glass
        sep = "rgba(255,255,255,0.11)" if dark else "rgba(0,0,0,0.1)"
    tile = "rgba(255,255,255,0.08)" if dark else "rgba(255,255,255,0.55)"
    tile_border = "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.05)"
    # Measured on real Tahoe / macOS 27: glyphs are pure white or near-black, picked for the
    # whole bar from the wallpaper; the open-menu capsule is ~10% white (or black).
    mb_text = (prefs or {}).get("menubar_text")
    strong = mb_text == "light-strong"
    mb_fg = {"light": "#ffffff", "light-strong": "#ffffff", "dark": "rgba(0,0,0,0.9)"}.get(mb_text, m.menubar_fg)
    mb_sel = "rgba(255,255,255,0.14)" if mb_fg == "#ffffff" else "rgba(0,0,0,0.09)"
    white_text = mb_fg == "#ffffff"
    # A soft halo in the opposite tone keeps glyphs legible over busy wallpapers.
    # Apple's glyphs carry almost no halo (-1..-4 luma); legibility comes from the scrim
    # below. Keep only a whisper of a shadow under white glyphs.
    mb_shadow = ((f"text-shadow: 0 1px 3px rgba(0,0,0,{0.3 if strong else 0.16}); icon-shadow: 0 1px 3px rgba(0,0,0,{0.3 if strong else 0.16});") if white_text
                 else "text-shadow: none; icon-shadow: none;")
    # The bar itself is clear. The scrim lives in the wallpaper layer (.mak-menubar-scrim,
    # added by the extension above the desktop picture, below windows): Tahoe darkens the
    # wallpaper ~20% under white glyphs fading out over ~2.5 bar heights, or brightens it
    # ~25% over ~1.5 bar heights under black glyphs.
    mb_grad = "background-gradient-direction: none;"
    scrim_h = m.menubar_h * (2.5 if white_text else 1.6)
    scrim = (f"background-gradient-start: rgba(0,0,0,{0.40 if strong else 0.22}); background-gradient-end: rgba(0,0,0,0);"
             if white_text else
             f"background-gradient-start: rgba(255,255,255,0.28); background-gradient-end: rgba(255,255,255,0);")
    out = []
    w = out.append

    w(f"/* mak design engine: macOS {m.macos} ({version}, {mode}). Generated; do not edit. */")
    w(f"stage {{ color: {label}; }}")

    # ---------- menu bar ----------
    w(f"""
#panel, #panel:overview, #panel.unlock-screen, #panel.login-screen {{
  background-color: transparent; {mb_grad} height: {p(m.menubar_h)}; font-size: {p(m.menubar_font)};
  font-weight: {m.menubar_weight}; box-shadow: none; border: none;
}}
#panel .panel-button {{
  color: {mb_fg}; font-weight: 400; border: none; box-shadow: none;
  border-radius: 999px; margin: {p(round(m.menubar_h * 0.1))} 0;
  -natural-hpadding: {p(m.menubar_pad)}; -minimum-hpadding: {p(m.menubar_pad * 0.6)};
  background-color: transparent; transition-duration: 120ms; {mb_shadow}
}}
#panel .panel-button:hover {{ background-color: {mb_sel}; box-shadow: none; }}
/* macOS: the app name is bold, menu titles and status text regular */
#panel .mak-app-title-label, #panel .panel-button .mak-app-title-label, #panel .app-menu StLabel {{ font-weight: 700; }}
.mak-menubar-scrim {{ height: {p(scrim_h)}; background-gradient-direction: vertical; {scrim} }}
#panel .panel-button:active, #panel .panel-button:checked, #panel .panel-button:focus,
#panel .panel-button:active:hover, #panel .panel-button:checked:hover {{
  background-color: {mb_sel}; box-shadow: none; color: {mb_fg};
}}
#panel .panel-button.clock-display .clock, #panel .panel-button.clock-display:hover .clock,
#panel .panel-button.clock-display:active .clock, #panel .panel-button.clock-display:checked .clock {{
  background-color: transparent; box-shadow: none; padding: 0; color: {mb_fg};
}}
#panel .panel-button.clock-display:hover, #panel .panel-button.clock-display:checked {{
  background-color: {mb_sel};
}}
#panel .panel-button .system-status-icon {{ icon-size: 16px; padding: 0 2px; }}
/* macOS packs status items tightly (~32px pitch for 16px glyphs); the left menus keep the wider padding. */
#panel #panelRight .panel-button {{ -natural-hpadding: 6px; -minimum-hpadding: 4px; }}
#panel #panelRight .panel-button.clock-display {{ -natural-hpadding: 8px; }}
#panel .quick-settings .panel-status-indicators-box, #panel .panel-status-indicators-box {{ spacing: 14px; }}
#panel .panel-button StLabel, #panel .panel-button StIcon, #panel .panel-button .system-status-icon,
#panel .panel-button .panel-button-label, #panel .panel-button .mak-app-title-label,
#panel .panel-button:hover StLabel, #panel .panel-button:checked StLabel {{ color: {mb_fg}; {mb_shadow} }}
#panel .panel-button#panelActivities .workspace-dot {{ background-color: {mb_fg}; }}
""")

    # ---------- menus ----------
    w(f"""
.popup-menu-boxpointer, .candidate-popup-boxpointer {{ -arrow-rise: 6px; -arrow-base: 0; -arrow-border-radius: {p(m.menu_radius)}; }}
.popup-menu {{ min-width: 13em; color: {label}; }}
.popup-menu-content, .candidate-popup-content {{
  background-color: {menu_bg}; color: {label}; border: 1px solid {border};
  border-radius: {p(m.menu_radius)}; padding: {p(m.menu_pad_v)} {p(m.menu_row_inset)};
  box-shadow: {sh(m.menu_shadow)};
}}
.popup-menu-item {{
  color: {label}; font-size: {p(m.menu_font)}; font-weight: {m.menu_weight};
  min-height: {p(row_h - 2 * row_pad_v)}; padding: {p(row_pad_v)} {p(row_pad_h)};
  border-radius: {p(m.menu_row_radius)}; spacing: 8px; margin: 0; transition-duration: 0ms;
  background-color: transparent; box-shadow: none; border: none;
}}
.popup-menu-item:hover, .popup-menu-item:focus, .popup-menu-item.selected, .popup-menu-item:active,
.popup-menu-item:selected {{
  background-color: {m.menu_sel}; color: {sel_fg};
}}
.popup-menu-item:hover .popup-menu-icon, .popup-menu-item:focus .popup-menu-icon,
.popup-menu-item:hover .popup-menu-ornament, .popup-menu-item:focus .popup-menu-ornament {{ color: {sel_fg}; }}
.popup-menu-item:checked {{ border-radius: {p(m.menu_row_radius)} !important; background-color: transparent; font-weight: 700; }}
.popup-menu-item:insensitive {{ color: {label3}; }}
.popup-menu-icon {{ icon-size: 16px; color: {label2}; }}
.popup-menu-ornament {{ width: 1em; color: {label}; }}
.popup-sub-menu {{ background-color: transparent; border: none; border-radius: {p(m.menu_row_radius)}; margin: 0 0 2px 0; padding-left: 12px; box-shadow: none; }}
.popup-sub-menu .popup-menu-item {{ border-radius: {p(m.menu_row_radius)}; }}
.popup-separator-menu-item {{ padding: {p((m.menu_sep_h - 1) / 2)} {p(row_pad_h)}; margin: 0; min-height: 0; background-color: transparent; }}
.popup-separator-menu-item:hover {{ background-color: transparent; }}
.popup-separator-menu-item .popup-separator-menu-item-separator,
.quick-settings .popup-separator-menu-item .popup-separator-menu-item-separator,
.quick-toggle-menu .popup-separator-menu-item .popup-separator-menu-item-separator {{
  height: 1px; background-color: {sep}; background-gradient-direction: none; margin: 0;
}}
.popup-menu-section-header, .popup-menu-item .popup-menu-section-header {{ color: {m.menu_header}; font-weight: 700; font-size: {p(m.font_small)}; }}
.app-menu {{ max-width: 27em; }}
""")

    # ---------- shared controls inside shell popovers ----------
    w(f"""
.toggle-switch {{
  width: {p(m.switch_w * 0.75)}; height: {p(m.switch_h * 0.75 + 2)}; border-radius: 999px;
  background-color: {m.switch_off};
}}
.toggle-switch:checked {{ background-color: {acc}; }}
.slider {{
  -slider-height: {p(m.slider_track)}; -slider-background-color: {m.slider_track_bg};
  -slider-border-color: transparent; -slider-active-background-color: {acc};
  -slider-active-border-color: transparent; -slider-border-width: 0; -slider-handle-radius: {p(m.slider_knob_h / 2 + 1)};
  -slider-handle-border-width: 0; -slider-handle-border-color: transparent; height: 22px; color: {m.knob_fill};
  -barlevel-height: {p(m.slider_track)}; -barlevel-background-color: {m.slider_track_bg};
  -barlevel-active-background-color: {acc}; -barlevel-border-width: 0;
}}
.button, .modal-dialog-button {{ border-radius: {p(m.alert_btn_radius)}; }}
.search-entry, StEntry {{ border-radius: 999px; }}
""")

    # ---------- Quick Settings ("Control Center") ----------
    # macOS 26/27 Control Center: the same popup material as every menu; modules are pills /
    # rounded tiles; a toggle's icon sits in a circle that turns white (accent glyph) when on;
    # sliders are thin white tracks with a white knob inside a rounded module.
    qs_r = max(m.popover_radius, 20)
    mod = "rgba(255,255,255,0.10)" if dark else "rgba(0,0,0,0.05)"
    mod_hover = "rgba(255,255,255,0.16)" if dark else "rgba(0,0,0,0.09)"
    mod_border = "rgba(255,255,255,0.10)" if dark else "rgba(0,0,0,0.06)"
    circle = "rgba(255,255,255,0.16)" if dark else "rgba(0,0,0,0.08)"
    on_circle = "#ffffff" if dark else acc
    on_glyph = acc if dark else "#ffffff"
    track = "rgba(255,255,255,0.18)" if dark else "rgba(0,0,0,0.12)"
    fill = "#ffffff" if dark else "rgba(0,0,0,0.55)"
    pill = 999
    w(f"""
.quick-settings {{
  background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(qs_r + 6)};
  padding: 14px; box-shadow: {sh(m.popover_shadow)}; min-width: 340px;
}}
.quick-settings-grid {{ spacing-rows: 10px; spacing-columns: 10px; }}
.quick-settings .quick-toggle, .quick-settings .quick-toggle:checked {{
  border-radius: {p(pill)}; min-height: 52px; background-color: {mod}; color: {label};
  border: 1px solid {mod_border}; box-shadow: none; font-weight: 600; transition-duration: 100ms;
}}
.quick-settings .quick-toggle:hover, .quick-settings .quick-toggle:checked:hover {{ background-color: {mod_hover}; color: {label}; }}
.quick-settings .quick-toggle > StBoxLayout {{ spacing: 8px; padding: 0 7px; }}
.quick-settings .quick-toggle .quick-toggle-icon {{
  icon-size: 16px; padding: 8px; border-radius: 999px; background-color: {circle}; color: {label};
}}
.quick-settings .quick-toggle:checked .quick-toggle-icon,
.quick-settings .quick-toggle-has-menu:checked .quick-toggle-icon {{ background-color: {on_circle}; color: {on_glyph}; }}
.quick-settings .quick-toggle .quick-toggle-title, .quick-settings .quick-toggle:checked .quick-toggle-title {{ font-weight: 600; font-size: 13px; color: {label}; }}
.quick-settings .quick-toggle .quick-toggle-subtitle, .quick-settings .quick-toggle:checked .quick-toggle-subtitle {{ font-weight: 400; font-size: 11px; color: {label2}; }}
/* toggle with a menu: one pill; the inner button and the arrow are transparent halves */
.quick-settings .quick-toggle-has-menu, .quick-settings .quick-toggle-has-menu:checked {{
  border-radius: {p(pill)}; background-color: {mod}; border: 1px solid {mod_border};
}}
.quick-settings .quick-toggle-has-menu .quick-toggle, .quick-settings .quick-toggle-has-menu .quick-toggle:checked,
.quick-settings .quick-toggle-has-menu .quick-toggle:hover {{
  background-color: transparent; border: none; border-radius: {p(pill)} 0 0 {p(pill)};
}}
.quick-settings .quick-toggle-has-menu .quick-toggle-menu-button, .quick-settings .quick-toggle-has-menu .quick-toggle-menu-button:checked,
.quick-settings .quick-toggle-has-menu:checked .quick-toggle-menu-button {{
  background-color: transparent; color: {label2}; border-radius: 0 {p(pill)} {p(pill)} 0; border: none; box-shadow: none;
  padding: 0 10px 0 4px; min-width: 16px; width: 16px;  /* .icon-button's 38px min-width squeezed the title to '…' */
}}
.quick-settings .quick-toggle-has-menu:hover {{ background-color: {mod_hover}; }}
.quick-settings .quick-toggle-has-menu .quick-toggle-menu-button:hover {{ color: {label}; background-color: transparent; }}
.quick-toggle-separator, .quick-toggle-has-menu:checked .quick-toggle-separator {{ background-color: transparent; width: 0; }}
.quick-toggle-menu {{
  background-color: {mod}; border: 1px solid {mod_border}; border-radius: 22px; padding: 8px; box-shadow: none; color: {label};
}}
.quick-toggle-menu .header .title {{ font-weight: 700; }}
.quick-toggle-menu .header .icon {{ background-color: {on_circle}; color: {on_glyph}; border-radius: 999px; }}
.quick-slider .slider-bin {{
  background-color: {mod}; border: 1px solid {mod_border}; border-radius: 22px; padding: 11px 14px; min-height: 0;
}}
/* The icon and menu buttons stretch to the row height (y_expand): make the slider pill and
   the buttons the same 44px so the buttons are true circles. 20 + 2*11 + 2 = 44. */
.quick-settings .quick-slider .icon-button {{
  width: 44px; height: 44px; min-width: 44px; min-height: 44px; padding: 0; border-radius: 999px;
}}
.quick-slider .slider-bin:focus {{ box-shadow: inset 0 0 0 2px {m.focus_ring}; }}
.quick-slider .slider {{
  height: 20px; -slider-height: 6px; -slider-handle-radius: 10px; -slider-handle-border-width: 0;
  -barlevel-height: 6px; -barlevel-background-color: {track}; -barlevel-active-background-color: {fill};
  -barlevel-border-width: 0; color: #ffffff;
}}
.quick-slider StIcon {{ color: {label}; }}
.quick-settings .icon-button, .quick-settings-system-item .icon-button {{
  background-color: {mod}; color: {label}; border: 1px solid {mod_border}; border-radius: 999px;
  width: 38px; height: 38px; min-width: 38px; min-height: 38px; padding: 0;
}}
.quick-settings .icon-button StIcon, .quick-settings-system-item .icon-button StIcon {{ icon-size: 16px; }}
.quick-settings .icon-button:hover, .quick-settings-system-item .icon-button:hover {{ background-color: {mod_hover}; }}
/* The system row stretches every child to its tallest one, so the battery pill and the
   round buttons share one height: the buttons stay true circles. */
.quick-settings-system-item .power-item, .quick-settings-system-item .power-item:checked {{
  background-color: {mod}; border: 1px solid {mod_border}; border-radius: 999px; min-height: 44px; height: 44px;
}}
.quick-settings-system-item .power-item .quick-toggle-icon {{ padding: 6px; }}
.quick-settings-system-item .icon-button {{ width: 44px; height: 44px; min-width: 44px; min-height: 44px; }}
""")

    # mak's clipboard popover: macOS menu text, a glass search field, rows that highlight
    # like menu items. Its stock colours were white-on-dark and vanished on light glass.
    red = m.palette.get('red', '#ff3b30') if isinstance(m.palette, dict) else '#ff3b30'
    w(f"""
.mak-clipboard-menu .mak-clipboard-header-icon, .mak-clipboard-menu .mak-clipboard-clear-icon,
.mak-clipboard-menu .mak-clipboard-search-icon {{ color: {label2}; }}
.mak-clipboard-menu .mak-clipboard-header-title {{ color: {label}; font-weight: 700; }}
.mak-clipboard-menu .mak-clipboard-count-badge {{ background-color: {mod}; color: {label2}; }}
.mak-clipboard-menu .mak-clipboard-clear-btn {{ background-color: {mod}; border: 1px solid {mod_border}; border-radius: 999px; }}
.mak-clipboard-menu .mak-clipboard-clear-text {{ color: {label2}; }}
.mak-clipboard-menu .mak-clipboard-clear-btn:hover {{ background-color: {C.css(red, 0.16)}; }}
.mak-clipboard-menu .mak-clipboard-clear-btn:hover .mak-clipboard-clear-text,
.mak-clipboard-menu .mak-clipboard-clear-btn:hover .mak-clipboard-clear-icon {{ color: {red}; }}
.mak-clipboard-menu .mak-clipboard-search-entry {{
  background-color: {field_fill}; border: 1px solid {field_line}; border-radius: 9px;
  padding: 6px 10px; color: {label}; caret-color: {acc}; box-shadow: none;
  selection-background-color: {C.css(acc, 0.45)}; selected-color: {label};
}}
.mak-clipboard-menu .mak-clipboard-search-entry:focus {{ border-color: {C.css(acc, 0.9)}; box-shadow: inset 0 0 0 2px {C.css(acc, 0.45)}; }}
.mak-clipboard-menu .mak-clipboard-search-entry StLabel.hint-text {{ color: {label3}; }}
.mak-clipboard-menu .mak-clipboard-item-row {{ background-color: transparent; border: none; border-radius: 8px; }}
.mak-clipboard-menu .mak-clipboard-item-row:hover, .mak-clipboard-menu .mak-clipboard-item-row:focus {{ background-color: {mod_hover}; border: none; }}
.mak-clipboard-menu .mak-clipboard-item-row:active {{ background-color: {m.menu_sel}; }}
.mak-clipboard-menu .mak-clipboard-item-row:active .mak-clipboard-item-text {{ color: {sel_fg}; }}
.mak-clipboard-menu .mak-clipboard-item-index {{ color: {label3}; }}
.mak-clipboard-menu .mak-clipboard-item-text {{ color: {label}; }}
.mak-clipboard-menu .mak-clipboard-item-meta {{ color: {label3}; }}
.mak-clipboard-menu .mak-clipboard-item-del-icon {{ color: {label2}; }}
.mak-clipboard-menu .mak-clipboard-item-del-btn:hover {{ background-color: {C.css(red, 0.16)}; }}
.mak-clipboard-menu .mak-clipboard-item-del-btn:hover .mak-clipboard-item-del-icon {{ color: {red}; }}
.mak-clipboard-menu .mak-clipboard-empty-icon {{ color: {label3}; }}
.mak-clipboard-menu .mak-clipboard-empty-label {{ color: {label2}; }}
.mak-clipboard-menu .mak-clipboard-empty-sub {{ color: {label3}; }}
""")

    # mak's own "Quick Controls" popover: the same modules / accent language as Control Center.
    w(f"""
.popup-menu-content .mak-qs-container {{ background-color: transparent; border: none; box-shadow: none; }}
.popup-menu-content .mak-qs-section-title {{ color: {label2}; font-weight: 600; font-size: 11px; }}
.popup-menu-content .mak-qs-title {{ color: {label}; font-weight: 700; }}
.popup-menu-content .mak-qs-subtitle, .popup-menu-content .mak-qs-step-val {{ color: {label2}; }}
.popup-menu-content .mak-qs-toggle-label {{ color: {label}; font-weight: 500; }}
.popup-menu-content .mak-qs-divider {{ background-color: {sep}; height: 1px; }}
.popup-menu-content .mak-qs-theme-btn, .popup-menu-content .mak-qs-step-btn, .popup-menu-content .mak-qs-open-btn,
.popup-menu-content .mak-qs-switch-btn {{
  background-color: {mod}; color: {label}; border: 1px solid {mod_border}; border-radius: 999px; box-shadow: none;
  font-weight: 600;
}}
.popup-menu-content .mak-qs-theme-btn:hover, .popup-menu-content .mak-qs-step-btn:hover,
.popup-menu-content .mak-qs-open-btn:hover, .popup-menu-content .mak-qs-switch-btn:hover {{ background-color: {mod_hover}; }}
.popup-menu-content .mak-qs-theme-btn.active, .popup-menu-content .mak-qs-switch-btn.active,
.popup-menu-content .mak-qs-theme-btn.active:hover, .popup-menu-content .mak-qs-switch-btn.active:hover {{
  background-color: {acc}; color: #ffffff; border-color: transparent;
}}
.popup-menu-content .mak-qs-step-btn {{ width: 30px; height: 30px; min-width: 30px; min-height: 30px; padding: 0; }}
.popup-menu-content .mak-qs-accent-btn {{ border-radius: 999px; border: 2px solid transparent; box-shadow: none; }}
.popup-menu-content .mak-qs-accent-btn.active {{ border-color: {label}; }}
""")

    # ---------- calendar / notification center ----------
    w(f"""
.datemenu-popover {{ background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(qs_r + 6)}; box-shadow: {sh(m.popover_shadow)}; }}
.datemenu-popover .popup-menu-content {{ background-color: transparent; border: none; box-shadow: none; }}
.calendar, .events-button, .world-clocks-button, .weather-button {{
  background-color: {tile}; border: 1px solid {tile_border}; border-radius: {p(m.notif_radius)}; box-shadow: none;
}}
.events-button:hover, .world-clocks-button:hover, .weather-button:hover {{ background-color: {m.fill2}; }}
.calendar .calendar-day {{ border-radius: 999px; color: {label}; background-color: transparent; border: none; box-shadow: none; font-weight: 400; }}
.calendar .calendar-day:hover {{ background-color: {m.fill2}; }}
.calendar .calendar-day.calendar-today, .calendar .calendar-day.calendar-today:hover {{ background-color: {m.palette['red'] if isinstance(m.palette, dict) and 'red' in m.palette else '#ff3b30'}; color: #ffffff; font-weight: 700; }}
.calendar .calendar-day.calendar-other-month {{ color: {label3}; }}
.datemenu-today-button .day-label, .datemenu-today-button .date-label, .datemenu-today-button StLabel {{ color: {label}; }}
.datemenu-today-button .day-label {{ color: {label2}; font-weight: 600; }}
.datemenu-today-button:hover {{ background-color: {m.fill2}; }}
.world-clocks-button StLabel, .weather-button StLabel, .events-button StLabel, .world-clocks-header, .weather-header,
.events-title, .events-list .event-time {{ color: {label}; }}
.events-button .event-time, .events-list .event-time {{ color: {label2}; }}
.calendar .calendar-month-header .pager-button {{ color: {label}; background-color: transparent; }}
.calendar .calendar-month-header .pager-button:hover {{ background-color: {m.fill2}; }}
.calendar .calendar-month-header .pager-button StIcon {{ color: {label}; }}
.message-list-placeholder StIcon, .message-list-placeholder StLabel {{ color: {label3}; }}
.message-list-clear-button.button, .dnd-button {{ color: {label}; }}
.calendar .calendar-day-heading {{ color: {label2}; font-weight: 600; background-color: transparent; border: none; box-shadow: none; }}
.calendar .calendar-month-header .calendar-month-label {{ font-weight: 700; color: {label}; }}
.message-list .message, .message {{
  background-color: {tile}; border: 1px solid {border}; border-radius: {p(m.notif_radius)};
  padding: {p(m.notif_pad * 0.7)}; color: {label}; box-shadow: none;
}}
.message:hover {{ background-color: {m.fill2}; }}
.message .message-title {{ font-weight: 700; color: {label}; }}
.message .message-body {{ color: {label}; }}
.message .message-header {{ color: {label2}; }}
.message .message-icon {{ icon-size: {p(m.notif_icon)}; }}
.message-notification-group .message-collapse-button, .message .message-header .message-close-button {{
  background-color: {tile}; color: {label2}; border-radius: 999px;
}}
.message-list-placeholder {{ color: {label3}; }}
/* macOS close button: a small frosted circle at the top-left corner (placed by the extension) */
.message .message-header .message-close-button.mak-corner-close {{
  width: 20px; height: 20px; min-width: 20px; min-height: 20px; padding: 0; margin: 0;
  background-color: {solid_bg}; color: {label}; border: 1px solid {border}; border-radius: 999px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.25);
}}
.message .message-header .message-close-button.mak-corner-close StIcon {{ icon-size: 10px; }}
.message .message-header .message-close-button.mak-corner-close:hover {{ background-color: {C.css(m.menu_solid, 1.0)}; color: {label}; }}
.message-list-controls .dnd-button {{ border-radius: 999px; }}
.message-list-clear-button {{ background-color: {tile}; color: {label}; border-radius: 999px; }}
""")

    # ---------- banners ----------
    w(f"""
.notification-banner, .notification-banner:hover, .notification-banner:focus {{
  background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(m.notif_radius)};
  box-shadow: {sh(m.glass.shadow)}; width: {p(m.notif_w)}; margin: 8px; padding: {p(m.notif_pad * 0.7)};
}}
.notification-banner .notification-button, .notification-banner .message-action-bin .button {{
  background-color: {m.fill2}; color: {label}; border-radius: 999px; padding: 4px 12px;
}}
""")

    # ---------- dialogs (alerts) ----------
    w(f"""
.modal-dialog {{
  background-color: {pop_bg}; color: {label}; border: 1px solid {border};
  border-radius: {p(m.alert_radius)}; padding: {p(m.alert_pad)}; box-shadow: {sh(m.alert_shadow)};
  min-width: {p(m.alert_w)};
}}
.modal-dialog .modal-dialog-content-box {{ margin: 8px 0; spacing: 8px; }}
.modal-dialog .message-dialog-title, .modal-dialog .headline {{ font-weight: 700; font-size: {p(m.font_size)}; text-align: center; }}
.modal-dialog .message-dialog-description {{ font-size: {p(m.font_small)}; text-align: center; color: {label}; }}
.modal-dialog .modal-dialog-button-box {{ spacing: {p(m.alert_btn_gap)}; padding: 0; background-color: transparent; border: none; }}
.modal-dialog .modal-dialog-button-box .modal-dialog-button {{
  min-height: {p(m.alert_btn_h - 8)}; padding: 4px 16px; border-radius: 999px; font-weight: 510;
  background-color: {m.alert_cancel_bg}; color: {m.alert_cancel_fg}; border: none; box-shadow: none;
}}
.modal-dialog .modal-dialog-button-box .modal-dialog-button:hover {{ background-color: {m.fill2}; }}
.modal-dialog .modal-dialog-button-box .modal-dialog-button:default,
.modal-dialog .modal-dialog-button-box .modal-dialog-button:focus {{ background-color: {m.alert_preferred}; color: #ffffff; }}
.modal-dialog .modal-dialog-button-box .modal-dialog-button.destructive-action {{ background-color: {m.palette['red']}; color: #ffffff; }}
.modal-dialog StEntry, .prompt-dialog StEntry {{
  background-color: {m.field_bg}; border: 1px solid {m.field_border}; border-radius: {p(m.field_radius.get('regular', 6) if isinstance(m.field_radius, dict) else m.field_radius)};
  color: {label}; padding: 6px 8px;
}}
.modal-dialog StEntry:focus {{ border-color: {acc}; box-shadow: inset 0 0 0 2px {m.focus_ring}; }}
/* macOS text field on glass: faint fill, hairline, accent ring on focus (inset: St paints outer shadows under translucent fills) */
.modal-dialog StEntry, .prompt-dialog StEntry, .run-dialog StEntry.run-dialog-entry,
.prompt-dialog StEntry.prompt-dialog-password-entry {{
  background-color: {field_fill}; border: 1px solid {field_line}; border-radius: 9px;
  padding: 7px 10px; color: {label}; caret-color: {acc}; box-shadow: none;
  selection-background-color: {C.css(acc, 0.45)}; selected-color: {label};
}}
.modal-dialog StEntry:focus, .prompt-dialog StEntry:focus, .run-dialog StEntry.run-dialog-entry:focus,
.prompt-dialog StEntry.prompt-dialog-password-entry:focus {{
  border-color: {C.css(acc, 0.9)}; box-shadow: inset 0 0 0 2px {C.css(acc, 0.45)};
}}
.modal-dialog StEntry StLabel.hint-text, .run-dialog StEntry StLabel.hint-text {{ color: {label3}; }}
.end-session-dialog, .run-dialog {{ border-radius: {p(m.alert_radius)}; }}
""")

    # ---------- OSD, switcher, tooltips ----------
    w(f"""
.osd-window {{
  background-color: {hud_bg}; color: {label}; border: 1px solid {border};
  border-radius: 22px; box-shadow: {sh(m.mat_hud.shadow)}; padding: 12px 18px 14px;
  margin: 0 0 104px 0; min-width: 290px; spacing: 12px;  /* bottom centre, clear of the dock */
}}
/* Tahoe HUD: 13pt semibold title over a 4pt capsule track, white fill, no knob */
.osd-window .osd-monitor-label, .osd-window StLabel {{ font-size: 13px; font-weight: 600; color: {label}; }}
.osd-window StIcon {{ icon-size: 18px; color: {label}; }}
.osd-window .level {{ height: 4px; -barlevel-height: 4px; -barlevel-background-color: {m.slider_track_bg}; -barlevel-active-background-color: {label}; -barlevel-overdrive-color: {m.palette.get('red', '#ff3b30') if isinstance(m.palette, dict) else '#ff3b30'}; }}
.switcher-list, .workspace-switcher {{
  background-color: {hud_bg}; border: 1px solid {border}; border-radius: {p(m.window_radius)};
  box-shadow: {sh(m.mat_hud.shadow)}; padding: 14px; color: {label};
}}
.switcher-list .item-box {{ border-radius: {p(m.window_radius_panel)}; padding: 8px; color: {label}; }}
.switcher-list .item-box StLabel, .switcher-list .item-box:selected StLabel {{ color: {label}; text-shadow: none; font-size: 12px; font-weight: 500; }}
.switcher-list .item-box:selected {{ background-color: {m.fill2}; color: {label}; }}
.switcher-list .item-box:outlined {{ border: 2px solid {m.fill2}; }}
.switcher-arrow {{ color: {label2}; }}
{_mojave_switcher(m)}
/* Spotlight: the same material as every other shell surface (shape from its own CSS) */
.spotlight-material {{ background-color: {menu_bg}; border: 1px solid {border}; box-shadow: {sh(m.menu_shadow)}; background-image: none; }}
.spotlight-container {{ background-color: transparent; box-shadow: none; }}
.dash-label, .tooltip {{
  background-color: {solid_bg}; color: {label}; border: 1px solid {border};
  border-radius: {p(m.tooltip_radius)}; padding: {p(m.tooltip_pad_v)} {p(m.tooltip_pad)}; font-size: {p(m.tooltip_font)};
  font-weight: 400; box-shadow: none;
}}
.resize-popup, .window-caption {{ background-color: {hud_bg}; color: {label}; border-radius: 999px; border: 1px solid {border}; }}
.screenshot-ui-panel {{ background-color: {hud_bg}; border-radius: {p(m.window_radius)}; border: 1px solid {border}; }}
""")
    if inner_edge:
        # St paints an inset shadow inside the border and follows the corner radius.
        out.append(f""".popup-menu-content, .candidate-popup-content, .quick-settings, .datemenu-popover,
.notification-banner, .notification-banner:hover, .notification-banner:focus, .modal-dialog,
.osd-window, .switcher-list, .workspace-switcher, .spotlight-material, .resize-popup,
.window-caption, .screenshot-ui-panel {{ box-shadow: inset 0 0 0 1px {inner_edge}; }}""")
    return _important("\n".join(out)) + "\n"


def _mojave_switcher(m):
    """Mojave's Cmd-Tab panel is a near-solid dark (or light) slab, not clear glass: make
    both Alt+Tab lists (apps and the window thumbnails) opaque enough to read on their own."""
    if getattr(m, "version", "") != "mojave":
        return ""
    bg = "rgba(36,36,36,0.94)" if m.dark else "rgba(236,236,236,0.94)"
    edge = "rgba(255,255,255,0.12)" if m.dark else "rgba(0,0,0,0.12)"
    sel = "rgba(255,255,255,0.14)" if m.dark else "rgba(0,0,0,0.1)"
    return (f".switcher-popup .switcher-list, .switcher-list, .liquid-glass-transparent .switcher-list, "
            f".switcher-list.liquid-glass-transparent {{ background-color: {bg}; border: 1px solid {edge}; "
            f"border-radius: 12px; }}\n"
            f".switcher-list .item-box {{ border-radius: 8px; }}\n"
            f".switcher-list .item-box:selected, .liquid-glass-transparent .switcher-list .item-box:selected "
            f"{{ background-color: {sel}; border: none; }}")


def _important(css):
    """mak's legacy extension stylesheet uses !important everywhere; outrank it."""
    import re

    def fix(block):
        decls = [d.strip() for d in block.group(2).split(";")]
        decls = [d if (not d or "!important" in d or d.startswith("/*")) else d + " !important" for d in decls]
        return block.group(1) + "{ " + "; ".join(d for d in decls if d) + "; }"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", fix, css)
