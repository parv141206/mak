#!/usr/bin/env python3
"""Resolve icon names to files: icon-lookup.py <theme> <name>... -> JSON {name: path|""}.

Used by services/Apps.qml. Qt's icon-theme lookup in Quickshell intermittently returns
the fallback icon once the shell has been running a while, so the shell resolves app
icons itself, following the freedesktop icon theme spec (theme, its Inherits chain,
hicolor, /usr/share/pixmaps), preferring scalable icons, then the largest bitmap.
"""
import configparser
import json
import os
import sys

home = os.path.expanduser("~")
data_dirs = [os.environ.get("XDG_DATA_HOME", home + "/.local/share")] + \
    os.environ.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":")
bases = [home + "/.icons"] + [d + "/icons" for d in data_dirs if d]
EXTS = (".svg", ".png", ".xpm")


def theme_dirs(theme):
    """[(path, is_scalable, size)] for one theme across all base dirs, best first."""
    out, inherits = [], []
    for b in bases:
        root = os.path.join(b, theme)
        idx = os.path.join(root, "index.theme")
        if not os.path.isfile(idx):
            continue
        cp = configparser.ConfigParser(interpolation=None, strict=False)
        try:
            cp.read(idx, encoding="utf-8")
        except Exception:
            continue
        sec = cp["Icon Theme"] if cp.has_section("Icon Theme") else {}
        if not inherits:
            inherits = [t.strip() for t in sec.get("Inherits", "").split(",") if t.strip()]
        for d in sec.get("Directories", "").split(","):
            d = d.strip()
            if not d:
                continue
            p = os.path.join(root, d)
            if not os.path.isdir(p):
                continue
            s = cp[d] if cp.has_section(d) else {}
            typ = s.get("Type", "Threshold")
            try:
                size = int(s.get("Size", "0"))
            except ValueError:
                size = 0
            out.append((p, typ == "Scalable" or "scalable" in d, size, "/apps" in "/" + d or d.startswith("apps")))
    # apps dirs first, scalable first, then bigger sizes
    out.sort(key=lambda t: (not t[3], not t[1], -t[2]))
    return out, inherits


def chain(theme):
    seen, order, todo = set(), [], [theme]
    cache = {}
    while todo:
        t = todo.pop(0)
        if t in seen:
            continue
        seen.add(t)
        dirs, inh = theme_dirs(t)
        cache[t] = dirs
        order.append(t)
        todo.extend(inh)
    if "hicolor" not in seen:
        cache["hicolor"] = theme_dirs("hicolor")[0]
        order.append("hicolor")
    return [d for t in order for d in cache[t]]


def main():
    theme, names = sys.argv[1], sys.argv[2:]
    dirs = chain(theme)
    listing = {}

    def has(d, f):
        if d not in listing:
            try:
                listing[d] = set(os.listdir(d))
            except OSError:
                listing[d] = set()
        return f in listing[d]

    res = {}
    for name in names:
        found = ""
        if name.startswith("/"):
            found = name if os.path.isfile(name) else ""
        else:
            for d, *_ in dirs:
                for e in EXTS:
                    if has(d, name + e):
                        found = os.path.join(d, name + e)
                        break
                if found:
                    break
            if not found:
                for e in EXTS:
                    p = "/usr/share/pixmaps/" + name + e
                    if os.path.isfile(p):
                        found = p
                        break
        res[name] = os.path.realpath(found) if found else ""
    json.dump(res, sys.stdout)


if __name__ == "__main__":
    main()
