"""Small colour helpers shared by every emitter."""
import re

_HEX = re.compile(r"^#([0-9a-fA-F]{3,8})$")
_RGBA = re.compile(r"^rgba?\(([^)]*)\)$")


def parse(c):
    """Return (r, g, b, a) with r,g,b in 0..255 and a in 0..1, or None."""
    if c is None:
        return None
    if isinstance(c, (list, tuple)):
        r, g, b, *a = c
        return (int(r), int(g), int(b), float(a[0]) if a else 1.0)
    if isinstance(c, dict):  # sketch style {red, green, blue, alpha} 0..1
        return (round(c["red"] * 255), round(c["green"] * 255), round(c["blue"] * 255), c.get("alpha", 1.0))
    c = str(c).strip()
    # token strings may carry notes after the colour: "#e6e6e6 plus-darker", "rgba(...) blend=lighten"
    lead = re.match(r"^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))", c)
    if lead:
        c = lead.group(1)
    m = _HEX.match(c)
    if m:
        h = m.group(1)
        if len(h) in (3, 4):
            h = "".join(ch * 2 for ch in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return (r, g, b, a)
    m = _RGBA.match(c)
    if m:
        parts = [p.strip() for p in m.group(1).split(",")]
        r, g, b = (float(p) for p in parts[:3])
        a = float(parts[3]) if len(parts) > 3 else 1.0
        return (round(r), round(g), round(b), a)
    return None


def css(c, alpha=None):
    """CSS colour string; `alpha` multiplies the colour's own alpha."""
    p = parse(c)
    if p is None:
        return "transparent"
    r, g, b, a = p
    if alpha is not None:
        a = a * alpha
    if a >= 0.999:
        return "#%02x%02x%02x" % (r, g, b)
    return "rgba(%d, %d, %d, %s)" % (r, g, b, _f(a))


def hex6(c):
    r, g, b, _ = parse(c)
    return "#%02x%02x%02x" % (r, g, b)


def alpha(c):
    p = parse(c)
    return 1.0 if p is None else p[3]


def mix(c1, c2, t):
    """Linear mix in sRGB, t=0 -> c1, t=1 -> c2."""
    a, b = parse(c1), parse(c2)
    return "rgba(%d, %d, %d, %s)" % (
        round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t),
        round(a[2] + (b[2] - a[2]) * t), _f(a[3] + (b[3] - a[3]) * t))


def flatten(c, over):
    """Composite a translucent colour over an opaque background."""
    a, b = parse(c), parse(over)
    k = a[3]
    return "#%02x%02x%02x" % tuple(round(a[i] * k + b[i] * (1 - k)) for i in range(3))


def luminance(c):
    r, g, b, _ = parse(c)

    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def on_color(bg):
    """Readable foreground for a background."""
    return "#000000" if luminance(bg) > 0.45 else "#ffffff"


def _f(x):
    return ("%.3f" % x).rstrip("0").rstrip(".") or "0"
