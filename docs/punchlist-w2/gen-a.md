# Wave 2 - gen-a lane

## Built
- **Truchet Tiles** (`type: truchet`, `src/core/algorithms/truchet.js`): standalone generator. Tile sets: Smith quarter arcs, nested arcs (Lines per Arc 1 to 5, triple tracks by default), diagonal, woven ribbons, hexagon lattice (arcs plus optional weave tiles), triangle lattice. Tube mode draws every joined track as a ribbon (both sides offset, round caps, closed outlines); woven tiles cut over-under gaps at each crossing (Crossing Gap). Placement field per tile: random, stripes, radial, wave, or the Noise Rack (Variant Bias, Random Mix). Multi-scale quadtree splitting on the square sets (Split Depth 0 to 4, Split Chance). Arcs are sampled finely and fitted to beziers by the layer's Curves option. The existing pattern-fill Truchet geometry was not shared: it is a pattern definition, not a tile-set API, so reuse would have needed heavy edits.
- **Aperiodic Tiles** (`type: aperiodic`, `src/core/algorithms/aperiodic.js`): Penrose P3 rhombs and Penrose P2 kites and darts by deflation of Robinson triangles (culled to the page every generation), Ammann-Beenker by the de Bruijn multigrid. Controls: Tiling, Generations (Penrose only; patch radius is Tile Scale x phi^Generations), Tile Scale (edge mm), Rotation, and three independent decorations: Outline (every shared edge plotted once, chained into long straight strokes), Connected Arc Tracks (arc around two vertices per tile joining edge midpoints, perpendicular to each edge so tracks continue smoothly across tiles), Inset Outlines (Inset Depth). Output is clipped to the page.
- **Track join** (`src/core/algorithms/track-join.js`, `Vectura.TrackJoin.join`): shared helper that chains strands meeting at ports into long paths, pairing by straightness (`angleTol` option; 35 degrees default, 180 for outlines).
- Budgets (geometry still emitted, `paths.notice.control` names the slider): Truchet caps at 5000 tiles (`tileSize`, or `splitChance` when splitting stops); Aperiodic caps at 6000 tiles (`tileScale`) and tells you when the patch stops short of the page (`generations`). Panel hints show while the estimate is over budget.
- Presets: `user-presets/truchet/` (default, Triple Tracks, Radial Ribbons, Hex Tubes, Quadtree Smith) and `user-presets/aperiodic/` (default, Penrose Tracks, Kites and Darts, Octagon Inset).

## Files touched
New: `src/core/algorithms/truchet.js`, `aperiodic.js`, `track-join.js`, `user-presets/truchet/*`, `user-presets/aperiodic/*`, `tests/unit/truchet-aperiodic-geometry.test.js`, `tests/integration/truchet-aperiodic-menu.test.js`.
Shared (additive, `w2-gen-a` blocks): `index.html` (3 script tags before `algorithms/index.js`), `src/config/defaults.js` (two ALGO_DEFAULTS blocks before `pattern`), `src/ui/controls-registry.js` (CONTROL_DEFS before spirograph, plus both types in PRESET_CONTROL_SYSTEMS), `src/config/descriptions.js`, `src/config/start-page-picks.js`, `src/config/preset-name-heuristics.js`, `src/ui/icons.js`, `src/config/user-presets.js` (REGENERATE with `npm run user-presets:bundle` after merging), `tests/integration/morph-all-algorithms.test.js` and `preset-corpus-fields-and-terrain.test.js` (rosters). `src/core/algorithms/index.js` needed no edit: it spreads the registry.

## CHANGELOG lines
- Added Truchet Tiles generator: square, hex and triangle lattices, quarter, nested, diagonal and woven tile sets, tube mode with over-under gaps, placement fields (random, stripes, radial, wave, Noise Rack), quadtree splitting and joined continuous tracks.
- Added Aperiodic Tiles generator: Penrose rhombs, Penrose kites and darts and Ammann-Beenker with outline (each edge once), connected arc tracks and inset outlines.

## README lines
- Truchet Tiles: tile lattices with joined arc tracks, tube mode and placement fields.
- Aperiodic Tiles: Penrose P3, Penrose P2 and Ammann-Beenker tilings with per-tile decoration.

## Help-guide text
- Truchet Tiles: "Pick a tile set and a Tile Size. A placement field decides which of the two orientations each tile takes; Random Mix sprinkles randomness over a field. Arcs that meet are joined into long tracks so the pen lifts rarely. Draw Tracks as Tubes outlines each track as a ribbon; Woven Ribbons cut gaps where one ribbon passes under another. Split Depth and Split Chance replace some tiles with four smaller ones."
- Aperiodic Tiles: "Choose a tiling and a Tile Scale. Generations sets how far the Penrose patch grows (raise it if the tiling stops short of the page). Outline plots every shared edge once; Connected Arc Tracks draws smooth arcs through the edge midpoints; Inset Outlines draws a smaller copy of each tile."
- No shortcuts added.

## Known gaps
- Truchet tubes use one width for the whole layer, sized from the smallest tile laid (so Split Depth with Tube Mode narrows all tubes). Hex weave tiles are skipped (with a hint on Weave Mix) while Lines per Arc is above 1.
- Truchet quadtree: arcs of a small tile next to a larger one do not meet at the same port, so tracks end at the size change.
- Truchet woven tubes reach about half a tube width past the page margin (outline of the edge tiles is not clipped).
- Aperiodic Ammann-Beenker uses the multigrid with fixed phase offsets (no Generations, no per-phase control); the Penrose patch is always centered on a vertex (5-fold star).
- Penrose P2 arc decoration uses arcs around the two wing vertices of each kite and dart, not the standard matching-rule curves.
- A few half-tiles remain at the boundary of the Penrose patch when Generations is too low to fill the page.
- Truchet/Aperiodic are not in the Noise Rack wavetable templates (they use the shared Noise Rack; only Truchet uses it, for Noise placement).
- `src/config/user-presets.js` is generated; expect a merge conflict with the other lanes, regenerate.
- Scene `ALGO` palette colors per theme not added (falls back to `_default`).

## PRH ideas
- Aperiodic: cut-and-project from 5D for P3 with a Phase control, giving non-star Penrose patches.
- Truchet: per-tile variant painting from an image or ToneMap.
- Both: web-worker generation for the largest tile counts.
