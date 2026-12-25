"""Layer separation: icon -> (tile background model, glyph RGBA, class, metrics).

Pipeline per icon (512 px):
  1. Tile test against the shared squircle template T: the icon "has a tile" when its
     alpha fills the (slightly eroded) template.  Opaque pixels outside T are overflow
     artwork (magnifier handles, cat ears...) and belong to the glyph.
  2. Background model: a smooth polynomial colour field fitted (sRGB, where the SVG
     renderer composites) to a ring just inside the tile edge with trimmed least squares,
     then refitted on every pixel the first pass called background (two rounds, degree 2
     then 3) so radial/diagonal gradients are captured.
  3. Glyph alpha: perceptual distance (OKLab dE) to the model.  Confident pixels form the
     core; edge pixels are un-mixed with a proper matting step (P = a*G + (1-a)*B with G
     taken from nearby core colour by normalised convolution), so antialiasing survives and
     no background halo is carried over.  Soft shadows the artwork cast on its own tile
     (darker, same hue) are dropped; we draw our own.
  4. Metrics + class: clean / full-bleed / no-tile / ambiguous.
"""
import numpy as np

from . import color, morph

VERSION = "a13"

T_LO, T_HI = 0.030, 0.085  # OKLab dE: below = background, above = confident glyph


def _basis(deg, n=512):
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    x = (x - n / 2) / (n / 2)
    y = (y - n / 2) / (n / 2)
    terms = []
    for i in range(deg + 1):
        for j in range(deg + 1 - i):
            terms.append((x ** i) * (y ** j))
    return np.stack(terms, -1)


_BASIS = {}


def basis(deg):
    if deg not in _BASIS:
        _BASIS[deg] = _basis(deg)
    return _BASIS[deg]


def _mode_init(lab_y, bin_=0.04, rad=0.06):
    """Pixels near the most populous OKLab colour bin (robust start that picks the dominant
    tone instead of averaging two-tone rings)."""
    if len(lab_y) == 0:
        return np.zeros(0, bool)
    q = np.round(lab_y / bin_).astype(np.int32)
    keys, inv, cnt = np.unique(q, axis=0, return_inverse=True, return_counts=True)
    k = np.argmax(cnt)
    centre = lab_y[inv.ravel() == k].mean(0)
    return np.linalg.norm(lab_y - centre, axis=-1) < rad


def fit_field(rgb, sel, deg, cap=0.035, schedule=None, init=None):
    """Robust polynomial colour field over the selection (sRGB, the space SVG gradients and
    compositing live in).  Grows from the dominant colour mode through increasing degree with
    an absolute OKLab inlier cap.  Returns (field, inliers_on_sel, residual_dE_on_sel)."""
    Y = rgb[sel].astype(np.float64)
    lab_y = color.srgb_to_oklab(rgb[sel])
    w = _mode_init(lab_y) if init is None else init
    schedule = schedule or [(0, 0.07), (1, 0.05), (deg, cap), (deg, cap), (deg, cap)]
    coef, d_used = None, 0
    r = np.zeros(len(Y), np.float32)
    for d, c in schedule:
        X = basis(d)[sel]
        if len(w) == 0 or w.sum() < X.shape[1] * 12:
            break
        coef, *_ = np.linalg.lstsq(X[w], Y[w], rcond=None)
        d_used = d
        pred = (X @ coef.astype(np.float32)).clip(0, 1)
        r = np.linalg.norm(color.srgb_to_oklab(pred) - lab_y, axis=-1)
        w = r < c
    if coef is None:
        coef, d_used = (np.median(Y, 0) if len(Y) else np.full(3, 0.5))[None], 0
    field = (basis(d_used) @ coef.astype(np.float32)).clip(0, 1)
    return field, w, r


def bevel_width(dE, D, A, lim=40):
    """Width (px) of the source tile's own edge treatment (light/dark bevel ring): the first
    distance from which the ring matches the background model for 6 px running."""
    prof = []
    for d in range(lim):
        sel = (D >= d) & (D < d + 1) & (A > 0.5)
        prof.append(np.median(dE[sel]) if sel.any() else 1.0)
    prof = np.array(prof)
    ok = prof < T_LO * 0.6
    for d in range(lim - 6):
        if ok[d:d + 6].all():
            return d
    return 0


