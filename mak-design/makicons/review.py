"""Contact sheets for visual review (test set rounds, random samples, class galleries)."""
import collections
import json
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import pipeline, raster, styles

REVIEW = raster.CACHE / "review"

# ~60 icons spanning every kind of source artwork; the user's dock first.
TEST_SET = [
    # dock
    "org.gnome.Nautilus", "google-chrome", "code", "org.gnome.Calculator", "org.gnome.Settings", "spotify",
    "discord", "obsidian", "org.gnome.Calendar", "org.gnome.clocks", "firefox", "kitty",
    "org.gnome.SystemMonitor", "com.github.xournalpp.xournalpp", "inkscape", "vlc", "org.gnome.Loupe",
    "org.gnome.Software",
    # flat glyph on colour
    "telegram", "slack", "steam", "whatsapp", "signal-desktop", "thunderbird", "org.gnome.Maps",
    "org.gnome.Weather", "org.gnome.Music", "org.gnome.Photos", "org.gnome.Contacts", "org.gnome.Characters",
    # white / light tiles
    "org.gnome.TextEditor", "gedit", "libreoffice-writer", "libreoffice-calc", "org.gnome.Evince",
    "org.gnome.Notes", "org.gnome.Todo", "gimp", "blender", "krita",
    # dark tiles / tiny detail
    "org.gnome.Terminal", "utilities-terminal", "org.gnome.Console", "htop", "org.gnome.Boxes", "docker",
    # photo / illustration / gradient
    "org.gnome.Shotwell", "rhythmbox", "org.gnome.Totem", "obs", "audacity", "us.zoom.Zoom", "transmission",
    # free-form logos, text
    "supertux", "android-studio", "idea", "postman", "virtualbox", "brave-browser", "microsoft-edge",
    "teams", "1password", "anki", "calibre",
    # classifier edge cases (full-bleed / ambiguous / no-tile in the first analysis)
    "alacritty", "com.mitchellh.ghostty", "acroread", "chess", "clion", "rustrover", "wine-winefile",
    "com.rtosta.zapzap", "fish",
]
HARD = ["org.gnome.Calendar", "google-chrome", "kitty", "org.gnome.Loupe", "org.gnome.Calculator", "vlc"]

COLS = [("Original", None, None), ("Dark", "dark", None), ("Tinted blue", "tinted", "blue"),
        ("Tinted orange", "tinted", "orange"), ("Clear dark", "clear-dark", None),
        ("Clear light", "clear-light", None), ("Tinted-light pink", "tinted-light", "pink")]


