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

  test('topo: a Polygon base noise (a two-level mask, flat at small scale) becomes Simplex', () => {
    const noises = [{ id: 'n1', enabled: true, type: 'polygon', blend: 'add', amplitude: 1 }, { id: 'n2', enabled: true, type: 'polygon', blend: 'add', amplitude: 1 }];
    randomizeLayerParams({
      layer: { type: 'topo', params: {} },
      controls: { topo: [{ type: 'noiseList' }] },
      commonControls: [],
      topoNoiseDefs: [],
      ensureTopoNoises: () => noises,
      random: makeRandom(5),
    });
    expect(noises[0].type).toBe('simplex');
    expect(noises[1].type).toBe('polygon'); // only the base layer must carry a field
  });

  test('reactionDiffusion: custom Kill stays under the Gray-Scott growth line, line seeds do not overlap', () => {
    const dead = { pattern: 'custom', feed: 0.0645, kill: 0.07 };
    applyAlgorithmBias({ type: 'reactionDiffusion', params: dead }, makeRandom(1));
    expect(dead.kill).toBeLessThanOrEqual(Math.sqrt(0.0645) / 2 - 0.0645 + 0.004 + 1e-9);
    const alive = { pattern: 'custom', feed: 0.02, kill: 0.05 };
    applyAlgorithmBias({ type: 'reactionDiffusion', params: alive }, makeRandom(1));
    expect(alive.kill).toBe(0.05);
    const named = { pattern: 'maze', feed: 0.0645, kill: 0.07 };
    applyAlgorithmBias({ type: 'reactionDiffusion', params: named }, makeRandom(1));
    expect(named.kill).toBe(0.07); // a named pattern ignores Feed / Kill
    const lines = { pattern: 'maze', seedMode: 'line', seedCount: 10, seedSize: 5, resolution: 115 };
    applyAlgorithmBias({ type: 'reactionDiffusion', params: lines }, makeRandom(1));
    expect(lines.seedCount).toBeLessThanOrEqual(7);
    expect(lines.seedCount).toBeGreaterThanOrEqual(1);
  });

  test('marbling / conformal: the art offset stays inside the centred clip circle', () => {
    const m = { trayShape: 'circle', trayRadius: 32, artOffsetX: -108, artOffsetY: -80 };
    applyAlgorithmBias({ type: 'marbling', params: m }, makeRandom(1));
    expect(Math.hypot(m.artOffsetX, m.artOffsetY)).toBeLessThanOrEqual(16.5);
    const free = { trayShape: 'none', trayRadius: 32, artOffsetX: -108, artOffsetY: -80 };
    applyAlgorithmBias({ type: 'marbling', params: free }, makeRandom(1));
    expect(free.artOffsetX).toBe(-108);
    const c = { clip: 'disc', clipRadius: 51, offsetX: -101, offsetY: -16 };
    applyAlgorithmBias({ type: 'conformal', params: c }, makeRandom(1));
    expect(Math.hypot(c.offsetX, c.offsetY)).toBeLessThanOrEqual(26);
    const page = { clip: 'page', clipRadius: 51, offsetX: -101, offsetY: -16 };
    applyAlgorithmBias({ type: 'conformal', params: page }, makeRandom(1));
    expect(page.offsetX).toBe(-101);
  });

  test('spiralizer: a filled marker style keeps glyph count and fill density near the defaults', () => {
    const p = { renderStyle: 'triangles', markerFill: 'wave', fillDensity: 38.6, lineCount: 46, dotSpacing: 3 };
    applyAlgorithmBias({ type: 'spiralizer', params: p }, makeRandom(1));
    expect(p.fillDensity).toBeLessThanOrEqual(2);
    expect(p.lineCount).toBeLessThanOrEqual(40);
    expect(p.dotSpacing).toBeGreaterThanOrEqual(14);
    const lines = { renderStyle: 'line', markerFill: 'wave', fillDensity: 38.6, lineCount: 46, dotSpacing: 3 };
    applyAlgorithmBias({ type: 'spiralizer', params: lines }, makeRandom(1));
    expect(lines.fillDensity).toBe(38.6);
  });
});
