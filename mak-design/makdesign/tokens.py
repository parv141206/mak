"""Load a macOS version's tokens and resolve them into one flat model per appearance.

Every emitter (GTK 4 / libadwaita, GTK 3, GNOME Shell, Qt, Electron) reads this model,
never the raw JSON, so all toolkits get the same numbers. The raw token files are measured
from Apple's official macOS UI kits (tokens/<version>.json, with notes in <version>_notes.md).

Lookup order for a value: this version in this appearance → (dark only) the other version's
dark value, since Apple's macOS 26 kit draws controls in light mode only → a default.
"""
import json
import os
import re
from types import SimpleNamespace

from . import color as C

HERE = os.path.dirname(os.path.abspath(__file__))
TOKENS_DIR = os.path.join(os.path.dirname(HERE), "tokens")
VERSIONS = {
    "tahoe": {"label": "macOS Tahoe", "macos": "26"},
    "goldengate": {"label": "macOS Golden Gate", "macos": "27"},
    "mojave": {"label": "macOS Mojave", "macos": "10.14"},
}
SIZES = ("mini", "small", "regular", "large", "xlarge")
GNOME_ACCENTS = ("blue", "teal", "green", "yellow", "orange", "red", "pink", "purple", "slate")
APPLE_FOR_GNOME = {"blue": "blue", "teal": "teal", "green": "green", "yellow": "yellow", "orange": "orange",
                   "red": "red", "pink": "pink", "purple": "purple", "slate": "gray"}
_cache = {}


def _merge(base, over):
    """Deep-merge `over` into a copy of `base`. A plain key in `over` replaces the base's
    per-appearance spellings of it too (k_light / k_dark), so overrides always win."""
    out = dict(base)
    for k, v in over.items():
        if k.startswith("_"):
            continue
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
        if not (k.endswith("_light") or k.endswith("_dark")):
            for suf in ("_light", "_dark"):
                if k + suf not in over:
                    out.pop(k + suf, None)
    return out


def load_raw(version):
    if version not in _cache:
        path = os.path.join(TOKENS_DIR, version + ".json")
        data = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
        if data.get("_base"):
            data = _merge(load_raw(data["_base"]), data)
        _cache[version] = data
    return _cache[version]


def _walk(d, path):
    cur = d
    for part in path.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return None
    return cur


class _T:
    """Token lookup across the light/dark spellings used in the token files."""

    def __init__(self, version, mode):
        self.mode = mode
        self.srcs = [load_raw(version)]
        if mode == "dark":
            other = "goldengate" if version == "tahoe" else "tahoe"
            self.srcs.append(load_raw(other))

    def raw(self, path, size=None):
        head, _, last = path.rpartition(".")
        pre = head + "." if head else ""
        cands = [f"{pre}{last}_{self.mode}", f"{pre}{self.mode}.{last}", f"{path}.{self.mode}"]
        # a plain key holds the light value or a mode-independent one
        if self.mode == "light" or not self._mode_specific(path):
            cands.append(path)
        for src in self.srcs:
            for c in cands:
                v = _walk(src, c)
                if isinstance(v, dict) and size and not (set(v) & {"light", "dark"}):
                    v = v.get(size, v.get("regular", v.get("medium")))
                if v is not None:
                    return v
        return None

    def _mode_specific(self, path):
        """True when the light file spells this key per appearance (so a bare key is light-only)."""
        head, _, last = path.rpartition(".")
        pre = head + "." if head else ""
        src = self.srcs[0]
        return _walk(src, f"{pre}{last}_light") is not None or _walk(src, f"{pre}light.{last}") is not None \
            or _walk(src, f"{pre}{last}_dark") is not None

    def num(self, path, default, size=None, index=None):
        v = self.raw(path, size)
        if isinstance(v, list) and v and index is not None:
            v = v[index]
        if isinstance(v, str):
            if v.lower().startswith("capsule"):
                return 999.0
            mnum = re.match(r"^-?\d+(\.\d+)?", v.strip())
            v = float(mnum.group(0)) if mnum else None
        if isinstance(v, dict):
            v = v.get("value")
        try:
            return float(v) if v is not None else (None if default is None else float(default))
        except (TypeError, ValueError):
            return None if default is None else float(default)

    def col(self, path, default, size=None):
        v = self.raw(path, size)
        if isinstance(v, list):
            v = v[0] if v else None
        if isinstance(v, dict):
            v = v.get("color") or v.get("fill") or v.get("value")
        if C.parse(v) is None:
            return default
        # keep the source spelling, minus any trailing annotation ("#fff with shadow ...")
        mm = re.match(r"^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))", v.strip()) if isinstance(v, str) else None
        return mm.group(1) if mm else C.css(v)

    def text(self, path, default=""):
        v = self.raw(path)
        return v if isinstance(v, str) else default

    def shadow(self, path, default):
        v = self.raw(path)
        if isinstance(v, str) and re.match(r"^(-?\d|inset|none)", v.strip()):
            return v
        return default


