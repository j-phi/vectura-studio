# Wave 3 - effects lane B

## Built
- Follow path (distort). One guide path, two modes.
  - Repeat: copies of the whole layer drawing sit along the guide. Count, Start and End (percent of the guide), Face along path (turns each copy to the guide tangent), Turn (extra angle), Scale start and Scale end (size eases from first to last copy), Offset (sideways from the guide), Other side.
  - Bend: the drawing wraps onto the guide. Its x axis runs along the guide and its y axis stands off along the normal. Length is Fit guide (the design width spans the chosen stretch) or Keep length. Offset and Other side apply. Bend leaves as smooth bezier anchors through the registry post pass.
  - Guide: Line, Arc, Wave, Circle, Spiral (built-in, placed on the page, sized as a percent of page width, with X and Y shift), or Layer (the longest path of another layer, picked from a list in the editor). Closed guides (circle, closed layer paths) space copies without doubling the seam; open guides extend past either end along the end tangent.
  - A layer guide is read in this layer's local space. When the guide layer regenerates, layers that follow it regenerate too (one level, no loops). The guide's drawn geometry is part of the effect cache key.
  - Count is point-budgeted (800,000 points; 120,000 in drag preview). Over budget it lowers Count and the status line says "Lower Count, or thin the art first".
  - With no guide chosen, or an empty guide layer, the art passes through unchanged and a status line says what to do.
- Duplicator (shape). N extra copies; each copy is the previous copy moved by one step, so steps add up (a row, a ring or a spiral). Controls: Copies, Move X, Move Y, Turn, Scale (percent per copy, compounding), Pivot (layer centre or page centre), Pen step (each copy advances this many pens through the document pen list; 0 keeps the pen), Random move, Random turn, Random size (seeded from the effect Seed, each copy drawn independently), Keep original.
  - Copies are point-budgeted in the same way; the status line names Copies.
- Editors use the Mirror visual language (category colour, picture toggles, paired sliders, info triggers, status line).

## Files touched
New: `src/config/effects-w3b.js` (extends `EFFECTS_CONFIG` / `EFFECTS_UI` at runtime: types, defaults, ranges, labels, info text, menu entries, budgets), `src/core/effects/follow-path.js`, `src/core/effects/duplicator.js`, `src/ui/effects/editors/w3-b-editors.js`, `tests/unit/effects-w3b-kernels.test.js`, `tests/integration/effects-w3b.test.js`, `docs/punchlist-w3/shots/effects-b-*.png`.
Shared (small, additive, `w3-effects-b` blocks): `index.html` (4 script tags), `src/core/engine.js` (effect context gains `penId`, `guideLayerPaths`, `guideSig` via `_followPathContext`; `generate()` calls `_regenFollowers`), `src/core/effects/registry.js` (cache signature gains `guideSig` and `penId`), `src/ui/skin/components.css` (one block at the end). Updated test: `tests/unit/effects-registry.test.js` (19 types). The effects-a lane also bumps that count; the integrator reconciles the number.

## CHANGELOG
- Added Follow path (repeat the drawing along a guide path, or bend it onto the path) and Duplicator (N copies with cumulative move, turn, scale, pen steps and seeded variation) layer effects.

## README
- Effects: Follow path (repeat or bend art along a built-in shape or another layer's path), Duplicator (copies with cumulative steps, pen steps and seeded variation).

## Help guide
- Follow path: Repeat puts copies along the guide; Bend wraps the drawing onto it. Pick Layer as the guide to follow a path you drew, then choose the layer in the list. Use Start and End to use part of the guide.
- Duplicator: each copy is the one before it, moved, turned and scaled by one more step. Turn plus Move makes spirals. Pen step cycles the pens. Random sliders and Seed add hand-made variation.
- No new shortcuts.

## Known gaps
- Duplicator has no per-copy width step. Pens have a fixed width and there is no per-path width in the geometry model, so width steps are not expressible; Scale per copy and Pen step cover the visible need. Parallel-pass width belongs with effects-a's ribbon work.
- The built-in guide is set with sliders (size, X, Y); there is no on-canvas handle to drag it.
- A layer guide uses the other layer's longest path only (no chooser for a different path inside the layer). Selecting a single stroke as a guide waits for the workflow lane's stroke selection.
- Follower regeneration is one level deep: if A follows B and B follows C, editing C updates B but A refreshes only on its next regeneration.
- Bend uses the whole layer's x extent. Layers with a very wide extent and a short guide squash the drawing (use Keep length, or Start and End).
- Repeat copies do not vary per copy beyond scale (no per-copy random; use Duplicator for that).
- Rewind/ordering: copies are appended path by path, so draw order runs copy by copy.

## PRH ideas
- Fuzz Follow path with zero-length and self-overlapping layer guides, and Bend over a guide with a 180 degree cusp.
- Fuzz Duplicator with scale 20 and 100 copies (tiny copies far below the pen width), and with rotate plus scale producing a collapsing spiral.