def analyze(rgba, T, D):
    """rgba: 512x512x4 float straight alpha; T: template alpha; D: distance inside template (px)."""
    A = rgba[..., 3]
    rgb = rgba[..., :3]
    inside = D > 5
    m = {}

    # ---- 1. tile test -------------------------------------------------------------
    fill = float((A[inside] > 0.9).mean())
    m["tile_fill"] = round(fill, 4)
    outside = T < 0.02
    over = (A > 0.5) & outside
    m["overflow"] = round(float(over.sum()) / float((T > 0.5).sum()), 4)
    has_tile = fill > 0.97
    if not has_tile:
        return _no_tile(rgba, m)

    # ---- 2. background model ------------------------------------------------------
    lab = color.srgb_to_oklab(rgb)
    ring = (D > 9) & (D < 34) & (A > 0.98)
    bg, w, r = fit_field(rgb, ring, 2)
    bev = bevel_width(np.linalg.norm(lab - color.srgb_to_oklab(bg), axis=-1), D, A)
    if bev > 7:  # thick source bevel/border: fit inside it instead
        ring = (D > bev + 2) & (D < bev + 28) & (A > 0.98)
        bg, w, r = fit_field(rgb, ring, 2)
    m["bevel"] = int(bev)
    m["ring_inliers"] = round(float(w.mean()), 4)
    m["ring_resid"] = round(float(np.median(r[w])) if w.any() else 1.0, 4)
    body = (D > max(6, bev + 1)) & (A > 0.98)
    for deg in (2, 3):
        dE = np.linalg.norm(lab - color.srgb_to_oklab(bg), axis=-1)
        sel = body & (dE < T_LO * 0.8)
        if sel.sum() < 4000:
            break
        bg2, w2, r2 = fit_field(rgb, sel, deg, schedule=[(deg, 0.03), (deg, 0.025)], init=np.ones(int(sel.sum()), bool))
        # only accept the refit if it still explains the ring
        ring_err = np.median(np.linalg.norm(color.srgb_to_oklab(bg2[ring]) - lab[ring], axis=-1))
        if ring_err <= max(m["ring_resid"] * 1.6, 0.008):
            bg = bg2
    bg_lab = color.srgb_to_oklab(bg)
    dE = np.linalg.norm(lab - bg_lab, axis=-1)
    bgpix = body & (dE < T_LO)
    m["bg_frac"] = round(float(bgpix.sum()) / float(body.sum()), 4)
    m["bg_resid"] = round(float(np.median(dE[bgpix])) if bgpix.any() else 1.0, 4)

    # ---- 3. glyph alpha by matting ----------------------------------------------------
    ga, grgb = matte(rgb, lab, bg, T > 0.5, D, bev)

    # overflow artwork outside the tile is glyph as drawn
    oa = A * (1 - T) * color.smoothstep(0.25, 0.6, A)
    ga = ga * T + oa
    grgb = np.where((oa > ga * 0.5)[..., None], rgb, grgb)

    tile_area = float(T.sum())
    m["coverage"] = round(float((ga * T).sum()) / tile_area, 4)
    m["edge_soft"] = round(float(((ga > 0.1) & (ga < 0.9)).sum()) / max(float((ga > 0.5).sum()), 1.0), 4)

    cls = classify(m)
    if cls == "clean" and m["coverage"] > 0.40:
        c = card(rgb, lab, ga, T, A)
        if c is not None:
            ga, grgb, bg = c
            cls = "card"
            m["coverage"] = round(float((ga * T).sum()) / tile_area, 4)
    return {"class": cls, "metrics": m, "glyph_rgb": grgb.astype(np.float32), "glyph_a": ga.astype(np.float32),
            "bg": bg.astype(np.float32)}


def matte(rgb, lab, bg, region, D, bev):
    """Glyph alpha + un-mixed glyph colour of rgb over the background field bg within region."""
    bg_lab = color.srgb_to_oklab(bg)
    dE = np.linalg.norm(lab - bg_lab, axis=-1)
    core = (dE > T_HI) & region
    # min-area cleanup: drop isolated specks (<= ~2 px wide) from the core
    core = core & morph.dilate(morph.erode(core, 1) | (dE > 0.25), 2)
    cw = morph.gblur(core.astype(np.float32), 2.0)
    gc = morph.gblur(rgb * core[..., None], 2.0) / np.maximum(cw, 1e-4)[..., None]
    diff = gc - bg
    den = (diff * diff).sum(-1)
    proj = ((rgb - bg) * diff).sum(-1) / np.maximum(den, 1e-6)
    near = (cw > 0.02) & (den > 0.002)
    soft = color.smoothstep(T_LO, T_HI, dE)
    a_edge = np.where(near, proj.clip(0, 1), soft)
    # same-hue darkening of the tile (cast shadows / vignettes) is not glyph
    L, Lb = lab[..., 0], bg_lab[..., 0]
    chroma_shift = np.linalg.norm(lab[..., 1:] - bg_lab[..., 1:] * (L / np.maximum(Lb, 1e-3))[..., None], axis=-1)
    shadowish = (Lb - L > 0.6 * dE) & (chroma_shift < 0.03) & ~near
    a_edge = np.where(shadowish, 0.0, a_edge)
    ga = np.where(core, 1.0, a_edge)
    # the source tile's own bevel/rim is not glyph: gate the edge band, except where real
    # glyph artwork reaches through it from the interior
    band = max(bev, 3) + 2
    deep = (ga > 0.5) & (D > band + 3)
    reach = morph.box(deep.astype(np.float32), band + 4) > 0.02
    gate = np.maximum(color.smoothstep(band - 1.5, band + 1.5, D), reach.astype(np.float32))
    ga = ga * gate * region
    unmix = bg + (rgb - bg) / np.maximum(ga, 1e-3)[..., None]
    grgb = np.where(core[..., None], rgb, np.where(near[..., None], gc, unmix)).clip(0, 1)
    return ga.astype(np.float32), grgb.astype(np.float32)


