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
        "glass": float(get("design-glass-tint", 0.0 if version == "tahoe" else 0.35)),
        "accent": accent,
        "font_scale": float(get("design-font-scale", 1.0)),
        "sidebar_size": get("design-sidebar-size", "medium"),
        "menubar_text": menubar_text(),
        "chromium_accent": get("chromium-topbar-accent", "default"),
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
            strip = im.crop((0, 0, w, max(1, h // 20))).resize((64, 4))
            px = list(strip.getdata())
        lum = sum(0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in px) / len(px) / 255
        return "dark" if lum > 0.62 else "light"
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
    for icon in ("MacTahoe", "WhiteSur", "MacTahoe-dark"):
        if os.path.isdir(os.path.join(HOME, ".local/share/icons", icon)) or os.path.isdir("/usr/share/icons/" + icon) \
                or os.path.isdir(os.path.join(HOME, ".icons", icon)):
            sets.append(("org.gnome.desktop.interface", "icon-theme", icon))
            break
    for schema, key, val in sets:
        _gs("set", schema, key, val)
    _sync_mak(p)
    _flatpak()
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


def _sync_mak(p):
    """Point mak's own shell knobs at the version's numbers (GNOME-only keys: no backup)."""
    from .tokens import resolve
    m = resolve(p["version"], "light", p)
    smooth = 0.6 if p["version"] == "goldengate" else 0.0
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
    }
    for key, val in vals.items():
        if _has_key(MAK_SCHEMA, key):
            _gs("set", MAK_SCHEMA, key, json.dumps(val) if not isinstance(val, bool) else str(val).lower())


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
