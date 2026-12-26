"""Apply a macOS version to every toolkit, and undo it.

apply()   writes the generated files and points GNOME at them.
session   (see session.py) wraps apply() so a GNOME login applies mak and the logout
          puts back whatever was there before. The GTK config dirs and dconf are shared
          with other desktops on this machine (e.g. a Hyprland rice), so mak must not
          leave its settings behind when the GNOME session ends.
"""
import json
import os
import shutil
import subprocess

from . import gtk3, gtk4, shell
from .tokens import VERSIONS

HOME = os.path.expanduser("~")
CONFIG = os.environ.get("XDG_CONFIG_HOME", os.path.join(HOME, ".config"))
DATA = os.environ.get("XDG_DATA_HOME", os.path.join(HOME, ".local", "share"))
STATE = os.environ.get("XDG_STATE_HOME", os.path.join(HOME, ".local", "state"))
THEMES = os.path.join(DATA, "themes")   # GTK 3 searches $XDG_DATA_HOME/themes
MAK_DIR = os.path.join(CONFIG, "mak")
BACKUP_DIR = os.path.join(STATE, "mak", "session-backup")
MAK_SCHEMA = "org.gnome.shell.extensions.mak"

# GNOME keys mak sets for a session, and restores afterwards.
GNOME_KEYS = [
    ("org.gnome.desktop.interface", "gtk-theme"),
    ("org.gnome.desktop.interface", "icon-theme"),
    ("org.gnome.desktop.interface", "cursor-theme"),
    ("org.gnome.desktop.interface", "cursor-size"),
    ("org.gnome.desktop.interface", "font-name"),
    ("org.gnome.desktop.interface", "document-font-name"),
    ("org.gnome.desktop.interface", "color-scheme"),
    ("org.gnome.desktop.interface", "accent-color"),
    ("org.gnome.desktop.wm.preferences", "button-layout"),
    ("org.gnome.desktop.wm.preferences", "titlebar-font"),
    ("org.gnome.shell.extensions.user-theme", "name"),
]
GTK_CSS = [os.path.join(CONFIG, "gtk-4.0", "gtk.css"), os.path.join(CONFIG, "gtk-3.0", "gtk.css")]


EXT_SCHEMAS = os.path.join(DATA, "gnome-shell", "extensions", "mak@local", "schemas")


def _env():
    """gsettings only sees mak's schema if we point it at the extension's schemas dir."""
    env = dict(os.environ)
    if os.path.exists(os.path.join(EXT_SCHEMAS, "gschemas.compiled")):
        env["GSETTINGS_SCHEMA_DIR"] = EXT_SCHEMAS + (":" + env["GSETTINGS_SCHEMA_DIR"] if env.get("GSETTINGS_SCHEMA_DIR") else "")
    return env


def _gs(*args, check=False):
    r = subprocess.run(["gsettings", *args], capture_output=True, text=True, env=_env())
    if check and r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


def _has_key(schema, key):
    return subprocess.run(["gsettings", "range", schema, key], capture_output=True, env=_env()).returncode == 0


def prefs():
    """mak's own design preferences (stored in its GSettings schema, with defaults)."""
    def get(key, default):
        if not _has_key(MAK_SCHEMA, key):
            return default
        v = _gs("get", MAK_SCHEMA, key)
        try:
            return json.loads(v.replace("'", '"'))
        except ValueError:
            return v.strip("'")
    version = get("design-version", "tahoe")
    if version not in VERSIONS:
        version = "tahoe"
    accent = _gs("get", "org.gnome.desktop.interface", "accent-color").strip("'") or "blue"
    return {
        "version": version,
        "appearance": get("design-appearance", "auto"),          # light | dark | auto
        "glass": float(get("design-glass-tint", {"tahoe": 0.0, "mojave": 0.8}.get(version, 0.35))),
        "accent": accent,
        "font_scale": float(get("design-font-scale", 1.0)),
        "sidebar_size": get("design-sidebar-size", "medium"),
        "menubar_text": menubar_text(),
        "chromium_accent": get("chromium-topbar-accent", "default"),
        "toolbar_size": get("design-toolbar-size", "compact"),
        "shell_glass": bool(get("design-shell-glass", True)),
        "window_glass": bool(get("design-window-glass", False)),
        "corners": bool(get("corners-enabled", True)),
    }


