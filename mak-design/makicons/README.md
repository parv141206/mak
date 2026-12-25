# makicons: macOS 26 icon styles for the MacTahoe icon theme

`makicons` turns the MacTahoe app icons into complete icon themes in the styles
macOS 26 offers under *Appearance > Icon & widget style*:

| Theme | Look |
|---|---|
| `Mak-Icons-Dark` | graphite tile (top-lit gradient, hairline rim, soft inner shading); the glyph keeps its colours, lifted for dark backgrounds |
| `Mak-Icons-Tinted-<tint>` | dark tile with a faint wash of the tint; the glyph becomes a tint ramp that keeps its shading |
| `Mak-Icons-Tinted-Light-<tint>` | the macOS "tinted" variant: deep tint tile with a pale glyph |
| `Mak-Icons-Clear-Dark` / `Mak-Icons-Clear-Light` | translucent glass tile; the glyph is white (or near-black) with its shading carried in alpha |

Tints are GNOME accent names (`blue teal green yellow orange red pink purple slate`)
or any `#hex`.

```sh
cd mak-design
python3 -B -m makicons build dark --out ~/.cache/mak-icons/out     # one style
python3 -B -m makicons build tinted --tint orange,#ff2d55           # several tints
python3 -B -m makicons build all --tint all                         # every style and accent
python3 -B -m makicons analyze                                      # class counts only
python3 -B -m makicons review --round 4                             # test-set contact sheet
python3 -B -m makicons sample --n 100                               # random-sample sheets
```

`--out` defaults to `~/.local/share/icons`. Needs Python 3 with numpy and Pillow, plus
`resvg` or `rsvg-convert`. Caches live in `~/.cache/mak-icons` (`MAKICONS_CACHE` overrides).

## How it works

1. **Rasterise** each unique SVG at 512 px (symlinked aliases are rendered once and linked
   back in the output). The cache key is the SVG content hash.
2. **Tile geometry.** About 95% of MacTahoe app icons share one squircle (4..60 of 64; mirror
   symmetric left/right, not top/bottom). The median alpha of those icons is traced to a
   polygon. Every new tile is drawn from that polygon as vector art, so dock alignment is
   unchanged and rims stay hairline-sharp at every size.
3. **Layer separation** (`analyze.py`):
   * *Tile test:* the icon's alpha must fill the template. Opaque pixels outside it, such as a
     magnifier handle or cat ears, are kept as overflow glyph.
   * *Background model:* a robust polynomial colour field in sRGB, the space SVG gradients
     are composited in. It is fitted to a ring inside the tile edge. The fit starts from the
     dominant colour mode, grows from degree 0 to 2 with an absolute OKLab inlier cap, then is
     refitted on every pixel the first pass called background. If the source has its own
     bevel or border ring, the fit moves inside it.
   * *Glyph alpha:* the OKLab distance to the model gives a confident core. Edge pixels are
     un-mixed by matting (`P = a*G + (1-a)*B`, with `G` taken from nearby core colour), so
     antialiasing survives with no background halo. Same-hue darkening (cast shadows) and the
     source's own bevel ring are dropped.
   * *Card icons:* JetBrains, Postman, terminal apps and similar draw a big panel inside a
     decorative frame. A second-level split makes the panel the new tile and its content the
     glyph, scaled to fill the tile.
   * *Metrics and class:* `clean`, `card`, `full-bleed` (artwork fills the tile; whole-art
     transforms), `no-tile` (free-form logo: re-centred into a new tile), `ambiguous`
     (conservative whole-art transform, never a cutout).
4. **Recolour** (`styles.py`, all in OKLab/OKLCH):
   * Colourful glyph parts keep hue and chroma, with lightness lifted.
   * White or grey glyphs on a colourful tile take over the tile colour, the way Apple's
     dark Messages has a green bubble.
   * Dark-on-light neutrals (calendar digits, ink) invert.
   * Tinted and Clear derive a per-icon normalised shading signal from that dark rendering,
     then map it through the tint ramp or to alpha.
5. **Compose** per output size: the vector tile base, the Lanczos-downscaled glyph with a
   soft drop shadow, then the rim, glow and shading on top.

Output is PNG at 16, 24, 32, 48, 64, 96, 128, 256 and 512, plus `apps@2x/N` directory symlinks
to `apps/2N`. Fixed-size PNG directories are GTK's fast path. An SVG wrapper around an
embedded PNG would be larger (base64) and has to go through librsvg on every load. Each
theme `Inherits=MacTahoe-dark` (`MacTahoe` for Clear-Light), so every non-app icon still
comes from the source. `gtk-update-icon-cache` runs on the result.

Analysis is cached per source hash and analyser version, so a new tint only re-runs
recolouring and composition.
