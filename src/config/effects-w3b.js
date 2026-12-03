/*
 * Vectura Studio - Layer Effects config for wave 3, lane effects-b (Follow path, Duplicator).
 * Extends Vectura.EFFECTS_CONFIG and Vectura.EFFECTS_UI in place, so the shared hub files stay untouched.
 * Loads after effects.js and effects-ui.js, before the kernels.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const CFG = (Vectura.EFFECTS_CONFIG = Vectura.EFFECTS_CONFIG || {});
  const UI = (Vectura.EFFECTS_UI = Vectura.EFFECTS_UI || {});
  const add = (arr, ...items) => { if (Array.isArray(arr)) items.forEach((i) => { if (!arr.includes(i)) arr.push(i); }); };

  add(CFG.types, 'followpath', 'duplicator');
  CFG.defaults = CFG.defaults || {};
  CFG.defaults.followpath = {
    mode: 'repeat', guide: 'wave', guideLayerId: '', guideSize: 70, guideX: 0, guideY: 0,
    count: 8, start: 0, end: 100, align: true, rotate: 0, scaleStart: 30, scaleEnd: 30, offset: 0,
    stretch: 'fit', flip: false,
  };
  CFG.defaults.duplicator = {
    count: 5, dx: 8, dy: 0, rotate: 0, scale: 100, pivot: 'layer', keepOriginal: true, penStep: 0,
    varMove: 0, varRotate: 0, varScale: 0,
  };
  // Follow path: wave guide proportions, guide sampling, and the point budgets. Duplicator: point budgets.
  CFG.followPath = { waveAmp: 0.12, wavePeriods: 2, guideSamples: 240, spiralTurns: 3, maxPointsTotal: 800000, previewMaxPointsTotal: 120000 };
  CFG.duplicator = { maxPointsTotal: 800000, previewMaxPointsTotal: 120000 };
  CFG.ranges = CFG.ranges || {};
  CFG.ranges.followpath = {
    guideSize: { min: 10, max: 200, step: 1, unit: '%' },
    guideX: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
    guideY: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
    count: { min: 1, max: 200, step: 1 },
    start: { min: 0, max: 100, step: 1, unit: '%' },
    end: { min: 0, max: 100, step: 1, unit: '%' },
    rotate: { min: -180, max: 180, step: 1, unit: 'deg' },
    scaleStart: { min: 5, max: 400, step: 1, unit: '%' },
    scaleEnd: { min: 5, max: 400, step: 1, unit: '%' },
    offset: { min: -100, max: 100, step: 0.5, unit: 'mm', scale: 'mm' },
  };
  CFG.ranges.duplicator = {
    count: { min: 1, max: 100, step: 1 },
    dx: { min: -150, max: 150, step: 0.5, unit: 'mm', scale: 'mm' },
    dy: { min: -150, max: 150, step: 0.5, unit: 'mm', scale: 'mm' },
    rotate: { min: -180, max: 180, step: 0.5, unit: 'deg' },
    scale: { min: 20, max: 200, step: 0.5, unit: '%' },
    penStep: { min: 0, max: 8, step: 1 },
    varMove: { min: 0, max: 50, step: 0.5, unit: 'mm', scale: 'mm' },
    varRotate: { min: 0, max: 90, step: 0.5, unit: 'deg' },
    varScale: { min: 0, max: 50, step: 0.5, unit: '%' },
  };
  CFG.labels = CFG.labels || {};
  CFG.labels.followpath = 'Follow path';
  CFG.labels.duplicator = 'Duplicator';
  CFG.info = CFG.info || {};
  Object.assign(CFG.info, {
    'followpath.mode': 'Repeat places copies of the whole drawing along the guide. Bend wraps the drawing so it follows the guide.',
    'followpath.guide': 'The path to follow. Pick a shape, or Layer to use the longest path of another layer.',
    'followpath.guideSize': 'Length of the built-in guide, as a percent of the page width.',
    'followpath.guideX': 'Moves the built-in guide sideways from the page center.',
    'followpath.guideY': 'Moves the built-in guide up or down from the page center.',
    'followpath.count': 'How many copies sit along the guide.',
    'followpath.start': 'Where on the guide the first copy sits, or the bend starts, as a percent of its length.',
    'followpath.end': 'Where on the guide the last copy sits, or the bend ends, as a percent of its length.',
    'followpath.align': 'On turns each copy to face along the guide. Off keeps every copy upright.',
    'followpath.rotate': 'Extra turn added to every copy.',
    'followpath.scaleStart': 'Size of the first copy, as a percent of the drawing.',
    'followpath.scaleEnd': 'Size of the last copy. Sizes change smoothly in between.',
    'followpath.offset': 'Slides the result sideways from the guide, in millimeters.',
    'followpath.stretch': 'Fit squeezes the drawing’s width to the chosen stretch of the guide. Keep leaves its length as it is.',
    'followpath.flip': 'Puts the drawing on the other side of the guide.',
    'duplicator.count': 'How many extra copies to make.',
    'duplicator.dx': 'How far each copy moves right of the one before it, in millimeters.',
    'duplicator.dy': 'How far each copy moves down from the one before it, in millimeters.',
    'duplicator.rotate': 'How far each copy turns more than the one before it.',
    'duplicator.scale': 'Each copy is this percent of the size of the one before it.',
    'duplicator.pivot': 'Turning and scaling happen around the layer’s center, or around the page center.',
    'duplicator.keepOriginal': 'Off removes the original and keeps only the copies.',
    'duplicator.penStep': 'Moves each copy this many pens along the document’s pen list. Zero keeps the pen.',
    'duplicator.varMove': 'Random extra shift for each copy, up to this many millimeters. Use Seed to re-roll.',
    'duplicator.varRotate': 'Random extra turn for each copy, up to this many degrees.',
    'duplicator.varScale': 'Random extra size change for each copy, up to this percent.',
  });
  if (UI.typeNames) { UI.typeNames.followpath = 'Follow path'; UI.typeNames.duplicator = 'Duplicator'; }
  if (UI.itemNames) { UI.itemNames.followpath = 'Follow path'; UI.itemNames.duplicator = 'Duplicator'; }
  if (UI.itemDescs) {
    UI.itemDescs.followpath = 'Repeats or bends art along a path';
    UI.itemDescs.duplicator = 'Copies with cumulative steps';
  }
  if (Array.isArray(UI.categories)) {
    const dist = UI.categories.find((c) => c.id === 'distort');
    const shape = UI.categories.find((c) => c.id === 'shape');
    if (dist) add(dist.items, 'followpath');
    if (shape) add(shape.items, 'duplicator');
  }
})();
