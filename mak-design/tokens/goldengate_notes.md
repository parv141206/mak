# macOS 27 "Golden Gate": notes beyond the token schema

Source: Apple macOS 27 UI Kit (Sketch), `kit27/`. The renders are in `renders27/`. All values are in pt, which map to px.
The new Sketch format is used throughout: `style.corners` with smoothing **0.6** (squircle) on every rounded shape, `style.blurs[]` (type 4 = Liquid Glass, type 3 = background blur), and per-layer blend modes. For GTK/CSS, approximate the squircle with a plain radius; it renders slightly "fuller" than a CSS circle arc.

## Change Log page (paraphrased; all of this is in the kit text)
- **27.0.0 (June 8, 2026)**
  - **Windows.** Every regular window now has a 16pt corner radius. Window controls were updated and repositioned. Scroll edge effects were restyled. Window styles were renamed: Monobar is now "Unified Compact Toolbar", Toolbar is now "Unified Toolbar", and Toolbar + Titlebar is now "Expanded Toolbar".
  - **Sidebars.** Sidebars now extend edge to edge. Sidebar symbols are tinted. Section disclosure is hidden by default. Compact windows get a smaller sidebar window-control symbol.
  - **Switches.** Rebuilt. The knob is larger and more glass-like when pressed. The mixed state was removed.
  - **Notifications.** Radius changed from 16 to 20, with a new background material.
  - **Menus.** Sizes were renamed mini (9) / small (11) / regular (13).
  - **Materials.** Glass and tinted glass were updated. Ultra Thick / Thick / Regular / Thin / Ultra Thin materials were added. New vibrant text colours were added.
  - **Disclosure controls.** Mini, small and regular are now rounded rectangles.
  - **Text fields.** "Clicked" was renamed "Focused" and has a new focus appearance. Over-glass fields were removed.
  - **Forms.** Rows use bottom borders instead of separators.
  - **Buttons.** A Toggle style was added. Bordered Colored and Bordered Secondary were removed. The Inactive + Clicked states were removed.
- **27.0.1.** Submenus are inset 12pt.
- **27.0.2 (Oct 16).** Window controls updated again.
- **27.0.3 (Oct 28).** Menu bar height went from 34 to **45pt**. The desktop template went from 982 to 993. MacBook Pro PROLED bezels were added.

## How Liquid Glass is built
Each glass surface is a single shape whose style stacks the following:
1. **Several fills with blend modes.** This is where the "luminosity" tint comes from.
2. **A pile of inner shadows.** These create the refractive rim. Most come in ± pairs: one inset from the top and one from the bottom, or one from the left and one from the right. Each uses a large negative spread with an offset equal to that spread, so only a thin sliver at the edge shows.
3. **A 0.5px outer "ring" shadow.** It has 0 offset, 0 blur and 0.5 spread, and uses plus-darker.
4. **Two "side rim" shadows**, at `±1.25 0 0 -0.75`. They give a thin, brighter vertical edge.
5. **A soft drop shadow.**
6. **A type-4 glass blur.** Its parameters are radius, saturation, depth (0.8–0.9), distortion (0.3–0.4) and chromatic aberration (0). It has no specular light source.

### Light, Regular – Small
Used for toolbar buttons, button groups, the toolbar search field and nav capsules. Radius: capsule.

| Layer | Value |
|---|---|
| Fills | `rgba(0,0,0,.25)` normal · `rgba(255,255,255,.25)` normal · `rgba(68,68,68,.6)` **plus-lighter** · `rgba(248,248,248,.2)` **luminosity** |
| Inner shadows | `±20 0 20 -30 #d9d9d9` plus-darker (left/right shading) · `0 ±4 .5 -4 #666` plus-lighter (top/bottom 4px rim) · `0 ±1 0 0 #171717` plus-lighter (1px top/bottom highlight) · `0 40 30 -40 #e6e6e6` plus-darker · `0 ±40 10 -40 #282828` plus-lighter |
| Outer | `0 8 15 rgba(0,0,0,.02)` · ring `0 0 0 .5 #dbdbdb` plus-darker · side rims `±1.25 0 0 -.75 #dbdbdb` |
| Glass | r6, saturation 2, depth .8, distortion .4 |

CSS approximation:
```css
background: rgba(246,246,246,.72); backdrop-filter: blur(6px) saturate(2);
box-shadow: 0 0 0 .5px #dbdbdb, 0 8px 15px rgba(0,0,0,.02),
  inset 0 1px 0 rgba(255,255,255,.55), inset 0 -1px 0 rgba(255,255,255,.35),
  inset 1px 0 0 rgba(0,0,0,.04), inset -1px 0 0 rgba(0,0,0,.04);
```

