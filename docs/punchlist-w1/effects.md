# Wave 1 - effects lane

## Built
- Vortex (distort): strength (deg at center), radius, falloff (linear to smootherstep), CW/CCW, center (layer/page + X/Y offset). Canvas guides: radius ring handle and center handle. Untouched stretch beyond the radius is flagged so the bezier pass keeps it straight.
- Polar wrap (distort): x to angle, y to radius (inner/outer radius, start angle 0 = up, sweep, flip, center). Resampled along x only. Guides: arcs plus inner/outer/center handles.
- Dash chop (shape): noise-field run and gap lengths (min/max, field scale), pen band field (band size, band angle) over weighted document pens, rounded ends (meta.strokeCap), min dash 0.3 mm, budget 60000 dashes with a message naming Min run / Min gap / Field scale (Vectura.Effects.notice(effectId), shown in the editor).
- Mirror radial: new N-fold mode (2-36 folds, optional reflect per wedge). Old modes and files unchanged; `reflect` is absent on old effects.

## Files touched
New: src/core/effects/{vortex,polar-wrap,dash-chop}.js, src/ui/effects/editors/w1-editors.js, tests/unit/effects-w1-kernels.test.js, tests/integration/effects-w1.test.js.
Shared (small, additive): index.html (4 script tags), src/config/effects.js, src/config/effects-ui.js, src/core/modifiers.js, src/ui/panels/mirror-panel.js, src/render/effect-overlays.js, src/render/renderer.js, src/ui/effects/effect-thumb.js, src/ui/skin/components.css (w1-effects block). Updated tests: effects-registry (10 types), mirror-panel (4 mode tiles), effect-menus (menu list), mirror-panel-dom snapshot.

## CHANGELOG
- Added Vortex, Polar wrap and Dash chop layer effects.
- Mirror Radial gains an N-fold mode (2-36 folds, optional reflection per wedge).

## README
- Effects: Vortex, Polar wrap, Dash chop (weighted multi-pen dashes), Mirror N-fold.

## Help guide
- Vortex: drag the ring to set the radius, the dot to move the center. Polar wrap: art width becomes the angle, height becomes the radius. Dash chop: set run/gap ranges; the pen weights decide which pens the noise field hands dashes to; if the path budget message appears, raise Min run or Min gap. Mirror Radial > N-fold: repeats the whole art; turn on Reflect each wedge for mirrored twins.
- No new shortcuts.

## Known gaps
- Dash chop pen list is stored by pen id; adding a pen after the effect exists shows it at weight 0 until raised, and the cache key does not include document pen changes.
- Notice for the budget is a module-level map, not serialized (recomputed on each run).
- Envelope strength below 100% drops Vortex's straight-stretch corner flags (pointwise envelope rebuilds points from the source).
- Polar wrap wraps the layer/group bbox only; no custom source rectangle.

## PRH ideas
- Fuzz Vortex/Polar wrap with huge radii and zero-size bboxes; dash chop with 100k-point paths and the budget boundary.
