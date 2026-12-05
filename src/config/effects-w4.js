/*
 * Vectura Studio - Layer Effects config for wave 4, lane effects (Kaleidoscope, Sculpt brushes).
 * Extends Vectura.EFFECTS_CONFIG and Vectura.EFFECTS_UI in place, so the shared hub files stay untouched.
 * Loads after effects.js and effects-ui.js, before the kernels.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const CFG = (Vectura.EFFECTS_CONFIG = Vectura.EFFECTS_CONFIG || {});
  const UI = (Vectura.EFFECTS_UI = Vectura.EFFECTS_UI || {});
  const add = (arr, ...items) => { if (Array.isArray(arr)) items.forEach((i) => { if (!arr.includes(i)) arr.push(i); }); };

  add(CFG.types, 'kaleidoscope', 'sculpt');
  CFG.defaults = CFG.defaults || {};
  CFG.defaults.kaleidoscope = {
    mode: 'mirror', segments: 6, startAngle: 0, center: 'layer', cx: 0, cy: 0, twist: 0, squeeze: false, weld: true,
  };
  CFG.defaults.sculpt = { tool: 'push', radius: 25, strength: 70, strokes: [] };
  // Point budgets (the kernels pass the art through and the editor names the slider to move) and weld tolerances.
  CFG.kaleidoscope = {
    maxPointsTotal: 800000, previewMaxPointsTotal: 120000, stepMm: 1, weldTolMm: 0.005, collinearTolMm: 0.002, overlayReachMm: 90,
  };
  CFG.sculpt = {
    maxStrokes: 200, maxPointsPerStroke: 400, maxDabsPerStroke: 120, minSpacingMm: 0.8, maxPointOps: 120000000,
    radiusMax: 200, radiusMin: 2, dabSpacing: 0.25,
    push: 1, pull: 0.25, pinch: 0.3, swirl: 0.3,
  };
  CFG.ranges = CFG.ranges || {};
  CFG.ranges.kaleidoscope = {
    segments: { min: 2, max: 24, step: 1 },
    startAngle: { min: -180, max: 180, step: 0.5, unit: 'deg' },
    cx: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
    cy: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
    twist: { min: -90, max: 90, step: 0.5, unit: 'deg' },
  };
  CFG.ranges.sculpt = {
    radius: { min: 2, max: 200, step: 1, unit: 'mm', scale: 'mm' },
    strength: { min: 5, max: 100, step: 1, unit: '%' },
  };
  CFG.labels = CFG.labels || {};
  CFG.labels.kaleidoscope = 'Kaleidoscope';
  CFG.labels.sculpt = 'Sculpt';
  CFG.info = CFG.info || {};
  Object.assign(CFG.info, {
    'kaleidoscope.mode': 'Mirror flips every second wedge so the seams match. Rotate copies one wedge around. Pinwheel copies a curved blade around.',
    'kaleidoscope.segments': 'How many wedges fill the circle. Mirror needs an even number and rounds an odd one up.',
    'kaleidoscope.startAngle': 'Where the sampled wedge starts. Drag the wedge edge on the canvas.',
    'kaleidoscope.center': 'The wedges meet at the layer center, or at the page center.',
    'kaleidoscope.cx': 'Moves the wedge center sideways. Drag the center dot on the canvas.',
    'kaleidoscope.cy': 'Moves the wedge center up or down.',
    'kaleidoscope.twist': 'Curls the wedge edges into spiral blades. Used by Pinwheel.',
    'kaleidoscope.squeeze': 'On bends the whole drawing into one wedge. Off cuts the wedge out of the drawing.',
    'kaleidoscope.weld': 'On joins lines across the seams and removes doubled seam lines, so each line plots once.',
    'sculpt.tool': 'Push smears art along the drag. Pull draws art toward the brush. Pinch squeezes lines together across the drag. Swirl smears art around like wet ink.',
    'sculpt.radius': 'Brush size in millimeters.',
    'sculpt.strength': 'How hard the brush works on the art.',
  });
  if (UI.typeNames) { UI.typeNames.kaleidoscope = 'Kaleidoscope'; UI.typeNames.sculpt = 'Sculpt'; }
  if (UI.itemNames) { UI.itemNames.kaleidoscope = 'Kaleidoscope'; UI.itemNames.sculpt = 'Sculpt'; }
  if (UI.itemDescs) {
    UI.itemDescs.kaleidoscope = 'Wedge symmetry with welded seams';
    UI.itemDescs.sculpt = 'Push, pull, pinch and swirl brushes';
  }
  if (Array.isArray(UI.categories)) {
    const dist = UI.categories.find((c) => c.id === 'distort');
    const shape = UI.categories.find((c) => c.id === 'shape');
    if (shape) add(shape.items, 'kaleidoscope');
    if (dist) add(dist.items, 'sculpt');
  }
})();
