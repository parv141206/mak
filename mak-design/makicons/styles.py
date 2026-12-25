"""Recomposition: analysed layers -> Dark / Clear / Tinted icons at every output size.

Glyph colour rules (OKLab/OKLCH, per pixel, blended continuously):
  * colourful glyph parts keep hue/chroma, lightness lifted a touch so they read on graphite;
  * neutral (white/grey/black) glyph parts sitting on a *colourful* tile take over the tile's
    colour (Messages' white bubble on green -> green bubble on graphite, as Apple does),
    keeping the glyph's own shading relative to its brightest tone;
  * neutral glyph parts on a *light neutral* tile (black text on white paper) are inverted
    to light; on a dark neutral tile they stay.
Tinted maps the Dark lightness through a tint ramp (OKLCH: tint hue, lightness from the
glyph shading, highlights a little desaturated) so the artwork's modelling survives.
Clear turns that same signal into white (or near-black) with the shading carried in alpha.
"""
import numpy as np
from PIL import Image

from . import color, morph, tile

SIZES = (16, 24, 32, 48, 64, 96, 128, 256, 512)
NO_TILE_BOX = 300  # px at 512 that free-form logos are fitted into (tile is 448)


# ---------------------------------------------------------------------------------- styles
def style_spec(style, tint=None):
    """Tile appearance for a style.  Returns (base_spec, fx_spec, params)."""
    clear0 = (1, 1, 1, 0)
    if style == "dark":
        base = {"fill": [(0, (0.215, 0.215, 0.228, 1)), (0.55, (0.155, 0.155, 0.165, 1)), (1, (0.112, 0.112, 0.120, 1))]}
        fx = {"rim": [(0, (1, 1, 1, 0.30)), (0.18, (1, 1, 1, 0.12)), (0.6, (1, 1, 1, 0.06)), (1, (1, 1, 1, 0.13))],
              "rim_w": 0.9, "glow": (1, 1, 1, 0.10, 7, 10), "shade": (0.30, 9, 14)}
        return base, fx, {"shadow": 0.42}
    if style == "clear-dark":
        base = {"fill": [(0, (0.20, 0.20, 0.22, 0.40)), (1, (0.08, 0.08, 0.10, 0.52))]}
        fx = {"rim": [(0, (1, 1, 1, 0.55)), (0.2, (1, 1, 1, 0.22)), (0.65, (1, 1, 1, 0.12)), (1, (1, 1, 1, 0.30))],
              "rim_w": 0.9, "glow": (1, 1, 1, 0.16, 8, 12), "sheen": 0.10}
        return base, fx, {"shadow": 0.22}
    if style == "clear-light":
        base = {"fill": [(0, (1, 1, 1, 0.55)), (1, (0.93, 0.94, 0.96, 0.42))]}
        fx = {"rim": [(0, (1, 1, 1, 0.95)), (0.25, (1, 1, 1, 0.55)), (0.7, (1, 1, 1, 0.40)), (1, (1, 1, 1, 0.70))],
              "rim_w": 0.9, "glow": (1, 1, 1, 0.35, 8, 12), "sheen": 0.22}
        return base, fx, {"shadow": 0.10}
    if style in ("tinted", "tinted-light"):
        t = color.lab_to_lch(color.srgb_to_oklab(color.parse(tint)))
        h, C = float(t[2]), float(t[1])
        if style == "tinted":
            top = color.lch_to_srgb(np.array([0.305, min(C * 0.22, 0.035), h]))
            mid = color.lch_to_srgb(np.array([0.235, min(C * 0.17, 0.028), h]))
            bot = color.lch_to_srgb(np.array([0.185, min(C * 0.14, 0.022), h]))
            rim = color.lch_to_srgb(np.array([0.92, min(C * 0.25, 0.04), h]))
            base = {"fill": [(0, (*top, 1)), (0.55, (*mid, 1)), (1, (*bot, 1))]}
            fx = {"rim": [(0, (*rim, 0.32)), (0.18, (*rim, 0.13)), (0.6, (*rim, 0.06)), (1, (*rim, 0.14))],
                  "rim_w": 0.9, "glow": (*rim, 0.10, 7, 10), "shade": (0.30, 9, 14)}
            return base, fx, {"shadow": 0.42, "h": h, "C": C}
        Cs = max(min(C, 0.20), 0.03)
        top = color.lch_to_srgb(np.array([0.60, Cs * 0.95, h]))
        bot = color.lch_to_srgb(np.array([0.43, Cs * 0.85, h]))
        base = {"fill": [(0, (*top, 1)), (1, (*bot, 1))]}
        fx = {"rim": [(0, (1, 1, 1, 0.42)), (0.2, (1, 1, 1, 0.16)), (0.65, (1, 1, 1, 0.08)), (1, (1, 1, 1, 0.18))],
              "rim_w": 0.9, "glow": (1, 1, 1, 0.14, 7, 10), "shade": (0.22, 9, 14)}
        return base, fx, {"shadow": 0.30, "h": h, "C": C}
    raise ValueError(style)


