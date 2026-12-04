# Wave 4: output-a lane (resumable plots, dry run, plot log)

## Built
- Resume point with distance. Both controllers (`plotter-controller.js` GRBL, `ebb-controller.js` EBB) now put `alongMm` and `pathCount` in the resume point: "path 37 of 120, 42 mm along". The distance is read from the program lines the controller had acknowledged (GRBL: the same conservative line as before, which allows for the planner buffer). `PlotJob.toGcode` and `EbbProtocol.toEbb` add a `pathDrawStarts` array (first drawing line of each path; EBB also `stepsPerMm`). The lines of every program are unchanged.
- `src/core/plotter/plot-resume.js` (`Vectura.PlotResume`): pure helpers. `planResume(job, point, backupMm)` moves the restart point back along the drawing by the back-up distance, into earlier paths if needed, never across a pen change. `sliceJob(job, plan)` returns a copy of the job that starts there (first path cut at the point; reload and drying-wait marks re-indexed). `describe()` writes "path N of M, X mm along".
- Send to Plot > Plot: the Stopped card says where the plot stopped, has a "Resume from path" field (default: the stop path; an earlier or later path starts at the start of that path) and a "Back up (mm)" field (default 5 mm, `src/config/plot-resume.js`). Resume builds a trimmed job and runs it through the same controller and safety checks. A resumed run keeps the whole job, so a second stop still resumes at the right place.
- Pause/Resume: a test with the simulated GRBL plotter proves a pause then resume draws the same lines as an uninterrupted plot (the EBB test of w3-output-b covers the board).
- Dry run (Plot > Tests & checks): traces the artwork rectangle with the pen up, then goes home (Frame stays at the corner). It is not logged.
- Plot log (`src/core/plotter/plot-log.js`, `Vectura.PlotLog`, panel section "Plot log" under the Plot tab): one entry per plot run with outcome (complete, stopped, error, alarm, estop), progress (path, mm along), elapsed time, path count, draw length, plotter name and a free note (500 characters). The last 200 are kept in local storage (`vectura.plotLog.v1`). "Open" reloads the artwork as plotted: the project file is stored with the entry (own key per entry), after a discard-changes confirmation. A project larger than 900,000 characters is not kept; the total kept is capped at 3,000,000 characters, oldest first; the entry stays and says why it has no project. A resumed run gets the note "Resumed at path N ...".
- Simulated transports only. No real hardware was used in any test or check.

## Files touched
New: `src/config/plot-resume.js`, `src/core/plotter/plot-resume.js`, `src/core/plotter/plot-log.js`, `tests/unit/plotter/plot-resume.test.js`, `tests/unit/plotter/plot-log.test.js`, `tests/integration/modals/send-to-plotter-resume.test.js`, `docs/punchlist-w4/shots/output-a-*.png`, this file.
Shared (small, additive, marked `w4-output-a`): `index.html` (3 script tags), `src/core/plotter/plot-job.js` (`pathDrawStarts`), `src/core/plotter/ebb-protocol.js` (`pathDrawStarts`, `stepsPerMm`), `src/core/plotter/plotter-controller.js` and `ebb-controller.js` (`alongMm`), `src/ui/modals/send-to-plotter.js` (helpers, resume card, `resumePlot`, plot log section, Dry run), `src/ui/skin/components.css` (block at end).

## CHANGELOG lines
- Added resumable plots: a stop remembers the path and the distance along it; Send to Plotter continues from that path or an earlier one and backs up a set distance so no gap is left.
- Added Dry run to Send to Plotter (trace the artwork rectangle pen-up, then home) and a Plot log with outcome, progress, time, path count, draw length, a note, and Open as plotted (last 200 in local storage).

## README lines
- Resumable plots: a stopped plot records "path 37 of 120, 42 mm along" and restarts a set distance back. Dry run traces the outline pen-up and goes home.
- Plot log: each plot is recorded with outcome, progress, time, a note, and the artwork as plotted (Open reloads it).

## Help guide text
"If a plot stops, Send to Plotter shows where: the path number and how many millimeters along it. Choose the path and a back-up distance (default 5 mm) and press Resume; the pen restarts that far back so no gap is left. Dry run traces the outline of the artwork with the pen up, then goes home. The Plot log lists your last 200 plots with how each ended; add a note, or press Open to load the artwork as it was plotted."

## Shortcuts
None.

## Known gaps
- Not tested on hardware. The mm-along figure assumes the controller's acknowledged line is the stop point; GRBL rewinds by the planner depth (15 blocks), so a resume may repeat up to a few segments. The back-up distance adds to that.
- After a resume, the run bar counts paths of the trimmed job (path 1 of N-k), not of the whole plot. The log and the Stopped card use whole-plot numbers.
- Backing up never crosses a pen change. If a plot stopped just after a pen change, the restart is at the start of the new pen's first path.
- A resumed plot starts without the pen-change stop for its first pen: load the right pen first (the same as before for Resume).
- The resume restart is rebuilt from the whole job kept in memory for the session. After a reload of the browser tab the log still lists the plot, but Resume is not offered; Open reloads the artwork only.
- An alarm that is not a stop (limit hit) logs as "alarm"; "error" and "estop" are logged from the controller's reason string.
- With the work origin exactly at machine zero in the simulator, the micron-sized offset left after a stop can trip the soft limit on the final move home of a resumed plot (about 1 run in 4). This comes from the controller's origin restore after a stop, not from resume; it was not seen with an origin away from the corner. Tests use an origin away from the corner.
- Log snapshots are whole project files in local storage; heavy projects are skipped and the entry says so. IndexedDB would remove the limit.
- Reloads (ink dips) restart from the next planned dip; the dip before a mid-path restart is skipped.

## PRH ideas
- Keep the log and snapshots in IndexedDB so large projects are not dropped.
- Offer "Resume after reload": store the plan (job hash, path, mm along) and rebuild the job from the logged project.
- Show the stop point on the preview canvas and let the user drag it.
- Export the log as CSV.
