"""The squircle tile: geometry recovered from the source theme, and vector tile layers per style/size.

MacTahoe draws ~95% of its app icons on one shared tile (x,y 4..60 of 64, a smooth
squircle that is mirror-symmetric left/right but not top/bottom).  We recover that
shape once as the per-pixel median alpha of all icons whose silhouette spans exactly
that box, trace it to a polygon, and draw every new tile from the polygon with resvg so
rims stay hairline-crisp at every output size and dock alignment is unchanged.
"""
import hashlib
import json
import os
import subprocess

import numpy as np
from PIL import Image

from . import morph, raster

TEMPLATE_VERSION = "1"
BOX = (32, 479)  # canonical tile extent at 512 px (inclusive)


def _canonical(alpha):
    m = alpha > 0.5
    r, c = m[256], m[:, 256]
    if not (r.any() and c.any()):
        return False
    xs, ys = np.nonzero(r)[0], np.nonzero(c)[0]
    return (xs.min(), xs.max(), ys.min(), ys.max()) == (BOX[0], BOX[1], BOX[0], BOX[1])


def template(files):
    """Median alpha (512x512 float) of canonical-tile icons; cached on disk."""
    names = sorted(files)
    key = hashlib.sha1((TEMPLATE_VERSION + "|" + "|".join(names[::7])).encode()).hexdigest()[:16]
    path = raster.CACHE / "template" / f"tile-{key}.npz"
    if path.exists():
        z = np.load(path)
        return z["alpha"], z["dist"], z["poly"]
    acc = []
    for n in names[::3]:
        try:
            a = raster.rasterize(files[n])[..., 3]
        except Exception:
            continue
        if _canonical(a):
            acc.append(a)
        if len(acc) >= 300:
            break
    alpha = np.median(np.stack(acc), 0).astype(np.float32)
    alpha = (alpha + alpha[:, ::-1]) / 2  # the source shape is L/R symmetric
    poly = trace(alpha)
    dist = morph.edt_inside(alpha > 0.5)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, alpha=alpha, dist=dist, poly=poly)
    return alpha, dist, poly


def trace(alpha, n=1440):
    """Polar ray-cast of the 0.5 iso-contour (shape is star-shaped about the centre)."""
    c = (alpha.shape[0] - 1) / 2
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    rs = np.arange(120, 350, 0.125, dtype=np.float32)
    x = c + np.cos(th)[:, None] * rs[None]
    y = c + np.sin(th)[:, None] * rs[None]
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    x0, y0 = x0.clip(0, 510), y0.clip(0, 510)
    v = (alpha[y0, x0] * (1 - fx) * (1 - fy) + alpha[y0, x0 + 1] * fx * (1 - fy)
         + alpha[y0 + 1, x0] * (1 - fx) * fy + alpha[y0 + 1, x0 + 1] * fx * fy)
    out = []
    for i in range(n):
        idx = np.nonzero(v[i] < 0.5)[0]
        j = max(idx[0], 1)
        a0, a1 = v[i, j - 1], v[i, j]
        t = (a0 - 0.5) / max(a0 - a1, 1e-6)
        out.append(rs[j - 1] + t * (rs[j] - rs[j - 1]))
    r = np.array(out)
    # light smoothing of raster jitter (circular, 5 taps)
    r = np.convolve(np.r_[r[-2:], r, r[:2]], np.ones(5) / 5, mode="valid")
    # the template was traced from pixel centres: +0.5 to pixel-edge coordinates
    return np.stack([c + 0.5 + np.cos(th) * r, c + 0.5 + np.sin(th) * r], 1).astype(np.float32)


def path_d(poly, scale):
    p = poly * scale
    return "M" + " L".join(f"{x:.3f},{y:.3f}" for x, y in p) + " Z"


def _stops(stops):
    out = []
    for off, rgba in stops:
        r, g, b, a = rgba
        out.append(f'<stop offset="{off}" stop-color="rgb({r*255:.1f},{g*255:.1f},{b*255:.1f})" stop-opacity="{a:.4f}"/>')
    return "".join(out)