def _fx_only(fx):
    d = dict(fx)
    d["fill"] = [(0, (0, 0, 0, 0)), (1, (0, 0, 0, 0))]
    return d


def _base_only(base):
    d = dict(base)
    d["rim"] = [(0, (0, 0, 0, 0)), (1, (0, 0, 0, 0))]
    return d


# ---------------------------------------------------------------------------------- layers
def place(an):
    """Glyph (rgb, alpha) positioned on the 512 canvas, and the layer mode."""
    cls = an["class"]
    rgb, a = an["glyph_rgb"], an["glyph_a"]
    if cls == "no-tile":
        x0, y0, x1, y1 = an["bbox"]
        w, h = x1 - x0, y1 - y0
        s = min(NO_TILE_BOX / max(w, h), 1.0)
        nw, nh = max(int(round(w * s)), 1), max(int(round(h * s)), 1)
        prem = np.concatenate([rgb * a[..., None], a[..., None]], -1)[y0:y1, x0:x1]
        out = np.zeros((512, 512, 4), np.float32)
        ox, oy = (512 - nw) // 2, (512 - nh) // 2
        for c in range(4):
            out[oy:oy + nh, ox:ox + nw, c] = np.asarray(
                Image.fromarray(np.ascontiguousarray(prem[..., c])).resize((nw, nh), Image.LANCZOS))
        out = out.clip(0, 1)
        a2 = out[..., 3]
        rgb2 = (out[..., :3] / np.maximum(a2, 1e-4)[..., None]).clip(0, 1)
        return rgb2, a2, "logo"
    if cls in ("full-bleed", "ambiguous"):
        return an["src_rgb"], an["src_a"], "art"
    return rgb, a, "glyph"


def _wpct(v, w, q):
    """Weighted percentile."""
    w = w.ravel()
    v = v.ravel()
    sel = w > 0.05
    if sel.sum() < 16:
        return float(np.percentile(v, q)) if v.size else 0.5
    v, w = v[sel], w[sel]
    o = np.argsort(v)
    cw = np.cumsum(w[o])
    return float(v[o][np.searchsorted(cw, cw[-1] * q / 100.0)])


def dark_lab(rgb, a, bg, mode):
    """Glyph colours for a graphite tile (OKLab out)."""
    lab = color.srgb_to_oklab(rgb)
    L, ab = lab[..., 0], lab[..., 1:]
    C = np.linalg.norm(ab, axis=-1)
    if mode == "art":
        out = lab.copy()
        out[..., 0] = L * 0.80 + 0.02
        out[..., 1:] = ab * 0.90
        return out
    n = 1 - color.smoothstep(0.035, 0.09, C)  # neutral glyph pixels
    # A) colourful parts: keep hue/chroma, lift lightness
    La = 1 - (1 - L) * 0.86
    La = np.maximum(La, 0.56 + 0.1 * L)
    ab_a = ab * 1.06
    if mode == "logo" or bg is None:
        # free-form logos: invert only if they are essentially dark-neutral (would vanish on graphite)
        dark_neutral = _wpct((L < 0.38).astype(np.float32) * n, a, 75)
        light_share = float((a * (L > 0.6)).sum() / max(a.sum(), 1e-3))
        inv = 1.0 if (dark_neutral > 0.5 and light_share < 0.15) else 0.0
        Lc = inv * (0.96 - L * 0.86) + (1 - inv) * np.maximum(L, 0.22)
        Lo = (1 - n) * La + n * Lc
        abo = (1 - n)[..., None] * ab_a + n[..., None] * ab
        return np.concatenate([Lo[..., None], abo], -1)
    blab = color.srgb_to_oklab(bg)
    Lb, abb = blab[..., 0], blab[..., 1:]
    Cb = np.linalg.norm(abb, axis=-1)
    cb = color.smoothstep(0.035, 0.10, Cb)  # colourful tile under this pixel
    # B) neutral glyph on colourful tile -> tile colour, glyph shading kept relative to its brightest tone
    wn = a * n
    Lref = _wpct(L, wn, 90)
    Lbm = _wpct(Lb, a, 50)
    Lbl = float(np.clip(Lbm + 0.08, 0.66, 0.82))
    LB = (Lbl + (L - Lref) * 0.55).clip(0.25, 0.92)
    # keep strong tile chroma; very light tiles (pastels) get a modest boost
    abB = abb * np.clip(0.16 / np.maximum(Cb, 1e-3), 1.0, 1.35)[..., None]
    # C) neutral on neutral: invert dark-on-light, keep light-on-dark
    inv = color.smoothstep(0.50, 0.68, Lb) * color.smoothstep(-0.05, 0.12, Lb - L)
    LC = inv * (0.98 - L * 0.70) + (1 - inv) * L
    Ln = cb * LB + (1 - cb) * LC
    abn = cb[..., None] * abB + (1 - cb)[..., None] * ab
    Lo = (1 - n) * La + n * Ln
    abo = (1 - n)[..., None] * ab_a + n[..., None] * abn
    return np.concatenate([Lo[..., None], abo], -1)


