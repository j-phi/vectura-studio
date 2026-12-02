# Wave 2 - effects-a lane

## Built
- Shatter (shape): impact glass (radial + ring cracks from a draggable impact point) or Voronoi (seeded cells). Pieces, spread, falloff, rotation, scale variance, seed, impact (layer/page + X/Y). Every path is clipped exactly at cell boundaries, then each cell's pieces slide away from the impact, turn and scale by seeded draws.
- Split (shape, same engine): checkerboard, columns, rows. Cols/rows, offset, gap, direction dial, rotation, alternate, scatter, seed. Canvas guides show the cut lines.
- Warp (distort): arc, bulge, flag, wave presets with Bend (negative reverses) plus horizontal/vertical perspective distortion. Resampled before the map so curves stay smooth.
- Lens (distort): expand or contract inside a circle with twist (full at center, zero at rim); smooth at the rim, never folds. Canvas guides: center dot and radius ring.
- Piece budget (cutBudget in src/config/effects.js, 60000): Shatter/Split stop cutting, keep remaining paths whole, and show a message naming Pieces / Columns / Rows.

## Files touched
New: src/core/effects/{cell-cut,shatter,split,warp,lens}.js, src/ui/effects/editors/w2-a-editors.js, tests/unit/effects-w2a-kernels.test.js, tests/integration/effects-w2a.test.js.
Shared (small, additive, w2-effects-a blocks): index.html (script tags), src/config/effects.js, src/config/effects-ui.js. Updated tests: effects-registry (14 types), effect-menus (Add effect list).

## CHANGELOG
- Added Shatter, Split, Warp and Lens layer effects.

## README
- Effects: Shatter (impact glass / Voronoi), Split (checkerboard / columns / rows), Warp (arc, bulge, flag, wave), Lens (expand / contract with twist).

## Help guide
- Shatter: drag the impact dot on the canvas; Pieces sets how many cells; Falloff makes pieces near the impact move more. Split: pick a pattern, set Offset and Direction; Alternate sends neighbors opposite ways. Warp: pick a style and set Bend. Lens: drag the center or the ring. If a piece-limit message appears, lower Pieces (Shatter) or Columns/Rows (Split).
- No new shortcuts.

## Known gaps
- No bespoke thumbnails in effect-thumb.js (generic live thumbnail only).
- Warp guide is a faint warped outline of the layer box; no draggable handles on the box edges.
- Shatter ring cracks are circular arcs and rays are straight; sources are cut exactly but a closed path split across cells yields separate open pieces.
- Warp: the resample step comes from the finer of the horizontal and vertical bend (a wide, short box with Wave or Bulge splits at the registry's 0.25 mm floor); art outside the box continues the bend with the same slope and saturates (C1 at the edge), it is no longer clamped.
- Cut notice map is module-level, not serialized.

## PRH ideas
- Fuzz Shatter/Split with zero-size bboxes, 100k-point paths and the budget boundary; Lens with radius near 0; Voronoi with pieces 200 on a thin bbox.