def _material(t, name, dark, g, light_default, dark_default):
    """Approximate a Liquid Glass material as one translucent fill.

    The kit stacks a lighten/darken pair: light glass = white at a (lighten) over #fafafa
    (darken); dark glass = black at a (darken) over #121212 (lighten). Over a blurred
    backdrop that reads as the second colour at roughly the first one's alpha.
    """
    raw = t.raw(f"materials.{name}.fill")
    fill = None
    if isinstance(raw, list) and len(raw) >= 2:
        a = C.parse(raw[0])
        b = C.parse(raw[1])
        if a and b:
            alpha = a[3] if not dark else min(0.85, a[3] + 0.25)
            fill = (b[0], b[1], b[2], alpha)
    if fill is None:
        fill = C.parse(dark_default if dark else light_default)
    # glass slider: 0 = clear, 1 = tinted (towards an opaque surface)
    alpha = min(0.97, fill[3] + (0.94 - fill[3]) * g)
    shadow = t.shadow(f"materials.{name}.shadow", "0 8px 40px rgba(0,0,0,0.12), 0 0 2px rgba(0,0,0,0.1)")
    if dark:
        shadow = shadow.replace("0.12)", "0.4)").replace("0 0 2px rgba(0,0,0,0.1)", "0 0 0 0.5px rgba(0,0,0,0.6)")
    return SimpleNamespace(
        fill=C.css((fill[0], fill[1], fill[2], alpha)),
        # edge light: the kit builds it from inset plus-lighter strokes; a hairline is the faithful flat equivalent
        highlight="rgba(255,255,255,0.16)" if dark else "rgba(255,255,255,0.85)",
        border="rgba(255,255,255,0.12)" if dark else "rgba(0,0,0,0.06)",
        shadow=shadow,
        blur=t.num(f"materials.{name}.blur_radius", 12),
        saturation=t.num(f"materials.{name}.saturation", 1.5),
        radius=t.num(f"materials.{name}.corner_radius", 20),
    )


