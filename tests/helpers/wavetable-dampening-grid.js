// Shared grid for the wavetable dampening parity golden (layer-effects 1B).
// The generator script and the parity test both use this, so the fixture is
// regenerable (scripts/gen-falloff-golden.js) without rebuilding old trees.
const crypto = require('crypto');
const { loadVecturaRuntime } = require('./load-vectura-runtime');

const BOUNDS = { width: 360, height: 240, m: 20, dW: 320, dH: 200, truncate: true };
const clone = (v) => JSON.parse(JSON.stringify(v));

const EDGE_MODES = ['none', 'left', 'right', 'both'];
const VERT_MODES = ['none', 'top', 'bottom', 'both'];
const FADES = [0, 40, 100];
const THRESHOLDS = [0, 30];
const FEATHERS = [0, 50];

const buildCases = () => {
  const cases = [];
  EDGE_MODES.forEach((mode) => FADES.forEach((fade) => THRESHOLDS.forEach((thr) => FEATHERS.forEach((fea) => {
    cases.push({ id: `edge-${mode}-f${fade}-t${thr}-s${fea}`, params: { edgeFadeMode: mode, edgeFade: fade, edgeFadeThreshold: thr, edgeFadeFeather: fea } });
  }))));
  VERT_MODES.forEach((mode) => FADES.forEach((fade) => THRESHOLDS.forEach((thr) => FEATHERS.forEach((fea) => {
    cases.push({ id: `vert-${mode}-f${fade}-t${thr}-s${fea}`, params: { verticalFadeMode: mode, verticalFade: fade, verticalFadeThreshold: thr, verticalFadeFeather: fea } });
  }))));
  const both = { edgeFadeMode: 'both', edgeFade: 60, edgeFadeThreshold: 30, edgeFadeFeather: 40, verticalFadeMode: 'both', verticalFade: 50, verticalFadeThreshold: 40, verticalFadeFeather: 20 };
  cases.push({ id: 'combo-both-horizontal', params: { ...both } });
  cases.push({ id: 'combo-left-top', params: { ...both, edgeFadeMode: 'left', verticalFadeMode: 'top' } });
  cases.push({ id: 'combo-right-bottom-dampen', params: { ...both, edgeFadeMode: 'right', verticalFadeMode: 'bottom', dampenExtremes: true } });
  cases.push({ id: 'combo-isometric', params: { ...both, lineStructure: 'isometric' } });
  cases.push({ id: 'combo-overlap', params: { ...both, overlapPadding: 3 } });
  cases.push({ id: 'combo-lineoffset', params: { ...both, lineOffset: 135 } });
  cases.push({ id: 'combo-invalid-modes', params: { ...both, edgeFadeMode: 'bogus', verticalFadeMode: 'bogus' } });
  cases.push({ id: 'combo-over-range', params: { ...both, edgeFade: 250, edgeFadeThreshold: -5, verticalFade: 130, verticalFeather: 400, verticalFadeFeather: 400 } });
  return cases;
};

const renderCase = (runtime, params) => {
  const { Algorithms, ALGO_DEFAULTS, SeededRNG, SimpleNoise } = runtime.window.Vectura;
  const p = {
    ...clone(ALGO_DEFAULTS.wavetable || {}),
    lines: 14,
    gap: 1,
    ...params,
  };
  p.noises = [{ ...clone(ALGO_DEFAULTS.wavetable.noises[0]), type: 'simplex', amplitude: 14, zoom: 0.02 }];
  const seed = 4242;
  return Algorithms.wavetable.generate(p, new SeededRNG(seed), new SimpleNoise(seed), BOUNDS) || [];
};

// Full-precision hash: any float change (even 1e-12) alters it.
const exactHash = (paths) => crypto.createHash('sha256')
  .update(JSON.stringify(paths.map((path) => path.map((pt) => [pt.x, pt.y]))))
  .digest('hex');

const computeGolden = async () => {
  const runtime = await loadVecturaRuntime();
  try {
    const out = {};
    buildCases().forEach((c) => {
      const paths = renderCase(runtime, c.params);
      out[c.id] = { paths: paths.length, points: paths.reduce((n, p) => n + p.length, 0), hash: exactHash(paths) };
    });
    return out;
  } finally {
    runtime.cleanup();
  }
};

module.exports = { buildCases, renderCase, exactHash, computeGolden, loadVecturaRuntime };
