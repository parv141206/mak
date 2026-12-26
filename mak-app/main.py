# SPDX-License-Identifier: GPL-3.0-or-later
# Mak Settings: a macOS System Settings–style control center for the Mak desktop.
# GTK 4 + libadwaita. The window is themed by mak-design's generated stylesheet,
# so it sticks to stock widgets and style classes; only the category icons and
# the preview pickers carry app CSS.

import math
import os
import subprocess
import sys

import gi

gi.require_version('Gtk', '4.0')
gi.require_version('Adw', '1')
gi.require_version('Gio', '2.0')
from gi.repository import Adw, Gdk, Gio, GLib, GObject, Gtk

from settings_bridge import MakSettingsBridge
import theme_manager

APP_DIR = os.path.dirname(os.path.abspath(__file__))
DESIGN_DIR = os.path.abspath(os.path.join(APP_DIR, "..", "mak-design"))

try:  # real macOS tokens for the preview drawings, when the engine is around
    sys.path.insert(0, DESIGN_DIR)
    from makdesign.tokens import resolve as _resolve_tokens
except Exception:  # pragma: no cover - previews fall back to built-in colours
    _resolve_tokens = None

# Apple's accent swatches (System Settings › Appearance), mapped to GNOME accent keys.
ACCENTS = [
    ("blue", "Blue", "#0088ff"),
    ("purple", "Purple", "#a550a7"),
    ("pink", "Pink", "#f74f9e"),
    ("red", "Red", "#e0383e"),
    ("orange", "Orange", "#f7821b"),
    ("yellow", "Yellow", "#ffc600"),
    ("green", "Green", "#62ba46"),
    ("slate", "Graphite", "#8c8c8c"),
]
if _resolve_tokens:  # use the exact swatches the engine will apply
    try:
        from makdesign.tokens import APPLE_FOR_GNOME as _A4G
        _pal = _resolve_tokens("tahoe", "light", {}).palette
        ACCENTS = [(k, n, _pal.get(_A4G.get(k, k), c)) for k, n, c in ACCENTS]
    except Exception:
        pass
ACCENT_HEX = {k: c for k, _n, c in ACCENTS}
ACCENT_HEX["teal"] = "#00c3d0"

# Category icon colours (macOS System Settings palette).
TINTS = {
    "gray": ("#a2a2a7", "#86868b"),
    "graphite": ("#4a4a4f", "#1d1d1f"),
    "blue": ("#3b9bff", "#0a74f0"),
    "cyan": ("#5ac8fa", "#1ea7e4"),
    "indigo": ("#7d78f0", "#5650d6"),
    "purple": ("#c46ee6", "#9d3fcf"),
    "green": ("#5fd47a", "#2fb350"),
    "orange": ("#ffaa3b", "#f2841a"),
    "red": ("#ff6b64", "#ec3b33"),
}

# tag, title, icon, tint, section
CATEGORIES = [
    ("general", "General", "emblem-system-symbolic", "gray", 0),
    ("appearance", "Appearance", "preferences-desktop-appearance-symbolic", "graphite", 1),
    ("glass", "Liquid Glass", "weather-clear-night-symbolic", "cyan", 1),
    ("menubar", "Menu Bar", "focus-top-bar-symbolic", "blue", 1),
    ("controlcenter", "Control Center", "view-grid-symbolic", "gray", 1),
    ("dock", "Dock", "view-app-grid-symbolic", "indigo", 2),
    ("windows", "Desktop & Windows", "focus-windows-symbolic", "orange", 2),
    ("spotlight", "Spotlight", "system-search-symbolic", "purple", 2),
    ("lock", "Lock Screen", "system-lock-screen-symbolic", "red", 2),
]

APP_CSS = """
.mak-cat-icon { min-width: 22px; min-height: 22px; border-radius: 6px; color: #ffffff;
  box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.08); }
.mak-cat-icon image, .navigation-sidebar > row .mak-cat-icon image,
.navigation-sidebar > row:selected .mak-cat-icon image { color: #ffffff; -gtk-icon-size: 14px; }
.mak-cat-icon.large { min-width: 64px; min-height: 64px; border-radius: 15px; }
.mak-cat-icon.large image { -gtk-icon-size: 38px; }
%(tints)s
.navigation-sidebar > row.mak-identity { min-height: 52px; }
.mak-identity-name { font-weight: 600; }
.navigation-sidebar > row .mak-row-label { font-weight: inherit; }

.mak-sidebar-search { margin: 2px 10px 8px 10px; }

.mak-choice, .mak-choice:hover, .mak-choice:active, .mak-choice:checked {
  background: none; box-shadow: none; padding: 0; min-height: 0; min-width: 0; border-radius: 10px; }
.mak-choice .mak-thumb { border-radius: 9px; outline: 3px solid transparent; outline-offset: 1px; }
.mak-choice.selected .mak-thumb { outline-color: var(--accent-bg-color); }
.mak-choice:focus-visible .mak-thumb { outline-color: color-mix(in srgb, var(--accent-bg-color) 50%%, transparent); }
.mak-choice .mak-choice-title { font-weight: 500; }
.mak-choice.selected .mak-choice-title { font-weight: 700; }
.mak-chooser { padding: 14px 10px 10px 10px; }

button.mak-accent { min-width: 18px; min-height: 18px; padding: 0; border-radius: 999px;
  box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.18); background-image: none; }
button.mak-accent:hover { filter: brightness(1.08); }
button.mak-accent .mak-accent-dot { min-width: 6px; min-height: 6px; border-radius: 999px; background: #ffffff; opacity: 0; }
button.mak-accent.selected .mak-accent-dot { opacity: 1; }
button.mak-accent.selected { box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.18), 0 0 0 2px color-mix(in srgb, currentColor 0%%, transparent); }
%(accents)s

row.spin spinbutton { background: none; box-shadow: none; outline: none; min-height: 0; padding: 0; }
row.spin spinbutton > text { min-width: 0; min-height: 22px; margin: 0 6px 0 0; padding: 0 7px; border-radius: 6px;
  background-color: var(--mak-field-bg, transparent); box-shadow: 0 0 0 1px var(--mak-field-border, transparent); }
row.spin spinbutton > button { min-width: 24px; min-height: 24px; padding: 0; margin-left: 4px; border-radius: 999px; }
.mak-hero { padding: 6px 0 14px 0; }
.mak-scale-label { font-size: 11px; }
.mak-page-title { font-weight: 700; }
"""


def _tint_css():
    out = []
    for name, (top, bottom) in TINTS.items():
        out.append(".mak-cat-icon.tint-%s { background: linear-gradient(to bottom, %s, %s); }" % (name, top, bottom))
    return "\n".join(out)


def _accent_css():
    return "\n".join("button.mak-accent.accent-%s { background-color: %s; }" % (k, c) for k, _n, c in ACCENTS)


# ── drawing helpers ─────────────────────────────────────────────────────────

def _rgba(spec, fallback="#808080"):
    c = Gdk.RGBA()
    if not spec or not c.parse(spec):
        c.parse(fallback)
    return c


def _src(cr, spec, alpha=1.0):
    c = _rgba(spec) if isinstance(spec, str) else spec
    cr.set_source_rgba(c.red, c.green, c.blue, c.alpha * alpha)


def _rrect(cr, x, y, w, h, r):
    r = max(0.0, min(r, w / 2.0, h / 2.0))
    cr.new_sub_path()
    cr.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    cr.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    cr.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    cr.close_path()


def _shadow(cr, x, y, w, h, r, strength=0.18, spread=6):
    for i in range(spread, 0, -1):
        cr.set_source_rgba(0, 0, 0, strength / (spread * 1.6))
        _rrect(cr, x - i * 0.5, y - i * 0.5 + i * 0.4, w + i, h + i, r + i * 0.5)
        cr.fill()


_FALLBACK = {
    False: dict(content_bg="#ffffff", sidebar_bg="#f2f2f2", sidebar_sel="rgba(0,0,0,0.07)", label="rgba(0,0,0,0.85)",
                label2="rgba(0,0,0,0.5)", label3="rgba(0,0,0,0.25)", tb_bg="#fafafa", separator="rgba(0,0,0,0.1)",
                group_bg="rgba(0,0,0,0.035)", tl_close="#ff736a", tl_min="#ffcc00", tl_zoom="#19c332"),
    True: dict(content_bg="#1e1e1e", sidebar_bg="#262628", sidebar_sel="rgba(255,255,255,0.1)", label="rgba(255,255,255,0.85)",
               label2="rgba(255,255,255,0.55)", label3="rgba(255,255,255,0.25)", tb_bg="#2f2f31",
               separator="rgba(255,255,255,0.1)", group_bg="rgba(255,255,255,0.05)",
               tl_close="#ff736a", tl_min="#ffcc00", tl_zoom="#19c332"),
}
_token_cache = {}


def _tokens(version, dark, accent):
    key = (version, dark, accent)
    if key not in _token_cache:
        t = dict(_FALLBACK[dark])
        t["accent"] = ACCENT_HEX.get(accent, "#0088ff")
        if _resolve_tokens:
            try:
                m = _resolve_tokens(version, "dark" if dark else "light", {"accent": accent})
                for k in list(t):
                    v = getattr(m, k, None)
                    if isinstance(v, str):
                        t[k] = v
            except Exception as e:
                print(f"[UI] token preview fallback: {e}")
        _token_cache[key] = t
    return _token_cache[key]


def _wallpaper(cr, w, h, version, dark):
    """A soft abstract backdrop in each release's colours (drawn, not Apple's image)."""
    if version == "mojave":
        stops = [(0, "#0e1a33"), (0.55, "#2c3a5e"), (1, "#7a6a7f")] if dark else \
                [(0, "#9fb6d4"), (0.5, "#d8b48c"), (1, "#a8744f")]
    elif version == "goldengate":
        stops = [(0, "#1d2a4a"), (0.55, "#7a3b2e"), (1, "#e08a3c")] if dark else \
                [(0, "#f6c58a"), (0.5, "#ef8f5a"), (1, "#c0504a")]
    else:
        stops = [(0, "#0b1f3f"), (0.6, "#1d4f8f"), (1, "#3b83c4")] if dark else \
                [(0, "#bfe3ff"), (0.55, "#6fb3f2"), (1, "#2f7fd6")]
    import cairo
    g = cairo.LinearGradient(0, 0, w * 0.4, h)
    for off, col in stops:
        c = _rgba(col)
        g.add_color_stop_rgb(off, c.red, c.green, c.blue)
    cr.set_source(g)
    cr.paint()
    # a gentle wave of light across the middle
    g2 = cairo.RadialGradient(w * 0.75, h * 0.15, 0, w * 0.75, h * 0.15, w * 0.8)
    g2.add_color_stop_rgba(0, 1, 1, 1, 0.28 if not dark else 0.12)
    g2.add_color_stop_rgba(1, 1, 1, 1, 0)
    cr.set_source(g2)
    cr.paint()


def _traffic(cr, x, y, d, gap, t):
    for i, col in enumerate((t["tl_close"], t["tl_min"], t["tl_zoom"])):
        _src(cr, col)
        cr.arc(x + d / 2 + i * (d + gap), y + d / 2, d / 2, 0, 2 * math.pi)
        cr.fill()


