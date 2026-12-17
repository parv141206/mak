"""Shell tokens for the mak GNOME Shell extension (~/.config/mak/design.json).

The extension reads this file (and watches it) so the menu bar, dock, shell menus,
Quick Settings, notifications, OSDs and the Liquid Glass renderer use the same numbers as
the GTK themes.
"""
import json
import os

from . import color as C
from .tokens import resolve


def _mode(m):
    c = C.css
    return {
        "accent": m.accent, "label": c(m.label), "label2": c(m.label2), "label3": c(m.label3),
        "separator": c(m.separator), "window_bg": c(m.window_bg), "fill": c(m.fill), "fill2": c(m.fill2),
        "palette": m.palette,
        "menu": {"fill": m.mat_menu.fill, "border": c(m.mat_menu.border), "highlight": c(m.mat_menu.highlight),
                 "shadow": m.mat_menu.shadow, "blur": m.mat_menu.blur, "separator": c(m.menu_sep),
                 "shortcut": c(m.menu_shortcut)},
        "popover": {"fill": m.mat_popover.fill, "border": c(m.mat_popover.border),
                    "highlight": c(m.mat_popover.highlight), "shadow": m.mat_popover.shadow},
        "glass": {"fill": m.glass.fill, "border": c(m.glass.border), "highlight": c(m.glass.highlight),
                  "shadow": m.glass.shadow, "blur": m.glass.blur},
        "glass_clear": {"fill": m.glass_clear.fill, "border": c(m.glass_clear.border),
                        "highlight": c(m.glass_clear.highlight)},
        "hud": {"fill": m.mat_hud.fill, "border": c(m.mat_hud.border), "highlight": c(m.mat_hud.highlight),
                "blur": m.mat_hud.blur},
        "dock": {"bg": c(m.dock_bg), "border": c(m.dock_border)},
        "tooltip": {"bg": c(m.tooltip_bg), "fg": c(m.tooltip_fg)},
        "switch_off": c(m.switch_off), "slider_track": c(m.slider_track_bg),
        "control_bg": c(m.btn_bg), "selection": m.accent,
    }


def tokens(version, prefs=None):
    L, D = resolve(version, "light", prefs), resolve(version, "dark", prefs)
    g = L
    return {
        "version": version, "macos": g.macos,
        "glass_level": g.glass_level,
        "font": {"family": g.font_family, "size": g.font_size, "small": g.font_small},
        "window": {"radius": g.window_radius},
        "traffic_lights": {"d": g.tl_d, "gap": g.tl_gap, "close": g.tl_close, "min": g.tl_min, "zoom": g.tl_zoom},
        "menubar": {"height": g.menubar_h, "item_radius": g.menubar_item_radius, "item_pad": g.menubar_pad,
                    "font": g.menubar_font},
        "dock": {"height": g.dock_h, "icon": g.dock_icon, "radius": g.dock_radius, "pad": g.dock_pad,
                 "spacing": g.dock_spacing},
        "menu": {"radius": g.menu_radius, "pad_v": g.menu_pad_v, "pad_h": g.menu_row_inset, "text_x": g.menu_text_x, "row_h": g.menu_row_h,
                 "row_radius": g.menu_row_radius, "row_inset": g.menu_row_inset, "font": g.menu_font},
        "popover": {"radius": g.popover_radius},
        "notification": {"width": g.notif_w, "radius": g.notif_radius, "pad": g.notif_pad},
        "alert": {"width": g.alert_w, "radius": g.alert_radius, "button_h": g.alert_btn_h},
        "switch": {"w": g.switch_w, "h": g.switch_h, "knob": g.knob, "knob_w": g.knob_w},
        "slider": {"track": g.slider_track, "knob_w": g.slider_knob_w, "knob_h": g.slider_knob_h},
        "button": {"h": g.btn_h["regular"], "radius": g.btn_radius["regular"], "large_h": g.btn_h["large"]},
        "group": {"radius": g.group_radius},
        "light": _mode(L), "dark": _mode(D),
    }


def _atomic(path, text):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def write(version, prefs, path):
    """Write design.json plus shell-light.css / shell-dark.css next to it.

    design.json is written last: the extension watches it and reloads the CSS on change.
    """
    from . import shellcss
    d = os.path.dirname(path)
    os.makedirs(d, exist_ok=True)
    for mode in ("light", "dark"):
        _atomic(os.path.join(d, f"shell-{mode}.css"), shellcss.emit(version, mode, prefs))
    _atomic(path, json.dumps(tokens(version, prefs), indent=1))
