# Wave 1: output lane (plot estimate and plot simulation)

## What was built
- `src/core/plot-estimate.js` (`Vectura.PlotEstimate`): acceleration-aware time estimate from the same PlotJob the sender uses. Trapezoidal speed per move, GRBL-style junction deviation at corners inside a pen-down path (default 0.01 mm), stop-to-stop travel at the travel feed, a per-path pen-down and pen-up allowance (Z move plus dwell), brush re-dips, return to origin. Acceleration comes from firmware `$120/$121` when connected, then `profile.motion.accel`, then the vendor Standard mode in `profile.specs.speedModes` (2000 mm/s^2), then 2000. `formatDuration()` gives "42 s", "3 min 05 s", "1 h 02 min" (never "0 min"). `buildTimeline()` is the schedule the simulation plays, so simulated end time equals the estimate.
- `src/ui/panels/output-sim.js` (`Vectura.UI.OutputSim`): plot simulation overlay with its own canvas (no renderer.js change). Solid strokes in pen color, thin dashed accent pen-up travel, ring at the pen tip, play/pause/restart, 1x to 50x speed, scrubber, thin Actions and Pens tracks with a legend, pen-lift/drawn/travel readouts, and the excluded-items note. It never touches a controller or transport.
- Send to Plotter: Setup > Estimate and Plot tab get a large "Simulate plot" button; the Estimated time row and the Plot summary and ETA now use the accel-aware estimate. The overlay mounts inside `.stp-main`, so the header (and its emergency stop) stays visible; Escape closes only the simulation unless a plotter is moving, where the panel's emergency stop wins.
- Document Overview: new "Plotter est." row (`#stat-time-plotter`) beside the unchanged "Est. Time". Computed debounced (600 ms) through `SendToPlotter.estimateDocument(ui)` with the saved plot settings; shows a dash above 60,000 points.
- The old `PlotJob.estimate` / `job.stats.estSeconds` and engine `computeStats` numbers are untouched.

## Files touched
New: `src/core/plot-estimate.js`, `src/ui/panels/output-sim.js`, `tests/unit/plotter/plot-estimate.test.js`, `tests/unit/plotter/output-sim-css.test.js`, `tests/integration/modals/output-sim.test.js`, this file.
Shared (small, additive): `index.html` (2 script tags, 1 overview row), `src/ui/modals/send-to-plotter.js`, `src/ui/ui.js` (`updateStats` calls `scheduleAccelEstimate`), `src/ui/skin/components.css` (w1-output block at the end).

## CHANGELOG lines
- Added an acceleration-aware plot time estimate (corner slow-downs, ramps, pen up/down) used by Send to Plotter and shown as "Plotter est." in the Document Overview. Short jobs read in seconds.
- Added a plot simulation with a timeline scrubber (Send to Plotter > Simulate plot).

## README lines
- Plot simulation: play the planned route over the paper at 1x to 50x with a scrubber, action and pen tracks, and an acceleration-aware time estimate.

## Help-guide text
"Simulate plot (Send to Plotter, Setup or Plot tab) plays the route the plotter will take. Solid lines are drawn strokes, dashed lines are pen-up travel, the ring is the pen. Drag the slider to jump anywhere. Nothing is sent to the plotter. The time excludes manual pen changes and homing."

## Shortcuts
Inside the simulation: Escape closes it. Space plays or pauses only when no plotter is connected (when connected, Space stays the emergency stop).

## Known gaps
- Acceleration is a single value (min of X and Y); GRBL's per-axis diagonal scaling and planner-buffer starvation are not modeled.
- Pen changes between pens are not timed (listed as excluded).
- Doc Overview estimate uses saved panel settings and the profile defaults, not live firmware values.
- Simulation of very dense jobs (hundreds of thousands of segments) redraws the in-progress path per frame; completed paths are cached.
- No menu entry outside Send to Plotter.

## PRH ideas
- Calibrate `junctionDeviation` and accel against a measured real plot (compare estimate to wall clock) and store per profile.
- Offscreen/worker timeline build for very large jobs.
