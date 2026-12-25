# macOS Tahoe 26: notes that don't fit tahoe.json

Source: Apple macOS 26 UI Kit (Sketch JSON, kit26/). Extraction scripts are in the session scratchpad (sk.py and friends).

## 1. How the kit handles light and dark
- Every control, window, sidebar, menu, popover and alert is drawn **in Light only**. There are no dark push buttons, fields or windows.
- Dark values exist only for:
  - the swatches (System, Label, Fills, Grays, and the Vibrant variants)
  - the `Liquid Glass/Dark/*` layer styles
  - `Toolbars/Dark/Button Background`
  - Notifications Dark
  - Menu Bar "On Darker Background"
  - Dock/Dark
- The kit has two families of each control:
  - **Content Area**: the control sits on an opaque window background.
  - **Over-glass**: the same control placed on Liquid Glass. Fills switch to plus-darker blending, and text fields become `rgba(255,255,255,0.1)` plus-lighter with a faint 6px shadow and no border.
  - Use Over-glass styling for anything inside toolbars, sidebars, popovers and menus.
- **Active / Inactive** in symbol names means key window versus non-key window. Accent-coloured states (selected segment, ON button, progress fill) turn grey in inactive windows:
  - selected segment: `rgba(0,0,0,0.13)`
  - progress fill: `rgba(0,0,0,0.06)` plus-darker + `rgba(0,0,0,0.05)`
  - prominent button: `rgba(0,0,0,0.08)`

## 2. Blend modes (the core of the look)
- Text and glyphs on glass use the opaque "Vibrant" greys, composited with **plus-darker** (light) or **plus-lighter** (dark):
  - light primary #1a1a1a, secondary #727272, tertiary #bfbfbf
  - dark primary #f5f5f5, secondary #8a8a8a
