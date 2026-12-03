/**
 * Guided fill + pen-down hatching: parameter table and option lists (single source for the fill record,
 * the bucket panel params, the retarget map and the control surface; no defaults live in UI code).
 * Each row: [recordKey, paramKey, default].
 */
(function registerFillsGuidedConfig(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const PARAMS = Object.freeze([
    ['guidedStyle',   'fillGuidedStyle',   'engraving'],
    ['guideLayerId',  'fillGuideLayerId',  ''],
    ['guideReach',    'fillGuideReach',    30],
    ['guideStrength', 'fillGuideStrength', 1],
    ['guideTighten',  'fillGuideTighten',  0.6],
    ['guideWaviness', 'fillGuideWaviness', 0.5],
    ['guideSeed',     'fillGuideSeed',     1],
    ['penDown',        'fillPenDown',        'off'],
    ['penDownRound',   'fillPenDownRound',   'off'],
    ['penDownOutline', 'fillPenDownOutline', 'off'],
    ['penDownInset',   'fillPenDownInset',   0],
  ].map((row) => Object.freeze(row)));

  Vectura.FILLS_GUIDED_CONFIG = Object.freeze({
    PARAMS,
    STYLE_OPTIONS: Object.freeze([
      { value: 'engraving', label: 'Engraving' },
      { value: 'crosshatch', label: 'Curved crosshatch' },
      { value: 'woodgrain', label: 'Woodgrain' },
    ]),
    ON_OFF_OPTIONS: Object.freeze([{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]),
    // Fill types that accept the pen-down options.
    PEN_DOWN_TYPES: Object.freeze(['hatch', 'guided']),
    // Slider density -> spacing mm uses the same reference as pattern.js DENSITY_SPACING_REF.
    DENSITY_SPACING_REF: 16,
    MAX_LINES: 6000,
    MAX_POINTS: 400000,
    // Pen-down link tests stop after this many edge examinations; the remaining rows stay separate strokes.
    PEN_DOWN_MAX_CHECKS: 6000000,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FILLS_GUIDED_CONFIG;
}(typeof window !== 'undefined' ? window : globalThis));
