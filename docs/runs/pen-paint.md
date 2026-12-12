# Pen Paint (brush that re-pens lines) — plan and run log

Branch: `claude/frosty-mahavira-395ceb`. Base: v1.5.90 (`94a74170`).

## Goal

The user drags a brush over the art. Every line under the brush, in visible and
unlocked layers, splits at the brush edge. The painted pieces take the active pen.
A radial menu switches pens fast. When the brush touches an algorithm layer, a
dialog asks to expand that layer into lines first.

## Key facts from the scout

- Per-path pens already exist: `path.meta.penId` overrides `layer.penId`.
  Renderer, SVG export and stats resolve it through
  `PenValidate.resolveEffectivePenId`. So the tool only sets `meta.penId` on
  pieces. No renderer or export change.
- Plain-line layers are `type:'shape'`; `layer.sourcePaths` is the source of
  truth, in source space (`params.posX/posY/scaleX/scaleY/rotation` around
  `layer.origin`).
- Lock is UI state: `renderer.isLayerLocked(id)` (walks ancestors). Hidden is
  `layer.visible === false`.
- `ui.expandLayer` exists but makes one child layer per path. That is too slow
  for big algorithms.
- No spatial index, no radial menu, no eraser exists.
- History: `app.pushHistory()` before the mutation = one undo step.

## Design

### Interaction

- Tool id `pen-paint`, key **B**. Toolbar entry beside the paint bucket.
- Drag paints. The stroke previews on its own overlay canvas in the pen colour
  at 35% alpha. The main canvas does not redraw during the drag.
- The split commits on pointer up as one undo step.
- `[` / `]` change the brush diameter (screen pixels, so it feels the same at
  any zoom). An options strip shows size and the active pen.
- **Radial pen menu**: hold **W** (any tool), right-press on the canvas with
  the brush tool, or long-press (touch). Pens sit on a ring around the
  pointer. Release over a slice to pick it; release in the centre to cancel.
  Over 12 pens: a second ring. Keys **1–9** pick pens 1–9 while the brush is
  active.
- **Alt-click** samples the pen of the line under the pointer (eyedropper).
- Esc cancels a stroke in progress.

### Commit pipeline (fast path first)

1. Build the brush region once: thin the samples (min step = radius/4), then
   union capsules with `FillBoolean`. Result: world-space polygons + bbox.
2. Candidate layers: visible, not locked, not groups, layer bbox hits brush
   bbox.
3. Non-shape (algorithm/text/etc.) candidates whose geometry actually hits the
   brush → one dialog listing them: **Expand to lines** / **Skip**. Expand
   uses a new single-layer mode: the layer becomes one `shape` layer holding all
   its baked paths (not one layer per path). Same undo step as the paint.
4. Per shape layer: map the brush polygon world→source with the inverse layer
   transform (one polygon transform instead of transforming every path).
5. Per path: cached bbox (WeakMap on the path object) vs brush bbox → skip.
   Fully inside → set `meta.penId` only (keeps curves and primitives intact).
   Fully outside → keep the same object (no copy).
   Crossing → flatten curves if needed, split once into ordered runs labelled
   inside/outside, set pens, merge neighbour runs of equal pen (and wrap for
   closed paths). Brush edges sit in a uniform grid for fast segment queries.
6. Pieces carry `meta.paintOrigin` (id of the first source path). A coalesce
   pass rejoins touching pieces with the same origin and pen, so repeat paints
   do not fragment lines forever.
7. Replace `sourcePaths` only on layers that changed; `engine.generate` only
   those layers; one `renderLayers` + `render`.

### Out of scope (v1)

- Worker offload (no-build app; main-thread path is cheap after prefilters).
- Painting fills (`layer.fills`) — lines only.

## Work units

| Unit | Files (disjoint) | Depends on |
|---|---|---|
| A. Core split engine `Vectura.PenPaint` | `src/core/pen-paint.js`, `tests/unit/pen-paint*.test.js`, perf test | — |
| C. Radial menu component `Vectura.UI.overlays.RadialMenu` | `src/ui/overlays/radial-menu.js`, `src/ui/skin/components.css` (one block), `tests/integration/radial-menu.test.js` | — |
| E. Single-layer expand `ui.expandLayerToLines` | `src/ui/panels/layers-panel.js` (new fn + proxy), `tests/integration/expand-to-lines.test.js` | — |
| B. Tool integration | `src/ui/shell/pen-paint-tool.js`, toolbar/tool-drawer/hints/shortcuts/help, `tests/integration/pen-paint-tool.test.js`, `tests/e2e/pen-paint.spec.js` | A, C, E |
| R. Adversarial review + perf check | read-only | B |

A, C and E run in parallel in isolated worktrees. B runs after they merge.

## Log

- Phase 0: scout done; stubs + script tags added.

### Review fix-ups (post-review)

- Straight polylines are never smoothed: `paintPaths` takes `opts.useCurves` (default false); the tool passes `layer.params.curves`.
- `coalesce` joins by sequence adjacency (pieces of one origin keep source order because a split replaces its path in place), so a path that revisits a vertex rejoins to one piece.
- Shape layers with live effects join the "Expand to lines?" prompt (`expandLayerToLines` bakes the stack). Children of a mirror/modifier parent (or a live-effect group) are skipped with a "Skipped N mirrored layer(s)" toast. Masked layers still paint: a mask only clips the display, so the brush maps through the layer transform onto the right source lines.
- Touch: the first finger of a stroke is registered with the renderer's touch arbiter, so a second finger starts a pinch and cancels the stroke.
- Perf: one `computeAllDisplayGeometry` per stroke (`generate` with `skipDisplay`), `PenPaint.wouldPaint` probe, plain-loop `computeGeometryOrigin`.
- `paintOrigin` ids carry a per-load random salt. "Expanded N" no longer shows when the expansion was reverted (shows "Nothing to paint").

### Status (2026-12-12)

- Units A, C, E, B merged; Opus review fixes landed (9f6439ff, cd5b71d4).
- Focused tests green: pen-paint unit + tool + radial-menu (46), expand-to-lines (5).
- Live proof done in real Chromium at v1.5.91 (screenshots/pen-paint/, git-ignored): flowfield 1,154 paths + 12 lines; one diagonal 60 px stroke → expand dialog → flowfield 2,771 paths (870 re-penned), lines 12 → 36 (12 re-penned); 10,552 canvas pixels changed. Commit incl. expand 418 ms; later strokes 39–54 ms.
- NOT done: `tests/e2e/pen-paint.spec.js` re-run (shared test lock held by another session).
- Polish seen in proof: options strip wraps "Pen 3" and the toggle label onto two lines; radial slices are translucent over busy art and pen swatches are small.
- Open (deferred): `optimizeLayers` per-layer clone skip; rAF-coalesced render; per-path geometry memo for >100k-point layers.