- plus-darker is `max(0, src + dst - 1)`. Its effect is to darken the background by `(1 - src)`. In GTK/CSS, approximate it with:
  - `mix-blend-mode: multiply`, or
  - black at alpha = 1 - grey (for example, #727272 is about `rgba(0,0,0,0.55)`, #1a1a1a is about `rgba(0,0,0,0.9)`).
- plus-lighter is `min(1, src + dst)`. Approximate it with `screen` or white at alpha = grey value.
- The accent "prominent" fill is a three-layer stack: `accent@50% plus-darker`, `accent@50% normal`, `accent@100% blend=color`. It renders as about #0088fe for buttons.
- With an extra `rgba(0,0,0,0.1)` plus-darker layer, the switch-ON track renders as **#0072d6**, measured from the render. Use #0072d6 for switch tracks and #0088ff for buttons, checkboxes and segments.

## 3. Liquid Glass recipe (shared layer styles)
Each glass surface is built from these layers, bottom to top:
1. **Background glass blur**: Sketch blur `type 4`, isCustomGlass.

   | Size | Light (radius / saturation) | Dark (radius / saturation) |
   |---|---|---|
   | Small | 6 / 1.4 | 6 / 1.7 |
   | Medium | 10 / 1.7 | 8 / 1.3 |
   | Large | 15 / 1.4 | 16 / 1.4 |

   All sizes also use distortion 0.4 and depth 0.8 (refraction; not reproducible in GTK, so use blur plus saturate).
2. **Two fills**:
   - Light: `rgba(255,255,255,0.7)` blend=lighten, then `#fafafa` blend=darken. Small glass uses 0.4 instead of 0.7.
   - Dark: `rgba(0,0,0,0.4)` blend=darken, then `#1a1a1a` blend=lighten (`#121212` for Medium).
   - Net effect: the surface is clamped toward #fafafa (light) or #121212–#1a1a1a (dark), so it is nearly opaque over busy wallpaper. Good GTK approximations are below.

   | Glass | Light | Dark |
   |---|---|---|
   | Large/Medium | `rgba(250,250,250,0.85)` | `rgba(26,26,26,0.80)` |
   | Small | `rgba(250,250,250,0.72)` | — |
3. **Inner "rim" shadows**, which make the glass edge:
   - Light Large/Medium:
     - `inset 0 0 8px 1px rgba(0,0,0,0.2)` (overlay, or plus-lighter on Large)
     - `inset ±1px ±1px 2px #1a1a1a` plus-lighter, two opposing corners
     - `inset 2px 2px 0.25px -1.5px rgba(255,255,255,0.7)`: the bright top-left specular line
   - Light Small:
     - `inset 0 0 1px 1px rgba(0,0,0,0.2)` overlay
     - `inset ±2px ±2px .25px -2px #4c4c4c` color-dodge
     - `inset 2px 2px .25px -2px rgba(255,255,255,0.7)`
   - Dark: `#4c4c4c` plus-lighter and `#1a1a1a`/`#262626` color-dodge at ±1–1.5px, which gives a thin light rim on top-left and bottom-right.
   - In CSS: one `inset 0 0 0 0.5px rgba(255,255,255,0.5)` highlight plus `inset 1px 1px 0 rgba(255,255,255,0.7)` approximates it well.
4. **Drop shadow**:
   - `0 8px 40px rgba(0,0,0,0.12)` (+ `0 0 2px rgba(0,0,0,0.1)` on Medium/Large)
   - menus: `0 0 25px rgba(0,0,0,0.16)`
   - popovers: `0 4px 20px rgba(0,0,0,0.25), 0 0 2px rgba(0,0,0,0.7)`
5. **Tinted glass** (Materials page, Small Tinted): the glass has saturation 0, then a tint layer (accent #0091ff, plus-darker), then an "Extra Specular" `inset 2px 2px .25px -2px #fff` at 45% opacity.
6. **Small-glass shadow** (Materials page): a separate group with a pill mask blurred by 20 and a `rgba(0,0,0,0.1)` background blur of 75. This is a soft, wide halo around capsules.

## 4. Windows and chrome
- **Toolbar window (default)**: 26px squircle radius, no titlebar strip, no separator line.
  - The content is white edge to edge.
  - The sidebar is a **floating glass panel** inset 8px from the left, top and bottom edges. It is 240 wide (pane 256) with radius 17.
  - The traffic lights and the sidebar-toggle button live **inside the sidebar** at the top (row 36px tall). The lights start 9px from the sidebar edge.
- **Toolbar items**:
  - Every toolbar item is its own **glass capsule**, 36px tall (XL), 8px from the top.
  - Items that belong together share one capsule: 28x28 icon cells on a 32px pitch with 4px padding. Back/forward is one capsule with a 1x16 separator.
  - Groups sit 8px apart.
  - The window title (Bold 15, #4c4c4c plus-darker) floats left-aligned after the nav capsule. It is not centred.
  - The search field is a 159px glass capsule at the far right.
- **Compact ("Monobar") window**: radius 20, 40px bar, 24px capsules, compact icons 20x20. The sidebar toggle is a 24px capsule inside the sidebar header.
- **Titlebar-only window**: 32px bar, title Bold 13, radius 14 (smaller corners).
- **Scroll edge effect**: under the toolbar there is no hairline. Content fades through a 90px progressive blur (1.5/3/9 px stacked) plus a colour fade of the window background. Emulate it with a top gradient `#fff -> transparent` over about 50px.
- **Window shadow**: `0 18px 60px rgba(0,0,0,0.3), 0 0 1px rgba(0,0,0,0.7)`.
  - The second term is the hairline outline; there is no stroke.
  - The "No Nav" variant uses `0 36px 120px`.
  - Utility panel: `0 5px 20px rgba(0,0,0,0.3)`.

## 5. Controls: shape language
- Every corner is a continuous (squircle) corner.
- Size ladder: Mini 16, Small 20, Regular 24, Large 28, XL 36.
  - Corner radius is 4, 5, 6 for the first three. **Large (14) and XL (18) become capsules.**
  - Text fields are the exception: they keep 7 and 9.
- Bordered buttons are **flat fills with no stroke and no shadow**: `rgba(0,0,0,0.05)`, labels SF Pro Medium #1a1a1a. Checkboxes and radios use the same fill. Text and search fields keep a white fill with a 1px 8% outline.
- Switches are wide pills (Regular 54x24). The knob is a **horizontal pill** (32x20) made of frosted glass:
  - translucent white layers with an inner white specular top-left and bottom-right
  - wide soft shadow `0 0 44px rgba(0,0,0,.1)`
  - The kit shows I/O labels inside the track.
- Slider knobs are also pills (Regular 20x16) on a 6px track. Ticked sliders use narrow vertical pills (8x16).
- Pop-up buttons show only a ⇅ chevron glyph at the right; there is no blue arrow box. Combo boxes have an inner 24x20 rounded button (r 4.5) with `rgba(0,0,0,0.13)` fill.
- The segmented control's selected segment is a **solid accent fill with a white glyph**. It fills the whole segment height with the same radius as the track, with no inset knob. Separators are 1px #e6e6e6 plus-darker. In toolbars, the selected item is a #e6e6e6 rounded square inside the glass capsule.
- Disclosure buttons are 24px circles, `rgba(0,0,0,0.05)`, with a Bold 10 chevron.
- Focus ring: 3.5px outer `rgba(0,136,255,0.25)` plus 1px `rgba(0,136,255,0.15)`, plus-darker. It is soft and wide.

## 6. Menus, menu bar, popovers, alerts
- **Menus**:
  - Glass (Regular/Medium), radius 13, 5px vertical padding.
  - Rows are 24px with 8px-radius highlights inset 5px from the menu edge.
  - The highlight colour is **#0069f9** (a darker blue than the accent) with white text.
  - Submenu-open rows get a grey #e6e6e6 plus-darker highlight.
  - Text is SF Pro Medium 13 with kerning -0.2. Shortcuts are #bfbfbf.
  - Section headers are Bold 10 #727272. Separators are 11px rows with a 1px line.
- **Menu bar**:
  - 34px tall and **fully transparent**. The only treatment is a 72px top gradient scrim (black 40% fading out) holding a plus-lighter white 8% plus 60px blur.
  - Items are 24px tall, 10px horizontal padding.
  - The selected item is a pill (radius 13, extends 4px sideways and 1px up) of black 8% plus-darker (light) or white 8% plus-lighter (dark).
  - The app name is Heavy 13. On dark wallpaper, text is white with a soft `0 1px 6px` shadow.
- **Dock**:
  - A single Small-glass capsule-ish rectangle, radius 15, 57 tall.
  - Icons are 36 on a 45 pitch, padding 10 top and 8 sides, 5px above the screen bottom.
  - The separator is 1px wide, 41 tall.
- **Popovers**: radius 20, 46x10.5 arrow, the same glass as menus.
- **Alerts**:
  - 260 wide, radius 26, glass background with a heavy shadow `0 17px 45px rgba(0,0,0,.5)`.
  - **Left-aligned** title (Bold 13) and body (Regular 13). There is no app icon in the kit.
  - Full-width 28px capsule buttons, stacked 6px apart:
    - preferred #0a99ff, white
    - destructive red at 23%, red text
    - cancel #e6e6e6 plus-darker
  - The side-by-side variant uses two 110px capsules 8px apart.
  - The window-modal dim is black 23%.
- **Notifications**: 344x78 glass, radius 16, 32px icon, Bold 13 title, Regular 13 body.

## 7. Sidebar details
- Rows are 24, 32 or 40 tall (Small/Medium/Large); the default macOS sidebar is Medium (32, text 13).
- Selection is a 220-wide rounded rectangle (r 8), 10px from the sidebar edge, filled `rgba(0,0,0,0.11)` at layer opacity 0.5. It is a **grey selection**, not accent. Only the selected row's icon turns accent #0088ff.
- Section headers are Bold 11 at 50% black with a chevron on the right (tertiary).
- Child indentation follows the Folders/Level 1–4 symbols: the Level 1 disclosure sits at x=26.

## 8. Gaps / caveats
- No dark-mode window, content or control colours. Derive them from the Dark glass and Fill swatches, or from other references.
- No table/list/outline-view, tab-view or column-view components. There is no scrollbar track, only the 6px overlay thumb.
- No traffic-light hover glyphs. No dock running indicators. No HUD material and no "clear" glass variant. The Materials page only has Regular Small, Medium, Large and Small-Tinted.
- Tooltip radius in the kit is 1 (nearly square). The tooltip is light-only.
- The sidebar radius differs between symbols (17 in windows, 18 in examples, 20 in the shared style). 17 is the value used in real window compositions.
- Toolbar glyphs are 13pt Medium in a 28px cell, but render about 18px tall (SF Symbols large scale). Use about 16–18px icons in GTK.