def resolve(version, mode, prefs=None):
    """Flat design model for `version` in `mode` ('light'|'dark').

    prefs: {"accent": GNOME accent name, "glass": 0 (clear) .. 1 (tinted), "sidebar_size": small|medium|large}
    """
    prefs = prefs or {}
    t = _T(version, mode)
    dark = mode == "dark"
    gg = version == "goldengate"
    m = SimpleNamespace(version=version, mode=mode, dark=dark, macos=VERSIONS[version]["macos"])

    # ── system colours ───────────────────────────────────────────────────────
    defaults = {
        "light": {"red": "#ff383c", "orange": "#ff8d28", "yellow": "#ffcc00", "green": "#34c759", "mint": "#00c8b3",
                  "teal": "#00c3d0", "cyan": "#00c0e8", "blue": "#0088ff", "indigo": "#6155f5",
                  "purple": "#cb30e0", "pink": "#ff2d55", "brown": "#ac7f5e", "gray": "#8e8e93"},
        "dark": {"red": "#ff4245", "orange": "#ff9230", "yellow": "#ffd600", "green": "#30d158", "mint": "#00dac3",
                 "teal": "#00d2e0", "cyan": "#3cd3fe", "blue": "#0091ff", "indigo": "#6d7cff",
                 "purple": "#db34f2", "pink": "#ff375f", "brown": "#b78a66", "gray": "#98989d"},
    }[mode]
    m.palette = {k: C.hex6(t.col(f"colors.{k}", dv)) for k, dv in defaults.items()}
    accent_name = APPLE_FOR_GNOME.get(prefs.get("accent", "blue"), "blue")
    m.accent = m.palette[accent_name]
    m.accent_fg = "#ffffff"
    # menus highlight in a deeper blue than the accent swatch (kit: #0069f9 for blue)
    menu_sel = t.col("menu.selection", None)
    m.menu_sel = C.hex6(menu_sel) if (menu_sel and accent_name == "blue") else m.accent

    m.label = t.col("colors.label", "#ffffff" if dark else "rgba(0,0,0,0.85)")
    m.label2 = t.col("colors.secondary_label", "rgba(255,255,255,0.55)" if dark else "rgba(0,0,0,0.5)")
    m.label3 = t.col("colors.tertiary_label", "rgba(255,255,255,0.25)" if dark else "rgba(0,0,0,0.25)")
    m.label4 = t.col("colors.quaternary_label", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.1)")
    m.separator = t.col("colors.separator", "rgba(255,255,255,0.12)" if dark else "rgba(0,0,0,0.1)")
    m.window_bg = t.col("colors.window_bg", "#1e1e1e" if dark else "#ffffff")
    m.content_bg = t.col("colors.content_bg", m.window_bg)
    m.under_page_bg = t.col("colors.under_page_bg", "#161616" if dark else "#f5f5f5")
    m.alt_row = t.col("colors.alternating_row", "rgba(255,255,255,0.03)" if dark else "rgba(0,0,0,0.025)")
    m.fill = t.col("colors.control_fill", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.05)")
    m.fill2 = t.col("colors.secondary_fill", "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.08)")
    m.fill3 = t.col("colors.tertiary_fill", "rgba(255,255,255,0.05)" if dark else "rgba(0,0,0,0.05)")
    m.control_bg = t.col("colors.control_bg", "rgba(255,255,255,0.08)" if dark else "#ffffff")
    m.placeholder = t.col("colors.placeholder", "#8a8a8a" if dark else "#727272")
    m.sel_unfocused = t.col("colors.unemphasized_selected_bg", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.055)")
    m.focus_ring = C.css(m.accent, 0.25 if not dark else 0.45)
    m.link = m.accent

    # ── type ────────────────────────────────────────────────────────────────
    m.font_family = t.text("font.family", "SF Pro") or "SF Pro"
    m.font_size = t.num("font.body_size", 13)
    m.font_small = t.num("font.small_size", 11)
    m.control_weight = int(t.num("font.control_label_weight", 510))
    m.title_weight = int(t.num("font.title_weight", 700))
    m.headline_weight = int(t.num("font.headline_weight", 700))
    scale = {k: t.raw(f"font.scale.{k}") for k in ("large_title", "title1", "title2", "title3")}
    m.type_scale = {k: (v[0] if isinstance(v, list) else d) for (k, v), d in
                    zip(scale.items(), (26, 22, 17, 15))}

    # ── window ──────────────────────────────────────────────────────────────
    m.window_radius = t.num("window.corner_radius", 26)
    m.window_radius_compact = t.num("window.corner_radius_compact_toolbar", 20)
    m.window_radius_titlebar = t.num("window.corner_radius_titlebar_only", 14)
    m.window_radius_panel = t.num("window.corner_radius_utility_panel", 15)
    m.window_radius_sheet = t.num("window.corner_radius_sheet_dialog", 20)
    sh = t.shadow("window.shadow_active", "0 18px 60px rgba(0,0,0,0.3), 0 0 1px rgba(0,0,0,0.7)")
    if dark:
        sh = sh.replace("rgba(0,0,0,0.3)", "rgba(0,0,0,0.55)").replace("0 0 1px rgba(0,0,0,0.7)",
                                                                        "0 0 0 1px rgba(0,0,0,0.75)")
    m.window_shadow = sh
    m.window_shadow_inactive = t.shadow("window.shadow_inactive", None) or (
        "0 10px 36px rgba(0,0,0,%s), %s" % ("0.4" if dark else "0.16",
                                             "0 0 0 1px rgba(0,0,0,0.7)" if dark else "0 0 1px rgba(0,0,0,0.5)"))
    m.window_border = "rgba(255,255,255,0.12)" if dark else "rgba(255,255,255,0.45)"
    m.window_bg_inactive = t.col("window.bg_inactive", m.window_bg)

    # ── titlebar / toolbar ─────────────────────────────────────────────────
    m.titlebar_h = t.num("titlebar.height_toolbar", 52)
    m.titlebar_h_compact = t.num("titlebar.height_toolbar_compact", 40)
    m.titlebar_h_plain = t.num("titlebar.height_titlebar_only", 32)
    m.title_size = t.num("titlebar.title_size_toolbar", 15)
    m.title_size_plain = t.num("titlebar.title_size", 13)
    m.title_weight_bar = int(t.num("titlebar.title_weight", 700))
    m.title_color = t.col("titlebar.title_color", "rgba(255,255,255,0.85)" if dark else "#4c4c4c")
    m.subtitle_color = t.col("titlebar.subtitle.color", m.label2)
    tl = "titlebar.traffic_lights"
    m.tl_d = t.num(f"{tl}.diameter", 14)
    # Tahoe's file calls the gap "spacing"; Golden Gate's "spacing" is the pitch and has "gap".
    m.tl_gap = t.num(f"{tl}.gap", None) or t.num(f"{tl}.spacing", 9)
    if m.tl_gap > m.tl_d:
        m.tl_gap = m.tl_gap - m.tl_d
    m.tl_left = (t.num(f"{tl}.left_inset_toolbar_with_sidebar", None)
                 or t.num(f"{tl}.insets_by_style.unified_52", None, index=0) or 17)
    m.tl_left_plain = t.num(f"{tl}.left_inset", 9)
    m.tl_close = C.hex6(t.col(f"{tl}.close", "#ff736a"))
    m.tl_min = C.hex6(t.col(f"{tl}.minimize", "#ffcc00"))
    m.tl_zoom = C.hex6(t.col(f"{tl}.zoom", "#19c332"))
    # Golden Gate lights are shaded top->bottom. The kit's base fills are pale (heavy inner
    # shadows darken them), so use colours sampled from the rendered artboards instead.
    m.tl_grad = None
    if getattr(t, 'version', version) == "goldengate":
        if dark:
            m.tl_close, m.tl_min, m.tl_zoom = "#f05f56", "#ffbe1c", "#43be2b"
            m.tl_grad = {"close": ("#e8564d", "#f6736a"), "min": ("#f5b313", "#ffca3d"),
                         "zoom": ("#3bb424", "#58c840")}
        else:
            m.tl_close, m.tl_min, m.tl_zoom = "#f87d75", "#ffc837", "#89d662"
            m.tl_grad = {"close": ("#f96e64", "#f98f87"), "min": ("#ffbd16", "#ffd456"),
                         "zoom": ("#70ce41", "#a0de81")}
    m.tl_inactive = t.col(f"{tl}.inactive_fill", "rgba(255,255,255,0.2)" if dark else "rgba(0,0,0,0.15)")
    # The Golden Gate kit's light value (rgba(108,118,128,0.05)) relies on a plus-darker blend
    # CSS lacks: drawn normally it nearly vanishes. macOS shows solid light-grey dots.
    if not dark:
        m.tl_inactive = "rgba(0,0,0,0.17)"
    m.tl_border = "rgba(0,0,0,0.1)"
    m.tl_glyph = "rgba(0,0,0,0.55)"

    m.tb_btn_h = t.num("toolbar.button_height", 36)
    m.tb_btn_minw = t.num("toolbar.button_min_width", m.tb_btn_h)
    m.tb_cell = t.num("toolbar.icon_size", 28)
    m.tb_pitch = t.num("toolbar.icon_pitch_in_group", 32)
    m.tb_icon = 16
    m.tb_spacing = t.num("toolbar.item_spacing", 8)
    m.tb_group_pad = t.num("toolbar.group_padding", 4)
    m.tb_capsule = "border" not in (t.text("toolbar.group_style", "glass") or "glass")
    m.tb_icon_color = t.col("toolbar.icon_color", "rgba(255,255,255,0.9)" if dark else "#1a1a1a")
    m.tb_sel = t.col("toolbar.icon_selected_bg", "rgba(255,255,255,0.14)" if dark else "#e6e6e6")
    m.tb_search_w = t.num("toolbar.search_field.width", 159)
    m.tb_separator = "rgba(255,255,255,0.12)" if dark else "#f2f2f2"

    # ── sidebar ────────────────────────────────────────────────────────────
    style = t.text("sidebar.style", "edge_to_edge" if gg else "floating_inset")
    m.sidebar_floating = style.startswith("floating")
    m.sidebar_inset = t.num("sidebar.inset", 8) if m.sidebar_floating else 0
    m.sidebar_radius = t.num("sidebar.corner_radius", 17) if m.sidebar_floating else 0
    m.sidebar_width = t.num("sidebar.width_default", 240)
    size = prefs.get("sidebar_size", "medium")
    m.sidebar_row_h = t.num("sidebar.row_height", 32, size)
    m.sidebar_row_font = t.num("sidebar.row_font", 13, size, index=0)
    m.sidebar_icon = t.num("sidebar.icon_size", 22, size)
    m.sidebar_row_radius = t.num("sidebar.row_radius", 8)
    m.sidebar_row_inset = t.num("sidebar.row_inset_h", 10)
    m.sidebar_content_inset = t.num("sidebar.content_inset_h", 16)
    m.sidebar_sel = t.col("sidebar.selection", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.055)")
    m.sidebar_header_fg = t.col("sidebar.section_header_color", m.label2)
    m.sidebar_header_size = t.num("sidebar.section_header_size", 11)
    m.sidebar_header_weight = int(t.num("sidebar.section_header_weight", 700))
    tint = t.raw("sidebar.icon_tinted")
    m.sidebar_icon_tinted = bool(tint) if tint is not None else gg

    # ── buttons and controls ───────────────────────────────────────────────
    m.btn_h = {s: t.num("buttons.height", d, s) for s, d in zip(SIZES, (16, 20, 24, 28, 36))}
    m.btn_radius = {s: t.num("buttons.radius", d, s) for s, d in zip(SIZES, (4, 5, 6, 14, 18))}
    m.btn_pad = {s: t.num("buttons.padding_h", d, s) for s, d in zip(SIZES, (7, 10, 16, 16, 16))}
    m.btn_font = {s: t.num("buttons.font_size", d, s) for s, d in zip(SIZES, (10, 11, 13, 13, 13))}
    m.btn_weight = int(t.num("buttons.font_weight", 510))
    m.btn_bg = t.col("buttons.bordered_bg", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.05)")
    m.btn_fg = t.col("buttons.bordered_fg", "rgba(255,255,255,0.9)" if dark else "#1a1a1a")
    m.btn_shadow = t.shadow("buttons.shadow", "none")
    m.btn_pressed = t.col("buttons.pressed_overlay", "rgba(255,255,255,0.15)" if dark else "rgba(0,0,0,0.15)")
    m.btn_on = t.col("buttons.on_state_bg", "rgba(255,255,255,0.18)" if dark else "rgba(0,0,0,0.13)")
    m.btn_prominent = C.hex6(t.col("buttons.prominent_bg", m.accent)) if accent_name == "blue" else m.accent
    m.btn_destructive_bg = t.col("buttons.destructive_bg", "rgba(255,66,69,0.3)" if dark else "rgba(255,56,60,0.25)")
    m.btn_destructive_fg = t.col("buttons.destructive_fg", m.palette["red"])
    m.btn_secondary_bg = C.css(m.accent, 0.1 if not dark else 0.2)
    m.btn_secondary_fg = m.accent

    m.field_h = {s: t.num("text_field.height", d, s) for s, d in zip(SIZES, (16, 20, 24, 28, 36))}
    m.field_radius = {s: t.num("text_field.radius", d, s) for s, d in zip(SIZES, (4, 5, 6, 7, 9))}
    m.field_pad = t.num("text_field.padding_h", 8, "regular")
    m.field_bg = t.col("text_field.bg", "rgba(255,255,255,0.05)" if dark else "#ffffff")
    m.field_border = t.col("text_field.border", "rgba(255,255,255,0.12)" if dark else "rgba(0,0,0,0.08)")
    m.focus_w = t.num("text_field.focus_ring_width", 3.5)
    m.search_h = t.num("search_field.height", 24, "regular")
    m.search_radius = t.num("search_field.radius", 999, "regular")
    m.search_bg = t.col("search_field.bg", "rgba(255,255,255,0.05)" if dark else "#ffffff")

    m.seg_h = t.num("segmented.height", 24, "regular")
    m.seg_radius = t.num("segmented.radius", 6, "regular")
    m.seg_track = t.col("segmented.track_bg", "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.05)")
    seg_sel = t.col("segmented.selected_bg", None)
    m.seg_sel = m.accent if (seg_sel and C.hex6(seg_sel) in ("#0088ff", "#0091ff")) else (seg_sel or m.accent)
    m.seg_sel_fg = "#ffffff" if C.luminance(m.seg_sel) < 0.6 else m.label
    m.seg_sep = "rgba(255,255,255,0.12)" if dark else "#e6e6e6"

    m.switch_w = t.num("switch.track_width", 54, "regular")
    m.switch_h = t.num("switch.track_height", 24, "regular")
    m.knob_w = t.num("switch.knob_size", 32, "regular", index=0)
    m.knob = t.num("switch.knob_size", 20, "regular", index=1)
    m.knob_inset = t.num("switch.knob_inset", 2, "regular")
    m.switch_off = t.col("switch.off_bg", "rgba(255,255,255,0.14)" if dark else "rgba(0,0,0,0.06)")
    m.knob_fill = "rgba(255,255,255,0.96)" if not dark else "rgba(255,255,255,0.92)"
    m.knob_shadow = ("0 0 1px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.12), 0 0 12px rgba(0,0,0,0.05)"
                     if not dark else "0 0 1px rgba(0,0,0,0.5), 0 1px 3px rgba(0,0,0,0.35)")

    m.check = t.num("checkbox.size", 16, "regular")
    m.check_radius = t.num("checkbox.radius", 5.5, "regular")
    m.check_bg = t.col("checkbox.bg", "rgba(255,255,255,0.1)" if dark else "rgba(0,0,0,0.05)")
    m.check_border = "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.04)"
    m.radio = t.num("radio.size", m.check, "regular")
    m.radio_dot = t.num("radio.dot_size", 4.8, "regular")

    m.slider_track = t.num("slider.track_height", 6, "regular")
    m.slider_knob_w = t.num("slider.knob_width", 20, "regular")
    m.slider_knob_h = t.num("slider.knob_height", 16, "regular")
    m.slider_track_bg = t.col("slider.track_bg", "rgba(255,255,255,0.12)" if dark else "rgba(0,0,0,0.06)")
    m.progress_h = t.num("progress.bar_height_small", 6)
    m.scroll_w = t.num("scrollbar.thumb_width", 6)
    m.scroll_thumb = t.col("scrollbar.thumb", "rgba(255,255,255,0.3)" if dark else "rgba(0,0,0,0.25)")

    # ── menus / popovers / dialogs ─────────────────────────────────────────
    m.menu_radius = t.num("menu.corner_radius", 13)
    m.menu_pad_v = t.num("menu.padding_v", 5)
    m.menu_row_inset = t.num("menu.row_inset_h", 5)
    m.menu_text_x = t.num("menu.text_x_no_icons", 20)
    m.menu_row_h = t.num("menu.row_height", 24)
    m.menu_row_radius = t.num("menu.row_radius", 8)
    m.menu_font = t.num("menu.font_size", 13)
    m.menu_weight = int(t.num("menu.font_weight", 510))
    m.menu_sep = t.col("menu.separator_color", "rgba(255,255,255,0.12)" if dark else "#e6e6e6")
    m.menu_sep_h = t.num("menu.separator_height", 11)
    m.menu_shortcut = t.col("menu.shortcut_color", "rgba(255,255,255,0.35)" if dark else "#bfbfbf")
    m.menu_header = t.col("menu.header.color", m.label2)
    m.menu_submenu_bg = t.col("menu.submenu_open_bg", "rgba(255,255,255,0.12)" if dark else "#e6e6e6")
    m.menu_shadow = t.shadow("menu.shadow", "0 0 25px rgba(0,0,0,0.16), 0 0 2px rgba(0,0,0,0.1)")
    if dark:
        m.menu_shadow = "0 0 25px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(0,0,0,0.8)"

    m.popover_radius = t.num("popover.corner_radius", 20)
    m.popover_shadow = t.shadow("popover.shadow", "0 4px 20px rgba(0,0,0,0.25), 0 0 2px rgba(0,0,0,0.7)")
    m.popover_pad = t.num("popover.padding", 12)
    m.alert_w = t.num("alert.width", 260)
    m.alert_radius = t.num("alert.corner_radius", 26)
    m.alert_pad = t.num("alert.padding", 16)
    m.alert_btn_h = t.num("alert.button_height", 28)
    m.alert_btn_radius = t.num("alert.button_radius", 999)
    m.alert_btn_gap = t.num("alert.button_gap.stacked", 6)
    m.alert_cancel_bg = t.col("alert.cancel_bg", "rgba(255,255,255,0.12)" if dark else "#e6e6e6")
    m.alert_cancel_fg = t.col("alert.cancel_fg", "rgba(255,255,255,0.9)" if dark else "#4d4d4d")
    m.alert_preferred = C.hex6(t.col("alert.preferred_bg", m.accent)) if accent_name == "blue" else m.accent
    m.alert_shadow = "0 17px 45px rgba(0,0,0,%s), 0 0 0 1px rgba(0,0,0,%s)" % (
        "0.6" if dark else "0.5", "0.6" if dark else "0.06")
    m.dialog_radius = t.num("dialog.corner_radius", m.window_radius_sheet)
    m.tooltip_radius = max(t.num("tooltip.corner_radius", 4), 4)  # the kit's 1px reads as a hard rect on Linux
    m.tooltip_pad = t.num("tooltip.padding", 6, index=1)
    m.tooltip_pad_v = t.num("tooltip.padding", 3, index=0)
    m.tooltip_font = t.num("tooltip.font_size", 11)
    m.tooltip_bg = t.col("tooltip.bg", "rgba(40,40,40,0.94)" if dark else "rgba(246,246,246,0.96)")
    m.tooltip_fg = t.col("tooltip.fg", "rgba(255,255,255,0.85)" if dark else "#4c4c4c")
    m.group_radius = t.num("form.group_radius", t.num("group_box.corner_radius", 12))
    m.group_bg = t.col("group_box.bg", "rgba(255,255,255,0.04)" if dark else "rgba(0,0,0,0.03)")
    m.group_border = "rgba(255,255,255,0.06)" if dark else "rgba(0,0,0,0.03)"
    m.form_row_h = t.num("form.row_height", 44)
    m.form_sep = t.col("form.separator_color", "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.05)")
    m.form_sep_inset = t.num("form.separator_inset", 10)
    m.list_row_h = t.num("list.row_height", 24)
    m.list_sel_radius = t.num("list.selection_radius", 8)
    m.notif_w = t.num("notification.width", 344)
    m.notif_radius = t.num("notification.corner_radius", 16)
    m.notif_pad = t.num("notification.padding", 14, index=1)
    m.notif_icon = t.num("notification.icon_size", 32)

    # ── materials (Liquid Glass) ───────────────────────────────────────────
    g = float(prefs.get("glass", 0.0 if not gg else 0.35))
    m.glass_level = g
    m.glass = _material(t, "glass_regular", dark, g, "rgba(250,250,250,0.7)", "rgba(18,18,18,0.65)")
    m.glass_small = _material(t, "glass_small", dark, g, "rgba(250,250,250,0.4)", "rgba(26,26,26,0.65)")
    m.glass_large = _material(t, "glass_large", dark, g, "rgba(250,250,250,0.7)", "rgba(26,26,26,0.65)")
    m.glass_clear = _material(t, "glass_clear", dark, 0.0, "rgba(255,255,255,0.25)", "rgba(20,20,20,0.3)")
    # Dark default: the kit's dark regular glass (black 40% darken over #121212), which
    # reads as ~55% over the blurred backdrop; measured Tahoe dark menus agree (~50-55%).
    m.mat_menu = _material(t, "menu", dark, g, "rgba(250,250,250,0.7)", "rgba(22,22,24,0.56)")
    m.mat_popover = _material(t, "popover", dark, g, "rgba(250,250,250,0.7)", "rgba(22,22,24,0.56)")
    m.mat_sidebar = _material(t, "sidebar", dark, g, "rgba(250,250,250,0.7)", "rgba(26,26,26,0.65)")
    m.mat_hud = _material(t, "hud", dark, g, "rgba(250,250,250,0.6)", "rgba(24,24,24,0.6)")
    m.mat_menu.shadow = m.menu_shadow
    m.mat_popover.shadow = m.popover_shadow if not dark else "0 4px 20px rgba(0,0,0,0.5), 0 0 0 0.5px rgba(0,0,0,0.8)"

    # Opaque stand-ins where a toolkit cannot blur what is behind it (GTK popovers, Qt).
    # Liquid Glass over a typical window reads as this.
    # light values sampled from Apple's rendered macOS 26 window (sidebar #fafafa, capsules #fafafa)
    m.menu_solid = "#2b2b2d" if dark else "#f6f6f6"
    m.popover_solid = "#2b2b2d" if dark else "#fbfbfb"
    m.sidebar_solid = "#232325" if dark else "#fafafa"
    m.tb_bg = "#2f2f31" if dark else "#fafafa"
    m.tb_shadow = ("0 0 0 0.5px rgba(255,255,255,0.1), 0 2px 14px rgba(0,0,0,0.45)" if dark else
                   "0 0 0 0.5px rgba(0,0,0,0.035), 0 3px 16px rgba(0,0,0,0.075)")
    m.sidebar_shadow = ("0 0 0 0.5px rgba(255,255,255,0.08), 0 4px 30px rgba(0,0,0,0.5)" if dark else
                        "0 0 0 0.5px rgba(0,0,0,0.06), 0 2px 24px rgba(0,0,0,0.07)")
    # GTK draws the floating sidebar over the window itself, so the glass becomes a tone of it
    if m.sidebar_floating:
        m.sidebar_bg = m.sidebar_solid
    else:
        # The kit's sidebar is a translucent material over the blurred desktop. GTK windows
        # get no backdrop blur, so translucency would just show the window colour (near-black
        # in dark mode): use the tone the material reads as over a typical desktop instead.
        raw = t.col("sidebar.bg", None)
        if raw and C.alpha(raw) >= 0.99:
            m.sidebar_bg = raw
        else:
            m.sidebar_bg = "#262628" if dark else "#f0f0f2"
    m.sidebar_border = "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.04)"

    # ── menu bar / dock (shell) ───────────────────────────────────────────
    m.menubar_h = t.num("menubar.height", 34)
    # Kit heights include the notch band; on a plain 1x display macOS draws ~24pt.
    m.menubar_h = min(m.menubar_h, float(prefs.get("menubar_height", 30)))
    m.menubar_item_h = t.num("menubar.item_height", 24)
    m.menubar_item_radius = t.num("menubar.item_radius", 13)
    m.menubar_pad = t.num("menubar.item_padding_h", 10)
    m.menubar_font = t.num("menubar.font_size", 13)
    m.menubar_weight = int(t.num("menubar.font_weight", 510))
    m.menubar_app_weight = int(t.num("menubar.font_weight_app_name", 860))
    m.menubar_sel = t.col("menubar.selected_bg", "rgba(255,255,255,0.08)" if dark else "rgba(0,0,0,0.08)")
    m.menubar_fg = t.col("menubar.fg_on_dark" if dark else "menubar.fg_on_light", "#ffffff" if dark else "rgba(0,0,0,0.85)")
    m.dock_h = t.num("dock.height", 57)
    m.dock_icon = t.num("dock.icon_size", 36)
    m.dock_radius = t.num("dock.corner_radius", 15)
    m.dock_radius_ratio = m.dock_radius / max(m.dock_h, 1)
    m.dock_pad = t.num("dock.padding", 10, index=0)
    m.dock_spacing = t.num("dock.icon_spacing", 9)
    m.dock_gap = t.num("dock.bottom_gap", 5)
    m.dock_bg = m.glass_small.fill
    if version == "mojave":   # Mojave keeps the current (Tahoe) dock untouched
        m.dock_bg = _material(t, "glass_small", dark, 0.0, "rgba(250,250,250,0.4)", "rgba(26,26,26,0.65)").fill
    m.dock_border = m.glass_small.highlight
    m.notif_bg = m.glass.fill
    # Toolbar size. "regular" is the kit's 52pt unified toolbar (36pt capsules); "compact"
    # is its 40pt compact toolbar, which reads right at 1x scale on a 1080p screen.
    m.toolbar_size = prefs.get("toolbar_size", "compact")
    if m.toolbar_size == "compact":
        m.titlebar_h = m.titlebar_h_compact
        m.tb_btn_h = 30.0
        m.tb_btn_minw = 30.0
        m.tb_cell = 24.0
        m.tb_pitch = 26.0
        m.tb_spacing = 8.0
        m.title_size = m.title_size_plain
        m.tl_left = min(m.tl_left, 13.0)
    # The compositor rounds every window at window_radius; lights tucked closer to the edge
    # than ~0.7r crowd the curve (Tahoe's 26px corner with the kit's 9/13px insets).
    m.tl_left = max(m.tl_left, round(m.window_radius * 0.7))
    m.tl_left_plain = max(m.tl_left_plain, round(m.window_radius * 0.7))
    return m
