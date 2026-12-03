/**
 * w3-fills-b: tone-from-fill-colour, Flow lines, Triangles, Honeycomb, Dashes and Layered flow hatch.
 * Single source for the fill record, the bucket panel params, the retarget map and the control surface.
 * Each PARAMS row: [recordKey, paramKey, default]. No defaults live in UI code.
 */
(function registerFillsBConfig(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const LAYER_THRESHOLDS = [0, 0.3, 0.6, 0.85];
  const LAYER_ANGLES = [0, 30, -30, 90];

  const layerRows = [];
  for (let k = 1; k <= 4; k += 1) {
    layerRows.push([`flowLayer${k}Thr`, `fillFlowLayer${k}Thr`, LAYER_THRESHOLDS[k - 1]]);
    layerRows.push([`flowLayer${k}Angle`, `fillFlowLayer${k}Angle`, LAYER_ANGLES[k - 1]]);
    layerRows.push([`flowLayer${k}Pen`, `fillFlowLayer${k}Pen`, 0]);
  }

  const PARAMS = Object.freeze([
    ['toneFromColor', 'fillToneFromColor', 'off'],
    ['toneGrey',      'fillToneGrey',      0.5],
    ['dashLength',    'fillDashLength',    3],
    ['dashGap',       'fillDashGap',       1.5],
    ['dashStagger',   'fillDashStagger',   0.5],
    ['triInset',      'fillTriInset',      0],
    ['lineFlowScale', 'fillLineFlowScale', 40],
    ['lineFlowSwing', 'fillLineFlowSwing', 70],
    ['lineFlowSeed',  'fillLineFlowSeed',  1],
    ['flowLayerCount', 'fillFlowLayerCount', 3],
    ...layerRows,
  ].map((row) => Object.freeze(row)));

  Vectura.FILLS_B_CONFIG = Object.freeze({
    PARAMS,
    // New fill types (value, label). The panel appends them to the bucket variant list.
    TYPE_OPTIONS: Object.freeze([
      { value: 'flowlines',  label: 'Flow lines' },
      { value: 'triangles',  label: 'Triangles' },
      { value: 'honeycomb',  label: 'Honeycomb' },
      { value: 'dashes',     label: 'Dashes' },
      { value: 'flowlayers', label: 'Layered flow hatch' },
    ]),
    ON_OFF_OPTIONS: Object.freeze([{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]),
    // Fill types that take the tone-from-colour switch (spacing comes from the Density slider).
    TONE_TYPES: Object.freeze([
      'hatch', 'vhatch', 'dhatch45', 'dhatch135', 'crosshatch', 'xcrosshatch', 'wave', 'wavelines', 'zigzag',
      'dots', 'stipple', 'radial', 'spiral', 'meander', 'triaxial', 'polygonal', 'scribble', 'voronoi',
      'flowlines', 'triangles', 'honeycomb', 'dashes', 'flowlayers',
    ]),
    // Tone: spacing x (1 + (MAX_SPACING_FACTOR - 1) * grey / EMPTY_GREY); grey >= EMPTY_GREY draws nothing.
    MAX_SPACING_FACTOR: 10,
    EMPTY_GREY: 0.95,
    // Shapes of the new lattices, relative to the spacing the Density slider gives.
    HONEY_RADIUS_FACTOR: 1.2,
    TRIANGLE_HEIGHT_FACTOR: 1.5,
    // Streamline tracer.
    FLOW_STEP_FACTOR: 0.5,      // trace step = spacing x this
    FLOW_STOP_FACTOR: 0.55,     // a line stops closer than spacing x this to another line
    FLOW_SEED_FACTOR: 0.98,
    FLOW_MAX_LINES: 6000,
    FLOW_MAX_POINTS: 300000,
    // Lattice budgets (points, dash pieces).
    MAX_POINTS: 400000,
    MAX_DASHES: 60000,
    MAX_LAYERS: 4,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FILLS_B_CONFIG;
}(typeof window !== 'undefined' ? window : globalThis));