def draw_version_preview(cr, w, h, version, dark, accent):
    """Miniature macOS window showing each release's signature."""
    t = _tokens(version, dark, accent)
    _wallpaper(cr, w, h, version, dark)
    gg = version in ("goldengate", "mojave")   # edge-to-edge sidebar, no floating capsules

    wx, wy = w * 0.09, h * 0.12
    ww, wh = w * 0.86, h * 0.80
    wr = 2.5 if version == "mojave" else 9.0   # 26px (6px Mojave) corners at ~1/3 scale
    _shadow(cr, wx, wy, ww, wh, wr, 0.35 if dark else 0.22, 7)
    _src(cr, t["content_bg"])
    _rrect(cr, wx, wy, ww, wh, wr)
    cr.fill()
    cr.save()
    _rrect(cr, wx, wy, ww, wh, wr)
    cr.clip()

    sbw = ww * 0.33
    tl_d, tl_gap = 4.6, 2.9
    rows = 6
    if not gg:
        # Tahoe: sidebar is a floating inset card; traffic lights live inside it.
        ins = 3.2
        sx, sy, sw_, sh = wx + ins, wy + ins, sbw, wh - 2 * ins
        _shadow(cr, sx, sy, sw_, sh, 6.5, 0.22 if not dark else 0.4, 5)
        _src(cr, t["sidebar_bg"] if dark else "#f4f5f7")
        _rrect(cr, sx, sy, sw_, sh, 6.5)
        cr.fill()
        _src(cr, "rgba(0,0,0,0.07)" if not dark else "rgba(255,255,255,0.10)")
        cr.set_line_width(0.6)
        _rrect(cr, sx + 0.3, sy + 0.3, sw_ - 0.6, sh - 0.6, 6.3)
        cr.stroke()
        _traffic(cr, sx + 5.5, sy + 5.5, tl_d, tl_gap, t)
        ry = sy + 18
        for i in range(rows):
            if i == 1:
                _src(cr, t["sidebar_sel"])
                _rrect(cr, sx + 3, ry - 2.4, sw_ - 6, 9.6, 3.2)
                cr.fill()
            _src(cr, t["label2"])                      # monochrome glyphs
            _rrect(cr, sx + 6, ry, 4.8, 4.8, 1.4)
            cr.fill()
            _src(cr, t["label3"])
            _rrect(cr, sx + 13.5, ry + 1.2, sw_ * (0.42 if i % 2 else 0.55), 2.4, 1.2)
            cr.fill()
            ry += 11.5
        cx = sx + sw_ + 5
    else:
        # Golden Gate: edge-to-edge sidebar, hairline divider, accent-tinted icons.
        _src(cr, t["sidebar_bg"])
        cr.rectangle(wx, wy, sbw + 3, wh)
        cr.fill()
        _src(cr, t["separator"])
        cr.rectangle(wx + sbw + 3, wy, 0.7, wh)
        cr.fill()
        _traffic(cr, wx + 6.5, wy + 6.5, tl_d, tl_gap, t)
        ry = wy + 20
        for i in range(rows):
            if i == 1:
                _src(cr, t["sidebar_sel"])
                _rrect(cr, wx + 4, ry - 2.4, sbw - 5, 9.6, 3.2)
                cr.fill()
            _src(cr, t["accent"])
            _rrect(cr, wx + 7, ry, 4.8, 4.8, 1.4)
            cr.fill()
            _src(cr, t["label3"])
            _rrect(cr, wx + 14.5, ry + 1.2, sbw * (0.42 if i % 2 else 0.55), 2.4, 1.2)
            cr.fill()
            ry += 11.5
        cx = wx + sbw + 8

    right = wx + ww - 5
    ty = wy + 5
    if not gg:
        # glass capsules float over the content
        def capsule(x, wd):
            _shadow(cr, x, ty, wd, 9.5, 4.75, 0.08 if not dark else 0.2, 3)
            _src(cr, t["tb_bg"])
            _rrect(cr, x, ty, wd, 9.5, 4.75)
            cr.fill()
            _src(cr, "rgba(255,255,255,0.7)" if not dark else "rgba(255,255,255,0.10)")
            cr.set_line_width(0.5)
            _rrect(cr, x + 0.25, ty + 0.25, wd - 0.5, 9.0, 4.5)
            cr.stroke()
        capsule(cx, 17)                                   # back / forward
        for k in range(2):
            _src(cr, t["label2"])
            cr.arc(cx + 5 + k * 7, ty + 4.75, 1.3, 0, 2 * math.pi)
            cr.fill()
        _src(cr, t["label"])
        _rrect(cr, cx + 21, ty + 3.6, 18, 2.4, 1.2)
        cr.fill()
        capsule(right - 9.5, 9.5)
        capsule(right - 37, 24)
        for k in range(3):
            _src(cr, t["label2"])
            cr.arc(right - 31 + k * 6.3, ty + 4.75, 1.3, 0, 2 * math.pi)
            cr.fill()
        _src(cr, t["label2"])
        cr.arc(right - 4.75, ty + 4.75, 1.3, 0, 2 * math.pi)
        cr.fill()
        content_top = ty + 15
    else:
        # one uniform toolbar: identical borderless items on a hairline-ruled bar
        bar_h = 15.5
        _src(cr, t["separator"])
        cr.rectangle(wx + sbw + 3.7, wy + bar_h, ww - sbw, 0.6)
        cr.fill()
        _src(cr, t["label"])
        _rrect(cr, cx, wy + 6.2, 20, 2.6, 1.3)
        cr.fill()
        for k in range(5):
            x = right - 6 - k * 10
            _src(cr, t["group_bg"])
            _rrect(cr, x - 3.8, wy + 3.8, 7.6, 7.6, 2.2)
            cr.fill()
            _src(cr, t["label2"])
            cr.arc(x, wy + 7.6, 1.4, 0, 2 * math.pi)
            cr.fill()
        content_top = wy + bar_h + 5

    # content: two grouped-form cards
    gx, gw = cx, right - cx
    for gh in (16, 22):
        _src(cr, t["group_bg"])
        _rrect(cr, gx, content_top, gw, gh, 4)
        cr.fill()
        for line in range(int(gh // 8)):
            yy = content_top + 4.5 + line * 8
            _src(cr, t["label3"])
            _rrect(cr, gx + 4, yy, gw * 0.35, 2.2, 1.1)
            cr.fill()
            _src(cr, t["accent"] if line == 0 else t["label3"])
            _rrect(cr, gx + gw - 11, yy - 0.8, 7.5, 4, 2)
            cr.fill()
        content_top += gh + 5
    cr.restore()
    # hairline window border
    _src(cr, "rgba(0,0,0,0.25)" if not dark else "rgba(255,255,255,0.18)")
    cr.set_line_width(0.5)
    _rrect(cr, wx + 0.25, wy + 0.25, ww - 0.5, wh - 0.5, wr)
    cr.stroke()


def draw_appearance_preview(cr, w, h, mode, version, accent):
    """Light / Dark / Auto thumbnails, like macOS's appearance picker."""
    def one(dark):
        t = _tokens(version, dark, accent)
        _wallpaper(cr, w, h, version, dark)
        wx, wy, ww, wh = w * 0.16, h * 0.2, w * 0.84, h * 0.8
        _src(cr, t["content_bg"])
        _rrect(cr, wx, wy, ww + 8, wh + 8, 6)
        cr.fill()
        _src(cr, t["sidebar_bg"])
        cr.save()
        _rrect(cr, wx, wy, ww + 8, wh + 8, 6)
        cr.clip()
        cr.rectangle(wx, wy, ww * 0.34, wh + 8)
        cr.fill()
        cr.restore()
        _traffic(cr, wx + 5, wy + 5, 4, 2.6, t)
        _src(cr, t["accent"])
        _rrect(cr, wx + ww * 0.44, wy + 8, ww * 0.3, 6, 3)
        cr.fill()
        for i in range(3):
            _src(cr, t["label3"])
            _rrect(cr, wx + 5, wy + 16 + i * 7, ww * 0.2, 2.4, 1.2)
            cr.fill()
            _rrect(cr, wx + ww * 0.44, wy + 19 + i * 7, ww * 0.45, 2.4, 1.2)
            cr.fill()

    if mode == "auto":
        cr.save()
        cr.move_to(0, 0); cr.line_to(w * 0.62, 0); cr.line_to(w * 0.38, h); cr.line_to(0, h); cr.close_path()
        cr.clip()
        one(False)
        cr.restore()
        cr.save()
        cr.move_to(w * 0.62, 0); cr.line_to(w, 0); cr.line_to(w, h); cr.line_to(w * 0.38, h); cr.close_path()
        cr.clip()
        one(True)
        cr.restore()
    else:
        one(mode == "dark")


# ── window ──────────────────────────────────────────────────────────────────

class MakAppWindow(Adw.ApplicationWindow):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.set_title("Mak Settings")
        self.set_default_size(860, 620)
        self.set_size_request(360, 400)
        self.set_icon_name("mak-app")

        self.bridge = MakSettingsBridge()
        self.iface = Gio.Settings.new("org.gnome.desktop.interface")
        self._index = []           # (tag, searchable text)
        self._history, self._hist_pos, self._navigating = [], -1, False
        self._previews = []
        self._legacy_widgets = []
        self._build_ui()

        Adw.StyleManager.get_default().connect("notify::dark", lambda *a: self._redraw_previews())
        self.iface.connect("changed::accent-color", lambda *a: self._on_accent_changed_externally())

    # ── layout ──────────────────────────────────────────────────────────
    def _build_ui(self):
        self.toast_overlay = Adw.ToastOverlay()
        self.set_content(self.toast_overlay)

        self.split = Adw.NavigationSplitView()
        self.split.set_min_sidebar_width(215)
        self.split.set_max_sidebar_width(215)
        self.split.set_sidebar_width_fraction(0.25)
        self.toast_overlay.set_child(self.split)

        bp = Adw.Breakpoint.new(Adw.BreakpointCondition.parse("max-width: 560sp"))
        bp.add_setter(self.split, "collapsed", True)
        self.add_breakpoint(bp)

        # sidebar
        side_tv = Adw.ToolbarView()
        side_hb = Adw.HeaderBar()
        side_hb.set_show_title(False)
        side_tv.add_top_bar(side_hb)

        side_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self.search = Gtk.SearchEntry(placeholder_text="Search")
        self.search.add_css_class("mak-sidebar-search")
        self.search.connect("search-changed", self._on_search)
        self.search.connect("activate", self._on_search_activate)
        self.search.set_key_capture_widget(self)
        side_box.append(self.search)

        self.nav_list = Gtk.ListBox()
        self.nav_list.add_css_class("navigation-sidebar")
        self.nav_list.set_header_func(self._nav_header)
        self.nav_list.set_filter_func(self._nav_filter)
        self.nav_list.connect("row-selected", self._on_nav_selected)
        self.nav_list.connect("row-activated", lambda *a: self.split.set_show_content(True))
        scroller = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER)
        scroller.set_child(self.nav_list)
        side_box.append(scroller)
        side_tv.set_content(side_box)
        self.split.set_sidebar(Adw.NavigationPage(title="Mak Settings", child=side_tv))

        # content
        content_tv = Adw.ToolbarView()
        content_hb = Adw.HeaderBar()
        content_hb.set_title_widget(Gtk.Box())
        nav_box = Gtk.Box()
        nav_box.add_css_class("linked")
        self.back_btn = Gtk.Button(icon_name="go-previous-symbolic", tooltip_text="Back")
        self.fwd_btn = Gtk.Button(icon_name="go-next-symbolic", tooltip_text="Forward")
        self.back_btn.connect("clicked", lambda *a: self._go_history(-1))
        self.fwd_btn.connect("clicked", lambda *a: self._go_history(1))
        nav_box.append(self.back_btn)
        nav_box.append(self.fwd_btn)
        content_hb.pack_start(nav_box)
        self.page_title = Gtk.Label(label="")
        self.page_title.add_css_class("heading")
        self.page_title.add_css_class("mak-page-title")
        content_hb.pack_start(self.page_title)
        content_tv.add_top_bar(content_hb)

        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE, transition_duration=120)
        content_tv.set_content(self.stack)
        self.content_page = Adw.NavigationPage(title="General", child=content_tv)
        self.split.set_content(self.content_page)

        self._build_sidebar()
        self._build_all_pages()
        self._select_tag("appearance")
        self.set_focus(None)
        GLib.idle_add(lambda: self.nav_list.grab_focus() and False)

    def _build_sidebar(self):
        self._rows = {}
        ident = Gtk.ListBoxRow()
        ident.add_css_class("mak-identity")
        ident.tag = "general"
        ident.section = -1
        box = Gtk.Box(spacing=10, margin_top=4, margin_bottom=4)
        logo = Gtk.Image.new_from_icon_name("mak-app")
        logo.set_pixel_size(36)
        box.append(logo)
        txt = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, valign=Gtk.Align.CENTER)
        name = Gtk.Label(label="Mak", xalign=0)
        name.add_css_class("mak-identity-name")
        sub = Gtk.Label(label="macOS for GNOME", xalign=0)
        sub.add_css_class("caption")
        sub.add_css_class("dimmed")
        txt.append(name)
        txt.append(sub)
        box.append(txt)
        ident.set_child(box)
        ident.search_text = "mak about version"
        self.nav_list.append(ident)

        for tag, title, icon, tint, section in CATEGORIES:
            row = Gtk.ListBoxRow()
            row.tag, row.section, row.search_text = tag, section, title.lower()
            box = Gtk.Box(spacing=8)
            box.append(self._cat_icon(icon, tint))
            lbl = Gtk.Label(label=title, xalign=0, hexpand=True)
            lbl.add_css_class("mak-row-label")
            box.append(lbl)
            row.set_child(box)
            self._rows[tag] = row
            self.nav_list.append(row)

    @staticmethod
    def _cat_icon(icon, tint, large=False):
        holder = Gtk.Box(halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER, hexpand=False, vexpand=False)
        holder.add_css_class("mak-cat-icon")
        holder.add_css_class("tint-" + tint)
        if large:
            holder.add_css_class("large")
        img = Gtk.Image.new_from_icon_name(icon)
        img.set_hexpand(True)
        img.set_vexpand(True)
        img.set_halign(Gtk.Align.CENTER)
        img.set_valign(Gtk.Align.CENTER)
        holder.append(img)
        return holder

    def _nav_header(self, row, before):
        if before is None or getattr(before, "section", 0) == getattr(row, "section", 0):
            row.set_header(None)
            return
        spacer = Gtk.Box()
        spacer.set_size_request(-1, 12)
        row.set_header(spacer)

    # ── search ──────────────────────────────────────────────────────────
    def _matches(self, tag, q):
        row = self._rows.get(tag)
        if row is not None and q in row.search_text:
            return True
        return any(t == tag and q in text for t, text in self._index)

    def _nav_filter(self, row):
        q = self.search.get_text().strip().lower()
        if not q:
            return True
        if row.section == -1:
            return q in row.search_text
        return self._matches(row.tag, q)

    def _on_search(self, entry):
        self.nav_list.invalidate_filter()
        self.nav_list.invalidate_headers()
        q = entry.get_text().strip().lower()
        cur = self.stack.get_visible_child_name()
        if q and cur and not self._matches(cur, q):
            for tag, *_ in CATEGORIES:
                if self._matches(tag, q):
                    self._select_tag(tag)
                    break

    def _on_search_activate(self, entry):
        self.split.set_show_content(True)

    # ── navigation ──────────────────────────────────────────────────────
    def _select_tag(self, tag):
        row = self._rows.get(tag)
        if row is not None:
            self.nav_list.select_row(row)

    def _on_nav_selected(self, listbox, row):
        if row is None:
            return
        tag = row.tag
        if row.section == -1:
            self.nav_list.unselect_row(row)
            self._select_tag("general")
            return
        self.stack.set_visible_child_name(tag)
        title = next(t for k, t, *_ in CATEGORIES if k == tag)
        self.page_title.set_label(title)
        self.content_page.set_title(title)
        if not self._navigating:
            del self._history[self._hist_pos + 1:]
            if not self._history or self._history[-1] != tag:
                self._history.append(tag)
            self._hist_pos = len(self._history) - 1
        self._update_history_buttons()

    def _go_history(self, step):
        pos = self._hist_pos + step
        if 0 <= pos < len(self._history):
            self._hist_pos = pos
            self._navigating = True
            self._select_tag(self._history[pos])
            self._navigating = False
        self._update_history_buttons()

    def _update_history_buttons(self):
        self.back_btn.set_sensitive(self._hist_pos > 0)
        self.fwd_btn.set_sensitive(self._hist_pos < len(self._history) - 1)

    # ── row helpers ─────────────────────────────────────────────────────
    def _page(self, tag):
        page = Adw.PreferencesPage()
        self._tag = tag
        self.stack.add_named(page, tag)
        return page

    def _note(self, title, subtitle=""):
        self._index.append((self._tag, (title + " " + (subtitle or "")).lower()))

    def _group(self, page, title=None, description=None):
        g = Adw.PreferencesGroup()
        if title:
            g.set_title(title)
            self._note(title)
        if description:
            g.set_description(description)
        page.add(g)
        return g

    @staticmethod
    def _add(container, row):
        if isinstance(container, Adw.ExpanderRow):
            container.add_row(row)
        else:
            container.add(row)
        return row

    def _expander(self, group, title, subtitle=None, get=None, set=None):
        exp = Adw.ExpanderRow(title=title)
        if subtitle:
            exp.set_subtitle(subtitle)
        if get is not None:
            exp.set_show_enable_switch(True)
            exp.set_enable_expansion(bool(get()))
            exp.connect("notify::enable-expansion", lambda r, p: set(r.get_enable_expansion()))
        self._note(title, subtitle)
        return self._add(group, exp)

    def _switch(self, group, title, subtitle, get, set):
        row = Adw.SwitchRow(title=title)
        if subtitle:
            row.set_subtitle(subtitle)
        row.set_active(bool(get()))
        row.connect("notify::active", lambda r, p: set(r.get_active()))
        self._note(title, subtitle)
        return self._add(group, row)

    def _spin(self, group, title, subtitle, lower, upper, step, get, set, digits=0):
        val = float(get())
        val = max(float(lower), min(float(upper), round(val, digits)))
        adj = Gtk.Adjustment(value=val, lower=lower, upper=upper, step_increment=step,
                             page_increment=step * 5, page_size=0)
        row = Adw.SpinRow(title=title, adjustment=adj, digits=digits, numeric=True)
        if subtitle:
            row.set_subtitle(subtitle)
        row.set_update_policy(Gtk.SpinButtonUpdatePolicy.IF_VALID)

        def changed(r, _p):
            v = r.get_value()
            set(int(round(v)) if digits == 0 else round(v, digits))
        row.connect("notify::value", changed)
        self._compact_spin(row)
        self._note(title, subtitle)
        return self._add(group, row)

    @staticmethod
    def _compact_spin(row):
        # libadwaita lets the spin button grow across the row; keep it a small stepper
        stack = [row]
        while stack:
            w = stack.pop()
            if isinstance(w, Gtk.SpinButton):
                w.set_hexpand(True)
                w.set_halign(Gtk.Align.END)
                w.set_valign(Gtk.Align.CENTER)
                k = w.get_first_child()
                while k:
                    k.set_valign(Gtk.Align.CENTER)
                    k = k.get_next_sibling()
                w.set_width_chars(5)
                w.set_max_width_chars(6)
                w.set_property("xalign", 1.0) if w.find_property("xalign") else None
                return
            c = w.get_first_child()
            while c:
                stack.append(c)
                c = c.get_next_sibling()

    def _combo(self, group, title, subtitle, options, get, set):
        """options: [(value, label)]"""
        values = [v for v, _ in options]
        row = Adw.ComboRow(title=title, model=Gtk.StringList.new([l for _, l in options]))
        if subtitle:
            row.set_subtitle(subtitle)
        cur = get()
        row.set_selected(values.index(cur) if cur in values else 0)
        row.connect("notify::selected", lambda r, p: set(values[r.get_selected()]))
        self._note(title, subtitle)
        return self._add(group, row)

    def _color(self, group, title, subtitle, get, set, as_hex=True):
        row = Adw.ActionRow(title=title)
        if subtitle:
            row.set_subtitle(subtitle)
        btn = Gtk.ColorDialogButton.new(Gtk.ColorDialog(with_alpha=not as_hex))
        btn.set_valign(Gtk.Align.CENTER)
        btn.set_rgba(_rgba(get() or ("#ffffff" if as_hex else "rgba(255,255,255,0.2)"), "#ffffff"))

        def changed(b, _p):
            c = b.get_rgba()
            if as_hex:
                set("#%02x%02x%02x" % tuple(int(round(max(0, min(1, x)) * 255)) for x in (c.red, c.green, c.blue)))
            else:
                set(c.to_string())
        btn.connect("notify::rgba", changed)
        row.add_suffix(btn)
        row.set_activatable_widget(btn)
        self._note(title, subtitle)
        return self._add(group, row)

    def _button_row(self, group, title, subtitle, label, callback, style=None):
        row = Adw.ActionRow(title=title)
        if subtitle:
            row.set_subtitle(subtitle)
        btn = Gtk.Button(label=label, valign=Gtk.Align.CENTER)
        if style:
            btn.add_css_class(style)
        btn.connect("clicked", lambda *a: callback())
        row.add_suffix(btn)
        self._note(title, subtitle)
        return self._add(group, row)

    def _info_row(self, group, title, subtitle, value):
        row = Adw.ActionRow(title=title)
        if subtitle:
            row.set_subtitle(subtitle)
        lbl = Gtk.Label(label=value, valign=Gtk.Align.CENTER)
        lbl.add_css_class("dimmed")
        row.add_suffix(lbl)
        self._note(title, subtitle)
        return self._add(group, row)

    # ── pages ───────────────────────────────────────────────────────────
    def _build_all_pages(self):
        self._index.clear()
        self._previews.clear()
        self._legacy_widgets.clear()
        self._build_general_page()
        self._build_appearance_page()
        self._build_glass_page()
        self._build_menubar_page()
        self._build_controlcenter_page()
        self._build_dock_page()
        self._build_windows_page()
        self._build_spotlight_page()
        self._build_lock_page()

    def _reload_all_pages(self):
        cur = self.stack.get_visible_child_name() or "general"
        while (child := self.stack.get_first_child()) is not None:
            self.stack.remove(child)
        self._build_all_pages()
        self.stack.set_visible_child_name(cur)

    # General ---------------------------------------------------------------
    def _build_general_page(self):
        page = self._page("general")

        hero = self._group(page)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, halign=Gtk.Align.CENTER)
        box.add_css_class("mak-hero")
        logo = Gtk.Image.new_from_icon_name("mak-app")
        logo.set_pixel_size(72)
        box.append(logo)
        title = Gtk.Label(label="Mak")
        title.add_css_class("title-2")
        box.append(title)
        sub = Gtk.Label(label="The macOS desktop for GNOME. Turn parts on or off, back up your setup, or start fresh.",
                        wrap=True, justify=Gtk.Justification.CENTER, max_width_chars=48)
        sub.add_css_class("dimmed")
        box.append(sub)
        hero.add(box)

        comp = self._group(page, "Components")
        for title, sub, icon, tint, get, set in [
            ("Dock", "Floating dock with magnification", "view-app-grid-symbolic", "indigo",
             self.bridge.get_dock_enabled, self.bridge.set_dock_enabled),
            ("Menu Bar", "Apple menu, app name and status items", "focus-top-bar-symbolic", "blue",
             self.bridge.get_topbar_enabled, self.bridge.set_topbar_enabled),
            ("Spotlight", "Search apps, windows, files and more", "system-search-symbolic", "purple",
             self.bridge.get_spotlight_enabled, self.bridge.set_spotlight_enabled),
            ("Window Gaps", "Space around tiled and maximized windows", "focus-windows-symbolic", "orange",
             self.bridge.get_gaps_enabled, self.bridge.set_gaps_enabled),
            ("Rounded Corners", "Continuous window corners and shadows", "window-new-symbolic", "green",
             self.bridge.get_corners_enabled, self.bridge.set_corners_enabled),
            ("Blur", "Frosted glass behind shell surfaces", "weather-clear-night-symbolic", "cyan",
             self.bridge.get_blur_enabled, self.bridge.set_blur_enabled),
        ]:
            row = self._switch(comp, title, sub, get, set)
            row.add_prefix(self._cat_icon(icon, tint))

        backup = self._group(page, "Backup", "Save every Mak setting to a file, or restore one.")
        self._button_row(backup, "Export Settings", None, "Export…", self._on_export_settings)
        self._button_row(backup, "Import Settings", None, "Import…", self._on_import_settings)

        maint = self._group(page, "Maintenance")
        # The extension only exists inside GNOME Shell (not under Hyprland or other sessions).
        if "GNOME" in os.environ.get("XDG_CURRENT_DESKTOP", "").upper().split(":"):
            self._button_row(maint, "Reload Shell Extension", "Restart Mak's GNOME Shell modules", "Reload",
                             self._reload_extension)
        self._button_row(maint, "Reset All Settings", "Restore Mak's default macOS look and behavior",
                         "Reset…", self._confirm_reset, "destructive-action")

    # Appearance ------------------------------------------------------------
    def _choice(self, title, subtitle, draw, selected, on_click, width=168, height=108):
        btn = Gtk.Button()
        btn.add_css_class("mak-choice")
        btn.set_halign(Gtk.Align.CENTER)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        area = Gtk.DrawingArea(content_width=width, content_height=height)
        area.add_css_class("mak-thumb")
        area.set_overflow(Gtk.Overflow.HIDDEN)
        area.set_draw_func(lambda a, cr, w, h: draw(cr, w, h))
        box.append(area)
        lbl = Gtk.Label(label=title)
        lbl.add_css_class("mak-choice-title")
        box.append(lbl)
        if subtitle:
            s = Gtk.Label(label=subtitle)
            s.add_css_class("caption")
            s.add_css_class("dimmed")
            box.append(s)
        btn.set_child(box)
        if selected:
            btn.add_css_class("selected")
        btn.connect("clicked", lambda *a: on_click())
        self._previews.append(area)
        return btn

    @staticmethod
    def _set_selected(buttons, key):
        for k, b in buttons.items():
            if k == key:
                b.add_css_class("selected")
            else:
                b.remove_css_class("selected")

    def _accent(self):
        try:
            return self.iface.get_string("accent-color") or "blue"
        except Exception:
            return "blue"

    def _is_dark(self):
        return Adw.StyleManager.get_default().get_dark()

    def _redraw_previews(self):
        for a in self._previews:
            a.queue_draw()

    def _on_accent_changed_externally(self):
        self._redraw_previews()
        if getattr(self, "_accent_buttons", None):
            self._sync_accent_dots()

    def _build_appearance_page(self):
        page = self._page("appearance")
        engine_ok = self.bridge.has_design_engine()

        # macOS version chooser
        ver = self._group(page, "macOS Version",
                          "Mak recreates this release across GTK 3 and 4, libadwaita, Flatpak, Electron and the shell.")
        self._note("Tahoe Golden Gate Mojave macOS 26 27 10.14 version design")
        chooser = Gtk.Box(spacing=28, halign=Gtk.Align.CENTER, homogeneous=True)
        chooser.add_css_class("mak-chooser")
        cur = self.bridge.get_design_version()
        self._version_buttons = {}
        for key, name, num in (("tahoe", "Tahoe", "macOS 26"), ("goldengate", "Golden Gate", "macOS 27"),
                               ("mojave", "Mojave", "macOS 10.14")):
            b = self._choice(
                name, num,
                lambda cr, w, h, k=key: draw_version_preview(cr, w, h, k, self._is_dark(), self._accent()),
                key == cur, lambda k=key: self._on_version(k), width=176, height=114)
            self._version_buttons[key] = b
            chooser.append(b)
        card = Gtk.ListBox(selection_mode=Gtk.SelectionMode.NONE)
        card.add_css_class("boxed-list")
        holder = Gtk.ListBoxRow(activatable=False, selectable=False)
        holder.set_child(chooser)
        card.append(holder)
        ver.add(card)
        if not engine_ok:
            chooser.set_sensitive(False)
            ver.set_description("The design engine schema is not installed. Reinstall Mak to enable version switching.")

        # Appearance
        app = self._group(page, "Appearance")
        self._note("Appearance light dark auto")
        tiles = Gtk.Box(spacing=22, halign=Gtk.Align.CENTER, homogeneous=True)
        tiles.add_css_class("mak-chooser")
        cur_mode = self.bridge.get_design_appearance()
        self._appearance_buttons = {}
        for key, name in (("light", "Light"), ("dark", "Dark"), ("auto", "Auto")):
            b = self._choice(
                name, None,
                lambda cr, w, h, k=key: draw_appearance_preview(cr, w, h, k, self.bridge.get_design_version(), self._accent()),
                key == cur_mode, lambda k=key: self._on_appearance(k), width=92, height=60)
            self._appearance_buttons[key] = b
            tiles.append(b)
        tiles_card = Gtk.ListBox(selection_mode=Gtk.SelectionMode.NONE)
        tiles_card.add_css_class("boxed-list")
        tr = Gtk.ListBoxRow(activatable=False, selectable=False)
        tr.set_child(tiles)
        tiles_card.append(tr)
        app.add(tiles_card)

        # Accent / glass / sidebar / text
        look = self._group(page)
        acc_row = Adw.ActionRow(title="Accent Color")
        self._note("Accent Color highlight color")
        dots = Gtk.Box(spacing=7, valign=Gtk.Align.CENTER)
        self._accent_buttons = {}
        for key, name, _hex in ACCENTS:
            b = Gtk.Button(tooltip_text=name, valign=Gtk.Align.CENTER)
            b.add_css_class("mak-accent")
            b.add_css_class("accent-" + key)
            dot = Gtk.Box(halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER)
            dot.add_css_class("mak-accent-dot")
            b.set_child(dot)
            b.connect("clicked", lambda _b, k=key: self._on_accent(k))
            self._accent_buttons[key] = b
            dots.append(b)
        acc_row.add_suffix(dots)
        self._accent_row = acc_row
        look.add(acc_row)
        self._sync_accent_dots()

        icon_styles = [("MacTahoe-dark", "Default"), ("Mak-Icons-Dark", "Dark"),
                       ("Mak-Icons-Clear-Dark", "Clear Dark"), ("Mak-Icons-Clear-Light", "Clear Light"),
                       ("Mak-Icons-Tinted-blue", "Tinted")]
        icon_styles = [(v, l) for v, l in icon_styles
                       if any(os.path.isdir(os.path.join(r, v)) for r in
                              (os.path.expanduser("~/.local/share/icons"), "/usr/share/icons"))]

        def icons_get():
            return self.iface.get_string("icon-theme")

        def icons_set(v):
            # remember it in mak's settings: the session restore at logout resets icon-theme
            try:
                self.bridge.set_icon_style(v)
            except Exception as e:
                print(f"[mak] icon style not saved: {e}")
            if icons_get() != v:
                self.iface.set_string("icon-theme", v)

        self._combo(look, "Icon Style", "App, folder and file icons, like macOS's icon & widget style",
                    icon_styles, icons_get, icons_set)

        glass_row = Adw.ActionRow(title="Liquid Glass", subtitle="Clear glass shows more of what's behind it")
        self._note("Liquid Glass", "clear tinted glass opacity")
        gbox = Gtk.Box(spacing=8, valign=Gtk.Align.CENTER)
        lc = Gtk.Label(label="Clear")
        lc.add_css_class("mak-scale-label")
        lc.add_css_class("dimmed")
        lt = Gtk.Label(label="Tinted")
        lt.add_css_class("mak-scale-label")
        lt.add_css_class("dimmed")
        gscale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.0, 1.0, 0.05)
        gscale.set_draw_value(False)
        gscale.set_size_request(150, -1)
        gscale.set_value(self.bridge.get_design_glass_tint())
        gscale.connect("value-changed", lambda s: self._debounce("glass", lambda: self.bridge.set_design_glass_tint(round(s.get_value(), 2))))
        gbox.append(lc)
        gbox.append(gscale)
        gbox.append(lt)
        glass_row.add_suffix(gbox)
        look.add(glass_row)

        sb_row = Adw.ActionRow(title="Sidebar Icon Size")
        self._note("Sidebar Icon Size", "small medium large")
        sizes = (("small", "Small"), ("medium", "Medium"), ("large", "Large"))
        tg = Adw.ToggleGroup(valign=Gtk.Align.CENTER)
        for key, name in sizes:
            tg.add(Adw.Toggle(name=key, label=name))
        tg.set_active_name(self.bridge.get_design_sidebar_size())
        tg.connect("notify::active-name", lambda g, p: self.bridge.set_design_sidebar_size(g.get_active_name()))
        sb_row.add_suffix(tg)
        look.add(sb_row)

        txt_row = Adw.ActionRow(title="Text Size")
        self._note("Text Size", "font scale")
        tbox = Gtk.Box(spacing=8, valign=Gtk.Align.CENTER)
        small = Gtk.Label(label="A")
        small.add_css_class("caption")
        big = Gtk.Label(label="A")
        big.add_css_class("title-4")
        tscale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.8, 1.4, 0.05)
        tscale.set_draw_value(False)
        tscale.set_size_request(150, -1)
        tscale.add_mark(1.0, Gtk.PositionType.BOTTOM, None)
        tscale.set_value(self.bridge.get_design_font_scale())
        tscale.connect("value-changed", lambda s: self._debounce("font", lambda: self.bridge.set_design_font_scale(round(s.get_value(), 2))))
        tbox.append(small)
        tbox.append(tscale)
        tbox.append(big)
        txt_row.add_suffix(tbox)
        look.add(txt_row)

        self._switch(look, "Translucent Sidebars",
                     "App sidebars show a live blur of whatever is behind the window, like macOS (GTK 4 apps)",
                     self.bridge.get_design_window_glass, self.bridge.set_design_window_glass)

        # Chrome / Brave / Electron frame (needs the browser's theme set to GTK)
        chrom = [("accent", "Match Accent Color"), ("default", "Neutral")] + [
            (k, v["name"]) for k, v in theme_manager.CHROMIUM_ACCENT_PALETTES.items() if k not in ("default", "accent")]
        chrom.append(("custom", "Custom Color"))
        values = [v for v, _ in chrom]

        def chrome_get():
            v = self.bridge.get_chromium_topbar_accent()
            return "custom" if v.startswith("#") else v

        def chrome_set(v):
            if v == "custom":
                cur = self.bridge.get_chromium_topbar_accent()
                v = cur if cur.startswith("#") else getattr(self, "_chrome_custom", "#26262b")
            self.bridge.set_chromium_topbar_accent(v)

        chrome_row = self._combo(look, "Browser Title Bar", "Chrome, Brave and Chromium, with Appearance → Theme set to GTK",
                                 chrom, chrome_get, chrome_set)

        def color_get():
            v = self.bridge.get_chromium_topbar_accent()
            return v if v.startswith("#") else getattr(self, "_chrome_custom", "#26262b")

        def color_set(hexv):
            self._chrome_custom = hexv
            self.bridge.set_chromium_topbar_accent(hexv)
            try:
                chrome_row.set_selected(values.index("custom"))
            except Exception:
                pass

        self._color(look, "Browser Title Bar Color", "Used when the title bar is set to Custom Color",
                    color_get, color_set)

        for w in (look,):
            w.set_sensitive(engine_ok)
        app.set_sensitive(engine_ok)

        # Advanced: engine switch + legacy theme packs
        adv = self._group(page, "Advanced")
        eng = self._switch(adv, "Design Engine",
                           "Generate themes from Apple's macOS design. Turn off to use the older theme packs.",
                           self.bridge.get_design_engine, self._on_engine_toggled)
        eng.set_sensitive(engine_ok)

        legacy = self._expander(adv, "Theme Packs", "Older prebuilt themes, used when the design engine is off")
        current_theme = theme_manager.get_current_theme()
        first = None
        for key, info in theme_manager.THEMES.items():
            row = Adw.ActionRow(title=info["name"], subtitle=info.get("description", ""))
            chk = Gtk.CheckButton()
            if first is None:
                first = chk
            else:
                chk.set_group(first)
            chk.set_active(key == current_theme)
            chk.connect("toggled", self._on_theme_selected, key)
            row.add_prefix(chk)
            row.set_activatable_widget(chk)
            self._note(info["name"])
            legacy.add_row(row)

        flavor_keys = list(theme_manager.THEME_FLAVORS.keys())
        self._combo(legacy, "Color Flavor", "Recolors the theme pack",
                    [(k, theme_manager.THEME_FLAVORS[k]["name"]) for k in flavor_keys],
                    self.bridge.get_theme_flavor, self.bridge.set_theme_flavor)
        self._button_row(legacy, "Apply Theme Pack", "GTK 2/3/4, shell theme and Flatpak overrides",
                         "Apply", self._apply_current_theme)
        self._legacy_widgets.append(legacy)
        self._theme_page_ready = True
        self._sync_legacy_sensitivity()

    def _debounce(self, name, fn, ms=180):
        ids = self.__dict__.setdefault("_debounce_ids", {})
        if ids.get(name):
            GLib.source_remove(ids[name])

        def run():
            ids[name] = 0
            fn()
            return GLib.SOURCE_REMOVE
        ids[name] = GLib.timeout_add(ms, run)

    def _on_version(self, key):
        self.bridge.set_design_version(key)
        self._set_selected(self._version_buttons, key)
        self._redraw_previews()
        name = {"tahoe": "Tahoe", "goldengate": "Golden Gate", "mojave": "Mojave"}.get(key, key)
        self._toast(f"Switching to macOS {name}…")

    def _on_appearance(self, key):
        self.bridge.set_design_appearance(key)
        self._set_selected(self._appearance_buttons, key)

    def _on_accent(self, key):
        self.bridge.set_system_accent_color(key)
        if not self.bridge.get_design_engine():
            try:
                theme_manager.update_desktop_accent(key)
            except Exception as e:
                print(f"[UI] legacy accent update failed: {e}")
        self._sync_accent_dots()
        self._redraw_previews()

    def _sync_accent_dots(self):
        cur = self._accent()
        self._set_selected(self._accent_buttons, cur)
        names = {k: n for k, n, _c in ACCENTS}
        self._accent_row.set_subtitle(names.get(cur, cur.capitalize()))

    def _on_engine_toggled(self, on):
        self.bridge.set_design_engine(on)
        self._sync_legacy_sensitivity()

    def _sync_legacy_sensitivity(self):
        on = self.bridge.has_design_engine() and self.bridge.get_design_engine()
        for w in self._legacy_widgets:
            w.set_sensitive(not on)
            if on:
                w.set_expanded(False)

    def _on_theme_selected(self, btn, key):
        if btn.get_active():
            self._selected_theme = key
            if getattr(self, "_theme_page_ready", False):
                self._apply_current_theme()

    def _apply_current_theme(self, *args):
        selected = getattr(self, "_selected_theme", theme_manager.get_current_theme())
        res = theme_manager.apply_global_theme(selected)
        if res.get("success"):
            self._toast(f"Applied {theme_manager.THEMES[selected]['name']}")
        else:
            self._toast("The theme was applied with warnings. See the log for details.")

    # Liquid Glass ------------------------------------------------------------
    def _build_glass_page(self):
        page = self._page("glass")
        b = self.bridge

        main = self._group(page, None, "Refraction, blur and tint for the menu bar, dock, menus and windows.")
        self._switch(main, "Blur", "Frosted glass behind shell surfaces", b.get_blur_enabled, b.set_blur_enabled)
        self._switch(main, "Refraction", "Bend what's behind the glass along its edges",
                     b.get_blur_liquid_glass, b.set_blur_liquid_glass)
        self._spin(main, "Refraction Strength", None, 0.0, 1.0, 0.02,
                   b.get_blur_refraction_strength, b.set_blur_refraction_strength, 2)
        self._spin(main, "Color Dispersion", "Prism fringe on glass edges", 0.0, 0.5, 0.01,
                   b.get_blur_chromatic_dispersion, b.set_blur_chromatic_dispersion, 2)

        installed = os.path.exists("/usr/lib/girepository-1.0/Blur-1.0.typelib")
        if not installed:
            try:
                installed = subprocess.run(["pacman", "-Q", "gnome-rounded-blur"], capture_output=True).returncode == 0
            except Exception:
                installed = False
        if installed:
            self._info_row(main, "Live Window Blur", "gnome-rounded-blur", "Installed")
        else:
            self._button_row(main, "Live Window Blur", "Install gnome-rounded-blur for blur with rounded corners",
                             "Install…", self._install_rounded_blur)

        surf = self._group(page, "Blur Behind")
        engine_on = False
        try:
            engine_on = bool(b.get_design_engine())
        except Exception:
            pass
        mb = self._switch(surf, "Menu Bar",
                          "Off with the design engine: the menu bar is clear, as on macOS" if engine_on else None,
                          b.get_blur_panel, b.set_blur_panel)
        aw = self._switch(surf, "App Windows",
                          "Off with the design engine: only the older glassy theme packs use it" if engine_on else None,
                          b.get_blur_applications, b.set_blur_applications)
        if engine_on:
            mb.set_sensitive(False)
            aw.set_sensitive(False)
        self._switch(surf, "Overview", None, b.get_blur_overview, b.set_blur_overview)
        self._switch(surf, "App Folders", None, b.get_blur_appfolder, b.set_blur_appfolder)

        tune = self._group(page, "Fine-Tuning", "Per-surface blur, tint and depth. Dock and menu bar glass live on their own pages.")
        eng = self._expander(tune, "Blur Engine", "Blur amount, brightness and grain")
        self._spin(eng, "Glass Opacity", "Overall opacity of glass surfaces", 0.0, 1.0, 0.05,
                   b.get_global_opacity, b.set_global_opacity, 2)
        self._spin(eng, "Blur Radius", None, 0, 80, 2, b.get_blur_sigma, b.set_blur_sigma)
        self._spin(eng, "Brightness", None, 0.0, 1.0, 0.05, b.get_blur_brightness, b.set_blur_brightness, 2)
        self._spin(eng, "Grain", None, 0.0, 0.5, 0.02, b.get_blur_noise_amount, b.set_blur_noise_amount, 2)

        cc = self._expander(tune, "Control Center", None, b.get_cc_blur, b.set_cc_blur)
        self._spin(cc, "Blur Radius", None, 0, 100, 1, b.get_cc_blur_radius, b.set_cc_blur_radius)
        self._spin(cc, "Refraction", None, 0.0, 1.0, 0.05, b.get_cc_glass_level, b.set_cc_glass_level, 2)
        self._color(cc, "Tint Color", None, b.get_cc_tint_color, b.set_cc_tint_color)
        self._spin(cc, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_cc_tint_strength, b.set_cc_tint_strength, 2)

        menus = self._expander(tune, "Menus", "Menus, popovers and the calendar", b.get_menu_blur, b.set_menu_blur)
        self._spin(menus, "Blur Radius", None, 0, 100, 1, b.get_menu_blur_radius, b.set_menu_blur_radius)
        self._spin(menus, "Refraction", None, 0.0, 1.0, 0.05, b.get_menu_glass_level, b.set_menu_glass_level, 2)
        self._color(menus, "Tint Color", None, b.get_menu_tint_color, b.set_menu_tint_color)
        self._spin(menus, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_menu_tint_strength, b.set_menu_tint_strength, 2)
        self._spin(menus, "Opacity", None, 0.2, 1.0, 0.05, b.get_menu_bg_opacity, b.set_menu_bg_opacity, 2)
        self._spin(menus, "Corner Radius", None, 6, 32, 1, b.get_menu_corner_radius, b.set_menu_corner_radius)
        self._spin(menus, "Border Width", None, 0, 4, 1, b.get_menu_border_width, b.set_menu_border_width)
        self._spin(menus, "Border Opacity", None, 0.0, 1.0, 0.02, b.get_menu_border_opacity, b.set_menu_border_opacity, 2)
        self._switch(menus, "Top Highlight", "A thin light rim along the top edge",
                     b.get_menu_specular_highlight, b.set_menu_specular_highlight)
        self._color(menus, "Text Color", None, b.get_menu_text_color, b.set_menu_text_color)

        dm = self._expander(tune, "Desktop Menu", "The desktop's right-click menu",
                            b.get_desktop_menu_blur, b.set_desktop_menu_blur)
        self._spin(dm, "Blur Radius", None, 0, 100, 1, b.get_desktop_menu_blur_radius, b.set_desktop_menu_blur_radius)
        self._spin(dm, "Refraction", None, 0.0, 1.0, 0.05, b.get_desktop_menu_glass_level, b.set_desktop_menu_glass_level, 2)
        self._color(dm, "Tint Color", None, b.get_desktop_menu_tint_color, b.set_desktop_menu_tint_color)
        self._spin(dm, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_desktop_menu_tint_strength, b.set_desktop_menu_tint_strength, 2)

        aw = self._expander(tune, "App Windows", "Glass for application windows in glass themes")
        self._spin(aw, "Blur Radius", None, 0, 100, 1, b.get_app_blur_radius, b.set_app_blur_radius)
        self._spin(aw, "Window Opacity", None, 0.5, 1.0, 0.02, b.get_app_opacity, b.set_app_opacity, 2)
        self._spin(aw, "Refraction", None, 0.0, 3.0, 0.05, b.get_app_glass_level, b.set_app_glass_level, 2)
        self._spin(aw, "Color Fringe", None, 0.0, 1.5, 0.02, b.get_app_chroma, b.set_app_chroma, 2)
        self._spin(aw, "Edge Reflection", None, 0.0, 1.0, 0.05, b.get_app_edge_reflection, b.set_app_edge_reflection, 2)
        self._color(aw, "Tint Color", None, b.get_app_tint_color, b.set_app_tint_color)
        self._spin(aw, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_app_tint_strength, b.set_app_tint_strength, 2)
        self._spin(aw, "Corner Radius", None, 0, 40, 1, b.get_app_corner_radius, b.set_app_corner_radius)

    # Menu Bar ----------------------------------------------------------------
    def _build_menubar_page(self):
        page = self._page("menubar")
        b = self.bridge

        top = self._group(page)
        self._switch(top, "Mak Menu Bar", "Replace GNOME's top bar with a macOS menu bar",
                     b.get_topbar_enabled, b.set_topbar_enabled)

        apple = self._group(page, "Apple Menu")
        self._switch(apple, "Show Apple Menu", None, b.get_apple_menu_enabled, b.set_apple_menu_enabled)
        self._combo(apple, "Logo", None,
                    [("apple", "Apple"), ("arch", "Arch Linux"), ("fedora", "Fedora"), ("debian", "Debian"),
                     ("ubuntu", "Ubuntu"), ("linux", "Tux")], b.get_apple_icon, b.set_apple_icon)
        self._switch(apple, "Show App Name", "The active app's name next to the Apple menu",
                     b.get_app_title_enabled, b.set_app_title_enabled)
        self._switch(apple, "Hide Activities", None, b.get_hide_activities, b.set_hide_activities)
        self._switch(apple, "Mac Shortcut Symbols", "Show shortcuts as ⌘ ⌥ ⌃ ⇧",
                     b.get_macos_accelerators, b.set_macos_accelerators)
        store = Adw.EntryRow(title="App Store Command")
        store.set_text(b.get_app_store_cmd())
        store.connect("changed", lambda e: b.set_app_store_cmd(e.get_text()))
        self._note("App Store Command")
        apple.add(store)

        self._build_menubar_items(page)

        look = self._group(page, "Appearance")
        opacity_holder = {}

        def on_style(mode):
            b.set_topbar_style_mode(mode)
            if "row" in opacity_holder:
                opacity_holder["row"].set_sensitive(mode == "frosted")
        self._combo(look, "Style", None,
                    [("transparent", "Clear"), ("frosted", "Frosted"), ("opaque", "Solid")],
                    b.get_topbar_style_mode, on_style)
        self._switch(look, "Blur", None, b.get_topbar_blur, b.set_topbar_blur)
        self._spin(look, "Blur Radius", None, 5, 100, 1, b.get_topbar_blur_radius, b.set_topbar_blur_radius)
        op = self._spin(look, "Frosted Opacity", None, 0.0, 1.0, 0.05, b.get_topbar_transparency, b.set_topbar_transparency, 2)
        opacity_holder["row"] = op
        op.set_sensitive(b.get_topbar_style_mode() == "frosted")
        self._switch(look, "Pill Buttons", "Draw menu bar items as rounded pills",
                     b.get_topbar_pill_style, b.set_topbar_pill_style)

        colors = self._expander(look, "Colors", "Custom text, icon and tint colors")
        self._color(colors, "Text", None, b.get_topbar_text_color, b.set_topbar_text_color)
        self._color(colors, "Icons", None, b.get_topbar_icon_color, b.set_topbar_icon_color)
        self._color(colors, "Tint", None, b.get_topbar_tint_color, b.set_topbar_tint_color)
        self._spin(colors, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_topbar_tint_strength, b.set_topbar_tint_strength, 2)

    # Menu Bar items: drag to rearrange, switch to hide --------------------------
    # The extension publishes what is in the bar (topbar-known-items) and applies
    # topbar-right-box-order / topbar-hidden-items live (menuBarLayout.js).
    MB_LABELS = {
        "MakStats": "System Stats", "system-monitor": "System Monitor",
        "MakUserSwitcher": "User Switcher", "keyboard": "Input Source",
        "MakBluetoothBattery": "Bluetooth Battery", "MakBattery": "Battery",
        "quickSettings": "System Status", "MakCaffeine": "Keep Awake",
        "MakPowerSaver": "Power Saver", "MakNotes": "Quick Note",
        "MakClipboard": "Clipboard History", "MakSpotlight": "Spotlight",
        "MakControlCenter": "Control Center", "MakQuickSettings": "Mak Menu",
        "dateMenu": "Clock", "widgets-gallery": "Widgets",
    }
    MB_ALWAYS_SHOWN = ("quickSettings", "dateMenu")

    def _build_menubar_items(self, page):
        s = self.bridge.mak
        if not s or not all(self.bridge._has_key(s, k) for k in
                            ("topbar-right-box-order", "topbar-hidden-items", "topbar-known-items")):
            return
        grp = self._group(page, "Menu Bar Items",
                          "Drag to rearrange the icons on the right of the menu bar (or use the arrows); "
                          "the top of the list is the leftmost icon. Switch one off to hide it.")
        self._note("Rearrange Menu Bar", "reorder order hide show status icons")
        reset = Gtk.Button(label="Reset", valign=Gtk.Align.CENTER, tooltip_text="Default order, show everything")
        reset.add_css_class("flat")
        reset.connect("clicked", self._mb_reset)
        grp.set_header_suffix(reset)
        self._mb_group = grp
        self._mb_rows = []
        self._mb_focus = None
        for key in ("topbar-known-items", "topbar-right-box-order", "topbar-hidden-items"):
            s.connect("changed::" + key, lambda *_: self._debounce("mb-rebuild", self._mb_rebuild, 120))
        self._mb_rebuild()

    def _mb_items(self):
        import json
        s = self.bridge.mak
        try:
            known = json.loads(s.get_string("topbar-known-items") or "[]")
            known = [(str(i["id"]), str(i.get("label") or i["id"])) for i in known if i.get("id")]
        except Exception:
            known = []
        if known:
            return known
        # Extension not running yet: show the saved order.
        return [(i, self.MB_LABELS.get(i, i)) for i in s.get_strv("topbar-right-box-order")]

    def _mb_rebuild(self):
        s = self.bridge.mak
        for r in self._mb_rows:
            self._mb_group.remove(r)
        self._mb_rows = []
        items = self._mb_items()
        hidden = set(s.get_strv("topbar-hidden-items"))
        ids = [i for i, _ in items]
        for idx, (iid, label) in enumerate(items):
            row = Adw.ActionRow(title=label)
            row.mb_id = iid
            handle = Gtk.Image.new_from_icon_name("list-drag-handle-symbolic")
            handle.add_css_class("dim-label")
            row.add_prefix(handle)
            up = Gtk.Button(icon_name="go-up-symbolic", valign=Gtk.Align.CENTER, tooltip_text="Move left")
            down = Gtk.Button(icon_name="go-down-symbolic", valign=Gtk.Align.CENTER, tooltip_text="Move right")
            for btn, step in ((up, -1), (down, 1)):
                btn.add_css_class("flat")
                btn.connect("clicked", lambda _b, i=iid, st=step: self._mb_step(i, st))
            up.set_sensitive(idx > 0)
            down.set_sensitive(idx < len(items) - 1)
            row.add_suffix(up)
            row.add_suffix(down)
            sw = Gtk.Switch(valign=Gtk.Align.CENTER, active=iid not in hidden)
            if iid in self.MB_ALWAYS_SHOWN:
                row.set_subtitle("Always shown")
                sw.set_opacity(0)  # keeps the arrows lined up with the other rows
                sw.set_sensitive(False)
                sw.set_can_target(False)
            else:
                sw.connect("notify::active", lambda w, _p, i=iid: self._mb_set_hidden(i, not w.get_active()))
            row.add_suffix(sw)

            src = Gtk.DragSource(actions=Gdk.DragAction.MOVE)
            src.connect("prepare", lambda _s, _x, _y, i=iid: Gdk.ContentProvider.new_for_value(i))
            src.connect("drag-begin", lambda _s, drag, r=row: Gtk.DragIcon.get_for_drag(drag).set_child(
                Gtk.Label(label=r.get_title(), margin_start=12, margin_end=12, margin_top=8, margin_bottom=8)))
            row.add_controller(src)
            dst = Gtk.DropTarget.new(GObject.TYPE_STRING, Gdk.DragAction.MOVE)
            dst.connect("drop", lambda _t, val, _x, y, r=row: self._mb_drop(val, r, y))
            row.add_controller(dst)

            self._mb_group.add(row)
            self._mb_rows.append(row)
            if self._mb_focus and self._mb_focus[0] == iid:
                target = up if self._mb_focus[1] < 0 else down
                (target if target.get_sensitive() else row).grab_focus()
        self._mb_focus = None

    def _mb_write_order(self, new_ids):
        """Save new_ids, keeping items that are not in the bar right now next to their old neighbours."""
        s = self.bridge.mak
        old = s.get_strv("topbar-right-box-order")
        final = list(new_ids)
        prev = None
        for x in old:
            if x in final:
                prev = x
                continue
            final.insert(final.index(prev) + 1 if prev in final else 0, x)
            prev = x
        s.set_strv("topbar-right-box-order", final)

    def _mb_step(self, iid, step):
        ids = [r.mb_id for r in self._mb_rows]
        i = ids.index(iid)
        j = i + step
        if 0 <= j < len(ids):
            ids[i], ids[j] = ids[j], ids[i]
            self._mb_focus = (iid, step)
            self._mb_write_order(ids)

    def _mb_drop(self, src_id, row, y):
        ids = [r.mb_id for r in self._mb_rows]
        if src_id not in ids or src_id == row.mb_id:
            return False
        ids.remove(src_id)
        at = ids.index(row.mb_id)
        if y > row.get_height() / 2:
            at += 1
        ids.insert(at, src_id)
        self._mb_write_order(ids)
        return True

    def _mb_set_hidden(self, iid, hide):
        s = self.bridge.mak
        hidden = [h for h in s.get_strv("topbar-hidden-items") if h != iid]
        if hide:
            hidden.append(iid)
        s.set_strv("topbar-hidden-items", hidden)

    def _mb_reset(self, *_):
        s = self.bridge.mak
        s.reset("topbar-right-box-order")
        s.reset("topbar-hidden-items")
        self._toast("Menu bar order reset")

    # Control Center ----------------------------------------------------------
    def _build_controlcenter_page(self):
        page = self._page("controlcenter")
        b = self.bridge

        items = self._group(page, "Menu Bar Items", "Choose what appears in the menu bar.")
        self._switch(items, "Bluetooth Battery", "Battery levels of connected devices",
                     b.get_topbar_bluetooth_battery, b.set_topbar_bluetooth_battery)
        self._switch(items, "Now Playing", "Media controls with artwork",
                     b.get_topbar_media_pill, b.set_topbar_media_pill)
        self._switch(items, "Dynamic Island", "Media, volume and brightness in a live capsule",
                     b.get_dynamic_island_enabled, b.set_dynamic_island_enabled)
        self._switch(items, "Mak Menu", "Quick theme and feature toggles",
                     b.get_topbar_mak_menu, b.set_topbar_mak_menu)
        clip = self._expander(items, "Clipboard History", None, b.get_topbar_clipboard, b.set_topbar_clipboard)
        self._spin(clip, "Items to Keep", None, 5, 100, 5, b.get_clipboard_history_size, b.set_clipboard_history_size)
        self._switch(items, "Keep Awake Tile", "In Control Center: no dimming, locking or sleep",
                     lambda: b.mak.get_boolean("quick-keep-awake"), lambda v: b.mak.set_boolean("quick-keep-awake", v))
        self._switch(items, "Keep Awake", "Prevent sleep for a set time",
                     b.get_topbar_caffeine, b.set_topbar_caffeine)
        self._switch(items, "Power Saver", "Quick battery-saving controls",
                     b.get_topbar_power_saver, b.set_topbar_power_saver)
        self._switch(items, "Quick Note", "A small notepad that saves as you type",
                     b.get_topbar_scratchpad, b.set_topbar_scratchpad)

        bat = self._group(page, "Battery")
        self._combo(bat, "Show Percentage", None,
                    [("inside", "Inside Icon"), ("side", "Next to Icon"), ("hidden", "Off")],
                    b.get_battery_percentage_mode, b.set_battery_percentage_mode)
        self._switch(bat, "Color by Charge", "Green when charging, orange and red when low",
                     b.get_battery_colored, b.set_battery_colored)

        cc = self._group(page, "Control Center")
        self._switch(cc, "Pills Only", "No panel background: each control floats on its own, like macOS",
                     b.get_cc_pills_only, b.set_cc_pills_only)
        self._spin(cc, "Corner Radius", None, 10, 40, 1, b.get_cc_radius, b.set_cc_radius)
        tiles = self._expander(cc, "Tiles", "Tile corners, tint and blur")
        self._spin(tiles, "Corner Radius", None, 10, 30, 1, b.get_quick_settings_toggle_radius, b.set_quick_settings_toggle_radius)
        self._spin(tiles, "Tint Strength", None, 0.0, 1.0, 0.05, b.get_quick_settings_toggle_tint, b.set_quick_settings_toggle_tint, 2)
        self._spin(tiles, "Blur Radius", None, 5, 50, 1, b.get_quick_settings_blur_radius, b.set_quick_settings_blur_radius)
        self._switch(cc, "Hide Lock Button", None, b.get_hide_lock_button, b.set_hide_lock_button)
        self._switch(cc, "Hide Power Button", None, b.get_hide_power_button, b.set_hide_power_button)
        self._switch(cc, "Hide Settings Button", None, b.get_hide_settings_button, b.set_hide_settings_button)
        cols = self._expander(cc, "Colors", "Custom text and icon colors")
        self._color(cols, "Text", None, b.get_control_center_text_color, b.set_control_center_text_color)
        self._color(cols, "Icons", None, b.get_control_center_icon_color, b.set_control_center_icon_color)

        notif = self._group(page, "Notifications")
        self._spin(notif, "Banner Corner Radius", None, 8, 32, 1, b.get_notification_radius, b.set_notification_radius)

    # Lock Screen -----------------------------------------------------------------
    def _build_lock_page(self):
        from settings_bridge import load_settings
        page = self._page("lock")
        ls = load_settings("org.gnome.shell.extensions.mak-lock", "mak-lock@local")
        if ls is None:
            g = self._group(page, "Lock Screen", "Run scripts/install-design.sh to install the Mak lock screen.")
            return

        def b(k): return (lambda: ls.get_boolean(k)), (lambda v: ls.set_boolean(k, v))
        def i(k): return (lambda: ls.get_int(k)), (lambda v: ls.set_int(k, int(v)))
        def st(k): return (lambda: ls.get_string(k)), (lambda v: ls.set_string(k, v))

        def entry(group, title, key):
            row = Adw.EntryRow(title=title)
            row.set_text(ls.get_string(key))
            row.connect("changed", lambda r: ls.set_string(key, r.get_text()))
            self._note(title)
            return self._add(group, row)

        gen = self._group(page, "Lock Screen", "macOS-style lock. Super+L, the menu and suspend lock the screen.")
        self._switch(gen, "Enable Lock Screen", "Provides screen locking without GDM", *b("provide-lock"))
        self._switch(gen, "Show Password Field Immediately", "Otherwise appears after a key press or click", *b("prompt-always"))
        entry(gen, "Message", "message")
        entry(gen, "Password Placeholder", "placeholder")
        self._switch(gen, "Notification Count", "Shows how many arrived while locked", *b("show-notifications"))

        clk = self._group(page, "Clock")
        self._combo(clk, "Position", None, [("top", "Top"), ("center", "Center")], *st("clock-position"))
        self._combo(clk, "Format", None, [("auto", "System"), ("12h", "12-hour"), ("24h", "24-hour")], *st("clock-format"))
        self._spin(clk, "Size", None, 48, 220, 2, *i("clock-size"))
        self._spin(clk, "Weight", "100 thin – 900 black", 100, 900, 100, *i("clock-weight"))
        entry(clk, "Font", "font")
        self._switch(clk, "Show Date", None, *b("show-date"))
        entry(clk, "Date Format (strftime)", "date-format")

        bg = self._group(page, "Background and User")
        self._spin(bg, "Wallpaper Blur", "0 keeps it sharp like macOS", 0, 100, 5, *i("blur"))
        self._spin(bg, "Dim", "Percent", 0, 80, 2, *i("dim"))
        self._switch(bg, "Show Avatar and Name", None, *b("show-user"))
        self._spin(bg, "Avatar Size", None, 32, 160, 4, *i("avatar-size"))

        tip = self._group(page, "Recovery")
        self._info_row(tip, "Locked out?", "Ctrl+Alt+F3, log in, run: loginctl unlock-session", "")

    # Dock ----------------------------------------------------------------------
    def _build_dock_page(self):
        page = self._page("dock")
        b = self.bridge

        top = self._group(page)
        self._switch(top, "Mak Dock", "Replace GNOME's dash with a macOS dock", b.get_dock_enabled, b.set_dock_enabled)

        size = self._group(page, "Size and Position")
        self._spin(size, "Icon Size", None, 24, 128, 4, b.get_icon_size, b.set_icon_size)
        self._combo(size, "Position on Screen", None,
                    [("bottom", "Bottom"), ("left", "Left"), ("right", "Right"), ("top", "Top")],
                    b.get_dock_position, b.set_dock_position)
        self._combo(size, "Alignment", None, [("center", "Center"), ("start", "Start"), ("end", "End")],
                    b.get_dock_alignment, b.set_dock_alignment)
        more = self._expander(size, "Spacing and Scale")
        self._spin(more, "Icon Spacing", None, 0, 48, 2, b.get_icon_spacing, b.set_icon_spacing)
        self._spin(more, "Distance from Edge", None, 0, 24, 1, b.get_edge_margin, b.set_edge_margin)
        self._spin(more, "Scale", None, 0.5, 2.0, 0.05, b.get_dock_scale, b.set_dock_scale, 2)
        self._switch(more, "Shrink to Fit", "Scale down when the dock would overflow", b.get_auto_shrink, b.set_auto_shrink)

        mag = self._group(page, "Magnification")
        self._spin(mag, "Magnification", None, 1.0, 3.5, 0.1, b.get_magnification, b.set_magnification, 1)
        self._spin(mag, "Spread", "How far the zoom reaches, in pixels", 40, 500, 10, b.get_zoom_range, b.set_zoom_range)
        phys = self._expander(mag, "Motion", "Curve, springs and bounce")
        self._spin(phys, "Curve Sharpness", None, 0.5, 5.0, 0.1, b.get_magnification_curve, b.set_magnification_curve, 1)
        self._spin(phys, "Spring Tension", None, 0.1, 1.0, 0.05, b.get_spring_tension, b.set_spring_tension, 2)
        self._spin(phys, "Spring Damping", None, 0.2, 1.0, 0.05, b.get_spring_damping, b.set_spring_damping, 2)
        self._spin(phys, "Hover Lift", None, 0, 24, 2, b.get_hover_lift, b.set_hover_lift)
        self._spin(phys, "Launch Bounce", "0 turns bouncing off", 0, 80, 5, b.get_bounce_height, b.set_bounce_height)
        self._spin(phys, "Bounce Decay", None, 0.30, 0.95, 0.05, b.get_bounce_decay, b.set_bounce_decay, 2)

        hide = self._group(page, "Hiding")
        self._combo(hide, "Automatically Hide", None,
                    [("never", "Never"), ("dodge", "When Windows Overlap"), ("always", "Always")],
                    b.get_autohide_mode, b.set_autohide_mode)
        hmore = self._expander(hide, "Timing", "Delay and edge pressure")
        self._spin(hmore, "Hide Delay", "Milliseconds", 0, 2000, 50, b.get_hide_delay, b.set_hide_delay)
        self._spin(hmore, "Reveal Pressure", "Milliseconds at the edge, 0 is instant", 0, 1000, 25,
                   b.get_reveal_pressure, b.set_reveal_pressure)
        self._switch(hmore, "Require Dwell", "Pointer must rest on the edge", b.get_pressure_sense, b.set_pressure_sense)
        self._switch(hmore, "Show Edge Handle", "A faint line where the hidden dock waits",
                     b.get_autohide_handle, b.set_autohide_handle)

        win = self._group(page, "Windows")
        self._combo(win, "Minimize Effect", None, [(True, "Genie"), (False, "Scale")],
                    b.get_enable_genie, b.set_enable_genie)
        self._spin(win, "Effect Duration", "Milliseconds", 50, 1000, 25, b.get_genie_duration, b.set_genie_duration)
        self._switch(win, "Click to Minimize", "Clicking the active app minimizes it",
                     b.get_click_to_minimize, b.set_click_to_minimize)
        clicks = self._expander(win, "Click Actions")
        self._combo(clicks, "Click", None,
                    [("smart", "Activate"), ("minimize", "Minimize"), ("cycle", "Cycle Windows"),
                     ("preview", "Show Previews"), ("nothing", "Nothing")],
                    b.get_left_click_action, b.set_left_click_action)
        self._combo(clicks, "Middle Click", None,
                    [("new-window", "New Window"), ("smart", "Activate"), ("nothing", "Nothing")],
                    b.get_middle_click_action, b.set_middle_click_action)
        self._combo(clicks, "Scroll", None,
                    [("minimize-restore", "Minimize and Restore"), ("cycle", "Cycle Windows"), ("nothing", "Nothing")],
                    b.get_scroll_action, b.set_scroll_action)
        self._switch(clicks, "Drag Out to Open", None, b.get_drag_to_open, b.set_drag_to_open)

        prev = self._expander(win, "Previews and Tooltips")
        self._switch(prev, "Window Previews", None, b.get_show_previews, b.set_show_previews)
        self._spin(prev, "Preview Delay", "Milliseconds", 100, 3000, 50, b.get_preview_delay, b.set_preview_delay)
        self._spin(prev, "Preview Size", "Pixels", 80, 400, 10, b.get_preview_size, b.set_preview_size)
        self._switch(prev, "Tooltips", None, b.get_show_tooltip, b.set_show_tooltip)
        self._spin(prev, "Tooltip Delay", "Milliseconds", 0, 2000, 25, b.get_tooltip_delay, b.set_tooltip_delay)

        ind = self._group(page, "Indicators")
        self._combo(ind, "Open App Indicator", None,
                    [("glow-dots", "Glowing Dots"), ("glow", "Glowing Bar"), ("dot", "Dot"),
                     ("dots", "Dots"), ("line", "Line"), ("pill", "Pill")],
                    b.get_indicator_style, b.set_indicator_style)
        self._spin(ind, "Indicator Size", None, 3, 14, 1, b.get_indicator_size, b.set_indicator_size)
        self._switch(ind, "One Dot per Window", None, b.get_show_window_count, b.set_show_window_count)
        self._switch(ind, "Notification Badges", None, b.get_show_badges, b.set_show_badges)

        items = self._group(page, "Items")
        self._switch(items, "Applications", "Launchpad button", b.get_show_apps_button, b.set_show_apps_button)
        self._switch(items, "Trash", None, b.get_show_trash, b.set_show_trash)
        dl = self._expander(items, "Downloads", None, b.get_show_downloads, b.set_show_downloads)
        self._combo(dl, "View As", None, [("fan", "Fan"), ("grid", "Grid"), ("list", "List")],
                    b.get_downloads_view, b.set_downloads_view)
        self._spin(dl, "Files Shown", None, 3, 20, 1, b.get_downloads_max_files, b.set_downloads_max_files)
        self._switch(items, "Mounted Drives", None, b.get_show_mounted_devices, b.set_show_mounted_devices)
        self._switch(items, "Removable Media", None, b.get_show_removable_devices, b.set_show_removable_devices)

        disp = self._group(page, "Displays and Spaces")
        self._switch(disp, "Dock on Every Display", None, b.get_multi_monitor, b.set_multi_monitor)
        self._switch(disp, "Only This Display's Windows", None, b.get_isolate_monitors, b.set_isolate_monitors)
        self._switch(disp, "Only This Workspace's Apps", None, b.get_isolate_workspaces, b.set_isolate_workspaces)

        look = self._group(page, "Appearance")
        glass = self._expander(look, "Liquid Glass", "Refraction and blur behind the dock",
                               b.get_dock_liquid_glass, b.set_dock_liquid_glass)
        self._spin(glass, "Blur Radius", None, 0, 100, 1, b.get_dock_blur_radius, b.set_dock_blur_radius)
        self._spin(glass, "Glass Depth", None, 0.0, 1.0, 0.02, b.get_dock_glass_level, b.set_dock_glass_level, 2)
        self._spin(glass, "Edge Bending", None, 0.0, 1.0, 0.02, b.get_dock_edge_bending, b.set_dock_edge_bending, 2)
        self._color(glass, "Tint Color", None, b.get_dock_tint_color, b.set_dock_tint_color)
        self._spin(glass, "Tint Strength", None, 0.0, 1.0, 0.02, b.get_dock_tint_strength, b.set_dock_tint_strength, 2)
        self._spin(glass, "Brightness", None, 0.5, 1.5, 0.05, b.get_dock_brightness, b.set_dock_brightness, 2)
        self._spin(glass, "Saturation", None, 0.5, 2.5, 0.05, b.get_dock_saturation, b.set_dock_saturation, 2)
        shape = self._expander(look, "Shape", "Corners, opacity and border")
        self._spin(shape, "Corner Radius", None, 0, 40, 1, b.get_dock_corner_radius, b.set_dock_corner_radius)
        self._spin(shape, "Opacity", None, 0.0, 1.0, 0.05, b.get_dock_opacity, b.set_dock_opacity, 2)
        self._spin(shape, "Border Width", None, 0, 6, 1, b.get_dock_border_width, b.set_dock_border_width)
        self._color(shape, "Border Color", None, b.get_dock_border_color, b.set_dock_border_color, as_hex=False)
        self._switch(shape, "Automatic Height", "Follow the icon size", b.get_pill_thickness_auto, b.set_pill_thickness_auto)
        self._spin(shape, "Height", "Used when automatic height is off", 36, 120, 4,
                   b.get_pill_thickness, b.set_pill_thickness)

    # Desktop & Windows -------------------------------------------------------
    def _build_windows_page(self):
        page = self._page("windows")
        b = self.bridge

        zen = self._group(page, "Zen Mode", "Full-screen focus with the menu bar and dock hidden.")
        self._switch(zen, "Zen Mode", None, b.get_zen_mode_enabled, b.set_zen_mode_enabled)
        sc = Adw.ActionRow(title="Keyboard Shortcut")
        lbl = Gtk.ShortcutLabel(accelerator="<Control><Shift><Alt>F11", valign=Gtk.Align.CENTER)
        sc.add_suffix(lbl)
        self._note("Keyboard Shortcut zen")
        zen.add(sc)

        gaps = self._group(page, "Window Gaps")
        self._switch(gaps, "Window Gaps", "Space between windows and the screen edges",
                     b.get_gaps_enabled, b.set_gaps_enabled)
        self._switch(gaps, "Keep Gaps When Maximized", None, b.get_gaps_maximized, b.set_gaps_maximized)
        uni = Adw.SwitchRow(title="Same Gap on Every Edge")
        uni.set_active(b.get_gap_uniform())
        self._note("Same Gap on Every Edge")
        gaps.add(uni)
        uni_size = self._spin(gaps, "Gap", "Pixels", 0, 200, 2, b.get_gap_size, b.set_gap_size)
        edges = self._expander(gaps, "Edges", "Set each edge separately")

        def custom(setter):
            def f(v):
                if uni.get_active():
                    uni.set_active(False)
                setter(v)
            return f
        self._spin(edges, "Top", None, 0, 200, 2, b.get_gap_top, custom(b.set_gap_top))
        self._spin(edges, "Bottom", None, 0, 200, 2, b.get_gap_bottom, custom(b.set_gap_bottom))
        self._spin(edges, "Left", None, 0, 200, 2, b.get_gap_left, custom(b.set_gap_left))
        self._spin(edges, "Right", None, 0, 200, 2, b.get_gap_right, custom(b.set_gap_right))

        def sync(on):
            uni_size.set_sensitive(on)
            if on:
                edges.set_expanded(False)
        sync(uni.get_active())
        uni.connect("notify::active", lambda s, p: (b.set_gap_uniform(s.get_active()), sync(s.get_active())))

        corn = self._group(page, "Corners")
        self._switch(corn, "Rounded Corners", "Continuous corners on every window",
                     b.get_corners_enabled, b.set_corners_enabled)
        self._spin(corn, "Corner Radius", None, 0, 40, 1, b.get_corner_radius, b.set_corner_radius)
        self._spin(corn, "Smoothing", "0.8 matches Apple's continuous curve", 0.0, 1.0, 0.05,
                   b.get_corner_smoothing, b.set_corner_smoothing, 2)
        self._switch(corn, "Square When Maximized", None, b.get_unround_maximized, b.set_unround_maximized)
        self._switch(corn, "Skip libadwaita Apps", "They draw their own corners",
                     b.get_skip_libadwaita, b.set_skip_libadwaita)
        border = self._expander(corn, "Border")
        self._spin(border, "Width", None, 0, 10, 1, b.get_corner_border_width, b.set_corner_border_width)
        self._color(border, "Color", None, b.get_corner_border_color, b.set_corner_border_color, as_hex=False)

        tl = self._group(page, "Window Buttons")
        self._spin(tl, "Size", "Close, minimize and zoom", 10, 22, 1, b.get_titlebar_button_size, b.set_titlebar_button_size)
        self._spin(tl, "Spacing", None, 0, 24, 1, b.get_titlebar_button_spacing, b.set_titlebar_button_spacing)
        self._spin(tl, "Left Inset", None, 0, 40, 1, b.get_titlebar_button_margin_left, b.set_titlebar_button_margin_left)

        sh = self._group(page, "Shadows")
        self._switch(sh, "Window Shadows", None, b.get_shadow_enabled, b.set_shadow_enabled)
        act = self._expander(sh, "Active Window")
        self._spin(act, "Offset", None, 0, 40, 1, b.get_focused_shadow_v_offset, b.set_focused_shadow_v_offset)
        self._spin(act, "Softness", None, 0, 80, 2, b.get_focused_shadow_blur, b.set_focused_shadow_blur)
        self._spin(act, "Opacity", "Percent", 0, 100, 5, b.get_focused_shadow_opacity, b.set_focused_shadow_opacity)
        ina = self._expander(sh, "Inactive Windows")
        self._spin(ina, "Offset", None, 0, 40, 1, b.get_unfocused_shadow_v_offset, b.set_unfocused_shadow_v_offset)
        self._spin(ina, "Softness", None, 0, 80, 2, b.get_unfocused_shadow_blur, b.set_unfocused_shadow_blur)
        self._spin(ina, "Opacity", "Percent", 0, 100, 5, b.get_unfocused_shadow_opacity, b.set_unfocused_shadow_opacity)

    # Spotlight -----------------------------------------------------------------
    def _build_spotlight_page(self):
        page = self._page("spotlight")
        b = self.bridge

        top = self._group(page, None, "Search your Mac-style desktop from anywhere.")
        self._switch(top, "Spotlight", None, b.get_spotlight_enabled, b.set_spotlight_enabled)
        key = Adw.ActionRow(title="Keyboard Shortcut")
        accel = b.get_spotlight_shortcut()
        parsed = Gtk.accelerator_parse(accel) if accel else (False, 0, 0)
        if accel and parsed[0]:
            key.add_suffix(Gtk.ShortcutLabel(accelerator=accel, valign=Gtk.Align.CENTER))
        else:
            lbl = Gtk.Label(label=accel or "None", valign=Gtk.Align.CENTER)
            lbl.add_css_class("dimmed")
            key.add_suffix(lbl)
        self._note("Keyboard Shortcut spotlight")
        top.add(key)

        res = self._group(page, "Search Results", "Only selected categories appear in results.")
        for title, get, set in [
            ("Applications", b.get_spotlight_search_apps, b.set_spotlight_search_apps),
            ("Open Windows", b.get_spotlight_search_windows, b.set_spotlight_search_windows),
            ("Files and Documents", b.get_spotlight_search_files, b.set_spotlight_search_files),
            ("Clipboard", b.get_spotlight_search_clipboard, b.set_spotlight_search_clipboard),
            ("Calculator", b.get_spotlight_search_calc, b.set_spotlight_search_calc),
            ("Weather", b.get_spotlight_search_weather, b.set_spotlight_search_weather),
        ]:
            self._switch(res, title, None, get, set)
        self._switch(res, "Learn from Usage", "Rank apps you open often higher",
                     b.get_spotlight_adaptive_ranking, b.set_spotlight_adaptive_ranking)

        win = self._group(page, "Search Window")
        self._combo(win, "Position", None, [("center", "Center"), ("top", "Top"), ("bottom", "Bottom")],
                    b.get_spotlight_position, b.set_spotlight_position)
        self._spin(win, "Width", "Pixels", 400, 1200, 20, b.get_spotlight_width, b.set_spotlight_width)
        self._spin(win, "Opacity", "Percent", 65, 100, 5, b.get_spotlight_opacity, b.set_spotlight_opacity)
        self._spin(win, "Results Shown", None, 3, 20, 1, b.get_spotlight_max_results, b.set_spotlight_max_results)

    # ── actions ─────────────────────────────────────────────────────────
    def _toast(self, text):
        t = Adw.Toast.new(text)
        t.set_timeout(3)
        self.toast_overlay.add_toast(t)

    def _confirm_reset(self):
        dlg = Adw.AlertDialog(heading="Reset All Settings?",
                              body="Dock, menu bar, Spotlight, windows, glass and theme settings return to Mak's defaults.")
        dlg.add_response("cancel", "Cancel")
        dlg.add_response("reset", "Reset")
        dlg.set_response_appearance("reset", Adw.ResponseAppearance.DESTRUCTIVE)
        dlg.set_default_response("cancel")
        dlg.set_close_response("cancel")
        dlg.connect("response", lambda d, r: self._on_reset_to_defaults() if r == "reset" else None)
        dlg.present(self)

    def _on_reset_to_defaults(self):
        self.bridge.reset_to_macos_defaults()
        self._reload_all_pages()
        self._toast("Settings reset to defaults")

    def _json_filters(self):
        f = Gtk.FileFilter()
        f.set_name("JSON files")
        f.add_pattern("*.json")
        store = Gio.ListStore.new(Gtk.FileFilter)
        store.append(f)
        return f, store

    def _on_export_settings(self):
        f, store = self._json_filters()
        dialog = Gtk.FileDialog(title="Export Mak Settings", filters=store, default_filter=f,
                                initial_name="mak-settings.json")

        def done(d, res):
            try:
                file = d.save_finish(res)
            except GLib.Error:
                return
            path = file.get_path() if file else None
            if not path:
                return
            if not path.endswith(".json"):
                path += ".json"
            _, count = self.bridge.export_settings_json(path)
            self._toast(f"Exported {count} settings to {os.path.basename(path)}")
        dialog.save(self, None, done)

    def _on_import_settings(self):
        f, store = self._json_filters()
        dialog = Gtk.FileDialog(title="Import Mak Settings", filters=store, default_filter=f)

        def done(d, res):
            try:
                file = d.open_finish(res)
            except GLib.Error:
                return
            path = file.get_path() if file else None
            if not path:
                return
            ok, count = self.bridge.import_settings_json(path)
            if ok:
                self._reload_all_pages()
                self._toast(f"Restored {count} settings from {os.path.basename(path)}")
            else:
                self._toast(f"Couldn't import {os.path.basename(path)}")
        dialog.open(self, None, done)

    def _reload_extension(self):
        try:
            subprocess.run(["gnome-extensions", "disable", "mak@local"], check=True)
            subprocess.run(["gnome-extensions", "enable", "mak@local"], check=True)
            self._toast("Mak extension reloaded")
        except Exception as e:
            self._toast(f"Couldn't reload the extension: {e}")

    def _install_rounded_blur(self):
        cmd = "yay -S --noconfirm gnome-rounded-blur || paru -S --noconfirm gnome-rounded-blur"
        for argv in (["kitty", "--hold", "bash", "-c", cmd],
                     ["kgx", "-e", f"bash -c '{cmd}; echo Done. Press Enter to close; read'"],
                     ["gnome-terminal", "--", "bash", "-c", f"{cmd}; echo Done. Press Enter to close; read"]):
            try:
                subprocess.Popen(argv)
                return
            except Exception:
                continue
        self._toast("Couldn't open a terminal")


