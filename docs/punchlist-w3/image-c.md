# Wave 3 lane image-c: Tone Tiles, Contour Portrait, Tick Hatch

## Built
Three new `Vectura.ToneStyles` for Image Trace. All are DOM-free, seeded, bounded, and keep lines at least 1.45 x the pen width apart.
- `tonetile` (Tone Tiles): the picture is cut into convex tiles, each hatched with a line gap taken from its mean tone.
  Light tiles (below Blank Below Tone) stay empty; very dark tiles get a second, crossed pass. Tile Shape menu:
  Stones (jittered seeds, two Lloyd passes, Voronoi cells), Triangles, Recursive rectangles (split along the long side while
  tone variance stays high), Tone regions (quadtree leaves become Voronoi seeds, so tiles hug tone edges) and
  Quadtree outline only (squares drawn as outlines, deeper where tone changes, no hatch). Tile Outlines draws each shared
  edge once. Tiles are inset so hatch keeps the pen clamp from neighbours and outlines. Angles vary per tile or stay fixed.
- `contourportrait` (Contour Portrait): subject/background by Background Cutoff, exact distance transform (Felzenszwalb),
  iso-lines of that distance as offset lines of the silhouette (Offset Spacing), traced with `Vectura.ContourTrace`. Lines break
  where tone is darker than "Lines Break Above Tone", which leaves open shadow pockets. The picture edge counts as an outline
  unless turned off.
- `tickhatch` (Tick Hatch): comma-shaped ticks on staggered rows. Angle follows the fold (at right angles to the tone gradient)
  blended with a base angle by slope strength; length follows tone and slope; density follows tone. A tick that would come
  closer than the pen clamp to an earlier tick is dropped.
- Budgets: Tile cap and line cap (note names Tile Size), offset-line and point budgets (Offset Spacing, Detail), tick cap
  (Row Spacing). No silent empty result: a picture with no subject shows a note naming Background Cutoff.
- Presets: tone-tiles-stones, tone-tiles-regions, contour-portrait, tick-hatch-commas (`user-presets/imageTrace/`).

## Files touched
New: `src/core/tone/styles/tone-tile.js`, `src/core/tone/styles/portrait-ticks.js`,
`tests/unit/tone/tone-styles-w3-image-c.test.js` (33 tests), 4 presets, `docs/punchlist-w3/shots/image-c-*.png`, this note.
Shared (small, additive, `w3-image-c` blocks): `index.html` (2 script tags after the w2-image-b block),
`src/ui/panels/image-trace-panel.js` (META block with labels/ranges/select controls; the existing select/checkbox support is reused),
`src/config/user-presets.js` (generated).

## CHANGELOG lines
- Added Tone Tiles to Image Trace: stones, triangles, recursive rectangles or tone regions, each tile hatched by its own tone, with optional outlines and a quadtree outline mode.
- Added Contour Portrait (distance-transform offset lines that break in shadow) and Tick Hatch (comma-shaped ticks along folds on staggered rows) to Image Trace.

## README lines
- Image Trace tone styles: Tone Tiles, Contour Portrait and Tick Hatch join the list.

## Help guide text
Tone Tiles cuts the picture into tiles and hatches each with a gap that follows its tone; light tiles stay empty. Pick Tile Shape
(Stones, Triangles, Recursive rectangles, Tone regions, or Quadtree outline only). Raise Tile Size if a message appears.
Contour Portrait draws offset lines inside the outline of the subject; lower Background Cutoff if nothing shows, and lower
"Lines Break Above Tone" to open the shadows. Tick Hatch draws short curled ticks that follow the folds of the picture;
raise Row Spacing if a message appears. No new shortcuts.

## Known gaps
- Tone regions are quadtree-seeded Voronoi cells, not true merged regions (no flood-fill of equal-tone areas), so a region edge follows tone edges only to tile resolution.
- Hatch angle per tile is random, not driven by the local tone gradient.
- Contour Portrait measures distance inside the subject only; no outward offset lines. "Break in shadow" removes ink in shadows (the shadow reads as open paper); a mode that densifies shadows instead is not built.
- Tick Hatch slope uses a coarse grid (Slope Smoothing); ticks are a fixed 6-point curl, not a tapered comma.
- Visual check used a synthetic shaded-head image, not a real photograph. Presets are not tuned on real photographs. Controls are not hidden per tile mode.
- No Web Worker; all three run on the main thread (measured 8-130 ms on the test portrait).

## PRH ideas
- Fuzz tonetile with huge sheets and 0.02 mm pens against the tile and line caps; property test that hatch in neighbouring tiles never comes closer than the clamp.
- Flood-fill tone regions with convex-hull hatching, and a per-tile angle from the tile's mean gradient.