def _is_dark_scheme():
    return _gs("get", "org.gnome.desktop.interface", "color-scheme").strip("'") == "prefer-dark"


def menubar_text():
    """'light' or 'dark' menu-bar text, picked from the wallpaper strip under the bar.

    macOS tints the transparent menu bar's text by the wallpaper, not by the app appearance.
    """
    key = "picture-uri-dark" if _is_dark_scheme() else "picture-uri"
    uri = _gs("get", "org.gnome.desktop.background", key).strip("'")
    path = uri[7:] if uri.startswith("file://") else uri
    try:
        from urllib.parse import unquote
        from PIL import Image
        with Image.open(unquote(path)) as im:
            im = im.convert("RGB")
            w, h = im.size
            # GNOME "zoom" scales to cover the screen and crops the overflow: sample the band
            # that actually sits under the 30px bar on a 16:9 screen.
            sw, sh = 16, 9
            if w / h > sw / sh:
                vw, vh = h * sw / sh, h
            else:
                vw, vh = w, w * sh / sw
            x0, y0 = (w - vw) / 2, (h - vh) / 2
            # macOS decides from the bar strip plus about one bar height below it.
            band = max(1, int(vh * 60 / 1080))
            strip = im.crop((int(x0), int(y0), int(x0 + vw), int(y0) + band)).resize((96, 4))
            px = list(strip.getdata())
        lum = sum(0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in px) / len(px) / 255
        # Measured on real Tahoe / 27 screenshots: white glyphs up to ~luma 157, black from
        # ~167 (biased towards white). One decision for the whole bar.
        if lum > 0.64:
            return "dark"
        # One colour for the whole bar: when part of the strip is bright (split or busy
        # wallpaper) keep white glyphs but lay a stronger shade under them.
        bright = sum(1 for r, g, b in px if 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.64 * 255) / len(px)
        return "light-strong" if bright > 0.2 else "light"
    except Exception:
        return "light"


def write_files(p):
    """Generate every file for prefs `p`; returns the GTK 3 theme name."""
    os.makedirs(os.path.join(CONFIG, "gtk-4.0"), exist_ok=True)
    with open(os.path.join(CONFIG, "gtk-4.0", "mak.css"), "w", encoding="utf-8") as f:
        f.write(gtk4.emit(p["version"], p))
    name = gtk3.write_theme(p["version"], THEMES, p)
    os.makedirs(MAK_DIR, exist_ok=True)
    shell.write(p["version"], p, os.path.join(MAK_DIR, "design.json"))
    return name


def _install_imports():
    """Make the user gtk.css files load mak (and only mak) for this session."""
    os.makedirs(os.path.join(CONFIG, "gtk-3.0"), exist_ok=True)
    with open(GTK_CSS[0], "w", encoding="utf-8") as f:
        f.write('/* mak-design session: restored at logout */\n@import url("mak.css");\n')
    with open(GTK_CSS[1], "w", encoding="utf-8") as f:
        f.write("/* mak-design session: the GTK 3 look comes from the Mak theme; restored at logout */\n")