def cheb_dist(mask, lim=40):
    """Chebyshev distance to the outside of mask, saturating at lim (box erosions)."""
    out = np.zeros(mask.shape, np.float32)
    cur = mask.astype(np.float32)
    for k in range(lim):
        cur = (morph.box(cur, 1) > 1 - 1e-6).astype(np.float32)
        out += cur
        if not cur.any():
            break
    return out + mask


def card(rgb, lab, ga, T, A):
    """Second-level split for 'card' icons (a big rounded panel inside a decorative frame:
    JetBrains, Postman, Ghostty...).  The panel becomes the new tile, its content the glyph,
    rescaled so the panel fills the tile box.  Returns (ga, grgb, bg) or None."""
    sel = ga > 0.5
    if sel.sum() < 1000:
        return None
    # candidate panels: the whole glyph silhouette, or just its dominant colour (drops any
    # frame gradient that leaked into the glyph)
    sel_tile = T > 0.5
    mode = np.zeros_like(sel)
    mode[sel] = _mode_init(lab[sel], rad=0.08)
    # closing (r=32) fills the panel's content holes; much faster than a flood fill
    cands = [morph.erode(morph.dilate(mode, 32), 32) & sel_tile for mode in (mode, sel)]
    cm = None
    for c in cands:
        ys, xs = np.nonzero(c)
        if len(xs) < 1000:
            continue
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        w, h = x1 - x0, y1 - y0
        if min(w, h) >= 0.58 * 448 and 0.75 < w / h < 1.33 and c.sum() / (w * h) >= 0.78:
            cm = c
            break
    if cm is None:
        return None
    Dc = cheb_dist(cm, 12)
    ring = (Dc > 6) & ~morph.erode(cm, 26)
    if ring.sum() < 2000:
        return None
    bg, wv, r = fit_field(rgb, ring, 2)
    if wv.mean() < 0.5 or np.median(r[wv]) > 0.012:
        return None
    ga2, grgb2 = matte(rgb, lab, bg, cm, Dc, 2)
    cov = float(ga2.sum() / cm.sum())
    if cov < 0.01 or cov > 0.7:
        return None
    # rescale the panel onto the tile box
    s = min(0.92 * 448 / w, 0.92 * 448 / h, 1.15)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    from PIL import Image

    def warp(ch):
        im = Image.fromarray(np.ascontiguousarray(ch.astype(np.float32)))
        inv = (1 / s, 0, cx - 256 / s, 0, 1 / s, cy - 256 / s)
        return np.asarray(im.transform((512, 512), Image.AFFINE, inv, resample=Image.BICUBIC))
    a = warp(ga2).clip(0, 1)
    pre = np.stack([warp(grgb2[..., c] * ga2) for c in range(3)], -1)
    grgb = (pre / np.maximum(a, 1e-4)[..., None]).clip(0, 1)
    bgw = np.stack([warp(bg[..., c]) for c in range(3)], -1).clip(0, 1)
    # outside the warped panel, extend the panel background
    inside = warp(cm.astype(np.float32)) > 0.5
    fill = np.median(bg[cm], 0)
    bgw = np.where(inside[..., None], bgw, fill)
    return (a * T).astype(np.float32), grgb.astype(np.float32), bgw.astype(np.float32)


def classify(m):
    if m["ring_resid"] > 0.03 or m["ring_inliers"] < 0.35 or m["bg_frac"] < 0.10 or m["coverage"] > 0.80:
        return "full-bleed"
    if m["coverage"] < 0.008 or m["bg_resid"] > 0.02 or m["edge_soft"] > 1.6:
        return "ambiguous"
    return "clean"


def _no_tile(rgba, m):
    """Free-form artwork: the whole opaque shape is the glyph, re-centred and scaled into a tile."""
    A = rgba[..., 3]
    ys, xs = np.nonzero(A > 0.05)
    m["coverage"] = round(float(A.mean()), 4)
    if len(xs) == 0:
        return {"class": "empty", "metrics": m}
    return {"class": "no-tile", "metrics": m, "glyph_rgb": rgba[..., :3].copy(), "glyph_a": A.copy(),
            "bg": None, "bbox": (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)}
