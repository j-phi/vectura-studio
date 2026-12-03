# Wave 4: output-b lane (per-pen speeds, alignment test sheet)

## Built
- Per-pen draw and travel speed. A pen record may hold `drawSpeedPct` and `travelSpeedPct` (1 to 100, a share of the machine maximum feed). A pen without them uses today's global feeds, so old documents plot as before. The Ink popover (pen row, Ink settings) has a "Plot speed" section: two percent fields with the real mm/s beside each, "Use on all pens" and "Use global speeds". The placeholder shows the global speed as a percent. Maximum = the feed cap of the selected Send to Plotter profile (`PlotSafety.feedCapInfo`), else a configured fallback (6000 mm/min).
- Data function for the controllers: `Vectura.PenSpeed.overrides(pen, maxFeed)` returns `{ drawFeed?, travelFeed? }` in mm/min for the speeds the pen sets. `resolveFeeds(pen, { maxFeed, drawFeed, travelFeed })` adds mm/s and percent. Pure, no DOM (`src/core/plotter/pen-speed.js`).
- Precedence in the job: an explicit Send to Plotter pen feed (`settings.pens[id].drawFeed`) wins, then the document pen's percent, then the profile global feed. The result is clamped to the machine cap as before.
- Feeds the time estimate, the simulation and EBB output through the PlotJob (`resolvePenSettings` takes the document pen). G-code in Send to Plotter uses the same job feeds.
- Device Output G-code: each pen section writes its own `F` words. Pens without speeds are byte-identical to before (test). The return-home move uses the global travel feed, as the estimate does.
- Persistence: `pen-validate.js` keeps the two fields (junk dropped, clamped 1 to 100); `app.js` preference restore whitelist includes them. Project files carry them in `settings.pens`.
- Alignment test sheet: File > Alignment Test Sheet. Marks (crosses) at the four corners, four side midpoints and the centre (the centre also has a ring), a centred single-stroke title (from the Sans face, shrinks to fit narrow paper), an optional border, mark size field, live preview. "Add to document" creates three layers (marks, title, border) through the JSON path import; "Download SVG" saves plain SVG 1.1 in mm. Paper size comes from Document Setup. Errors name the limit (sheet under 44 mm or over 2000 mm).

## Files touched
New: `src/config/pen-speed.js`, `src/core/plotter/pen-speed.js`, `src/core/plotter/alignment-sheet.js`, `src/ui/modals/alignment-sheet.js`, `tests/unit/plotter/pen-speed.test.js`, `tests/unit/plotter/alignment-sheet.test.js`, `tests/integration/modals/output-b-w4.test.js`, `docs/punchlist-w4/shots/output-b-*.png`, this note.
Shared (small, additive, marked `w4-output-b`): `index.html` (menu item, 4 script tags), `src/core/plotter/plot-job.js` (`penSpeedModule`, `resolvePenSettings` 4th argument), `src/core/plotter/gcode-export.js` (per-section feeds), `src/core/pen-validate.js` (two fields), `src/app/app.js` (restore whitelist), `src/ui/panels/ink-settings-popover.js` (Plot speed section), `src/ui/ui.js` (bind and installOn), `src/ui/skin/components.css` (block at end).
Not touched: `plotter-controller.js`, `ebb-controller.js`, `plot-estimate.js`, `output-sim.js`, the Send to Plotter panel.

## CHANGELOG lines
- Added per-pen plot speed: each pen can have a drawing speed and a moving speed as a share of the machine maximum, with real mm/s shown and "Use on all pens". It feeds the time estimate, the plot simulation, Send to Plotter and Device Output G-code. Old documents keep the global speeds.
- Added File > Alignment Test Sheet: marks at the corners, side midpoints and centre, a title and an optional border, added to the document or saved as plain SVG 1.1.

## README lines
- Pens have an optional plot speed (draw and move, percent of the machine maximum). It changes the time estimate, simulation and G-code per pen.
- Alignment Test Sheet (File menu) makes a paper-square check sheet for the current paper size.

## Help guide text
"Plot speed (Pens panel, Ink settings): give a pen a drawing speed and a moving speed as a share of the machine maximum. The real speed in mm/s shows beside each. Leave a field empty to use the global speed. Use on all pens copies the two values to every pen. The time estimate, the simulation and the G-code follow these speeds. Alignment Test Sheet (File menu) makes a sheet with marks at the corners, side midpoints and centre. Plot it to check that the paper sits square on the bed."

## Shortcuts
None.

## Known gaps
- Controllers not changed (output-a owns them). Hook for later: call `Vectura.PenSpeed.overrides(pen, maxFeed)` per pen when building a stream, or read `job.pens[i].settings.drawFeed` and `travelFeed`, which already hold the result. The EBB compiler already reads those job settings.
- AxiDraw and NextDraw files (SVG plus Python) and HP-GL (`VS`) keep one global speed per file; per-pen speeds are not written there. The panel says nothing about this yet.
- The Ink popover is the only editor. The percent is relative to the selected Send to Plotter profile cap; a Device Output model with a different cap gets the same percent of its own cap.
- Per-pen speed in the legacy `PlotJob.estimate` (non-timeline) and the pen-change travel before a new pen use the previous pen's travel feed in G-code; the timeline estimate uses the new pen's. The difference is one move per pen change.
- The title uses the Sans single-stroke face; non-Latin characters are skipped.
- No automatic plot-and-measure step. The sheet is a visual check only.

## PRH ideas
- Pen list column or badge that shows a pen's speeds at a glance.
- Per-pen speed written to AxiDraw `speed_pendown` per pen section and HP-GL `VS` per pen.
- A speed-test sheet (rows at rising speeds) next to the alignment sheet.
- Skew measurement: ask the user to type the measured corner offsets and compute the paper rotation.
