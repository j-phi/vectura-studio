# Wave 3: output-b lane (HP-GL export, EBB and AxiDraw drivers)

## Built
- HP-GL export (`hpgl-export.js`) as a sixth machine type in Device Output. It writes one `.plt` file: `IN;`, optional `VS`, `SP<n>` per ink, `PU`/`PD` with integer plotter units (0.025 mm), `PU0,0;` and `SP0;`. Origin is bottom-left, Y up. `PD` lines hold at most 60 points. Two models: Generic HP-GL A4 and A3, both marked "not yet tested on hardware". More inks than pen stalls (8) blocks the export with a message; "One file per ink" lifts the limit. No Z pen-height checks apply to HP-GL.
- EBB (EiBotBoard) protocol (`ebb-protocol.js`): command builders (V, EM, SC, SP, SM, CS, QS, QP, QM, QB, ES), reply parser, a command filter (only these commands; SM, SC and SP values are range checked; SM may not exceed the 25 kHz step rate), and a compiler from a PlotJob to relative `SM` moves with the AxiDraw mixed-axis mapping (a1 = x + y, a2 = x - y, 80 steps per mm).
- EBB controller (`ebb-controller.js`): same events, state names and methods that the Send to Plotter panel uses on the GRBL controller (connect, run, pause, resume, stop, emergency stop, pen change, resume from path, jog, go to, set origin, pen up and down). It dead-reckons position from the steps it sent and re-reads `QS` after a stop. It registers as `Vectura.PLOTTER_DRIVERS.ebb`.
- EBB simulator (`ebb-simulator.js`): simulated board on an injectable clock with a 3-deep motion FIFO that holds the `OK` when full. It rejects over-rate moves, unknown commands and moves with the motors off. Send to Plotter picks it for the "Use simulator" port when the profile driver is `ebb`.
- Three profiles in `plotters.js`: Generic EBB, AxiDraw V3 / SE/A4 (300 x 218), AxiDraw V3/A3 / SE/A3 (430 x 297). All `tested: false`. The picker badge reads "Untested on hardware" and the Connect pane shows a notice.
- GRBL path: `toProgram()` in the panel sends every non-EBB profile through the unchanged `PlotJob.toGcode`. `plot-job.js`, `plotter-controller.js`, `grbl-protocol.js` and `serial-transport.js` are not modified.

## Files touched
New: `src/core/plotter/hpgl-export.js`, `ebb-protocol.js`, `ebb-simulator.js`, `ebb-controller.js`, `tests/unit/plotter/hpgl-export.test.js`, `tests/unit/plotter/ebb.test.js`, `tests/integration/modals/send-to-plotter-ebb.test.js`, `docs/punchlist-w3/shots/output-b-*`, this note.
Shared (small, additive, marked `w3-output-b`): `index.html` (3 + 1 script tags), `src/config/plotters.js` (EBB profile helper and 3 profiles), `src/config/output-machines.js` (HP-GL type and 2 models), `src/core/plotter/plot-safety.js` (`ebb` in KNOWN_DRIVERS; EBB profiles skip the G-code pen template check and validate their own `ebb` block), `src/core/plotter/gcode-export.js` (HP-GL branch in `build`), `src/core/plotter/machine-checks.js` (HP-GL skips Z and feed checks), `src/ui/modals/device-output.js` (HP-GL advanced fields, card text), `src/ui/modals/send-to-plotter.js` (`toProgram`, EBB simulator choice, badge text, notice). Tests updated for the longer lists: `plotters-config.test.js`, `output-machines.test.js`, `device-output.test.js`.

## CHANGELOG lines
- Added HP-GL export to Device Output: a `.plt` file with PU, PD and SP commands in 0.025 mm units for pen plotters, with a pen-stall limit and optional one file per ink.
- Added an EBB (EiBotBoard) driver and AxiDraw profiles to Send to Plotter, with a simulated board. Untested on hardware; the profiles say so.

## README lines
- Device output also writes HP-GL (`.plt`) for pen plotters.
- Send to Plotter has experimental EBB (AxiDraw) profiles. They were tested only against a simulated plotter, not real hardware.

## Help guide text
"HP-GL: choose HP-GL plotter in Device Output, pick a model and export. The file uses plotter units of 0.025 mm from the bottom-left corner and selects pens with SP. Check the paper size and P1/P2 points on your plotter first. EBB (AxiDraw) in Send to Plotter is untested on hardware: remove the pen, park the carriage at the start corner and confirm it before the first plot."

## Shortcuts
None.

## Known gaps
- NOT tested on hardware: the EBB driver and the HP-GL files were written from public command documentation and run only against simulations. Details to confirm on a real board: SC,4 is pen-up and SC,5 is pen-down, the default servo values (18000 up, 14500 down), the QM and ES reply formats, 80 steps per mm after EM,1,1, and the 25 kHz step limit.
- The simulator checks the compiler against its own model of the board. It cannot find a wrong assumption that the model shares.
- The Axis check and Pen height check wizards on the Machine tab were written for GRBL and were not exercised with EBB. The simulator skips them; on hardware they are required before a plot.
- EBB profile editing in the panel shows GRBL fields (Z heights, G-code); the `ebb` block (servo positions, step rate) has no editor yet. Use a duplicated profile via the profile import path.
- Ink dips (re-dip) are refused for EBB. Pause is "stop sending new moves"; up to 3 queued moves (the board FIFO) still finish.
- Resume after a stop re-travels pen-up to the start of the chosen path; it does not re-read the carriage position if the user moved it by hand.
- HP-GL has no pen force or acceleration commands; only an optional `VS` speed. No rotation, no label (LB) output, no HP-GL/2.
- The AxiDraw SVG plus Python script path in Device Output is unchanged.

## PRH ideas
- Record real EBB traffic from hardware and replay it as a fixture for the simulator.
- Add an `ebb` block editor and a live servo test (pen up, pen down buttons) to the Machine tab.
- HP-GL/2 output (`PW`, `PC`) for modern plotters and cutters.