### Dark, Regular – Small
| Layer | Value |
|---|---|
| Fills | `#000` **screen** + `rgba(153,153,153,.17)` |
| Inner shadows | Same structure as light, with tones `#b2b2b2` / `#666` / `#171717` / `#1a1a1a` |
| Outer | Ring `.5 #a6a6a6` · `0 8 15 rgba(0,0,0,.04)` |
| Glass | r6, saturation 1 |

### Tinted glass
Used for prominent toolbar items and tinted capsules. It has two layers:
1. A **tint layer underneath**: `rgba(255,255,255,.96)` plus the colour, blended plus-darker.
2. A **glass layer on top**: `#fff` multiply, with the same inner-shadow stack in `#d9d9d9`, `#999`, `#262626` and `#111` tones.

The result reads as a saturated, slightly milky accent capsule with a glassy rim.

### Clear glass
**The kit has no "clear" variant.** The only glass styles are:
- Regular Small / Medium / Large
- Small Tinted
- Small Inactive
- Menus
- Notification
- Dock
- Lock-screen time

### Inactive windows
Toolbar glass is **switched off** when the window is inactive:
- Light: `rgba(0,0,0,.02)` + 0.5px `#ebebeb` ring + ±0.75 `#f2f2f2` rims. No blur. Glyphs `#b2b2b2`.
- Dark: `rgba(255,255,255,.05)` + 0.5 `#e6e6e6` ring + ±1 `#cccccc` rims.

### Medium / Large glass (popover r20, alert r26)
- **Light**
  - Fills: `rgba(255,255,255,.7)` **lighten** + `rgba(191,191,191,.1)` **darken**.
  - Drop shadow: `0 18 46 rgba(0,0,0,.25)`.
  - Inner shadows: `0 ±4 8/2 -4 #272727`, `0 ±1 1.5 -.5 #272727`, and a top highlight `0 2 .25 -1.2 #fff`.
  - Ring: `.3 .3 #dbdbdb`.
  - Glass: r30, saturation 1.4, depth .9, distortion .3.
- **Dark**
  - Fills: `rgba(26,26,26,.5)` + `rgba(26,26,26,.9)` luminosity (Large: .5) + `#1a1a1a` lighten.
  - Shadow: `0 18 48 rgba(0,0,0,.45)`.
  - Ring: `rgba(166,166,166,.8)`.
  - Highlight: `rgba(255,255,255,.2)`.
  - Saturation 1.2.

### Menus glass (r12)
- Fill: `rgba(230,230,230,.55)` luminosity (dark `rgba(90,90,90,.5)`).
- Shadow: `0 4 24 rgba(0,0,0,.3)`.
- Ring: `.5 rgba(0,0,0,.2)` (dark .8).
- Inner shadows: `0 ±4 8 -4 #0d0d0d`, `0 ±.5 0 0 #262626`, `0 0 0 1 rgba(102,102,102,.15)` (dark .4).
- Blur r20, saturation .8 (dark 1.2).

### Notification glass (r20)
- Fills: `rgba(191,191,191,.25)` lighten + `#1a1a1a` plus-lighter (dark: `rgba(102,102,102,.1)` lighten).
- Shadow: `0 4 16 rgba(0,0,0,.1)`.
- Ring: `.3 .3 #ababab`.
- Blur r15 (dark r10).
- The shared style still says r16, but the symbols override it to 20.

### Dock glass (r15)
- Fills: `rgba(77,77,77,.3)` luminosity (dark `rgba(69,69,69,.5)`) + `rgba(26,26,26,.1)` plus-darker + `rgba(255,255,255,.08)` lighten.
- Ring: `.5 rgba(0,0,0,.25)`.
- Inner shadows: `0 -12 12 -12 rgba(22,22,22,.7)`, `1 16 16 -16 #161616`, and `0 ±1 .5 -.5 #fff` overlay highlights.
- Glass: r1, distortion .08.
- The result is a **dark-tinted** dock even in light mode. Tahoe's dock was white glass.

## Vibrancy materials (type-3 background blur r60, used in material groups r8)
| Material | Light (`rgba(236,236,236,a)`) | Dark |
|---|---|---|
| Ultra Thick | .88, saturation 2 | `rgba(44,44,44,.82)`, saturation 1.9 |
| Thick | .76, saturation 2 | `rgba(44,44,44,.71)` |
| Regular | .63, saturation 1.45 | `rgba(44,44,44,.61)` |
| Thin | .50, saturation 1.45 | `rgba(41,41,41,.49)` |
| Ultra Thin | .38, saturation 1.45 | `rgba(41,41,41,.40)`, saturation 1.8 |

Text on these materials uses the **vibrant label** swatches:
- Light, blended plus-darker: `#363636` / `#737373` / `#b2b2b2` / `#d9d9d9`.
- Dark, blended plus-lighter: `rgba(255,255,255,.96)` / `#8a8a8a` / `#4c4c4c` / `#262626`.

