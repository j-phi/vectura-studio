# Wave 4 lane image-a: Image Trace painted regions and paper-aware tone

## Built
- **Painted regions** (`regionMode`: off / tone / map, default off). Style entry N draws region N, clipped to that region (bisected cuts, so edges are exact to the map grid).
  - `tone`: three automatic bands (light, mid, shadow) from the tone raster. `regionBand1` / `regionBand2` (% ink coverage) set the two edges.
  - `map`: a flat-colour picture (`regionMapSrc`, uploaded in the panel). Up to six colours become regions, sorted dark to light so the order is stable.
    A colour needs 2 % of the picture to count; anti-aliased edge blends join the nearest region.
  - The stack allows 6 entries when regions are on (3 otherwise). Each entry keeps its own style, parameters, pen and tonal mask.
  - Messages name the fix: no map chosen (Region Map), map still decoding, or more regions than styles ("add styles").
  - Panel: "Regions" section (mode, band edges, region map row with swatches), region dot and name on each stack row.
  - Strokes carry `meta.region`.
- **Paper-aware tone** (`paperInvert`: auto / normal / invert, default auto for new layers). Auto flips the tone mapping when a paper the user chose is dark or strongly
  coloured (luminance below the existing `darkPaperThreshold`). A chosen paper is a stock other than None, or a colour that is not a plain theme background; the dark-theme document background (#121214) is not a paper, so Auto acts like Never there, so light ink draws the bright parts. "Never flip" and "Always flip" are the override.
  Saved layers without the key keep the old Auto-Invert checkbox (shown only for them). Style thumbnails now follow the same flip, so the preview matches.
- Preset: `imagetrace-tone-band-regions` (waves, hatch, cross-hatch by band).
- With regions off and no `paperInvert` key, output is byte-identical to the build without the new module (test).

## Files touched
New: `src/core/tone/region-map.js`, `tests/unit/image-trace-w4-image-a.test.js` (13 tests), `user-presets/imageTrace/tone-band-regions.vectura`, `docs/punchlist-w4/shots/image-a-*.png`, this note.
Shared (small, additive, `w4-image-a` blocks): `src/core/algorithms/image-trace.js` (region lookup, per-style clip, paper flags in `buildTone`, `normalizeStack` limit arg),
`src/config/defaults.js` (6 imageTrace keys), `src/ui/controls-registry.js` (Regions section, Paper Tone select), `src/ui/panels/image-trace-panel.js` (region map row, row labels, thumbnail flip),
`src/ui/panels/algo-config-panel.js` (one dispatch condition), `src/ui/skin/components.css` (small block), `index.html` (1 script tag), `src/config/user-presets.js` (generated).

## CHANGELOG lines
- Image Trace: painted regions. Split the picture into three tone bands or a flat-colour map (up to six regions) and draw each region in its own style, pen and settings, clipped to the region.
- Image Trace: Paper Tone (Auto, Never flip, Always flip). A dark or coloured sheet flips the tone mapping so light ink draws the bright parts; thumbnails match.

## README lines
- Image Trace can paint regions (three tone bands or a flat-colour map picture, up to six) with a style, pen and settings per region, and flips tone automatically on dark paper.

## Help guide text
Paint Regions splits the picture into areas. Tone bands makes three: light, mid and shadow tones; move the two edge sliders to change them.
Region map picture reads a picture painted in flat colours (up to six) and gives each colour a region, sorted from dark to light. Style number N in the
list draws region N, so add one style per region. Each region keeps its own pen and settings, and lines stop at the region edge. Paper Tone flips the
tone automatically on dark or coloured paper so light ink draws the bright parts. Choose Never flip or Always flip to override. No new shortcuts.

## Known gaps
- Region edges follow the map grid (up to the map image size) or the tone grid (about 0.4 % of the sheet), so tone-band edges are slightly stepped. No smoothing of region borders.
- Regions are clipped, not trimmed with a gap: hatch lines of two regions can touch at the shared edge.
- A map colour assignment cannot be reordered (dark to light only). Anti-aliased maps with very small areas (under 2 %) merge into the nearest colour.
- Ink separation and the residual stack still work with regions, but the region lookup uses the base tone, not each ink's tone.
- Paper flip uses luminance only: a mid-tone saturated paper (luminance near 0.5) is a coin toss; use the override.
- A paper colour picked by hand that equals a theme background (#121214 or #ffffff) with stock None counts as no paper.
- Live check used synthetic pictures (shaded disc, painted map), not a real photograph.

## PRH ideas
- Region map from a layer's closed shapes or from Smart Trace colours instead of an uploaded picture.
- Smooth region borders and optional gap between regions (in pen widths).
- Per-region tone adjustments (brightness, contrast).
