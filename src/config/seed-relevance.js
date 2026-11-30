/*
 * Seed relevance (wave 1, foundation). Says whether the Seed changes an algorithm's output with its current
 * settings, built on ParamSchema's `seedRelevant` / `seedAffectsOutput`. Only declare a type when the answer is
 * clear: an undeclared type is treated as "the seed matters", so the dice are never greyed by mistake.
 *
 *   Vectura.SeedRelevance.evaluate('spirograph', params) -> { known: true, affects: false, ids: [] }
 *   Vectura.SeedRelevance.NOTE                           -> the line shown in the seed row
 *
 * A declaration is a list of ParamSchema defs; give a def `seedRelevant: (params) => boolean` for each setting
 * that makes the output depend on the seed. Add `noiseStack: true` when the layer's Noise Rack feeds the shape.
 */
(function registerSeedRelevance(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const NOTE = 'This result is exact math, so the seed has no effect.';

  const DECLARATIONS = {
    // Pure closed-form curves: no rng, no noise stack.
    spirograph: [],
    lissajous: [],
    // The dash gap jitter is the only rng draw in the harmonograph.
    harmonograph: [{ id: 'gapRandomness', seedRelevant: (p) => Number(p.gapRandomness) > 0 }],
  };

  const cache = new Map();
  const schemaFor = (type) => {
    if (cache.has(type)) return cache.get(type);
    const PS = Vectura.ParamSchema;
    let schema = null;
    if (PS && Object.prototype.hasOwnProperty.call(DECLARATIONS, type)) {
      schema = PS.create([{ id: 'seed', role: 'seed' }].concat(DECLARATIONS[type].map((d) => ({ ...d }))));
    }
    cache.set(type, schema);
    return schema;
  };

  /** `known:false` means "no declaration": callers must treat the seed as live. */
  const evaluate = (type, params) => {
    const schema = schemaFor(type);
    if (!schema) return { known: false, affects: true, ids: [] };
    const res = schema.seedAffectsOutput(params || {});
    return { known: true, affects: res.affects, ids: res.ids };
  };

  Vectura.SEED_RELEVANCE = DECLARATIONS;
  Vectura.SeedRelevance = { evaluate, NOTE, declaredTypes: () => Object.keys(DECLARATIONS) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.SeedRelevance;
}(typeof window !== 'undefined' ? window : globalThis));