class MakApplication(Adw.Application):
    def __init__(self):
        super().__init__(application_id="org.gnome.shell.extensions.mak.controlcenter",
                         flags=Gio.ApplicationFlags.FLAGS_NONE)

    def do_startup(self):
        Adw.Application.do_startup(self)
        display = Gdk.Display.get_default()
        Gtk.IconTheme.get_for_display(display).add_search_path(os.path.join(APP_DIR, "icons"))
        provider = Gtk.CssProvider()
        provider.load_from_string(APP_CSS % {"tints": _tint_css(), "accents": _accent_css()})
        # above the user stylesheet (where mak-design installs itself): app CSS only
        # targets this app's own classes, so it never fights the theme.
        Gtk.StyleContext.add_provider_for_display(display, provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1)
        quit_action = Gio.SimpleAction.new("quit", None)
        quit_action.connect("activate", lambda *a: self.quit())
        self.add_action(quit_action)
        self.set_accels_for_action("app.quit", ["<Control>q"])
        self.set_accels_for_action("window.close", ["<Control>w"])

    def do_activate(self):
        win = self.props.active_window
        if not win:
            win = MakAppWindow(application=self)
        win.present()


def main():
    GLib.set_application_name("Mak")
    GLib.set_prgname("org.gnome.shell.extensions.mak.controlcenter")
    app = MakApplication()
    return app.run(sys.argv)


if __name__ == "__main__":
    sys.exit(main())