def apply(p=None, session_files=True):
    p = p or prefs()
    name = write_files(p)
    if session_files:
        _install_imports()
    scheme = {"light": "prefer-light", "dark": "prefer-dark"}.get(p["appearance"])
    dark = scheme == "prefer-dark" if scheme else _is_dark_scheme()
    name = name + "-dark" if dark else name
    size = round(10 * p.get("font_scale", 1.0), 1)
    sets = [
        ("org.gnome.desktop.interface", "gtk-theme", name),
        ("org.gnome.desktop.interface", "font-name", "SF Pro Text %g" % size),
        ("org.gnome.desktop.interface", "document-font-name", "SF Pro Text %g" % size),
        ("org.gnome.desktop.wm.preferences", "button-layout", "close,minimize,maximize:"),
        ("org.gnome.desktop.wm.preferences", "titlebar-font", "SF Pro Text Bold %g" % size),
        # mak draws the shell from the design tokens on top of the stock theme.
        ("org.gnome.shell.extensions.user-theme", "name", ""),
    ]
    if scheme:
        sets.append(("org.gnome.desktop.interface", "color-scheme", scheme))
    # keep a mak icon style the user picked (Mak-Icons-Dark / -Tinted-* / -Clear-*)
    cur = subprocess.run(["gsettings", "get", "org.gnome.desktop.interface", "icon-theme"],
                         capture_output=True, text=True).stdout.strip().strip("'")
    roots = (os.path.join(HOME, ".local/share/icons"), os.path.join(HOME, ".icons"), "/usr/share/icons")
    # the style picked in mak's Appearance wins (stored in mak's settings so it survives logout)
    picked = _gs("get", MAK_SCHEMA, "icon-style").strip("'") if _has_key(MAK_SCHEMA, "icon-style") else ""
    if picked == "MacTahoe-dark":  # "Default": follow the design
        picked = ""
    if picked in ("Mak-Icons-Clear-Dark", "Mak-Icons-Clear-Light"):
        picked = "Mak-Icons-Clear-Dark" if dark else "Mak-Icons-Clear-Light"
    if picked and any(os.path.isdir(os.path.join(d, picked)) for d in roots):
        sets.append(("org.gnome.desktop.interface", "icon-theme", picked))
        cur = picked
    keep_icons = (bool(picked) and cur == picked) or (cur.startswith("Mak-Icons-") and any(
        os.path.isdir(os.path.join(d, cur)) for d in roots))
    for icon in (() if keep_icons else ("MacTahoe", "WhiteSur", "MacTahoe-dark")):
        if os.path.isdir(os.path.join(HOME, ".local/share/icons", icon)) or os.path.isdir("/usr/share/icons/" + icon) \
                or os.path.isdir(os.path.join(HOME, ".icons", icon)):
            sets.append(("org.gnome.desktop.interface", "icon-theme", icon))
            break
    # macOS uses the black arrow in light and dark alike
    for cur_theme in ("MacTahoe-cursors", "MacTahoe-light"):
        if any(os.path.isdir(os.path.join(d, cur_theme, "cursors")) for d in
               (os.path.join(HOME, ".local/share/icons"), os.path.join(HOME, ".icons"), "/usr/share/icons")):
            sets += [("org.gnome.desktop.interface", "cursor-theme", cur_theme),
                     ("org.gnome.desktop.interface", "cursor-size", "24")]
            break
    for schema, key, val in sets:
        _gs("set", schema, key, val)
    _sync_gtk3_ini(name, dark)
    _sync_mak(p)
    _flatpak()
    save_session_keys()
    return name


def sync_gtk3_variant():
    """Cheap re-point of gtk-theme when GNOME's dark style is toggled (GTK 3 apps)."""
    cur = _gs("get", "org.gnome.desktop.interface", "gtk-theme").strip("'")
    if not cur.startswith("Mak-"):
        return
    base = cur[:-5] if cur.endswith("-dark") else cur
    want = base + "-dark" if _is_dark_scheme() else base
    if want != cur:
        _gs("set", "org.gnome.desktop.interface", "gtk-theme", want)
    _sync_gtk3_ini(want, _is_dark_scheme())
    # follow light/dark only while the border colour is still mak's default (keep user edits)
    if _has_key(MAK_SCHEMA, "corner-border-color"):
        cur_b = _gs("get", MAK_SCHEMA, "corner-border-color").strip("'")
        if cur_b in ("rgba(255, 255, 255, 0.14)", "rgba(0, 0, 0, 0.12)"):
            _gs("set", MAK_SCHEMA, "corner-border-color", _corner_border())


