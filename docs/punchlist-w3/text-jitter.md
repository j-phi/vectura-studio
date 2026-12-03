# Wave 3 - text-jitter lane

## Built
- Default character jitter = 0, proved through the real app path. An audit of all four origins showed the default was already 0 at v1.5.69: `ALGO_DEFAULTS.text.jitter: 0` (since v1.2.7), no `user-presets/text/default.vectura` (the synthesized `text-default` preset is empty), the fallback is `finite(p.jitter, 0)`, the Type tool point/area creators pin `jitter: 0`, and the Text panel scrub resets to `ALGO_DEFAULTS`. No source change was needed. A new guard test drives `engine.addLayer`, the mounted Text panel and both Type-tool creators. It checks that glyph geometry is seed-independent (un-jittered). Mutation proof: with the default set to 0.6, 3 of its 5 tests fail.
- Jitter-like per-character params: `jitter` (Character Jitter, a per-point hand wobble) is the only random one. `charRotation` and `baselineShift` are uniform and are asserted at 0 as well. `fillDotJitter` and `fillVoronoiJitter` move the fill pattern, not the characters (out of scope).
- Migration: none. The default never changed, so old files render as before. Saved files and presets that set jitter keep their value (round-trip and `text-sketch-note` 0.6 are tested).
- Fills now work on every letter when jitter is on. This covers hatch, crosshatch, wave, dots, stipple, contour, radial and scribble on Inter, at jitter 0.6/1.5/3 with several seeds, and jitter combined with charRotation. Counters (o, e, a, B, 8) stay open. No fill is outside a letter.

## Root cause
Jitter makes each glyph fill region a jagged ring. The pattern engine insets each region by a safety pad (`insetPolygon`). Then `removePolygonSelfIntersections` shortcuts every self-crossing by cutting out the vertex run `i+1..j`. That run is the ear only when the ear does not straddle vertex 0. When it does, the cut run is the glyph body: the body was discarded and the tiny ear kept. The result: whole letters lost their fill (an outer shell became a sliver), or a counter vanished and the bowl flooded. Without jitter, ears almost never straddle vertex 0, so the bug stayed hidden. Fix (`src/core/algorithms/pattern.js`, marked `w3-text-jitter`): at each crossing, keep the larger of the two loops. For an ordinary ear that is the same loop as before.

## Files touched
New: `tests/helpers/text-fill-coverage.js`, `tests/integration/text-jitter-default.test.js`, `tests/integration/text-fill-jitter-coverage.test.js`, `docs/punchlist-w3/shots/text-jitter-{0,1p2,2p5}.png`, this note.
Shared (small, marked `w3-text-jitter`): `src/core/algorithms/pattern.js` (`removePolygonSelfIntersections`, one block).
Text files (`text.js`, `stroke-font.js`, `ui-text-panel.js`, `defaults.js`) are not changed, so there is no collision with the lettering lane.

## CHANGELOG
- Fixed: Text fills with Character Jitter on no longer drop whole letters or flood counters. The fill engine now keeps the larger loop when it cleans a self-crossing inset outline.
- Tests: guard that a new Text layer has no character jitter at any default origin.

## README
- None (bug fix).

## Help guide
None.

## Known gaps
- The pattern.js fix is in the shared fill engine. It changes output only where the old cleanup discarded the larger loop. The integrator must run `test:visual` and the fill suites (they were not run here, by queue policy).
- With default parameters, Spiral (and Radial, which is sparse by design) leaves glyphs far from the fill centre nearly empty even at jitter 0. This is not a jitter issue. Radial is asserted only as "no glyph empty".
- Built-in stroke faces have no pattern fill (web faces only). Their banded bold is checked for ink on every glyph under jitter, but not for per-point coverage.
- Character Jitter is a per-point wobble, so outlines get jagged at high values. Per-glyph offset/rotate/scale jitter does not exist; adding it would be a feature, not a default change.

## PRH ideas
- Replace the shortcut cleanup in `removePolygonSelfIntersections` with a boolean union (polygon-clipping) for the inset regions. Fuzz it with random jagged rings.
