/**
 * Deep-audit F7 / F15 / F16 / F24 on the pure Randomize helper (no app, no engine).
 */
const { randomizeLayerParams, applyAlgorithmBias } = require('../../src/ui/randomization-utils.js');

const makeRandom = (seed = 1) => {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
};

const NOISE_DEFS = [
  { key: 'blend', type: 'select', options: ['add', 'subtract', 'multiply', 'max', 'min', 'hatch-dark', 'hatch-light'].map((value) => ({ value })) },
  { key: 'amplitude', type: 'range', min: -2, max: 4, step: 0.05 },
];
const COMMON = [
  { id: 'smoothing', type: 'range', min: 0, max: 1, step: 0.05 },
  { id: 'simplify', type: 'range', min: 0, max: 1, step: 0.05 },
  { id: 'curves', type: 'checkbox' },
];

describe('Randomize helper (deep-audit)', () => {
  test('F24: output controls (smoothing/simplify/curves) are left alone like presets leave them', () => {
    const rng = makeRandom(5);
    for (let i = 0; i < 40; i++) {
      const layer = { type: 'spiral', params: { loops: 10, smoothing: 0.35, simplify: 0.2, curves: true } };
      randomizeLayerParams({
        layer,
        controls: { spiral: [{ id: 'loops', type: 'range', min: 1, max: 150, step: 1 }] },
        commonControls: COMMON,
        random: rng,
      });
      expect(layer.params.smoothing).toBe(0.35);
      expect(layer.params.simplify).toBe(0.2);
      expect(layer.params.curves).toBe(true);
    }
  });

  test.each(['terrain', 'rainfall'])('F24: %s noise stack is randomized like the other algorithms', (type) => {
    const rng = makeRandom(9);
    const noises = [{ id: 'n1', enabled: true, type: 'simplex', blend: 'add', amplitude: 1 }];
    const layer = { type, params: { noises } };
    let ensured = 0;
    randomizeLayerParams({
      layer,
      controls: { [type]: [{ type: 'noiseList' }] },
      commonControls: [],
      waveNoiseDefs: NOISE_DEFS,
      ensureWavetableNoises: () => { ensured += 1; return noises; },
      random: rng,
    });
    expect(ensured).toBe(1);
    expect(noises[0].amplitude).not.toBe(1);
  });

  test('F7: flowfield Randomize keeps minSteps/minLength below what the traces can reach', () => {
    const rng = makeRandom(11);
    for (let i = 0; i < 200; i++) {
      const params = {
        maxSteps: 20 + Math.floor(rng() * 580),
        stepLen: 0.5 + rng() * 29.5,
        minSteps: 2 + Math.floor(rng() * 198),
        minLength: Math.floor(rng() * 200),
      };
      applyAlgorithmBias({ type: 'flowfield', params }, rng);
      expect(params.minSteps).toBeLessThanOrEqual(Math.max(2, Math.floor(params.maxSteps * 0.25)));
      expect(params.minLength).toBeLessThanOrEqual(params.maxSteps * params.stepLen * 0.2 + 1e-9);
    }
  });

  test('F15: polyhedron never ends with faces, edges and vertices all off', () => {
    const params = { showFaces: false, showEdges: false, showVertices: false };
    applyAlgorithmBias({ type: 'polyhedron', params }, makeRandom(2));
    expect([params.showFaces, params.showEdges, params.showVertices].some((v) => v !== false)).toBe(true);
  });

  test('F15: randomExclude keeps the STL mesh source out of select draws', () => {
    const rng = makeRandom(3);
    for (let i = 0; i < 100; i++) {
      const layer = { type: 'topoform', params: { sourceMode: 'sphere' } };
      randomizeLayerParams({
        layer,
        controls: { topoform: [{ id: 'sourceMode', type: 'select', options: [{ value: 'sphere' }, { value: 'stlMesh' }], randomExclude: ['stlMesh'] }] },
        commonControls: [],
        random: rng,
      });
      expect(layer.params.sourceMode).toBe('sphere');
    }
  });

  test('F16: the first topo noise layer never gets a blend that needs a field underneath, nor a flat weight', () => {
    const rng = makeRandom(17);
    for (let i = 0; i < 300; i++) {
      const noises = [{ id: 'n1', enabled: true, type: 'simplex', blend: 'hatch-dark', amplitude: 0.01 }];
      randomizeLayerParams({
        layer: { type: 'topo', params: {} },
        controls: { topo: [{ type: 'noiseList' }] },
        commonControls: [],
        topoNoiseDefs: NOISE_DEFS,
        ensureTopoNoises: () => noises,
        random: rng,
      });
      expect(['add', 'subtract']).toContain(noises[0].blend);
      expect(Math.abs(noises[0].amplitude)).toBeGreaterThanOrEqual(0.4);
    }
  });
});