Vibrant fills:
- Light: .15 / .07 / .05 / .03 / .02.
- Dark: .14 / .08 / .05 / .04.

These are the colours that controls, toolbar glyphs, menu text and sidebar headers actually use. Plain "Labels" (`rgba(0,0,0,.85)`) are used for content.

## Windows and titlebars
- **Radius.** 16 for every regular window style. Utility panels are 15. The Save dialog and the Forms example windows were left at **26**, which is a kit inconsistency.
- **Shadow.**
  - Active: `0 36 100 rgba(0,0,0,.4), 0 0 1 rgba(0,0,0,.8)`.
  - Inactive: `0 16 32 rgba(0,0,0,.2)` + the same 1px contour.
  - Dark windows without a sidebar: `0 16 33 rgba(0,0,0,.4)` plus a **1px inside border `rgba(255,255,255,.2)`**.
- **Toolbar styles.** There is no separate titlebar material. The toolbar area is the window background with the *Scroll Edge Effect* drawn over the content.

| Style | Height | Traffic lights |
|---|---|---|
| Titlebar only ("Default + Title") | 33 (scroll edge 34) | x9, y9.5 |
| Unified Toolbar | 52 | x18, y19 (centred vertically) |
| Unified Compact Toolbar | 40 | x13, y13 |
| Expanded Toolbar | 33 titlebar + 44 toolbar | x9, y9 |

- **Title.** Bold 13, centred when there is no sidebar. In unified windows with a sidebar it is **Bold 15, kern -0.2** (text-style alignment 0 = left), with an optional Medium 11 `#b2b2b2` subtitle.
- **Traffic lights.** 14px diameter, 23px pitch (9px gap). Utility panels use 10px lights with a 17px pitch.
  - The base fills are pale (`#fa9891` / `#ffda66` / `#ade392`). They are shaded by:
    - an inset `0 11 9 -5 #000` **overlay**, which darkens the top half;
    - an inset `0 5 4 -5 #0d0d0d` plus-lighter;
    - an inset `0 0 1 rgba(hue-dark,.4)` contour;
    - inset side rims `±2 0 .25 -1.5`;
    - a `0 1.5 1` drop glow in the light's own colour at 15%.
  - **Rendered pixels:**
    - Close: top `#f96e64`, middle `#f87d75`, bottom `#f98f87`.
    - Minimise: `#ffbd16` → `#ffc837` → `#ffd456`.
    - Zoom: `#70ce41` → `#89d662` → `#a0de81`.
    - Dark-mode centres: `#f05f56` / `#ffbe1c` / `#43be2b`.
  - **For CSS, use a vertical gradient (top → bottom) of those three stops** rather than the raw fills.
  - Inactive lights are nearly invisible: `rgba(108,118,128,.05)` discs with `rgba(0,0,0,.2)` rims. In dark mode they are `#3a3a3a`.
  - The kit draws no glyphs on the lights.
- **Scroll edge effect.**
  - "Hard" light: window colour at 85% + blur 6 + a 0.6667px bottom hairline `rgba(0,0,0,.05)`.
  - "Hard" dark: `#1e1e1e` at 55% with a `rgba(255,255,255,.1)` hairline.
  - "Soft": blur 100 under a white→transparent gradient mask at 60%.

## Toolbar grouping
- Every toolbar item or group is its **own glass capsule**, 36 tall in the XL toolbar.
- Groups are separated by **8px**, and the window edge inset is 8.
- Inside a group, borderless 28×28 hit areas sit at a 4px inset with a 37px pitch. Group widths are therefore 36 / 73 / 110 / 147 / 184 / 221.
- Glyphs are SF Symbols Medium 13 in `#363636` (vibrant). A selected or "on" inner item gets a `rgba(0,0,0,.07)` capsule.
- Segmented groups put a `0.1×16` `rgba(0,0,0,.05)` plus-darker hairline between items.
- **Search** is a 159×36 glass capsule: icon at x10, placeholder Medium 13 `#737373`.
- **Pop-up** is 62×36 (label + 􀆏 Semibold 13). **Pull-down** is 50×36.
- **Compact toolbar:** capsules 24 tall, inner buttons 20, inset 2, search 149×24.

## Sidebar
- The sidebar runs **edge to edge** from the window's top-left corner over the full height. Its default width is 256.
  - It has no radius, no inset and no divider line; it is separated from the content only by material.
  - The traffic lights sit on top of it.
  - The window base under it is `#fff` multiply (light) or `#000` screen (dark).
- **Material.**
  - Light active: `rgba(250,250,250,.8)` + blur 100. Light inactive: flat `#f4f4f4`.
  - Dark active: `rgba(12,12,12,.85)` + blur 80, saturation 2. Dark inactive: `rgba(46,46,46,.85)` + blur 70.
