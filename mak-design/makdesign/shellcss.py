"""GNOME Shell (St) stylesheet generated from the same tokens as the GTK themes.

St differences from GTK CSS: no variables, a single box-shadow, no media queries. So we emit
one file per appearance (shell-light.css / shell-dark.css) and the extension loads the right
one for the current color-scheme.
"""
from . import color as C
from .tokens import resolve


def _one(shadow):
    """St draws only one box-shadow: keep the first, widest layer."""
    if not shadow or shadow == "none":
        return "none"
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
    menu_bg = C.css(m.menu_solid, 0.97)
    pop_bg = C.css(m.popover_solid, 0.97)
    hud_bg = C.css(m.menu_solid, 0.92)
    border = m.mat_menu.border
    sel_fg = "#ffffff"
    row_h = m.menu_row_h
    row_pad_v = max(0.0, (row_h - m.menu_font * 1.25) / 2)
    row_pad_h = max(0.0, m.menu_text_x - m.menu_row_inset)
    label, label2, label3 = m.label, m.label2, m.label3
    sep = m.menu_sep
    tile = "rgba(255,255,255,0.08)" if dark else "rgba(255,255,255,0.55)"
    tile_border = "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.05)"
    mb_fg = {"light": "#ffffff", "dark": "rgba(0,0,0,0.85)"}.get((prefs or {}).get("menubar_text"), m.menubar_fg)
    mb_sel = "rgba(255,255,255,0.18)" if mb_fg == "#ffffff" else "rgba(0,0,0,0.1)"
    mb_shadow = "text-shadow: 0 1px 2px rgba(0,0,0,0.25);" if mb_fg == "#ffffff" else ""
    out = []
    w = out.append

    w(f"/* mak design engine: macOS {m.macos} ({version}, {mode}). Generated; do not edit. */")
    w(f"stage {{ color: {label}; }}")

    # ---------- menu bar ----------
    w(f"""
#panel, #panel:overview, #panel.unlock-screen, #panel.login-screen {{
  background-color: transparent; height: {p(m.menubar_h)}; font-size: {p(m.menubar_font)};
  font-weight: {m.menubar_weight}; box-shadow: none; border: none;
}}
#panel .panel-button {{
  color: {mb_fg}; font-weight: {m.menubar_weight}; border: none; box-shadow: none;
  border-radius: {p(m.menubar_item_radius)}; margin: {p((m.menubar_h - m.menubar_item_h) / 2)} 0;
  -natural-hpadding: {p(m.menubar_pad)}; -minimum-hpadding: {p(m.menubar_pad * 0.6)};
  background-color: transparent; transition-duration: 120ms; {mb_shadow}
}}
#panel .panel-button:hover {{ background-color: {mb_sel}; box-shadow: none; }}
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
#panel .panel-button#panelActivities .workspace-dot {{ background-color: {mb_fg}; }}
""")

    # ---------- menus ----------
    w(f"""
.popup-menu-boxpointer, .candidate-popup-boxpointer {{ -arrow-rise: 6px; -arrow-base: 0; -arrow-border-radius: {p(m.menu_radius)}; }}
.popup-menu {{ min-width: 13em; color: {label}; }}
.popup-menu-content, .candidate-popup-content {{
  background-color: {menu_bg}; color: {label}; border: 1px solid {border};
  border-radius: {p(m.menu_radius)}; padding: {p(m.menu_pad_v)} {p(m.menu_row_inset)};
  box-shadow: {_one(m.menu_shadow)};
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
.popup-separator-menu-item .popup-separator-menu-item-separator {{ height: 1px; background-color: {sep}; margin: 0; }}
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
    qs_r = max(m.popover_radius, 20)
    w(f"""
.quick-settings {{
  background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(qs_r + 6)};
  padding: 12px; box-shadow: {_one(m.popover_shadow)};
}}
.quick-settings-grid {{ spacing-rows: 10px; spacing-columns: 10px; }}
.quick-toggle, .quick-menu-toggle .quick-toggle {{
  border-radius: {p(m.menu_radius + 3)}; min-height: 3.2em; background-color: {tile}; color: {label};
  border: 1px solid {tile_border}; box-shadow: none; font-weight: 600;
}}
.quick-toggle:hover {{ background-color: {m.fill2}; }}
.quick-toggle:checked, .quick-toggle:checked:hover {{ background-color: {acc}; color: #ffffff; border-color: transparent; }}
.quick-toggle .quick-toggle-subtitle {{ font-weight: 400; color: {label2}; }}
.quick-toggle:checked .quick-toggle-subtitle {{ color: rgba(255,255,255,0.8); }}
.quick-menu-toggle .quick-toggle-arrow {{ border-radius: 0 {p(m.menu_radius + 3)} {p(m.menu_radius + 3)} 0; background-color: transparent; }}
.quick-menu-toggle .quick-toggle-arrow:checked {{ background-color: rgba(0,0,0,0.12); }}
.quick-toggle-menu {{
  background-color: {menu_bg}; border: 1px solid {border}; border-radius: {p(qs_r)}; padding: 8px;
  box-shadow: none; color: {label};
}}
.quick-toggle-menu .header .title {{ font-weight: 700; }}
.quick-toggle-menu .header .icon {{ background-color: {acc}; color: #ffffff; border-radius: 999px; }}
.quick-slider .slider-bin {{ background-color: {tile}; border: 1px solid {tile_border}; border-radius: {p(m.menu_radius + 3)}; padding: 8px 10px; }}
.quick-slider .slider-bin:focus {{ box-shadow: inset 0 0 0 2px {m.focus_ring} !important; }}
.quick-settings .icon-button, .quick-settings-system-item .icon-button {{
  background-color: {tile}; color: {label}; border: 1px solid {tile_border}; border-radius: 999px;
}}
.quick-settings .icon-button:hover {{ background-color: {m.fill2}; }}
""")

    # ---------- calendar / notification center ----------
    w(f"""
.datemenu-popover {{ background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(qs_r + 6)}; box-shadow: {_one(m.popover_shadow)}; }}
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
.calendar .calendar-day-heading {{ color: {label2}; font-weight: 600; }}
.calendar .calendar-month-header .calendar-month-label {{ font-weight: 700; color: {label}; }}
.message-list .message, .message {{
  background-color: {m.notif_bg}; border: 1px solid {border}; border-radius: {p(m.notif_radius)};
  padding: {p(m.notif_pad * 0.7)}; color: {label}; box-shadow: none;
}}
.message:hover {{ background-color: {tile}; }}
.message .message-title {{ font-weight: 700; color: {label}; }}
.message .message-body {{ color: {label}; }}
.message .message-header {{ color: {label2}; }}
.message .message-icon {{ icon-size: {p(m.notif_icon)}; }}
.message-notification-group .message-collapse-button, .message .message-header .message-close-button {{
  background-color: {tile}; color: {label2}; border-radius: 999px;
}}
.message-list-placeholder {{ color: {label3}; }}
.message-list-controls .dnd-button {{ border-radius: 999px; }}
.message-list-clear-button {{ background-color: {tile}; color: {label}; border-radius: 999px; }}
""")

    # ---------- banners ----------
    w(f"""
.notification-banner, .notification-banner:hover, .notification-banner:focus {{
  background-color: {pop_bg}; border: 1px solid {border}; border-radius: {p(m.notif_radius)};
  box-shadow: {_one(m.glass.shadow)}; width: {p(m.notif_w)}; margin: 8px; padding: {p(m.notif_pad * 0.7)};
}}
.notification-banner .notification-button, .notification-banner .message-action-bin .button {{
  background-color: {m.fill2}; color: {label}; border-radius: 999px; padding: 4px 12px;
}}
""")

    # ---------- dialogs (alerts) ----------
    w(f"""
.modal-dialog {{
  background-color: {pop_bg}; color: {label}; border: 1px solid {border};
  border-radius: {p(m.alert_radius)}; padding: {p(m.alert_pad)}; box-shadow: {_one(m.alert_shadow)};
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
.end-session-dialog, .run-dialog {{ border-radius: {p(m.alert_radius)}; }}
""")

    # ---------- OSD, switcher, tooltips ----------
    w(f"""
.osd-window {{
  background-color: {hud_bg}; color: {label}; border: 1px solid {m.mat_hud.border};
  border-radius: {p(m.notif_radius + 4)}; box-shadow: {_one(m.mat_hud.shadow)}; padding: 12px 16px; margin-bottom: 4em;
}}
.osd-window .level {{ -barlevel-height: {p(m.slider_track)}; -barlevel-background-color: {m.slider_track_bg}; -barlevel-active-background-color: {label}; -barlevel-overdrive-color: {m.palette.get('red', '#ff3b30') if isinstance(m.palette, dict) else '#ff3b30'}; }}
.switcher-list, .workspace-switcher {{
  background-color: {hud_bg}; border: 1px solid {m.mat_hud.border}; border-radius: {p(m.window_radius)};
  box-shadow: {_one(m.mat_hud.shadow)}; padding: 14px; color: {label};
}}
.switcher-list .item-box {{ border-radius: {p(m.window_radius_panel)}; padding: 8px; }}
.switcher-list .item-box:selected {{ background-color: {m.fill2}; color: {label}; }}
.switcher-list .item-box:outlined {{ border: 2px solid {m.fill2}; }}
.switcher-arrow {{ color: {label2}; }}
.dash-label, .tooltip {{
  background-color: {m.tooltip_bg}; color: {m.tooltip_fg}; border: 1px solid {border};
  border-radius: {p(m.tooltip_radius)}; padding: {p(m.tooltip_pad_v)} {p(m.tooltip_pad)}; font-size: {p(m.tooltip_font)};
  font-weight: 400; box-shadow: none;
}}
.resize-popup, .window-caption {{ background-color: {hud_bg}; color: {label}; border-radius: 999px; border: 1px solid {m.mat_hud.border}; }}
.screenshot-ui-panel {{ background-color: {hud_bg}; border-radius: {p(m.window_radius)}; border: 1px solid {m.mat_hud.border}; }}
""")
    return _important("\n".join(out)) + "\n"


def _important(css):
    """mak's legacy extension stylesheet uses !important everywhere; outrank it."""
    import re

    def fix(block):
        decls = [d.strip() for d in block.group(2).split(";")]
        decls = [d if (not d or "!important" in d or d.startswith("/*")) else d + " !important" for d in decls]
        return block.group(1) + "{ " + "; ".join(d for d in decls if d) + "; }"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", fix, css)