def _sync_gtk3_ini(theme, dark):
    """GTK 3 / X11 apps (Electron native menus: VS Code, Chrome) also read gtk-3.0/settings.ini.
    Another rice left it on a dark theme with prefer-dark, giving white text on light menus:
    keep it on mak's theme and the current light/dark."""
    path = os.path.join(CONFIG, "gtk-3.0", "settings.ini")
    want = {"gtk-theme-name": theme, "gtk-application-prefer-dark-theme": "1" if dark else "0"}
    lines = []
    try:
        with open(path, encoding="utf-8") as f:
            lines = f.read().splitlines()
    except FileNotFoundError:
        pass
    if not any(l.strip() == "[Settings]" for l in lines):
        lines = ["[Settings]"] + lines
    seen = set()
    for i, l in enumerate(lines):
        k = l.split("=", 1)[0].strip()
        if k in want:
            lines[i] = f"{k}={want[k]}"
            seen.add(k)
    at = next(i for i, l in enumerate(lines) if l.strip() == "[Settings]") + 1
    for k, v in want.items():
        if k not in seen:
            lines.insert(at, f"{k}={v}")
    lines = [l for l in lines if not l.startswith("# glyph:")]
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    except Exception:
        pass


def _corner_border():
    return "rgba(255, 255, 255, 0.14)" if _is_dark_scheme() else "rgba(0, 0, 0, 0.12)"


def _shadow_keys(m):
    """mak's corner-module shadow from the token window shadow's main layer."""
    import re
    mm = re.match(r"\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)(?:px)?.*?rgba?\(([^)]*)\)", m.window_shadow or "")
    v, blur, alpha = 18.0, 60.0, 0.3
    if mm:
        v, blur = float(mm.group(2)), float(mm.group(3))
        parts = [x.strip() for x in mm.group(4).split(",")]
        alpha = float(parts[3]) if len(parts) > 3 else 1.0
    # The corner module draws one St box-shadow (blur ~ CSS blur) clipped to a 110px canvas.
    # macOS inactive windows keep a much lighter, tighter drop; dark mode needs a denser one
    # to read against dark wallpapers.
    dark = _is_dark_scheme()
    a = min(0.62, alpha * (1.35 if dark else 1.0))
    fv, fb = min(28, v * 0.65), min(78, blur * 0.75)
    return {
        "shadow-enabled": True,
        "focused-shadow-v-offset": int(round(fv)),
        "focused-shadow-blur": int(round(fb)),
        "focused-shadow-opacity": int(round(a * 100)),
        "unfocused-shadow-v-offset": int(round(fv * 0.5)),
        "unfocused-shadow-blur": int(round(fb * 0.6)),
        "unfocused-shadow-opacity": int(round(a * 100 * 0.5)),
    }


def _sync_mak(p):
    """Point mak's own shell knobs at the version's numbers (GNOME-only keys: no backup)."""
    from .tokens import resolve
    m = resolve(p["version"], "light", p)
    # Circular corners for both: apps paint circular corners (GTK, Chrome), and a squircle
    # clip over them leaves the border running over transparent corner pixels, so the
    # edge thins out round the curve.
    smooth = 0.0
    vals = {
        "corner-radius": int(round(m.window_radius)),
        "corner-smoothing": smooth,
        "dock-radius": int(round(m.dock_radius)),
        "dock-corner-radius": int(round(m.dock_radius)),
        "menu-corner-radius": int(round(m.menu_radius)),
        "quick-settings-radius": int(round(max(m.popover_radius, 20) + 6)),
        "notification-radius": int(round(m.notif_radius)),
        "osd-radius": int(round(m.notif_radius + 4)),
        "alttab-corner-radius": int(round(m.window_radius)),
        # macOS 26 and 27 both draw a fully transparent menu bar.
        "topbar-blur": False,
        "blur-panel": False,
        "topbar-opaque": False,
        # One clip for every window: GTK draws the same radius underneath, but GL/Vulkan
        # content (terminals, games, video) is not clipped by GTK, so the corner module
        # rounds libadwaita/libhandy windows too. macOS keeps corners when zoomed.
        "skip-libadwaita-app": False,
        "skip-libhandy-app": False,
        "unround-maximized": False,
        "keep-shadow-maximized": True,
        # Speed: blurring app windows re-renders on every focus change (flicker, lag), and
        # per-toggle glass in Quick Settings costs one shader pass per tile. Control Center
        # is styled by the design CSS instead.
        "blur-applications": False,
        "control-center-blur": False,
        "corner-border-width": 1,
        "corner-border-color": _corner_border(),
        **_shadow_keys(m),
    }
    # The design only supplies defaults: a knob the user changed in mak's settings (its value
    # differs from what mak last wrote) is left alone, so Desktop & Windows edits stick.
    rec_path = os.path.join(MAK_DIR, "design-defaults.json")
    try:
        with open(rec_path, encoding="utf-8") as f:
            rec = json.load(f)
    except Exception:
        rec = {}
    for key, val in vals.items():
        if not _has_key(MAK_SCHEMA, key):
            continue
        cur = _gs("get", MAK_SCHEMA, key)
        if key in rec and cur != rec[key]:
            continue  # user's own value
        _gs("set", MAK_SCHEMA, key, json.dumps(val) if not isinstance(val, bool) else str(val).lower())
        rec[key] = _gs("get", MAK_SCHEMA, key)
    try:
        os.makedirs(MAK_DIR, exist_ok=True)
        with open(rec_path, "w", encoding="utf-8") as f:
            json.dump(rec, f, indent=1)
    except Exception:
        pass


