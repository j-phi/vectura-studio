# Wave 2: output lane (device output wizard, G-code and AxiDraw files)

## What was built
- Machine catalogue `src/config/output-machines.js` (`Vectura.OUTPUT_MACHINES`): generic GRBL (Z pen), generic servo-Z, UUNATEK 3.0 (A3 to A0, linked to `src/config/plotters.js` profiles by `profileId`), AxiDraw (V3, A3, XLX), NextDraw (8511, 1117). Each model has defaults-first settings, pen facts and a "what to verify" note.
- Device output wizard (File > Device Output...): machine type, model, then settings (path style, units, origin, crop, mask split) with Advanced collapsed. Live estimate, ink table, safety checks and export. Files only; the panel states this in its header.
- G-code builder (`gcode-export.js`): exact / optimised / smooth paths, G2/G3 arcs fitted within tolerance (the arc must also hug each chord), nearest-path or document order, M0 pen-change pause (M1 only for a model with `honorsM1`; GRBL ignores M1, so none offer it), mm or inches (Z pen heights are typed in the chosen units), three origins, crop to page, per-pen files. The estimate runs through `PlotEstimate` on a PlotJob-shaped job, the same one Send to Plotter uses.
- AxiDraw / NextDraw (`axidraw-export.js`): one SVG with a layer per pen plus a Python script. The script previews by default and moves a machine only with `--plot`. Files only.
- Machine safety checks (`machine-checks.js`): travel limits, page vs travel area, Z range, wrong-direction Z, pen never lifts, low lift, long plunge or contact at travel end. Each has a message and fix hint. Error-level checks (or a failed split) block export; warnings do not. Nothing relaxes `PlotSafety`.
- Ink grouping: one run per ink (default) or canvas layer order; `penOrder` option; ink table with paths and length.
- Split by mask: cuts subject layers at a mask layer's outline into "(inside mask)" and "(outside mask)" numbered pen layers, keeps the mask outline as its own pen. Bounded work with a message that names what to lower.
- Pen-down gap bridging with before/after table (pen lifts, travel, time); closed shapes can start at the nearest vertex.

## Files touched
New: `src/config/output-machines.js`, `src/core/plotter/gcode-export.js`, `axidraw-export.js`, `machine-checks.js`, `output-paths.js`, `src/ui/modals/device-output.js`, `tests/unit/plotter/gcode-export.test.js`, `output-machines.test.js`, `output-fixtures.js`, `tests/unit/plotter/golden/*.nc`, `tests/integration/modals/device-output.test.js`, this file.
Shared (small, additive, wrapped in w2-output comments): `index.html` (menu item, 6 script tags), `src/ui/ui.js` (bind + installOn), `src/ui/shell/menubar.js` (enable state), `src/ui/skin/components.css` (block at end).

## CHANGELOG lines
- Added Device Output (File menu): a three-step wizard that exports G-code for generic GRBL, servo-Z and UUNATEK 3.0 machines, or an SVG plus a ready-to-run Python script for AxiDraw and NextDraw. Files only.
- Added machine safety checks (travel limits, pen heights, wrong-direction Z) that block an unsafe export, ink-grouped runs, split by mask into numbered pen layers, and pen-down gap bridging with a before and after table.

## README lines
- Device output: export G-code (arcs, pen-change pauses, inches or mm) or AxiDraw/NextDraw SVG plus Python, with safety checks before anything is written.

## Help guide text
"Device Output writes files for your plotter. Pick a machine type and model, check the 'What to verify' note, then export. Nothing is sent to a machine. Fix any red safety check before exporting: the button stays off until you do. AxiDraw and NextDraw scripts only preview until you run them with --plot."

## Shortcuts
None. Escape closes the wizard.

## Known gaps
- Review round: feeds are clamped to the linked Send to Plotter profile cap (UUNATEK: PlotSafety.feedCapInfo, 15000 standard mode; generic models 10000) with a "speed was lowered" warning; a feed of 0 or less blocks export. The live preview skips arc fitting above 120k points (flagged in the panel); the exported file always gets arcs. Arc fit keeps vertex drift plus chord sagitta within the tolerance. Edge-margin (profile `edgeMargin`) is a warning, not an error. NextDraw model numbers are now 8 (8511) and 9 (1117) per the vendor Python API page (bantam.tools/nd_py); 2234 (10) is not in the catalogue.
- Generic GRBL and servo feed caps (10000) are conservative placeholders, not vendor numbers.
- Hardware-untested: only the UUNATEK 3.0 A3 is marked tested; AxiDraw and NextDraw model numbers and travel areas are rounded and must be confirmed against vendor docs.
- Wizard settings are not remembered between sessions; no menu entry from inside Send to Plotter.
- Split by mask uses the first closed outlines of one named layer; no nested or multiple-mask UI.
- Ink table shows pens, not individual layer numbers within a pen.
- AxiDraw SVG uses straight segments (no bezier output); script not run against real pyaxidraw.

## PRH ideas
- Run the generated G-code through a simulator against the machine profile to cross-check the time estimate.
- Remember last wizard settings per model; add a "compare with Send to Plotter" button.
