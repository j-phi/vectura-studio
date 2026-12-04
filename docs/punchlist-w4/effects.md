# Wave 4 - effects lane

## Built
- Kaleidoscope (shape effect, `src/core/effects/kaleidoscope.js`). One wedge of the art is sampled and copied around a centre.
  - Modes: Mirror (every second wedge is a mirror image, so seams match; an odd count rounds up to even), Rotate (the wedge is copied round), Pinwheel (Twist curls the wedge edges into spiral blades, copied by rotation).
  - Segments 2 to 24, Start angle, Center (layer or page) with Center X and Y.
  - Squeeze it all in: the whole drawing is bent into the wedge (every angle is divided by the wedge count). Paths are split where they cross the cut at the wedge start, so no line is drawn across the wedge.
  - Weld seams (on by default): collinear points are dropped, duplicate segments are removed so each line plots once, and paths that meet end to end across a seam are joined into one stroke.
  - Canvas: the wedge outline (solid) and the other seams (faint) are drawn. A dot moves the centre; a handle on the wedge edge turns the start angle. This uses the existing effect guide system, so `renderer.js` needed no change for it.
  - Budget: 800000 points (120000 in drag preview). Over budget the effect lowers the wedge count and the status line says "Lower Segments, or thin the art first".
- Sculpt brushes (distort effect, `src/core/effects/sculpt.js`). Push, Pull, Pinch and Swirl brushes stored as replayable strokes in `params.strokes` (non-destructive; Undo stroke is the list minus its last entry, like Marbling gestures).
  - Push smears along the drag. Pull draws art toward the brush. Pinch squeezes lines together across the drag. Swirl turns art around the brush with the Marbling swirl falloff (1 - smoothstep). Shift flips the swirl direction.
  - Stroke points are stored relative to the effect anchor, so strokes follow the art. Radius, Strength and the brush are set in the editor and read at the start of each stroke.
  - Gesture mode (`src/ui/effects/sculpt-mode.js`, `Vectura.SculptMode`): a button in the editor turns it on. A drag on the canvas (Select tool, effect selected) paints one stroke, previews live and commits as one undo step. A brush ring follows the pointer. Esc leaves the mode and drops a stroke in progress.
  - Limits (`EFFECTS_CONFIG.sculpt`): 200 strokes, 400 points per stroke, 120 dabs per stroke, a 120M point-dab work budget. Over a limit, the later strokes are skipped and the status line says to use Undo stroke.
- Both effects are in the Add effect menu (Kaleidoscope under Shape, Sculpt under Distort), have bespoke editors and share the registry cache, envelope (Sculpt) and serialization paths.

## Files touched
New: `src/core/effects/{kaleidoscope,sculpt}.js`, `src/config/effects-w4.js`, `src/ui/effects/sculpt-mode.js`, `src/ui/effects/editors/w4-effects-editors.js`, `tests/unit/effects-w4-kernels.test.js`, `tests/integration/effects-w4.test.js`, `docs/punchlist-w4/shots/effects-*.png`.
Shared (small, additive, `w4-effects` blocks): `index.html` (script tags), `src/render/renderer.js` (two short hooks, one in `_effectOverlayDown`, one in `_effectOverlayHover`), `src/ui/skin/components.css` (one block at the end). Updated test: `tests/unit/effects-registry.test.js` (23 types).

## CHANGELOG
- Added Kaleidoscope (mirror, rotate or pinwheel wedge symmetry with welded seams, squeeze-it-all-in mode, draggable wedge outline) and Sculpt (push, pull, pinch and swirl brushes stored as replayable strokes, with a canvas gesture mode) layer effects.

## README
- Effects: Kaleidoscope (wedge symmetry in mirror, rotate or pinwheel modes; seams welded so lines plot once; squeeze mode; draggable wedge on the canvas), Sculpt (push, pull, pinch and swirl brushes as replayable strokes; gesture mode on the canvas).

## Help guide
- Kaleidoscope: pick Mirror, Rotate or Pinwheel and a Segments count. Drag the wedge edge on the canvas to turn it and the dot to move the centre. Squeeze it all in bends the whole drawing into each wedge. Weld seams joins lines across seams so each line plots once. If a point-limit message appears, lower Segments.
- Sculpt: choose a brush, then press Gesture mode and drag on the canvas. Each drag is one stroke. Undo stroke removes the last one; Clear strokes removes all. Hold Shift to swirl the other way. Esc leaves Gesture mode.
- No new global shortcuts (Esc leaves Gesture mode).

## Known gaps
- Weld removes only segments that match end to end after collinear points are dropped. Two overlapping lines with different end points on a seam stay double.
- Weld joins only where exactly two path ends meet; a seam junction of three or more lines stays separate.
- Pinwheel with Twist uses a bisection clip on a densified path (1 mm step); output has more vertices than the source.
- Mirror with an odd Segments count uses the next even count. There is no odd-count mirror.
- Sculpt strokes store brush, radius and strength per stroke but the swirl direction only by Shift at drag time; no per-stroke editing in the list.
- Gesture mode works with the Select tool only, and only when the Sculpt effect is the selected effect of the active layer. Groups with active effects hide the guide, so Gesture mode stops there too.
- Sculpt work is O(points x dabs); very dense art with many strokes hits the work budget and later strokes are skipped.
- No bespoke thumbnails in `effect-thumb.js` (generic live thumbnail).
- Sculpt does not run in a worker (effects run on the main thread in the registry); the budget keeps it bounded.

## PRH ideas
- Fuzz Kaleidoscope with the centre on a path vertex, zero-length segments and 100k-point paths; add a spatial hash to Sculpt for dense art; per-stroke list editing (reorder, change radius).
