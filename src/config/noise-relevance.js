/*
 * Noise relevance (punchlist w4). Says whether a layer's Noise Rack (`params.noises`) changes the output with
 * the current settings. Declare a type only when its algorithm reads the rack in some modes and skips it in
 * all others. An undeclared type is treated as "noise always applies", so its rack always shows.
 *
 *   Vectura.NoiseRelevance.evaluate('cellMosaic', params) -> { known: true, applies: false, note: '...' }
 *
 * The algorithm panel reads this rule: when `applies` is false it hides the Noise section and "Add noise". If
 * the layer already has noise, the panel keeps the data and shows `note` in place of the rack instead.
 * `activate` is a params patch that makes the rule apply (used by tests and tooling, never by the panel).
 *
 * Control level (w5): `controlRelevant(key, noise, ctx)` says whether one per-noise control changes the
 * output. The Noise Rack panel hides irrelevant controls. It never resets or deletes their values.
 *   ctx = { algo, params, noises, index }   (missing fields mean "unknown": the control stays visible)
 * This file is the single source for the per-type key groups that drive the control `showIf` rules.
 */
(function registerNoiseRelevance(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const isNoiseChannel = (v) => /^noise-\d+$/.test(String(v || ''));

  const DECLARATIONS = {
    // cell-mosaic.js buildField: only the 'noise' Size Field reads p.noises.
    cellMosaic: {
      applies: (p) => p.sizeField === 'noise',
      activate: { sizeField: 'noise' },
      note: 'Noise is hidden because Size Field is not Noise. Set Size Field to Noise to show and edit it.',
    },
    // truchet.js: the rack is built only for the 'noise' Placement Field.
    truchet: {
      applies: (p) => p.placement === 'noise',
      activate: { placement: 'noise' },
      note: 'Noise is hidden because Placement Field is not Noise Rack. Set Placement Field to Noise Rack to show and edit it.',
    },
    // moire.js: Perspective Tunnel returns before the rack is built.
    moire: {
      applies: (p) => p.moireMode !== 'tunnel',
      activate: { moireMode: 'curtain' },
      note: 'Noise is hidden because Moire Mode is Perspective Tunnel. Set Moire Mode to Curtain to show and edit it.',
    },
    // halftone.js: only Glyph Mode builds the noise field, and only Noise Channel sources sample it.
    halftone: {
      applies: (p) => p.glyphMode === true
        && [p.glyphSizeSource, p.glyphAngleSource, p.glyphAspectSource].some(isNoiseChannel),
      activate: { glyphMode: true, glyphSizeSource: 'noise-1' },
      note: 'Noise is hidden because no glyph source uses it. Turn on Glyph Mode and set a Size, Angle or Aspect Source to a Noise Channel to show and edit it.',
    },
    // topoform.js buildMesh: the rack feeds only an enabled Noise Displace modifier (its own noises win when set).
    topoform: {
      applies: (p) => Array.isArray(p.meshModifiers)
        && p.meshModifiers.some((m) => m && m.type === 'displace' && m.enabled !== false),
      activate: { meshModifiers: [{ id: 'displace-1', type: 'displace', enabled: true, amount: 2, scale: 0.03, seed: 0, noises: [] }] },
      note: 'Noise is hidden because no Noise Displace modifier is on. Add or enable one in Modifiers to show and edit it.',
    },
  };


  // ---- Point Waves (noise type 'pointWave') -------------------------------------------------------------
  // The type reads page millimetres and its own source list. POINT_WAVE_KEYS matter only for that type;
  // POINT_WAVE_IGNORED_KEYS are generic rack keys it never reads, so their controls hide for it.
  // `pointWaveKeyRelevant(key, noiseType)` answers for one control: true for any other key.
  const POINT_WAVE_KEYS = [
    'waveSourceCount', 'waveSources', 'waveArrangement', 'waveArrangeRadius', 'waveArrangeRotation',
    'waveJitter', 'waveform', 'waveAttenuation',
  ];
  const POINT_WAVE_IGNORED_KEYS = [
    'zoom', 'freq', 'angle', 'shiftX', 'shiftY', 'tileMode', 'tilePadding', 'patternScale', 'warpStrength',
    'octaves', 'lacunarity', 'gain',
  ];
  const pointWaveKeyRelevant = (key, noiseType) => {
    const isPointWave = (noiseType || 'simplex') === 'pointWave';
    if (POINT_WAVE_KEYS.includes(key)) return isPointWave;
    if (POINT_WAVE_IGNORED_KEYS.includes(key)) return !isPointWave;
    return true;
  };

  /** `known:false` means "no declaration": callers must treat the noise as live. */
  const evaluate = (type, params) => {
    const rule = Object.prototype.hasOwnProperty.call(DECLARATIONS, type) ? DECLARATIONS[type] : null;
    if (!rule) return { known: false, applies: true, note: '' };
    let applies = true;
    try { applies = Boolean(rule.applies(params || {})); } catch (_) { applies = true; }
    return { known: true, applies, note: rule.note };
  };


  // ---- Control-level relevance (w5) ----------------------------------------------------------------
  // Evidence: src/core/noise-rack.js `evaluate` (per-type keys) and `combineBlend` (first layer).
  const PATTERN_TYPES = [
    'stripes', 'marble', 'checker', 'zigzag', 'ripple', 'spiral', 'crosshatch',
    'pulse', 'swirl', 'radial', 'weave', 'moire', 'sawtooth', 'dunes',
  ];
  // Keys whose effect depends on the noise type. A type outside the group ignores the key.
  const TYPE_KEY_GROUPS = {
    patternScale: [...PATTERN_TYPES, 'triangle', 'polygon'],
    warpStrength: [...PATTERN_TYPES, 'triangle', 'warp', 'domain'],
    cellularScale: ['cellular', 'voronoi', 'crackle'],
    cellularJitter: ['cellular', 'voronoi', 'crackle'],
    stepsCount: ['steps', 'facet'],
    seed: ['steps', 'value', 'value-smooth', 'perlin', 'radial'],
  };
  // Algorithms that run their own applyTile on every noise type (Tile Mode and Tile Padding matter there).
  // Everywhere else Tile Mode matters only for the image type and Tile Padding never matters.
  const TILE_ALGOS = ['wavetable', 'rainfall', 'spiral', 'topo', 'rasterPlane'];
  // Algorithms whose combine starts from a base value, so Blend matters on the first noise too.
  const BLEND_BASE = {
    flowfield: (p) => !!p && p.baseFlow !== undefined && p.baseFlow !== null && p.baseFlow !== 'none',
  };
  // Controls that stay hidden although they have an effect. Not drift: do not "fix" without Jay.
  const HIDDEN_BY_DESIGN = [
    // Wave and Topo lists show the three only for Fractal. The Flowfield, Grid, Phylla and Petalis-drift lists
    // (and so svgDistort and the Noise displace effect) always show them: every sampler there passes the layer
    // to sampleScalar, so they change the output on Fractal and, through the octave loop, on other types.
    { keys: ['octaves', 'lacunarity', 'gain'], reason: 'sampleScalar loops octaves for non-fbm types, but the Wave and Topo lists show them only for Fractal; at octaves 1 lacunarity and gain are no-ops.' },
  ];

  const typeUsesKey = (key, type) => {
    const group = TYPE_KEY_GROUPS[key];
    return !group || group.includes(type);
  };

  const isEffectiveLayer = (n) => !!n && n.enabled !== false && n.type !== 'imageSource';

  const blendRelevant = (noise, ctx) => {
    const c = ctx || {};
    const base = BLEND_BASE[c.algo];
    if (base) { try { if (base(c.params)) return true; } catch (_) { return true; } }
    if (!Array.isArray(c.noises) || !Number.isInteger(c.index)) return true;
    // combineBlend returns the value unchanged while nothing is combined yet, so Blend matters only when an
    // enabled, non-imageSource layer comes before this one.
    return c.noises.slice(0, c.index).some(isEffectiveLayer);
  };

  /** True when the control `key` can change the output for this noise layer and context. */
  const controlRelevant = (key, noise, ctx) => {
    const n = noise || {};
    const c = ctx || {};
    if (key === 'blend') return blendRelevant(n, c);
    if (key === 'tileMode') return n.type === 'image' || !c.algo || TILE_ALGOS.includes(c.algo);
    if (key === 'tilePadding') return !c.algo || TILE_ALGOS.includes(c.algo);
    if (Object.prototype.hasOwnProperty.call(TYPE_KEY_GROUPS, key)) return typeUsesKey(key, n.type);
    return true;
  };

  Vectura.NOISE_RELEVANCE = DECLARATIONS;
  Vectura.NoiseRelevance = {
    evaluate,
    controlRelevant,
    typeUsesKey,
    PATTERN_TYPES,
    TYPE_KEY_GROUPS,
    TILE_ALGOS,
    BLEND_BASE,
    HIDDEN_BY_DESIGN,
    declaredTypes: () => Object.keys(DECLARATIONS),
    POINT_WAVE_KEYS,
    POINT_WAVE_IGNORED_KEYS,
    pointWaveKeyRelevant,
    activateParams: (type) => JSON.parse(JSON.stringify((DECLARATIONS[type] && DECLARATIONS[type].activate) || {})),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.NoiseRelevance;
}(typeof window !== 'undefined' ? window : globalThis));