- **Rows.**

| Size | Height | Text | Icon | Icon slot |
|---|---|---|---|---|
| Small | 24 | Medium 11 | 11pt | 16 |
| Medium | 32 | **Regular 13** | Medium 13 | 20 |
| Large | 40 | Regular 15 | 15pt | 24 |

  - Content is inset 14 from the sidebar edge.
  - **Icons are tinted with the vibrant accent** (`#0078f0` light, `#0a99ff` dark).
- **Selection.** `rgba(0,0,0,.11)` at 50% layer opacity, radius 8, running from x=10 to x=246. **The text colour does not change** and there is no accent fill.
- **Section headers.** Bold 11, `#b2b2b2` (dark `#4c4c4c`), 18 tall (Large: 20). Disclosure chevrons are hidden until hover; the chevron is Bold 11 `#b2b2b2`.
- Detail and count text is Medium, `#737373`.

## Menu bar
- 45pt tall and **completely transparent**: no fill and no gradient.
- Items are 24 tall at y10, the first at x10.
  - Titles: **SF Pro Semibold 13**, 9px horizontal padding.
  - App name: **Heavy 13**, kern -0.2.
  - Apple logo: 16.3. Clock: Semibold 13.1.
- **Selected item pill:** 25 tall, radius 13, extending −4/−1 around the item.
  - Light wallpaper: `rgba(0,0,0,.08)` plus-darker + background blur 30.
  - Dark wallpaper: `rgba(255,255,255,.2)` plus-lighter + blur 30.
- **Foreground:** `rgba(0,0,0,.85)` over light wallpaper, `#fff` over dark.

## Menus
- Radius 12, vertical padding 5. Item text sits at x16 (small 14, mini 12). Example width 244.
- **Row heights:** 24 (13pt) / 22 (11pt) / 19 (9pt). Labels are Medium with kern -0.2.
- **Hover:** solid `#0069f9` (the same in both appearances), radius 8, inset 5 from the menu edge, white text.
- **Other elements:**
  - Separator: 11 tall with a 1px `rgba(0,0,0,.07)` line.
  - Header: Bold 13 `#737373`.
  - Shortcuts: `#b2b2b2` / `#4c4c4c`.
  - Submenu chevron: 􀆊 Bold 13.
  - Submenus are radius 12 and, from 27.0.1, inset 12.

## Controls: notable looks
- **Everything is flat translucent fills.** Controls have no borders and no drop shadows, except knobs and text fields.
  - Bordered button: `rgba(0,0,0,.08)`.
  - Checkbox/radio off: `rgba(0,0,0,.1)`.
  - Segmented track: `.08`.
- **Prominent** controls are a solid accent. The selected segment is fully accent-filled with a white glyph.
- **Switch knob:** a white pill (32×20 on a 54×24 track) with an almost invisible `0 3 36 rgba(0,0,0,.05)` shadow. While pressed it swells into an oversized glass lens (50×31) that overflows the track.
- **Slider knob:** a white 20×16 capsule with a `0 .5 6 rgba(0,0,0,.12)` shadow; it becomes a 25×20 glass lens when pressed.
- **Text fields:** white with a 1px *outside* `rgba(0,0,0,.05)` plus-darker hairline.
  - Radius 4 / 5 / 6 / 7 / 9.
  - Focus is a 3.5px accent ring plus a 1px inner accent line, both at 50%.
  - Caret: 2×18 accent, radius 2.5.
- **Over-glass variants** (controls placed on glass) replace the fill with `rgba(0,0,0,.12)` **overlay** + `rgba(0,0,0,.07)` plus-darker.
- **Tooltips:** **square** corners, `rgba(231,231,231,.85)` + blur 45, text `#4c4c4c`.
- **Forms:** rows are 40 tall (48 or 56 with a subtitle), with a 1px bottom border `rgba(0,0,0,.05)`. The group is radius 12 with a `rgba(0,0,0,.03)` fill.
- **Alerts:** 260 wide, radius 26, left-aligned Bold/Regular 13.
  - Capsule buttons 28 tall: 228 wide when stacked, 110 when side by side.
  - Cancel button: `rgba(0,0,0,.07)`. Destructive: red at 23% with red text.
  - Dimming overlay: `rgba(171,171,171,.6)`.
- **Dock:** 58 tall, radius 15, 4px above the screen bottom.
  - Icons are 36 with a 45 pitch.
  - Running apps get a 4px `#707070` dot at y50.
  - Separator: a 1×41 `#404040` line.

## Gaps (not in the kit)
- No clear glass.
- No HUD material.
- No list/table/outline view page, so row height and header height are unknown.
- No grid, link, under-page or alternating-row colours.
- No dark "Separators" swatch.
- No titlebar glyphs on the traffic lights.
