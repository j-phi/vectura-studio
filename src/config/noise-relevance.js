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

  /** `known:false` means "no declaration": callers must treat the noise as live. */
  const evaluate = (type, params) => {
    const rule = Object.prototype.hasOwnProperty.call(DECLARATIONS, type) ? DECLARATIONS[type] : null;
    if (!rule) return { known: false, applies: true, note: '' };
    let applies = true;
    try { applies = Boolean(rule.applies(params || {})); } catch (_) { applies = true; }
    return { known: true, applies, note: rule.note };
  };

  Vectura.NOISE_RELEVANCE = DECLARATIONS;
  Vectura.NoiseRelevance = {
    evaluate,
    declaredTypes: () => Object.keys(DECLARATIONS),
    activateParams: (type) => JSON.parse(JSON.stringify((DECLARATIONS[type] && DECLARATIONS[type].activate) || {})),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.NoiseRelevance;
}(typeof window !== 'undefined' ? window : globalThis));
