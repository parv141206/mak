"""Restyle MacTahoe's blue folders (places + mimes) to match each makicons style.

Every MacTahoe folder shares one template: four blue gradient stops (back tab / front
body), a white "paper" sheet, two white highlight strokes and a white glyph. We recolour
those parts per style and write SVGs next to the app PNGs, so the theme's folders and
file-manager icons follow the chosen look.

    python3 -B -m makicons.folders            # all installed Mak-Icons-* themes
"""
import configparser
import os
import re
import subprocess
from pathlib import Path

ICONS = Path.home() / ".local" / "share" / "icons"
SRC = ICONS / "MacTahoe-dark"
SUBDIRS = ("places/scalable", "mimes/scalable")
BLUE = ("#7cc1ea", "#56a1d3", "#88ccf2", "#67b1de")  # back-top, back-bottom, front-top, front-bottom
HIGHLIGHTS = ('d="M1.852 4.498', 'd="M1.944 2.381')

# style -> (stop colours [(hex, opacity)] x4, paper (hex, opacity), glyph hex)
STYLES = {
    "Dark": ([("#4c4c53", 1), ("#3b3b41", 1), ("#5a5a62", 1), ("#45454c", 1)], ("#a2a2a8", 1), "#86c2ff"),
    "Clear-Dark": ([("#ffffff", .20), ("#ffffff", .13), ("#ffffff", .30), ("#ffffff", .18)], ("#ffffff", .16), "#ffffff"),
    "Clear-Light": ([("#d4d4da", .9), ("#c2c2ca", .9), ("#ededf2", .92), ("#d9d9e0", .92)], ("#ffffff", 1), "#8a8a92"),
    "Tinted-blue": ([("#34507f", 1), ("#283f66", 1), ("#2f4b78", 1), ("#22385c", 1)], ("#8aa2c8", 1), "#b8d3ff"),
}


def _stop(hex_, op):
    return f'stop-color="{hex_}"' + (f' stop-opacity="{op:g}"' if op < 1 else "")


def restyle(svg, style):
    stops, paper, glyph = STYLES[style]
    for blue, (h, op) in zip(BLUE, stops):
        svg = re.sub(f'stop-color="{blue}"', _stop(h, op), svg, flags=re.I)

    def white(m):
        tag = m.group(0)
        if any(h in tag for h in HIGHLIGHTS):
            return tag
        if tag.startswith("<rect"):  # the paper sheet behind the front body
            out = tag.replace('fill="#fff"', f'fill="{paper[0]}"')
            return out.replace("<rect", f'<rect fill-opacity="{paper[1]:g}"', 1) if paper[1] < 1 else out
        return tag.replace('fill="#fff"', f'fill="{glyph}"')

    svg = re.sub(r'<(?:path|rect|circle|ellipse|polygon)\b[^>]*fill="#fff"[^>]*>', white, svg)

    def emboss(m):  # the glyph: an unfilled (black) path at opacity .15, no blur filter
        tag = m.group(0)
        if "fill=" in tag or "filter=" in tag:
            return tag
        return tag.replace('opacity=".15"', f'fill="{glyph}" opacity=".9"')

    return re.sub(r'<path\b[^>]*opacity="\.15"[^>]*>', emboss, svg)


def _ensure_dirs(theme_dir):
    idx = theme_dir / "index.theme"
    cp = configparser.ConfigParser(interpolation=None)
    cp.optionxform = str
    cp.read(idx)
    it = cp["Icon Theme"]
    dirs = [d for d in it.get("Directories", "").split(",") if d]
    for sub in SUBDIRS:
        if sub not in dirs:
            dirs.append(sub)
        ctx = "Places" if sub.startswith("places") else "MimeTypes"
        cp[sub] = {"Size": "64", "MinSize": "16", "MaxSize": "512", "Context": ctx, "Type": "Scalable"}
    it["Directories"] = ",".join(dirs)
    with open(idx, "w") as f:
        cp.write(f, space_around_delimiters=False)


def build(style, theme_dir):
    n = 0
    for sub in SUBDIRS:
        out = theme_dir / sub
        out.mkdir(parents=True, exist_ok=True)
        for f in sorted((SRC / sub).glob("*.svg")):
            try:
                svg = Path(os.path.realpath(f)).read_text()
            except OSError:
                continue
            if BLUE[2] not in svg.lower():
                continue
            (out / f.name).write_text(restyle(svg, style))
            n += 1
    _ensure_dirs(theme_dir)
    subprocess.run(["gtk-update-icon-cache", "-qf", str(theme_dir)], check=False)
    return n


def style_of(theme_name):
    s = theme_name.removeprefix("Mak-Icons-")
    if s in STYLES:
        return s
    if s.startswith("Tinted-"):
        return "Tinted-blue"
    return None


if __name__ == "__main__":
    for d in sorted(ICONS.glob("Mak-Icons-*")):
        st = style_of(d.name)
        if st:
            print(d.name, build(st, d))
