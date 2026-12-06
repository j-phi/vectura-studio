/**
 * Drift guard for src/config/noise-relevance.js (w5). The config says which per-noise controls matter for a
 * noise type or an algorithm; this test samples the real evaluator and asserts "relevant <=> output changes".
 * If someone adds a type or changes noise-rack.js `evaluate` without updating the config, this fails.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));

describe('NoiseRelevance vs the noise-rack sampler', () => {
  let runtime; let V; let NR; let types;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    NR = V.NoiseRelevance;
    types = (V.UI.ControlDefsData.WAVE_NOISE_OPTIONS || []).map((o) => o.value);
    if (!types.includes('value-smooth')) types.push('value-smooth'); // legacy type the evaluator still reads
  });
  afterAll(() => runtime.cleanup());

  const layer = (type, extra = {}) => ({ ...V.NoiseRack.baseLayerShape(), type, ...extra });
  const evaluator = () => V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(7), seed: 7 });
  const GRID = (() => {
    const pts = [];
    for (let i = 0; i < 14; i += 1) for (let j = 0; j < 14; j += 1) pts.push([-2.9 + i * 0.43, -2.9 + j * 0.47]);
    return pts;
  })();
  const sample = (def) => { const r = evaluator(); return GRID.map(([x, y]) => r.evaluate(x, y, def)); };
  const differs = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 1e-9);

  const PERTURB = { seed: 37, patternScale: 2.3, warpStrength: 2.1, cellularScale: 2.7, cellularJitter: 0.3, stepsCount: 9 };

  test('the option list is read and every type is exercised', () => {
    expect(types.length).toBeGreaterThan(25);
    expect(types).toContain('simplex');
    expect(types).toContain('image');
  });

  test('per-type keys: relevant <=> the evaluator output changes', () => {
    const failures = [];
    types.forEach((type) => {
      if (type === 'image') return; // needs image data; covered below
      Object.entries(PERTURB).forEach(([key, value]) => {
        const changed = differs(sample(layer(type)), sample(layer(type, { [key]: value })));
        const relevant = NR.controlRelevant(key, { type }, {});
        if (changed !== relevant) failures.push(`${type}.${key}: output changes=${changed}, config relevant=${relevant}`);
      });
    });
    expect(failures).toEqual([]);
  });

  test('the groups in the config only name real types', () => {
    const known = new Set(types);
    Object.entries(NR.TYPE_KEY_GROUPS).forEach(([key, group]) => {
      group.forEach((t) => expect([key, t, known.has(t)]).toEqual([key, t, true]));
    });
  });

  test('image type: Tile Mode changes the output (wrap vs clamp); the per-type keys do not', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i += 1) { data[i * 4] = i * 16; data[i * 4 + 1] = 255 - i * 16; data[i * 4 + 2] = (i * 37) % 255; data[i * 4 + 3] = 255; }
    V.NOISE_IMAGES = { ...(V.NOISE_IMAGES || {}), 'drift-img': { width: 4, height: 4, data } };
    const img = (extra = {}) => layer('image', { imageId: 'drift-img', ...extra });
    expect(differs(sample(img({ tileMode: 'off' })), sample(img({ tileMode: 'grid' })))).toBe(true);
    expect(NR.controlRelevant('tileMode', { type: 'image' }, { algo: 'isoVoxel' })).toBe(true);
    Object.entries(PERTURB).forEach(([key, value]) => {
      expect([key, differs(sample(img()), sample(img({ [key]: value })))]).toEqual([key, false]);
      expect(NR.controlRelevant(key, { type: 'image' }, {})).toBe(false);
    });
  });

  test('tilePadding is never read by the evaluator', () => {
    types.forEach((type) => {
      if (type === 'image') return;
      expect([type, differs(sample(layer(type)), sample(layer(type, { tilePadding: 0.3 })))]).toEqual([type, false]);
      expect([type, differs(sample(layer(type)), sample(layer(type, { tileMode: 'grid' })))]).toEqual([type, false]);
    });
  });

  test('blend: the first layer is unchanged for every blend option (guards the first-layer rule)', () => {
    const opts = (V.UI.ControlDefsData.WAVE_NOISE_BLEND_OPTIONS || []).map((o) => o.value);
    expect(opts.length).toBeGreaterThan(4);
    opts.forEach((blend) => {
      [-0.8, 0, 0.35, 1].forEach((value) => {
        expect(V.NoiseRack.combineBlend({ combined: undefined, value, blend })).toBe(value);
      });
    });
    // ...and a later layer does depend on its blend.
    expect(V.NoiseRack.combineBlend({ combined: 0.5, value: 0.4, blend: 'add' }))
      .not.toBe(V.NoiseRack.combineBlend({ combined: 0.5, value: 0.4, blend: 'subtract' }));
    // The config rule agrees.
    const noises = [{ enabled: true, type: 'simplex' }, { enabled: true, type: 'simplex' }];
    expect(NR.controlRelevant('blend', noises[0], { noises, index: 0 })).toBe(false);
    expect(NR.controlRelevant('blend', noises[1], { noises, index: 1 })).toBe(true);
  });

  test('HIDDEN_BY_DESIGN: the documented exceptions still change output (so they stay a conscious choice)', () => {
    const hidden = NR.HIDDEN_BY_DESIGN.flatMap((h) => h.keys);
    expect(hidden).toEqual(expect.arrayContaining(['octaves', 'lacunarity', 'gain', 'freq']));
    NR.HIDDEN_BY_DESIGN.forEach((h) => expect(String(h.reason).length).toBeGreaterThan(10));
    const r = evaluator();
    const at = (o, extra = {}) => GRID.map(([x, y]) => r.sampleScalar(x * 4, y * 4, layer('ridged', { zoom: 0.03, octaves: o, ...extra })));
    expect(differs(at(1), at(3))).toBe(true); // octaves loop for non-fbm types, UI shows them only for fbm
  });

  describe('Tile Mode per algorithm', () => {
    const bounds = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
    const gen = (type, tileMode) => {
      const A = V.Algorithms || V.AlgorithmRegistry;
      const base = clone(V.ALGO_DEFAULTS[type]);
      const noises = [layer('simplex', { amplitude: 4, zoom: 0.02, tileMode, tilePadding: 0 })];
      const p = { ...base, seed: 4242, posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0, smoothing: 0, simplify: 0, noises };
      return pathSignature(A[type].generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), bounds) || []);
    };

    test('wavetable applies Tile Mode to simplex; isoVoxel ignores it', () => {
      expect(NR.TILE_ALGOS).toContain('wavetable');
      expect(NR.TILE_ALGOS).not.toContain('isoVoxel');
      expect(gen('wavetable', 'off')).not.toBe(gen('wavetable', 'grid'));
      expect(gen('isoVoxel', 'off')).toBe(gen('isoVoxel', 'grid'));
    });
  });
});
