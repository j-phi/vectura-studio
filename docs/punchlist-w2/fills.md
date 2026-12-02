# Wave 2 lane: fills (Guided fill, pen-down hatching, index contours)

## Built
- Guided fill (`Vectura.GuidedFill`, `src/core/fills/guided-fill.js`): fill type "Guided" in the Paint Bucket. Lines follow a direction field = base Angle blended toward the tangent of the nearest guide curve (paths of a chosen Guide layer) within Reach, tightened where the painted density influence map of the host layer is high (Tighten). Evenly spaced streamlines (Jobard-Lefer seeds, RK2). Styles: Engraving, Curved crosshatch (independent +90 degree pass), Woodgrain (slow wobble of angle and spacing). Line and point budgets raise spacing and warn, naming Density; a missing guide warns, naming Guide layer (notes via `Vectura.FillsExt.notesFor(fillId)`, shown in the bucket hint on retarget).
- Pen-down serpentine hatching (`Vectura.PenDown`, `src/core/fills/pen-down.js`): Pen down option on Hatch and Guided fills. Greedy nearest-endpoint chaining of rows (or ring vertices) where the link stays inside the shape (midpoint + samples inside, no proper edge crossing); otherwise a pen lift. Options: Round turns (semicircular U-turns), Outline (boundary ring tagged `role: outline`), Inset (mm; rows stop short of the border so turns fit).
- Index-contour pen layer (`Vectura.IndexContour`, `src/core/fills/index-contour.js`): every Nth contour tagged `meta.role = 'index'` with `meta.penId` of the chosen pen slot (0 = same pen, N = Nth pen in the Pens list); optional sea-level coastline (topo: extra threshold, `role: 'coast'`). Topo now numbers every path `meta.level`. Controls on Topo (Index Every Nth, Index Pen, Coastline At Sea Level, Sea Level) and the tone Contour style (Index every Nth, Index pen). Off by default; output unchanged.
- Glue: `Vectura.FillsExt` (`src/core/fills/fills-ext.js`) routes fills from `generatePatternFillPaths`; `src/config/fills-guided.js` is the single param table (record key, panel key, default) that drives the fill record, panel defaults, retarget map.

## Files touched
New: `src/config/fills-guided.js`, `src/core/fills/guided-fill.js`, `src/core/fills/pen-down.js`, `src/core/fills/fills-ext.js`, `src/core/fills/index-contour.js`, `tests/unit/fills-guided.test.js`, `tests/unit/index-contour.test.js`, this file.
Shared (small, wrapped in `w2-fills` comments): `index.html` (5 script tags), `src/core/algorithms/pattern.js` (dispatch hook in `generatePatternFillPaths`), `src/core/paint-bucket-ops.js` (record fields, guide/density resolution, host layer passed to generation), `src/render/renderer.js` (retarget map + note hint), `src/ui/fill-control-surface.js` (controls, `optionsFn`, Guided variant only for the bucket), `src/ui/ui-fill-panel.js` (FILL_CAPS), `src/ui/panels/paint-bucket-panel.js` (defaults + record-to-params), `src/core/algorithms/topo.js`, `src/core/tone/styles/contour.js`, `src/ui/panels/image-trace-panel.js`, `src/config/defaults.js` (topo), `src/ui/controls-registry.js` (topo).

## CHANGELOG lines
- Added Guided fill to the Paint Bucket: hatch lines that bend toward a guide layer's curves and tighten where you painted density. Styles: Engraving, Curved crosshatch, Woodgrain.
- Added Pen down to Hatch and Guided fills: joins rows into one continuous stroke, with optional rounded turns, outline and inset.
- Added index contours to Topo and the Contour tone style: every Nth contour on a second pen, plus an optional sea-level coastline on Topo.

## README lines
- Guided fill, pen-down hatching and index contours (second pen for every Nth contour).

## Help guide text
"Guided fill: pick Guided in the Paint Bucket, choose a Guide layer, and click a closed shape. Lines follow the base Angle and bend toward the guide curves within Reach. Paint Density with the Influence brush to tighten lines. Pen down joins rows into one stroke. Index contours: set Index Every Nth and an Index Pen on Topo or the Contour tone style."

## Shortcuts
None.

## Known gaps
- Guide layer list is built when the panel renders; it does not refresh live when layers are added.
- Guide curves are the guide layer's base paths in document space (not its fills or effects); the layer being filled is never its own guide.
- Pen-down links between oblique guided lines are straight and can look angular; Round turns only applies to antiparallel rows.
- Guided fill is Paint Bucket only (not the Type Fill tab, Pattern Designer, Rainfall or SVG import fill panels).
- Pen picker for index contours is a slot number (0 = same pen), not a dropdown, because algorithm controls take static options.
- Review round: guided fills are rebuilt on every display pass, and `tests/unit/fills-guided.test.js` checks that moving or restyling the guide layer regenerates the host fill; no extra invalidation hook was needed.
- Guide search is bounded (guide segments culled to the shape box plus Reach, at most 64 samples per lookup cell), so a very dense guide layer is sampled, not read in full. The direction-field raster has a one-entry cache; it is rebuilt when the shape box, angle, style, guides or Reach change.
- Pen-down link tests use an edge grid and stop after `PEN_DOWN_MAX_CHECKS` edge examinations (config); the remaining rows stay separate strokes and the fill note names Pen down. Link length follows the spacing the generator actually used (guided fill raises it at its point budget).
- Pen-down Outline still draws every region of a multi-region fill, including a degenerate one that the hatch skips.
- The "too detailed" warning for Guided fill shows in the bucket hint on retarget, not as a persistent banner.

## PRH hardening ideas
- Persistent warning chip on the fill record; live-refresh the Guide layer list on layer changes.
- Move guided tracing to the preview scheduler for very large regions.
