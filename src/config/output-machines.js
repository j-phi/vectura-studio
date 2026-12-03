/* w2-output */
/**
 * Output machine catalogue: the machine types and models the Device output wizard can export files for.
 * Files only. Nothing in this catalogue opens a serial port or talks to a device.
 *
 * Each model carries defaults-first settings (the wizard shows these and hides the rest under "Advanced"), a
 * one-line "verify" note (what to check before the first real plot), and the safety facts MachineChecks uses
 * (travel area, pen mechanism and Z direction). UUNATEK models link to the Send to Plotter profile registry
 * (src/config/plotters.js) through `profileId`; GcodeExport reads that profile's feed cap (PlotSafety.feedCapInfo) and edge
 * margin at export time, so the file can never ask for a faster move than Send to Plotter would allow. Other models
 * carry their own `maxFeedXY`. Pen-change pauses: only models with `honorsM1: true` may offer M1 (GRBL ignores it).
 *
 * Exposes window.Vectura.OUTPUT_MACHINES (and module.exports for tests).
 */
(() => {
  const GCODE_DEFAULTS = {
    pathMode: 'optimised', // exact | optimised | smooth
    ordering: 'nearest', // nearest | document
    arcs: true,
    arcTolerance: 0.05, // mm
    simplify: 0.02, // mm
    smoothAmount: 1, // Chaikin passes on gentle corners
    units: 'mm', // mm | in
    origin: 'top-left', // top-left | bottom-left | center
    crop: true,
    pause: 'M0', // M0 | M1
    penChangePosition: 'origin', // origin | none
    returnToOrigin: true,
    decimals: 3,
    grouping: 'per-pen', // per-pen | canvas-order
    files: 'single', // single | per-pen
    bridgeGap: 0, // mm; 0 = off
    closedStart: false,
  };

  const zPen = (over) => Object.assign({
    mechanism: 'z', up: 0, down: 3.5, zFeed: 5000, downDelay: 0.05, upDelay: 0,
    zMin: 0, zMax: 10, downIs: 'positive', minLift: 0.5,
  }, over || {});
  const servoPen = (over) => Object.assign({
    mechanism: 'servo', up: 0, down: 1000, upTemplate: 'M3 S{s}', downTemplate: 'M3 S{s}',
    zFeed: 0, downDelay: 0.15, upDelay: 0.15, zMin: 0, zMax: 1000, downIs: 'higher', minLift: 50,
  }, over || {});

  const uunatekModel = (size, w, h, tested) => ({
    id: `uunatek-3-${size}`,
    typeId: 'uunatek',
    profileId: `uunatek-3-${size}`,
    name: `UUNATEK 3.0 ${size.toUpperCase()}`,
    workArea: { width: w, height: h },
    tested,
    verify: 'Set the pen-down height with the Pen height wizard first: the Z values here are the factory 0 up and 3.5 down.',
    defaults: Object.assign({}, GCODE_DEFAULTS, { origin: 'top-left', drawFeed: 4000, travelFeed: 10000 }),
    pen: zPen(),
    accel: 2000,
    maxFeedXY: 15000, // fallback only; the linked profile's limits win
    honorsM1: false,
  });

  const OUTPUT_MACHINE_TYPES = [
    {
      id: 'grbl', name: 'Generic GRBL (Z pen)', kind: 'gcode',
      blurb: 'Any GRBL plotter or CNC where the pen lifts on the Z axis. Writes a G-code file.',
    },
    {
      id: 'servo', name: 'Generic servo-Z', kind: 'gcode',
      blurb: 'GRBL machines with a hobby servo pen lift driven by M3 S (spindle) commands. Writes a G-code file.',
    },
    {
      id: 'uunatek', name: 'UUNATEK 3.0', kind: 'gcode',
      blurb: 'The UUNATEK 3.0 family (GRBL / DrawCore). Same work areas and speeds as Send to Plotter. Writes a G-code file.',
    },
    /* w3-output-b */
    {
      id: 'hpgl', name: 'HP-GL plotter', kind: 'hpgl',
      blurb: 'Pen plotters that read HP-GL (HP 7475A, DXY, many cutters and vintage plotters). Writes a .plt file with PU, PD and SP commands.',
    },
    /* end w3-output-b */
    {
      id: 'axidraw', name: 'AxiDraw', kind: 'axidraw',
      blurb: 'Evil Mad Scientist AxiDraw. Writes an SVG plus a ready-to-run Python script for the pyaxidraw API.',
    },
    {
      id: 'nextdraw', name: 'NextDraw', kind: 'axidraw',
      blurb: 'Bantam Tools NextDraw. Writes an SVG plus a ready-to-run Python script for the nextdraw API.',
    },
  ];

  const OUTPUT_MACHINE_MODELS = [
    {
      id: 'grbl-300x200', typeId: 'grbl', name: 'Generic GRBL, 300 x 200 mm', workArea: { width: 300, height: 200 }, tested: false,
      verify: 'Check which way Z moves: many GRBL machines lift the pen at positive Z, so pen-down is usually a negative number.',
      defaults: Object.assign({}, GCODE_DEFAULTS, { origin: 'bottom-left', drawFeed: 3000, travelFeed: 6000 }),
      pen: zPen({ up: 2, down: 0, downIs: 'negative', zMin: -10, zMax: 10 }),
      accel: 500,
      maxFeedXY: 10000, honorsM1: false,
    },
    {
      id: 'grbl-a3', typeId: 'grbl', name: 'Generic GRBL, A3 (420 x 297 mm)', workArea: { width: 420, height: 297 }, tested: false,
      verify: 'Run the file once with the pen holder empty and watch the Z moves before you load a pen.',
      defaults: Object.assign({}, GCODE_DEFAULTS, { origin: 'bottom-left', drawFeed: 3000, travelFeed: 6000 }),
      pen: zPen({ up: 2, down: 0, downIs: 'negative', zMin: -10, zMax: 10 }),
      accel: 500,
      maxFeedXY: 10000, honorsM1: false,
    },
    {
      id: 'servo-300x200', typeId: 'servo', name: 'Servo-Z GRBL, 300 x 200 mm', workArea: { width: 300, height: 200 }, tested: false,
      verify: 'Servo angles differ by build: test M3 S0 and M3 S1000 by hand and confirm which one lifts the pen.',
      defaults: Object.assign({}, GCODE_DEFAULTS, { origin: 'bottom-left', drawFeed: 3000, travelFeed: 6000 }),
      pen: servoPen({ up: 0, down: 1000, upTemplate: 'M3 S{s}', downTemplate: 'M3 S{s}' }),
      accel: 500,
      maxFeedXY: 10000, honorsM1: false,
    },
    {
      id: 'servo-a3', typeId: 'servo', name: 'Servo-Z GRBL, A3 (420 x 297 mm)', workArea: { width: 420, height: 297 }, tested: false,
      verify: 'GRBL needs spindle mode ($32=0) for M3 S to move a servo; the file never changes firmware settings.',
      defaults: Object.assign({}, GCODE_DEFAULTS, { origin: 'bottom-left', drawFeed: 3000, travelFeed: 6000 }),
      pen: servoPen(),
      accel: 500,
      maxFeedXY: 10000, honorsM1: false,
    },
    uunatekModel('a3', 420, 297, true),
    uunatekModel('a2', 594, 420, false),
    uunatekModel('a1', 841, 594, false),
    uunatekModel('a0', 1189, 841, false),
    /* w3-output-b */
    {
      id: 'hpgl-a4', typeId: 'hpgl', name: 'Generic HP-GL, A4 (297 x 210 mm)', workArea: { width: 297, height: 210 }, tested: false, penCount: 8,
      verify: 'Set the plotter to the same paper size and send the .plt file to a scrap sheet first. HP-GL files do not set pen force or speed unless you add a speed below.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'bottom-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, returnToOrigin: true, speedCmS: 0, drawFeed: 3000, travelFeed: 6000 },
      pen: { mechanism: 'none' },
      accel: 500, maxFeedXY: 10000, noPenHeights: true,
    },
    {
      id: 'hpgl-a3', typeId: 'hpgl', name: 'Generic HP-GL, A3 (420 x 297 mm)', workArea: { width: 420, height: 297 }, tested: false, penCount: 8,
      verify: 'Check the P1 and P2 scaling points on the plotter match the sheet: this file uses plotter units of 0.025 mm from the bottom-left corner.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'bottom-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, returnToOrigin: true, speedCmS: 0, drawFeed: 3000, travelFeed: 6000 },
      pen: { mechanism: 'none' },
      accel: 500, maxFeedXY: 10000, noPenHeights: true,
    },
    /* end w3-output-b */
    {
      id: 'axidraw-v3', typeId: 'axidraw', name: 'AxiDraw V3 / SE/A4', workArea: { width: 300, height: 218 }, tested: false, modelNumber: 1,
      verify: 'Install pyaxidraw (pip install from the vendor ZIP) and run the script with the pen up and motors off first.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'top-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, drawFeed: 3400, travelFeed: 9000, speedPenDown: 25, speedPenUp: 75, penPosDown: 40, penPosUp: 60 },
      pen: { mechanism: 'servo', zFeed: 0, downDelay: 0.1, upDelay: 0.1, up: 60, down: 40, zMin: 0, zMax: 100, downIs: 'lower', minLift: 5 },
      accel: 1500,
    },
    {
      id: 'axidraw-a3', typeId: 'axidraw', name: 'AxiDraw V3/A3 / SE/A3', workArea: { width: 430, height: 297 }, tested: false, modelNumber: 2,
      verify: 'Confirm the model number in the script matches your machine (2 = A3) before you run it.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'top-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, drawFeed: 3400, travelFeed: 9000, speedPenDown: 25, speedPenUp: 75, penPosDown: 40, penPosUp: 60 },
      pen: { mechanism: 'servo', zFeed: 0, downDelay: 0.1, upDelay: 0.1, up: 60, down: 40, zMin: 0, zMax: 100, downIs: 'lower', minLift: 5 },
      accel: 1500,
    },
    {
      id: 'axidraw-xlx', typeId: 'axidraw', name: 'AxiDraw V3/XLX', workArea: { width: 595, height: 218 }, tested: false, modelNumber: 3,
      verify: 'The XLX is wide and short: check the page height is 218 mm or less.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'top-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, drawFeed: 3400, travelFeed: 9000, speedPenDown: 25, speedPenUp: 75, penPosDown: 40, penPosUp: 60 },
      pen: { mechanism: 'servo', zFeed: 0, downDelay: 0.1, upDelay: 0.1, up: 60, down: 40, zMin: 0, zMax: 100, downIs: 'lower', minLift: 5 },
      accel: 1500,
    },
    {
      id: 'nextdraw-8511', typeId: 'nextdraw', name: 'NextDraw 8511 (Letter)', workArea: { width: 216, height: 279 }, tested: false, modelNumber: 8,
      verify: 'Model number 8 is NextDraw 8511 in the vendor Python API docs (bantam.tools/nd_py). Install the nextdraw Python package and confirm the model number against the vendor API page for your unit.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'top-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, drawFeed: 3400, travelFeed: 9000, speedPenDown: 25, speedPenUp: 75, penPosDown: 40, penPosUp: 60 },
      pen: { mechanism: 'servo', zFeed: 0, downDelay: 0.1, upDelay: 0.1, up: 60, down: 40, zMin: 0, zMax: 100, downIs: 'lower', minLift: 5 },
      accel: 1500,
    },
    {
      id: 'nextdraw-1117', typeId: 'nextdraw', name: 'NextDraw 1117 (Tabloid)', workArea: { width: 432, height: 279 }, tested: false, modelNumber: 9,
      verify: 'Model number 9 is NextDraw 1117 in the vendor Python API docs (bantam.tools/nd_py). Confirm the travel area: the numbers here are rounded.',
      defaults: { pathMode: 'optimised', ordering: 'nearest', crop: true, units: 'mm', origin: 'top-left', grouping: 'per-pen', files: 'single', bridgeGap: 0, closedStart: false, drawFeed: 3400, travelFeed: 9000, speedPenDown: 25, speedPenUp: 75, penPosDown: 40, penPosUp: 60 },
      pen: { mechanism: 'servo', zFeed: 0, downDelay: 0.1, upDelay: 0.1, up: 60, down: 40, zMin: 0, zMax: 100, downIs: 'lower', minLift: 5 },
      accel: 1500,
    },
  ];

  const typeOf = (id) => OUTPUT_MACHINE_TYPES.find((t) => t.id === id) || null;
  const modelsOf = (typeId) => OUTPUT_MACHINE_MODELS.filter((m) => m.typeId === typeId);
  const modelOf = (id) => OUTPUT_MACHINE_MODELS.find((m) => m.id === id) || null;

  const api = {
    OUTPUT_MACHINE_TYPES,
    OUTPUT_MACHINE_MODELS,
    GCODE_DEFAULTS,
    typeOf,
    modelsOf,
    modelOf,
    // a fresh, editable copy of a model's defaults-first settings (flat scalars only, so a shallow copy is a full copy)
    defaultsFor: (modelId) => { const m = modelOf(modelId); return Object.assign({}, m ? m.defaults : GCODE_DEFAULTS); },
  };

  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.OUTPUT_MACHINES = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w2-output */
