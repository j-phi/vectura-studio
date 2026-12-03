# Wave 3 - effects-a lane

## Built
- Line style (shape): one Style selector on the layer-effects registry. Squiggle, Sawtooth, Loop (cursive loop, one per period), Slashes (separate slanted strokes), Dashed (dashes shorten from the middle of each line toward both ends: Dash, Gap, Fade to), Offset (parallel copies, one or both sides, keep original), Roughen (delegates to the Roughen effect, so one Noise Rack field). Each path fits a whole number of periods, so waves start and end on the line and closed paths stay closed. Size, Period, Slant, Dash, Gap, Fade to, Copies, Distance, Side, Keep original, Seed. Controls show only for the chosen style.
- Ribbon (shape): centreline to variable-width ribbon. Profile: Pointed, Brush (thin start, swell, long taper, with Reverse direction), Swollen (blunt ends), Custom (five stops). A pen has one width, so the ribbon is drawn as Outline (closed shape), Lines (N parallel passes that bunch up where it narrows), Zigzag (one stroke zigzagging between the edges every Spacing mm) or Hatch (cross strokes every Spacing mm). Zigzag and Hatch can add the outline.
- Both effects share the walker `Vectura.Effects.LineWalk` (smoothed tangent and normal at an arclength). Both have a 600000-point budget (`EFFECTS_CONFIG.lineStyle`, `.ribbon`); past it the effect passes the remaining paths through and the editor shows a message that names the control (Raise Period, Lower Passes, Raise Spacing).
- The existing Taper effect (bbox-based narrowing) is unchanged. Ribbon is the per-path taper.

## Files touched
New: `src/core/effects/{line-walk,line-style,ribbon}.js`, `src/ui/effects/editors/w3-a-editors.js`, `tests/unit/effects-w3a-kernels.test.js`, `tests/integration/effects-w3a.test.js`, `docs/punchlist-w3/shots/effects-a-*.png`.
Shared (small, additive, `w3-effects-a` blocks): `index.html` (script tags), `src/config/effects.js` (types, defaults, budgets, ranges, descriptions, labels), `src/config/effects-ui.js` (labels, item names, hints, Shape menu items). Updated test: `tests/unit/effects-registry.test.js` (19 types).

## CHANGELOG
- Added Line style (squiggle, sawtooth, loop, slashes, fading dashes, offset copies, roughen) and Ribbon (pointed, brush, swollen or custom width profile drawn as outline, parallel lines, zigzag or hatch) layer effects.

## README
- Effects: Line style (one Style selector: squiggle, sawtooth, loop, slashes, dashed with fade, offset, roughen), Ribbon (variable-width ribbon from a centreline, drawn with pen lines).

## Help guide
- Line style: pick a Style. Size and Period set the wave; Dashed fades the dashes toward both ends (Fade to 0 makes them vanish); Offset draws parallel copies. Ribbon: pick a Profile and Width, then a Fill. A pen has one width, so Lines, Zigzag and Hatch build the width from pen strokes. If a point-limit message appears, raise Period (Line style) or lower Passes / raise Spacing (Ribbon).
- No new shortcuts.

## Known gaps
- Ribbon treats a closed path as open at its first point (pointed seam). Inside corners of a wide ribbon or Offset copy can self-overlap (no mitre trimming beyond the smoothed normal).
- Loop and wave offsets use arclength along the source, so on a very tight curve (radius under the Size) neighbouring waves overlap.
- Slashes and Dashed output separate round-capped paths, so the path count rises with density.
- No bespoke thumbnails in effect-thumb.js (generic live thumbnail only); no canvas guides or handles.
- Custom ribbon profile uses five sliders, not a draggable curve.
- Pattern fill is outline, lines, zigzag or hatch; no image or tone-driven fill.

## PRH ideas
- Fuzz both effects with 100k-point paths, zero-length segments and sub-pen-width periods; trim self-overlap on inside corners; draggable profile curve.