def wallpaper(w, h, seed=3):
    """Tahoe-ish deep blue/purple wallpaper with a soft light sweep."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / w, yy / h
    top = np.array([0.10, 0.14, 0.42])
    bot = np.array([0.30, 0.12, 0.55])
    img = top * (1 - v[..., None]) + bot * v[..., None]
    sweep = np.exp(-((v - 0.65 + 0.35 * u) ** 2) / 0.02)[..., None]
    img = img + sweep * np.array([0.25, 0.30, 0.55]) * 0.6
    return (img.clip(0, 1) * 255).astype(np.uint8)


def _font(sz):
    for f in ("/usr/share/fonts/TTF/Inter-Regular.ttf", "/usr/share/fonts/noto/NotoSans-Regular.ttf",
              "/usr/share/fonts/TTF/DejaVuSans.ttf", "/usr/share/fonts/liberation/LiberationSans-Regular.ttf"):
        if Path(f).exists():
            return ImageFont.truetype(f, sz)
    return ImageFont.load_default()


def _render(args):
    name, style, tint, sizes = args
    try:
        an = pipeline.load(name)
    except Exception as e:
        return name, style, tint, None, "error"
    if style is None:
        out = {}
        for s in sizes:
            out[s] = np.asarray(Image.fromarray((np.concatenate([an["src_rgb"], raster.rasterize(
                pipeline._G["files"][name])[..., 3:4]], -1) * 255 + 0.5).astype(np.uint8)).resize((s, s), Image.LANCZOS))
        return name, style, tint, out, an["class"]
    if an["class"] == "empty":
        return name, style, tint, None, "empty"
    return name, style, tint, styles.compose(an, style, tint, pipeline._G["T"], pipeline._G["poly"], sizes), an["class"]


def render_many(src, names, cols, sizes, jobs):
    with pipeline.pool(src, jobs) as p:
        res = p.map(_render, [(n, st, t, sizes) for n in names for _, st, t in cols], chunksize=1)
    return {(n, st, t): (img, cls) for n, st, t, img, cls in res}


def _paste(canvas, arr, x, y):
    im = Image.fromarray(arr, "RGBA")
    canvas.alpha_composite(im, (x, y))


def sheet(src, names, out, title, jobs, cols=COLS, big=128):
    pipeline._init(src)
    names = [n for n in names if n in pipeline._G["files"] or n in pipeline._G["aliases"]]
    names = [pipeline._G["aliases"].get(n, n) for n in names]
    names = list(dict.fromkeys(names))
    R = render_many(src, names, cols, (48, big, 256), jobs)
    cell = big + 28
    per_row = 1  # one icon per row, styles as columns
    W = 210 + cell * len(cols)
    H = 70 + cell * len(names) + 40 + (48 + 24) * len(cols) + 40 + 280
    bg = Image.fromarray(wallpaper(W, H)).convert("RGBA")
    d = ImageDraw.Draw(bg)
    f, fs = _font(18), _font(13)
    d.text((16, 14), title, font=_font(22), fill=(255, 255, 255, 255))
    for j, (lab, _, _) in enumerate(cols):
        d.text((210 + j * cell + 6, 46), lab, font=fs, fill=(230, 230, 255, 255))
    y = 70
    for n in names:
        cls = R.get((n, None, None), (None, "?"))[1]
        d.text((12, y + big // 2 - 16), n[:26], font=fs, fill=(255, 255, 255, 255))
        d.text((12, y + big // 2 + 2), cls, font=fs, fill=(190, 200, 255, 255))
        for j, (_, st, t) in enumerate(cols):
            img = R[(n, st, t)][0]
            if img is not None:
                _paste(bg, img[big], 210 + j * cell + 10, y + 10)
        y += cell
    # dock rows at 48 px
    y += 20
    d.text((12, y), "Dock size (48 px)", font=f, fill=(255, 255, 255, 255))
    y += 28
    dock = names[:18]
    for j, (lab, st, t) in enumerate(cols):
        d.text((12, y + 16), lab, font=fs, fill=(230, 230, 255, 255))
        x = 210
        for n in dock:
            img = R[(n, st, t)][0]
            if img is not None:
                _paste(bg, img[48], x, y)
            x += 54
        y += 72
    # 2x zoom of hard cases (256 px renders shown at 2x of 128)
    y += 10
    d.text((12, y), "Hard cases, 2x zoom (Original / Dark / Tinted blue / Clear dark)", font=f, fill=(255, 255, 255, 255))
    y += 28
    x = 12
    for n in [h for h in HARD if h in names]:
        n = pipeline._G["aliases"].get(n, n)
        for st, t in ((None, None), ("dark", None), ("tinted", "blue"), ("clear-dark", None)):
            img = R[(n, st, t)][0]
            if img is not None and x + 120 < W:
                im = Image.fromarray(img[256], "RGBA").resize((120, 120), Image.LANCZOS)
                bg.alpha_composite(im, (x, y))
            x += 124
        x += 14
        if x > W - 500:
            x = 12
            y += 130
    out.parent.mkdir(parents=True, exist_ok=True)
    bg = bg.crop((0, 0, W, min(H, y + 140)))
    bg.convert("RGB").save(out, quality=92)
    return out


def review(src, rnd, names, jobs):
    names = names or TEST_SET
    out = sheet(src, names, REVIEW / f"r{rnd}-testset.jpg", f"makicons review round {rnd}", jobs)
    print(out)


def sample(src, n, seed, jobs, out_root=None):
    """Random-sample sheet per built theme (reads the built PNGs, so it checks the real output)."""
    pipeline._init(src)
    out_root = Path(out_root or raster.CACHE / "out")
    names = sorted(pipeline._G["files"])
    pick = random.Random(seed).sample(names, min(n, len(names)))
    themes = sorted(p for p in out_root.iterdir() if p.name.startswith("Mak-Icons-") and p.is_dir())
    classes = {}
    for t in themes:
        per, cw = 10, 104
        W = per * 2 * cw + 40
        rows = (len(pick) + per - 1) // per
        H = 50 + rows * (cw + 20)
        bg = Image.fromarray(wallpaper(W, H)).convert("RGBA")
        d = ImageDraw.Draw(bg)
        d.text((12, 12), f"random sample ({len(pick)}, seed {seed}) - {t.name}: original | styled at 96 px",
               font=_font(18), fill=(255, 255, 255, 255))
        fs = _font(10)
        for i, nm in enumerate(pick):
            r, c = divmod(i, per)
            x, y = 20 + c * 2 * cw, 46 + r * (cw + 20)
            if nm not in classes:
                try:
                    classes[nm] = pipeline.load(nm)["class"]
                except Exception:
                    classes[nm] = "error"
            orig = raster.rasterize(pipeline._G["files"][nm])
            o = Image.fromarray((orig * 255 + 0.5).astype(np.uint8), "RGBA").resize((96, 96), Image.LANCZOS)
            bg.alpha_composite(o, (x, y))
            f = t / "apps" / "96" / f"{nm}.png"
            if f.exists():
                bg.alpha_composite(Image.open(f).convert("RGBA"), (x + cw, y))
            d.text((x, y + 98), f"{nm[:24]} [{classes[nm]}]", font=fs, fill=(255, 255, 255, 255))
        out = REVIEW / f"sample-{t.name}.jpg"
        bg.convert("RGB").save(out, quality=90)
        print(out)


def report(src, jobs):
    res = pipeline.analyze_all(src, None, jobs)
    c = collections.Counter(r[1] for r in res)
    print(dict(c))
    by = collections.defaultdict(list)
    for n, cls, m, dt in res:
        by[cls].append(n)
    (REVIEW / "classes.json").write_text(json.dumps(by, indent=1))
    print(REVIEW / "classes.json")