def shading(Ld, a, mode):
    """0..1 shading signal (1 = highlight) from Dark lightness, normalised per icon."""
    hi = _wpct(Ld, a, 96)
    lo = _wpct(Ld, a, 4)
    rng = max(hi - lo, 0.45 if mode != "art" else 0.6)
    return np.clip(1 - (hi - Ld) / rng, 0, 1)


def recolour(an, style, params):
    """-> (glyph premultiplied RGBA at 512, shadow alpha at 512)."""
    rgb, a, mode = place(an)
    bg = an.get("bg") if mode == "glyph" else None
    dl = dark_lab(rgb, a, bg, mode)
    if style == "dark":
        out_rgb = color.oklab_to_srgb(dl).clip(0, 1)
        out_a = a
    else:
        s = shading(dl[..., 0], a, mode)
        # a glyph that covers most of the tile would turn into a flat slab in the
        # monochrome styles: carry its structure the way full-bleed art does
        slab = mode == "glyph" and an.get("metrics", {}).get("coverage", 0) > 0.6
        if style == "tinted":
            h, C = params["h"], params["C"]
            Ct = float(np.clip(C * 1.05, 0.0, 0.20))
            Lt = 0.40 + 0.44 * s
            Cg = Ct * (0.80 + 0.30 * s) * (1 - 0.30 * color.smoothstep(0.85, 1.0, s))
            if mode == "art":
                Lt = 0.24 + 0.56 * s
            out_rgb = color.lch_to_srgb(np.stack([Lt, Cg, np.full_like(s, h)], -1))
            out_a = a
        elif style == "tinted-light":
            h, C = params["h"], params["C"]
            Ct = float(np.clip(C, 0.03, 0.20))
            Lt = 0.80 + 0.18 * s
            Cg = Ct * 0.30 * (1 - s) + 0.012
            if mode == "art":
                Lt = 0.55 + 0.43 * s
                Cg = Ct * 0.55 * (1 - s) + 0.02
            out_rgb = color.lch_to_srgb(np.stack([Lt, Cg, np.full_like(s, h)], -1))
            out_a = a
        elif style == "clear-dark":
            out_rgb = np.ones_like(rgb)
            k = 0.50 + 0.50 * s if mode != "art" and not slab else 0.12 + 0.70 * s ** 1.4
            out_a = a * k
        elif style == "clear-light":
            out_rgb = np.broadcast_to(np.array([0.11, 0.11, 0.12], np.float32), rgb.shape).copy()
            k = 0.88 - 0.38 * s if mode != "art" and not slab else 0.10 + 0.62 * (1 - s) ** 1.2
            out_a = a * k
        else:
            raise ValueError(style)
    prem = np.concatenate([out_rgb * out_a[..., None], out_a[..., None]], -1).astype(np.float32)
    return prem, mode


def _resize(prem, size):
    if size == prem.shape[0]:
        return prem
    out = np.empty((size, size, 4), np.float32)
    for c in range(4):
        out[..., c] = np.asarray(Image.fromarray(np.ascontiguousarray(prem[..., c])).resize((size, size), Image.LANCZOS))
    out[..., 3] = out[..., 3].clip(0, 1)
    out[..., :3] = np.minimum(out[..., :3].clip(0, 1), out[..., 3:4])
    return out


def _over(top, bot):
    return top + bot * (1 - top[..., 3:4])


def _prem(straight):
    return np.concatenate([straight[..., :3] * straight[..., 3:4], straight[..., 3:4]], -1)


def compose(an, style, tint, T, poly, sizes=SIZES):
    """Render one icon -> {size: uint8 RGBA array}."""
    base, fx, params = style_spec(style, tint)
    prem, mode = recolour(an, style, params)
    a = prem[..., 3]
    # glyph drop shadow (depth on the tile), kept inside the tile
    sh = morph.gblur(a, 7.0)
    sh = np.roll(sh, 6, axis=0) * params["shadow"] * T
    if mode == "art":
        prem = prem * T[..., None]
        sh = sh * 0
    shadow = np.zeros_like(prem)
    shadow[..., 3] = sh
    layer = _over(prem, shadow)
    out = {}
    for size in sizes:
        g = _resize(layer, size)
        b = _prem(tile.render(poly, size, _base_only(base)))
        f = _prem(tile.render(poly, size, _fx_only(fx)))
        img = _over(f, _over(g, b))
        if mode == "art" and style in ("dark", "tinted"):
            # soft dark vignette ties full-bleed artwork into the graphite family
            m = tile.mask(poly, size)
            yy, xx = np.mgrid[0:size, 0:size] / size - 0.5
            v = (np.hypot(xx, yy * 1.1) / 0.62) ** 2.2
            vig = (0.38 * np.clip(v, 0, 1) * m)[..., None]
            img[..., :3] = img[..., :3] * (1 - vig)
        al = img[..., 3:4]
        st = np.where(al > 1e-4, img[..., :3] / np.maximum(al, 1e-4), 0)
        out[size] = (np.concatenate([st, al], -1).clip(0, 1) * 255 + 0.5).astype(np.uint8)
    return out
