# Wave 3 - workflow lane

## Built
- **Stroke-level selection and Separate** (`src/core/stroke-select.js`, `src/ui/shell/stroke-select.js`, strings and limits in `src/config/stroke-select.js`). Edit > Select Strokes turns the sheet into a stroke picker. Click picks one stroke. Shift-click adds or removes one stroke. Drag a box to take every stroke the box touches (Shift keeps the old selection). Esc clears the picks, then leaves the mode. A strip over the canvas shows the count, "Separate to new layer" and "Done".
- **Separate to new layer** lifts the picked strokes into a new plain shape layer, named "<source> strokes", placed directly above its source. The new layer copies the pen, color, stroke width, cap, join, dash and the transform (position, scale, rotation), so nothing moves on the sheet. The strokes leave the source layer. If strokes come from several layers, each layer gets its own new layer. The new layers are selected and their strokes stay picked. One undo step restores everything (redo works too).
- **Generated layers: the action is offered only where it is safe.** A generated (algorithm) layer rebuilds its strokes from its parameters on every regenerate, so a lifted stroke would return. Only shape layers (draw, pen, import, expanded) hold their strokes as source data. The picker therefore ignores generated layers. A click on one shows a message that says why. A hidden-stroke filter on generated layers was rejected: the optimized, divided and effect-processed paths have no stable stroke identity to match.
- A layer cannot be emptied: if every stroke of a layer is picked, that layer is skipped with a message (move the whole layer instead).
- Existing selection behavior is unchanged. The mode takes pointer events only while it is on. `renderer.js` is not edited: the module takes events in the capture phase of the viewport (like the Freehand tool) and draws the highlight and marquee on its own overlay canvas, which repaints after each renderer draw (a runtime wrap of `renderer.draw`).

## Files touched
New: `src/config/stroke-select.js`, `src/core/stroke-select.js`, `src/ui/shell/stroke-select.js`, tests `tests/unit/stroke-select.test.js`, `tests/integration/stroke-select.test.js`, `tests/e2e/stroke-select.spec.js`, screenshots `docs/punchlist-w3/shots/workflow-*.png`.
Shared (small, additive, marked `w3-workflow`): `index.html` (3 script tags, Edit menu item `btn-stroke-select`), `src/ui/skin/components.css` (one block at the end). Not touched: `src/render/renderer.js`, `src/app/app.js`, `src/core/engine.js`.

## CHANGELOG lines
- Added Edit > Select Strokes: pick single strokes inside a shape layer (click, Shift-click, drag a box).
- Added "Separate to new layer": picked strokes move to a new layer with the same pen, in one undo step.

## README lines
- Stroke selection: Edit > Select Strokes picks single strokes in shape layers; Separate to new layer lifts them into their own layer (same pen, same place, undoable). Generated layers are not offered.

## Help guide text
- Pick strokes: Edit > Select Strokes. Click a stroke, Shift-click to add or remove one, or drag a box around several. Press Separate to new layer to move them into a layer of their own; the pen and position stay the same. Undo puts them back. Esc clears the picks. Generated layers (for example Wavetable) cannot be split this way, because they redraw from their settings.
- No new keyboard shortcuts.

## Known gaps
- Shape layers only. Strokes of generated layers cannot be separated (see Built). A "Convert to shape layer" action would open this up; none exists yet.
- Picks are source strokes. If the layer has Effects, the highlight shows the source stroke, not the effect output. The new layer is plain: effects stay on the source layer.
- Whole-layer move (every stroke) is refused on purpose; use layer duplicate or reorder instead.
- Picking uses a 6 px reach; strokes under a locked layer are skipped. Overlapping strokes pick the topmost nearest one.
- The mode has no toolbar button or key; it lives in the Edit menu. No touch gesture polish (a one-finger drag is a marquee; a second finger cancels).
- The Edit menu item does not show a checked state while the mode is on (the strip shows it).

## PRH ideas
- Persistent per-stroke ids on shape-layer paths, so a hidden-stroke filter could support generated layers.
- Toolbar button and a shortcut for the mode; lasso pick.
- "Convert to shape layer" for generated layers, then Separate.
