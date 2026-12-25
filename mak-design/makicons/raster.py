"""Source discovery and SVG rasterisation (resvg, rsvg-convert fallback), cached by content hash."""
import hashlib
import os
import shutil
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

CACHE = Path(os.environ.get("MAKICONS_CACHE", Path.home() / ".cache" / "mak-icons"))
SRC_THEME = Path.home() / ".local" / "share" / "icons" / "MacTahoe"
WORK = 512  # analysis / composition resolution


def file_hash(path):
    return hashlib.sha1(Path(path).read_bytes()).hexdigest()


def scan(src_dir):
    """Return (files, aliases): files maps real name -> path; aliases maps link name -> real name.

    Aliases are symlinks that resolve inside the same directory; links that leave
    it (or dangle) are treated as real files if they resolve, else dropped."""
    src_dir = Path(src_dir)
    files, aliases = {}, {}
    for p in sorted(src_dir.iterdir()):
        if p.suffix != ".svg":
            continue
        name = p.stem
        if p.is_symlink():
            target = p.resolve()
            if not target.exists():
                continue
            if target.parent == src_dir.resolve():
                aliases[name] = target.stem
                continue
            files[name] = target
        else:
            files[name] = p
    # an alias may point at a file that is itself an alias target only through
    # another link: collapse chains so every alias names a real file
    for k, v in list(aliases.items()):
        seen = set()
        while v in aliases and v not in seen:
            seen.add(v)
            v = aliases[v]
        if v in files:
            aliases[k] = v
        else:
            del aliases[k]
    return files, aliases


def _tool():
    for t in ("resvg", "rsvg-convert"):
        if shutil.which(t):
            return t
    raise SystemExit("makicons needs resvg or rsvg-convert")


def svg_cmd(svg, png, size):
    if _tool() == "resvg":
        return ["resvg", "-w", str(size), "-h", str(size), str(svg), str(png)]
    return ["rsvg-convert", "-w", str(size), "-h", str(size), "-a", str(svg), "-o", str(png)]


def rasterize(svg, size=WORK, digest=None):
    """RGBA float32 array (straight alpha, 0..1) of the SVG rendered at size x size."""
    digest = digest or file_hash(svg)
    out = CACHE / "raster" / f"{digest}-{size}.png"
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        tmp = out.with_suffix(f".{os.getpid()}.tmp.png")
        subprocess.run(svg_cmd(svg, tmp, size), check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.replace(tmp, out)
    im = Image.open(out).convert("RGBA")
    if im.size != (size, size):  # non-square sources: letterbox
        canvas = Image.new("RGBA", (size, size))
        im.thumbnail((size, size), Image.LANCZOS)
        canvas.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
        im = canvas
    return np.asarray(im, dtype=np.float32) / 255.0
