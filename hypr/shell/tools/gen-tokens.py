#!/usr/bin/env python3
"""Regenerate theme/tokens.json from the mak design engine (mak-design/).

The shell reads this file at runtime; it holds the resolved shell tokens for all three
design versions (Tahoe / Golden Gate / Mojave) so switching versions needs no build step.
Run after changing mak-design/tokens:  python3 hypr/shell/tools/gen-tokens.py
"""
import json, os, re, sys
root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(root, "mak-design"))
from makdesign import shell  # noqa: E402

RGBA = re.compile(r"^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$")


def qml_colors(o):
    """CSS rgba() strings -> #AARRGGBB, which QML's color type parses."""
    if isinstance(o, dict):
        return {k: qml_colors(v) for k, v in o.items()}
    if isinstance(o, list):
        return [qml_colors(v) for v in o]
    if isinstance(o, str):
        m = RGBA.match(o.strip())
        if m:
            r, g, b = (int(float(x)) for x in m.groups()[:3])
            a = round(float(m.group(4) if m.group(4) is not None else 1) * 255)
            return f"#{a:02x}{r:02x}{g:02x}{b:02x}"
    return o


out = {v: qml_colors(shell.tokens(v, {"accent": "blue"})) for v in ("tahoe", "goldengate", "mojave")}
path = os.path.join(os.path.dirname(__file__), "..", "theme", "tokens.json")
with open(path, "w") as f:
    json.dump(out, f, indent=1)
print("wrote", os.path.normpath(path))
