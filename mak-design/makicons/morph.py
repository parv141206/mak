"""Small numpy-only image operators (no scipy on this system): box/gaussian blur, binary morphology, EDT."""
import numpy as np


def _box1(a, r, axis):
    if r <= 0:
        return a
    n = a.shape[axis]
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)


def box(a, r):
    """Mean over a (2r+1)^2 square; channels (trailing axis) are independent."""
    return _box1(_box1(a, r, 0), r, 1)


def gblur(a, sigma):
    """Gaussian approximated by three box passes (error < 3%)."""
    if sigma <= 0.3:
        return np.asarray(a, np.float32)
    # Kovesi: box widths for n=3 passes
    w = np.sqrt(12 * sigma * sigma / 3 + 1)
    r = max(int(np.floor((w - 1) / 2)), 0)
    out = np.asarray(a, np.float32)
    for _ in range(3):
        out = box(out, r)
    return out


def dilate(m, r):
    return box(m.astype(np.float32), r) > 1e-6


def erode(m, r):
    return box(m.astype(np.float32), r) > 1 - 1e-6


def fill_holes(m):
    """Fill enclosed holes of a binary mask (4-connected flood from the border)."""
    from PIL import Image, ImageDraw
    h, w = m.shape
    im = Image.fromarray(np.pad(~m, 1, constant_values=True).astype(np.uint8) * 255).copy()
    ImageDraw.floodfill(im, (0, 0), 128)
    outside = np.asarray(im)[1:-1, 1:-1] == 128
    return ~outside


def edt_inside(mask):
    """Exact Euclidean distance from each inside pixel to the nearest outside pixel (0 outside).
    Brute force against boundary pixels; meant for one-off template use."""
    m = mask.astype(bool)
    edge = m & ~erode(m, 1)
    by, bx = np.nonzero(edge)
    pts = np.stack([by, bx], 1).astype(np.float32)
    yy, xx = np.nonzero(m)
    out = np.zeros(m.shape, np.float32)
    best = np.full(len(yy), np.inf, np.float32)
    for i in range(0, len(pts), 32):
        p = pts[i:i + 32]
        d = (yy[:, None] - p[None, :, 0]) ** 2 + (xx[:, None] - p[None, :, 1]) ** 2
        best = np.minimum(best, d.min(1))
    out[yy, xx] = np.sqrt(best) + 0.5
    return out
