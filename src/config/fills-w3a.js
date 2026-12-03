/**
 * w3-fills-a: fade fill, 2D fill styles, wave cap, movable centre and shared lattice.
 * Parameter table and option lists. Single source for the fill record, the bucket panel params, the retarget
 * map and the control surface. Each row: [recordKey, paramKey, default].
 * This file extends Vectura.FILLS_GUIDED_CONFIG.PARAMS so the existing record / panel / retarget code,
 * which already walks that table, carries the new fields with no extra edits.
 */
(function registerFillsW3aConfig(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const PARAMS = Object.freeze([
    // Fade fill (density ramp along an axis; any fill type)
    ['fadeOn',    'fillFadeOn',    'off'],
    ['fadeStart', 'fillFadeStart', 100],
    ['fadeEnd',   'fillFadeEnd',   0],
    ['fadeBias',  'fillFadeBias',  0],
    ['fadeAx',    'fillFadeAx',    null],
    ['fadeAy',    'fillFadeAy',    null],
    ['fadeBx',    'fillFadeBx',    null],
    ['fadeBy',    'fillFadeBy',    null],
    // Movable centre and shared lattice
    ['centerX',     'fillCenterX',     null],
    ['centerY',     'fillCenterY',     null],
    ['sameCentre',  'fillSameCentre',  'off'],
    // 2D fill styles
    ['shapeSeed',   'fillShapeSeed',   1],
    ['starPoints',  'fillStarPoints',  8],
    ['starStep',    'fillStarStep',    3],
    ['starTwist',   'fillStarTwist',   4],
    ['chordStep',   'fillChordStep',   5],
    ['stippleBias', 'fillStippleBias', 0],
    // Capped wave
    ['waveForm',  'fillWaveForm',  'smooth'],
    ['wavePhase', 'fillWavePhase', 0],
    ['waveCross', 'fillWaveCross', 'off'],
  ].map((row) => Object.freeze(row)));

  const prior = Vectura.FILLS_GUIDED_CONFIG || {};
  Vectura.FILLS_GUIDED_CONFIG = Object.freeze({
    ...prior,
    PARAMS: Object.freeze([...(prior.PARAMS || []), ...PARAMS]),
  });

  Vectura.FILLS_W3A_CONFIG = Object.freeze({
    PARAMS,
    // New fill types (ids) handled by Vectura.FillsW3A. Labels appear in the Fill type grid.
    TYPE_OPTIONS: Object.freeze([
      { value: 'concentric', label: 'Concentric' },
      { value: 'wave2d',     label: 'Wave (capped)' },
      { value: 'organic',    label: 'Organic stipple' },
      { value: 'rays',       label: 'Rays' },
      { value: 'scribble2d', label: 'Scribble line' },
      { value: 'hilbert',    label: 'Hilbert curve' },
      { value: 'chords',     label: 'Archimedean chords' },
      { value: 'octagram',   label: 'Octagram spiral' },
    ]),
    // Fill types whose geometry is built around a centre (these use fillCenterX / fillCenterY).
    CENTRE_TYPES: Object.freeze(['concentric', 'rays', 'hilbert', 'chords', 'octagram', 'scribble2d']),
    // Hatch-family types that can be anchored to one global lattice.
    LATTICE_TYPES: Object.freeze(['hatch', 'vhatch', 'dhatch45', 'dhatch135', 'crosshatch', 'xcrosshatch', 'wave2d']),
    ON_OFF_OPTIONS: Object.freeze([{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]),
    WAVE_FORM_OPTIONS: Object.freeze([
      { value: 'smooth', label: 'Smooth' },
      { value: 'zigzag', label: 'Zigzag' },
      { value: 'square', label: 'Square' },
      { value: 'noise',  label: 'Noise' },
    ]),
    // Budgets. Over a budget the generator raises spacing or lowers detail and names the Density control.
    MAX_PATHS: 6000,
    MAX_POINTS: 300000,
    MAX_STIPPLE: 20000,
    HILBERT_MAX_ORDER: 8,
    WAVE_CAP_MARGIN: 0.96,
    FADE_MAX_SAMPLES: 600000,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FILLS_W3A_CONFIG;
}(typeof window !== 'undefined' ? window : globalThis));
