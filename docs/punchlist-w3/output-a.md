# Wave 3: output-a lane (drying-aware scheduling, plot preparation)

## Built
- Drying-aware scheduling (`src/core/plotter/drying-schedule.js`, `Vectura.DryingSchedule`). The sheet is cut into square cells (default 8 mm). Each stroke that crosses a cell leaves one wet mark that dries after N seconds (default 20). A cell may hold at most M wet marks (the wet-pass cap, default 3). The scheduler looks at the next 64 strokes, draws the nearest one that fits under the cap, and inserts a pen-up wait only when none of them fits. A quiet drawing keeps its order and gets no waits. `replay()` is an independent checker that re-plays any order and returns the busiest cell. Defaults live in `src/config/plot-prep.js`.
- Waits are real in every output that can hold them:
  - Time estimate and simulation: `PlotEstimate` has a new `KIND.WAIT` segment (`pen.waitBefore = { pathIndex: seconds }`). `estimateJob()` and `buildTimeline()` report `waitSeconds`. The simulation plays the wait (pen still, ring stays) and shows it in the Actions track plus a "Drying wait" legend entry.
  - Send to Plotter: new "Drying schedule" section in Setup (switch, wet strokes per cell, seconds to dry, cell size). `PlotJob.buildJob` applies it per pen after reload splitting, `toGcode` writes a pen-up `G4 P` dwell before the waiting path, the legacy `estimate` adds the waits, and the Estimate list says how many seconds were added, how many strokes moved and the busiest area before and after.
  - Device Output (G-code): four advanced fields (`dryingOn`, `dryingMaxWet`, `dryingSeconds`, `dryingCellMm`), a `; Drying wait before path N` comment plus `G4 P` in the file, a header line, and a result note. AxiDraw and NextDraw files skip drying and say so (no pause command in that SVG).
  - Path limit: above 60,000 paths the scheduler refuses and names the Resolution or Density slider. The job still builds without drying.
- Plot Preparation panel (File > Plot Preparation..., `src/ui/modals/plot-prep.js`, core in `src/core/plotter/plot-prep.js`). Join touching paths (ends within a tolerance, reversing a path when needed, closed shapes untouched). Remove duplicate paths (a path goes when every segment of it lies within a tolerance of an earlier segment; a partial overlap stays). Protect layers: a protected layer keeps its paths, order and direction, and an unprotected copy of a protected path is the one that goes. Live before and after table (paths, points, drawing, pen travel) and a summary line. Export SVG 1.1 writes a plain file: XML header, SVG 1.1 DOCTYPE, mm width and height, viewBox, one `<g>` per pen with presentation attributes, absolute `M`/`L` (and `Z` for closed shapes) only. No CSS, transforms, clip paths, classes or extension namespaces. Files only; the canvas drawing is not changed.
- Existing exports are byte-identical with the options off. Proof: a fingerprint script (PlotJob `buildJob` with reload, `toGcode`, `estimateJob`, legacy `estimate`, `buildTimeline` columns, UUNATEK Device Output G-code) hashed the same before and after the change; the existing Device Output golden `.nc` tests also pass. Tests `off by default ...` in `drying-schedule.test.js` and `drying-gcode.test.js` guard it. `export-svg-builder.js` is not touched.

## Files touched
New: `src/config/plot-prep.js`, `src/core/plotter/drying-schedule.js`, `src/core/plotter/plot-prep.js`, `src/ui/modals/plot-prep.js`, `tests/unit/plotter/drying-schedule.test.js`, `tests/unit/plotter/drying-gcode.test.js`, `tests/unit/plotter/plot-prep.test.js`, `tests/integration/modals/plot-prep.test.js`, `docs/punchlist-w3/shots/output-a-*.png`, this file.
Shared (small, additive, marked `w3-output-a`): `index.html` (menu item, 4 script tags), `src/core/plot-estimate.js` (WAIT kind), `src/core/plotter/plot-job.js` (drying in `buildJobSteps`, G4 in `toGcode`, legacy estimate), `src/core/plotter/gcode-export.js` (drying), `src/ui/modals/send-to-plotter.js` (settings sanitize, Drying section, estimate line), `src/ui/modals/device-output.js` (advanced fields, note), `src/ui/panels/output-sim.js` (wait colour, legend), `src/ui/ui.js` (bind + installOn), `src/ui/shell/menubar.js` (enable state), `src/ui/skin/components.css` (block at end).

## CHANGELOG lines
- Added drying-aware scheduling: reorder strokes and insert pen-up waits so no area holds more than a set number of wet strokes. It reaches Send to Plotter (G-code `G4` dwell, time estimate, plot simulation) and Device Output.
- Added Plot Preparation (File menu): join touching paths, remove duplicate paths, protect layers, and export plain SVG 1.1.

## README lines
- Drying schedule: cap wet strokes per area; the scheduler reorders and waits, and the estimate and simulation include the waits.
- Plot Preparation: join, de-duplicate and protect before output, with a before and after table and an SVG 1.1 compatibility export.

## Help guide text
"Drying schedule (Send to Plotter > Setup, or Device Output > Advanced) keeps wet ink from smearing. Set how many wet strokes one area may hold and how long a stroke takes to dry. The plot reorders strokes and waits with the pen up when it must. The time estimate and the simulation include the waits. Plot Preparation (File menu) joins touching paths, removes duplicates and exports plain SVG 1.1. Protect a layer to keep its paths exactly as drawn."

## Shortcuts
None. Escape closes the panel.

## Known gaps
- Wetness is per path, not per pen-down length: a long stroke that loops through one cell counts as one wet mark there. Cell size and cap are rough proxies for ink load; they are not calibrated against real ink or paper.
- Drying does not model different inks or papers per pen; one cap and one drying time apply to all pens. Reordering stays inside one pen run, never across pen changes.
- Scheduling runs on the main thread inside the sliced job build (about 64 candidates per stroke). Very dense jobs near the 60,000-path limit can take seconds.
- Plot Preparation output goes to SVG 1.1 only. It is not yet a stage inside Send to Plotter or Device Output (those keep their own optimizer: merge, dedupe, simplify).
- Plot Preparation joins within one layer and removes duplicates within one pen group; it does not join across layers or pens.
- Drying waits are not written to AxiDraw or NextDraw files (the SVG has no pause), and not to a controller-side wait during live streaming other than the G-code dwell.
- Layer names are the protect key; two layers with the same name are protected together.

## PRH ideas
- Calibrate the wet cap and drying time per pen preset and paper from a printable test strip (pairs with the ink-a coverage strip).
- Weight a wet mark by stroke length inside the cell, and add an ink-load estimate per cell.
- Offer the Plot Preparation steps as an optional stage in Send to Plotter and Device Output.
- Move the scheduler into a worker for very large jobs.
