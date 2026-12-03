# Wave 3 - ink-b lane (gradient paper)

## Built
- Project paper gains an optional `gradient` field: `{ kind: 'linear'|'radial', x0, y0, x1, y1, stops: [{ pos, color }] }`. Points are fractions of the sheet (may sit up to half a sheet outside it). Linear: the colour axis runs from (x0,y0) to (x1,y1). Radial: (x0,y0) is the centre and the distance to (x1,y1) is the radius. 2 to 6 stops.
- `Vectura.Paper.normalizeGradient` validates everything (colour strict hex, positions and points clamped, stops sorted, junk returns a flat sheet). `normalize`, `forType` (a paper-type change keeps the gradient), `equals` and `inkBlendFor` (mean lightness of the stops) know about it.
- Saved in `.vectura` files inside `settings.paper`. Old files have no field and load flat. Hostile gradients in a file are normalized away.
- Undo: every write goes through `app.setProjectPaper`, one checkpoint per click, per colour pick and per drag.
- Renderer: `drawPaper` paints the gradient over the stock colour, before the texture (`w3-ink-b` one-liner). Export stays ink-only: the SVG, G-code and plot paths never read it (test asserts no gradient or stop colour in the SVG).
- Seven named presets: Dawn, Dusk, Sea mist, Warm vignette, Spotlight, Night glow, Grey ramp.
- Paper panel (Pen / Paper tab) gains a Gradient block: Flat / Linear / Radial, preset select, one colour input and a remove button per stop, Add stop, Reverse, and an "Edit on sheet" toggle.
- On-sheet editor: with "Edit on sheet" on, the sheet shows the axis line, a square start handle, a square end handle (radial: a dashed radius circle) and a round marker for each stop in its colour. Drag the end handle or the start handle (radial: start moves the whole gradient). Drag a stop along the line. Click the line to add a stop. Double-click a stop to remove it (never below 2). The canvas captures the press only on a handle, so other tools work untouched. The mode is view state and is not saved.

## Files touched
New: `src/config/paper-gradients.js`, `src/render/paper-gradient-editor.js`, `src/ui/panels/paper-gradient-panel.js`, `tests/integration/paper-gradient.test.js`, `tests/e2e/paper-gradient.spec.js`, shots `docs/punchlist-w3/shots/ink-b-*.png`.
Shared (small, additive, `w3-ink-b` blocks): `src/core/paper.js` (model functions, four one-line hooks), `src/render/renderer.js` (two one-line hooks: sheet fill in `drawPaper`, handle overlay at the end of `draw`), `src/ui/panels/paper-panel.js` (one install call), `index.html` (3 script tags), `src/ui/skin/components.css` (appended block).

## CHANGELOG
- Added gradient paper: linear or radial sheet gradients with presets, saved in the project and editable with handles and stops on the sheet. Preview only; exports stay ink-only.

## README
- Paper: the Gradient block (Flat / Linear / Radial, presets, stops) and "Edit on sheet" handles. The gradient is saved in the `.vectura` file and never exported.

## Help guide
- Pen / Paper > Gradient: pick Linear or Radial or a preset. Switch on Edit on sheet, then drag the square handles to move the gradient and the round stops to move colours. Click the line to add a stop. Double-click a stop to remove it. Change a stop colour with its colour box. Flat removes the gradient. The gradient is a preview; SVG and G-code export contain ink only.
- No new shortcuts.

## Known gaps
- Stop positions have no numeric field (the percent label is read-only); use the handles.
- Stop colour inputs are native colour boxes, not the app's colour popover.
- The paper Color field still sets the base colour (used under the gradient and for the legacy bgColor). Set-as-default goes through the same normalizer; not separately tested with a gradient.
- Gradient is not drawn in the Start Page art, Presentation or the export-modal preview (main canvas only). A texture paper draws its texture over the gradient.
- Touch: handles use a 9 px hit radius; no larger touch target.
- The line-click add-stop path is covered by a unit-level pointer test, not by the real-mouse e2e.

## PRH ideas
- Fuzz the gradient normalizer with NaN, huge coordinates and 10k stops in an opened file.
- Numeric stop positions and an angle field; a conic gradient kind.