def svg(poly, size, spec):
    """Tile layer as SVG.  spec keys:
      fill:      [(offset, (r,g,b,a)), ...] vertical gradient (top -> bottom)
      rim:       [(offset, (r,g,b,a)), ...] vertical gradient for the inner hairline
      rim_w:     hairline width in px at 128 px (scaled with size, min 1 px device)
      glow:      (r,g,b,a, blur_px@512, width_px@512) soft inner light along the edge (top-weighted)
      shade:     (a, blur@512, width@512) soft inner shadow along the bottom edge
      sheen:     alpha of a diagonal specular sheen (top-left), 0 to disable
    """
    s = size / 512.0
    d = path_d(poly, s)
    rim_w = max(spec.get("rim_w", 1.0) * size / 128.0, 0.55)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">',
             "<defs>",
             f'<clipPath id="c"><path d="{d}"/></clipPath>',
             f'<linearGradient id="f" x1="0" y1="{32*s}" x2="0" y2="{480*s}" gradientUnits="userSpaceOnUse">{_stops(spec["fill"])}</linearGradient>',
             f'<linearGradient id="r" x1="0" y1="{32*s}" x2="0" y2="{480*s}" gradientUnits="userSpaceOnUse">{_stops(spec["rim"])}</linearGradient>']
    if spec.get("glow"):
        r, g, b, a, blur, w = spec["glow"]
        parts.append(f'<filter id="gb" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="{blur*s:.3f}"/></filter>')
        parts.append(f'<linearGradient id="gg" x1="0" y1="{32*s}" x2="0" y2="{480*s}" gradientUnits="userSpaceOnUse">'
                     f'<stop offset="0" stop-color="rgb({r*255:.0f},{g*255:.0f},{b*255:.0f})" stop-opacity="{a}"/>'
                     f'<stop offset="0.45" stop-color="rgb({r*255:.0f},{g*255:.0f},{b*255:.0f})" stop-opacity="{a*0.25:.4f}"/>'
                     f'<stop offset="1" stop-color="rgb({r*255:.0f},{g*255:.0f},{b*255:.0f})" stop-opacity="{a*0.4:.4f}"/></linearGradient>')
    if spec.get("shade"):
        a, blur, w = spec["shade"]
        parts.append(f'<filter id="sb" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="{blur*s:.3f}"/></filter>')
        parts.append(f'<linearGradient id="sg" x1="0" y1="{32*s}" x2="0" y2="{480*s}" gradientUnits="userSpaceOnUse">'
                     f'<stop offset="0" stop-opacity="0"/><stop offset="0.55" stop-opacity="0"/><stop offset="1" stop-opacity="{a}"/></linearGradient>')
    if spec.get("sheen"):
        parts.append(f'<linearGradient id="sh" x1="{40*s}" y1="{40*s}" x2="{300*s}" y2="{300*s}" gradientUnits="userSpaceOnUse">'
                     f'<stop offset="0" stop-color="#fff" stop-opacity="{spec["sheen"]}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>')
    parts.append("</defs>")
    parts.append(f'<path d="{d}" fill="url(#f)"/>')
    parts.append('<g clip-path="url(#c)">')
    if spec.get("sheen"):
        parts.append(f'<path d="{d}" fill="url(#sh)"/>')
    if spec.get("shade"):
        a, blur, w = spec["shade"]
        parts.append(f'<path d="{d}" fill="none" stroke="url(#sg)" stroke-width="{2*w*s:.3f}" filter="url(#sb)"/>')
    if spec.get("glow"):
        r, g, b, a, blur, w = spec["glow"]
        parts.append(f'<path d="{d}" fill="none" stroke="url(#gg)" stroke-width="{2*w*s:.3f}" filter="url(#gb)"/>')
    parts.append(f'<path d="{d}" fill="none" stroke="url(#r)" stroke-width="{2*rim_w:.3f}"/>')
    parts.append("</g></svg>")
    return "".join(parts)


def render(poly, size, spec):
    """Rendered tile layer as float RGBA (straight alpha); cached by spec+size."""
    key = hashlib.sha1(json.dumps([TEMPLATE_VERSION, size, spec, poly[::97].round(3).tolist()],
                                  sort_keys=True, default=str).encode()).hexdigest()[:20]
    out = raster.CACHE / "tiles" / f"{key}.png"
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        src = out.with_suffix(f".{os.getpid()}.svg")
        src.write_text(svg(poly, size, spec))
        tmp = out.with_suffix(f".{os.getpid()}.tmp.png")
        subprocess.run(raster.svg_cmd(src, tmp, size), check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.replace(tmp, out)
        src.unlink()
    return np.asarray(Image.open(out).convert("RGBA"), np.float32) / 255.0


def mask(poly, size):
    """Plain tile coverage (alpha) at size."""
    spec = {"fill": [(0, (1, 1, 1, 1)), (1, (1, 1, 1, 1))], "rim": [(0, (1, 1, 1, 0)), (1, (1, 1, 1, 0))]}
    return render(poly, size, spec)[..., 3]
