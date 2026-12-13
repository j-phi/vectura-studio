/**
 * Vectura Studio - Isometric Voxel Field: per-group fill-style parameters.
 *
 * Each face group (top, left, right, shadow) can run a library fill style. The style's own controls
 * (dot size, wave amplitude, maze seed ...) are stored on the layer with the group name as a prefix:
 * `shadowDotLength`, `topWaveFrequency`. The record key the pattern engine reads is the same name
 * without the prefix (`dotLength`, `waveFrequency`).
 *
 * This file owns the list of record keys and their defaults. The panel shows only the controls the
 * shared fill capability table (Vectura.FillPanel.FILL_CAPS) lists for the group's style. Labels,
 * ranges and option lists come from Vectura.UI.FillControlSurface.VARIANT_CONTROLS, so a new library
 * control reaches this panel when its record key is added here.
 *
 * Every default reproduces the output the engine gives when the key is absent (a saved file from
 * before these controls existed). tests/unit/iso-voxel-fill-params.test.js guards that.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});

  const GROUPS = Object.freeze(['top', 'left', 'right', 'shadow']);

  // [record key, default] for the paint-bucket records. Same defaults as buildFillRecord, except where the engine's own
  // value for an absent key differs (contourSimplify, spiralTightness): a saved file without these keys must draw as before.
  const BASE = [
    ['amplitude', 1], ['waveSmoothing', 1], ['waveFrequency', 1],
    ['dotLength', 0], ['dotRotation', 0], ['dotPattern', 'brick'], ['dotShape', 'circle'], ['dotJitter', 0],
    ['axes', 3], ['polyTile', 'grid'], ['polyPadding', 0], ['polyRotation', 0], ['polyRotationStep', 0], ['polyScale', 1],
    ['spiralTightness', 0], ['spiralDirection', 'cw'], ['radialSkip', 0],
    ['contourDirection', 'inset'], ['contourStepVariance', 0], ['contourSimplify', 0], ['contourCenterPadding', 0],
    ['truchetTileSet', 'quarter-arcs'], ['truchetTileSize', 6], ['truchetSeed', 1], ['truchetRotations', 4],
    ['mazeCellSize', 5], ['mazeAlgorithm', 'dfs'], ['mazeBranchBias', 0.5], ['mazeSeed', 1], ['mazeWallMode', 'walls'],
    ['stripeBandWidth', 4], ['stripeGap', 2], ['stripeAngle', 0], ['stripePrimary', 'hatch'], ['stripeSecondary', 'none'], ['stripeSecondaryDensity', 2],
    ['weavePattern', 'plain'], ['weaveStrandWidth', 1.5], ['weaveGap', 0.3], ['weaveAngle', 0], ['weaveOver', 1], ['weaveUnder', 1],
  ];
  // Record keys whose defaults live in the Fills A and Fills B config tables (single source for those).
  const FROM_TABLES = [
    'dashLength', 'dashGap', 'dashStagger', 'triInset', 'lineFlowScale', 'lineFlowSwing', 'lineFlowSeed',
    'shapeSeed', 'stippleBias', 'starPoints', 'starStep', 'starTwist', 'chordStep', 'waveForm', 'wavePhase', 'waveCross',
  ];
  const external = new Map();
  [Vectura.FILLS_B_CONFIG, Vectura.FILLS_W3A_CONFIG].forEach((cfg) => {
    (cfg?.PARAMS || []).forEach(([rec, , def]) => external.set(rec, def));
  });
  const PARAMS = Object.freeze(
    BASE.concat(FROM_TABLES.filter((k) => external.has(k)).map((k) => [k, external.get(k)])).map((row) => Object.freeze(row)),
  );
  const RECORD_KEYS = Object.freeze(PARAMS.map(([k]) => k));

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // Layer-param key for one group and record key: ('shadow', 'dotLength') -> 'shadowDotLength'.
  const paramKey = (group, recKey) => `${group}${cap(recKey)}`;
  // Record key for a fill-surface control id: 'fillDotLength' -> 'dotLength'.
  const recKeyOfControl = (controlId) => (/^fill[A-Z]/.test(controlId) ? controlId.charAt(4).toLowerCase() + controlId.slice(5) : null);

  // The pattern-engine record fields one group carries. Absent keys are skipped so the engine keeps its own value.
  const recordFields = (params, group) => {
    const out = {};
    if (!params) return out;
    PARAMS.forEach(([rec]) => {
      const v = params[paramKey(group, rec)];
      if (v !== undefined && v !== null && !(typeof v === 'number' && !Number.isFinite(v))) out[rec] = v;
    });
    return out;
  };

  const defaults = {};
  GROUPS.forEach((g) => PARAMS.forEach(([rec, def]) => { defaults[paramKey(g, rec)] = def; }));
  const algo = Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS.isoVoxel;
  if (algo) Object.keys(defaults).forEach((k) => { if (!(k in algo)) algo[k] = defaults[k]; });

  Vectura.ISO_VOXEL_FILL = Object.freeze({ GROUPS, PARAMS, RECORD_KEYS, DEFAULTS: Object.freeze(defaults), paramKey, recKeyOfControl, recordFields });
})();