SESSION_KEYS = os.path.join(MAK_DIR, "session-keys.json")


def save_session_keys():
    """Remember this session's GNOME look (accent, scheme, icons…): the logout restore resets it."""
    vals = {"%s %s" % (s, k): _gs("get", s, k) for s, k in GNOME_KEYS}
    try:
        os.makedirs(MAK_DIR, exist_ok=True)
        with open(SESSION_KEYS, "w", encoding="utf-8") as f:
            json.dump(vals, f, indent=1)
    except Exception:
        pass


def reapply_session_keys():
    """At login: put back what the user had in their last mak session (apply() then sets its own keys)."""
    try:
        with open(SESSION_KEYS, encoding="utf-8") as f:
            vals = json.load(f)
    except Exception:
        return
    for s, k in GNOME_KEYS:
        v = vals.get("%s %s" % (s, k))
        if v:
            subprocess.run(["gsettings", "set", s, k, v.strip("'") if v.startswith("'") else v], capture_output=True)


def _flatpak():
    """Let sandboxed apps see the generated themes (read-only)."""
    if not shutil.which("flatpak"):
        return
    subprocess.run(["flatpak", "override", "--user",
                    "--filesystem=xdg-config/gtk-4.0:ro", "--filesystem=xdg-config/gtk-3.0:ro",
                    "--filesystem=xdg-data/themes:ro", "--filesystem=xdg-config/mak:ro"],
                   capture_output=True)


# ── session backup / restore ────────────────────────────────────────────────
def backup():
    """Save what mak is about to change. Keeps an older backup (a crashed session)."""
    if os.path.exists(os.path.join(BACKUP_DIR, "gsettings.json")):
        return False
    os.makedirs(BACKUP_DIR, exist_ok=True)
    vals = {"%s %s" % (s, k): _gs("get", s, k) for s, k in GNOME_KEYS}
    for i, path in enumerate(GTK_CSS):
        dst = os.path.join(BACKUP_DIR, "gtk%d.css" % i)
        if os.path.lexists(path):
            if os.path.islink(path):
                vals["link %d" % i] = os.readlink(path)
            else:
                shutil.copy2(path, dst)
        else:
            vals["absent %d" % i] = True
    with open(os.path.join(BACKUP_DIR, "gsettings.json"), "w", encoding="utf-8") as f:
        json.dump(vals, f, indent=1)
    return True


def restore():
    meta = os.path.join(BACKUP_DIR, "gsettings.json")
    if not os.path.exists(meta):
        return False
    save_session_keys()
    with open(meta, encoding="utf-8") as f:
        vals = json.load(f)
    for s, k in GNOME_KEYS:
        v = vals.get("%s %s" % (s, k))
        if v:
            subprocess.run(["gsettings", "set", s, k, v.strip("'") if v.startswith("'") else v], capture_output=True)
    for i, path in enumerate(GTK_CSS):
        if vals.get("absent %d" % i):
            if os.path.exists(path):
                os.remove(path)
        elif "link %d" % i in vals:
            if os.path.lexists(path):
                os.remove(path)
            os.symlink(vals["link %d" % i], path)
        else:
            src = os.path.join(BACKUP_DIR, "gtk%d.css" % i)
            if os.path.exists(src):
                shutil.copy2(src, path)
    shutil.rmtree(BACKUP_DIR, ignore_errors=True)
    return True
