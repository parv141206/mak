"""Colour science helpers: sRGB <-> linear <-> OKLab <-> OKLCH (vectorised), gamut mapping, named tints."""
import numpy as np

# GNOME 47+ accent colours (libadwaita), plus macOS graphite.
ACCENTS = {
    "blue": "#3584e4",
    "teal": "#2190a4",
    "green": "#3a944a",
    "yellow": "#c88800",
    "orange": "#ed5b00",
    "red": "#e62d42",
    "pink": "#d56199",
    "purple": "#9141ac",
    "slate": "#6f8396",
}


def parse(c):
    """'#rrggbb', 'rrggbb', '#rgb' or an accent name -> float sRGB triple."""
    c = ACCENTS.get(c, c).lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    if len(c) != 6:
        raise ValueError(f"not a colour: {c!r}")
    return np.array([int(c[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def to_hex(rgb):
    r, g, b = (int(round(float(np.clip(v, 0, 1)) * 255)) for v in rgb)
    return f"#{r:02x}{g:02x}{b:02x}"


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float32), 0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


_M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929],
                [0.2119034982, 0.6806995451, 0.1073969566],
                [0.0883024619, 0.2817188376, 0.6299787005]], dtype=np.float32)
_M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468],
                [1.9779984951, -2.4285922050, 0.4505937099],
                [0.0259040371, 0.7827717662, -0.8086757660]], dtype=np.float32)
_M2i = np.linalg.inv(_M2.astype(np.float64)).astype(np.float32)
_M1i = np.linalg.inv(_M1.astype(np.float64)).astype(np.float32)


def linear_to_oklab(rgb):
    lms = rgb @ _M1.T
    return np.cbrt(lms) @ _M2.T


def oklab_to_linear(lab):
    lms = (lab @ _M2i.T) ** 3
    return lms @ _M1i.T


def srgb_to_oklab(rgb):
    return linear_to_oklab(srgb_to_linear(rgb))


def oklab_to_srgb(lab):
    return linear_to_srgb(oklab_to_linear(lab))


def lab_to_lch(lab):
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    return np.stack([L, np.hypot(a, b), np.arctan2(b, a)], -1)


def lch_to_lab(lch):
    L, C, h = lch[..., 0], lch[..., 1], lch[..., 2]
    return np.stack([L, C * np.cos(h), C * np.sin(h)], -1)


def lch_to_srgb(lch, steps=6):
    """OKLCH -> sRGB with chroma-reduction gamut mapping (hue and lightness are kept)."""
    lch = np.array(lch, dtype=np.float32, copy=True)
    lch[..., 0] = np.clip(lch[..., 0], 0, 1)
    lo = np.zeros(lch.shape[:-1], np.float32)
    hi = lch[..., 1].copy()
    lin = oklab_to_linear(lch_to_lab(lch))
    ok = np.all((lin >= -1e-4) & (lin <= 1 + 1e-4), -1)
    if ok.all():
        return linear_to_srgb(lin).clip(0, 1)
    # bisection on chroma for the out-of-gamut pixels only
    for _ in range(steps):
        mid = (lo + hi) / 2
        t = lch.copy()
        t[..., 1] = np.where(ok, lch[..., 1], mid)
        lin = oklab_to_linear(lch_to_lab(t))
        inside = np.all((lin >= -1e-4) & (lin <= 1 + 1e-4), -1)
        lo = np.where(inside, mid, lo)
        hi = np.where(inside, hi, mid)
    t = lch.copy()
    t[..., 1] = np.where(ok, lch[..., 1], lo)
    return linear_to_srgb(oklab_to_linear(lch_to_lab(t))).clip(0, 1)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)
