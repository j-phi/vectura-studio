/**
 * Layer Effects pipeline budget (layer-effects W5/5C).
 *
 * Six effects (Ripple, Jitter, Twist, Taper, Noise displace, Mirror) on a ~50k-point layer.
 * The measured quantity is the effects-only regenerate (`engine.regenerateEffects`, i.e.
 * `generate(id, { effectsOnly: true })`): the algorithm must not run again. The wall-clock
 * budget is the first measurement x 1.5, recorded below; the point and count assertions are
 * machine independent and carry the real regression signal on a loaded box.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// First measurement on the 2-core build sandbox (median of 3 cold effects-only regenerates: 706, 836, 1049 ms; 64.7k output points).
const FIRST_MEASUREMENT_MS = 836;
const BUDGET_MS = Math.round(FIRST_MEASUREMENT_MS * 1.5);

const total = (paths) => (paths || []).reduce((n, p) => n + (Array.isArray(p) ? p.length : 0), 0);
const TYPES = ['ripple', 'jitter', 'twist', 'taper', 'noise', 'mirror'];

describe('Layer Effects pipeline budget', () => {
  let runtime; let V; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const dense = () => {
    const engine = new V.VectorEngine();
    // 100 wavy lines x 500 points = 50,000 source points.
    const lines = Array.from({ length: 100 }, (_, r) => Array.from({ length: 500 }, (_, i) => ({
      x: 10 + i * 0.56, y: 10 + r * 1.9 + Math.sin(i / 9 + r) * 2,
    })));
    const id = engine.addShapeLayer('Dense', lines);
    const layer = engine.layers.find((l) => l.id === id);
    engine.generate(id);
    layer.effects = TYPES.map((t) => E.create(t));
    return { engine, id, layer };
  };

  test('the fixture is a 50k-point layer carrying six effects', () => {
    const { layer } = dense();
    expect(total(layer.paths)).toBeGreaterThanOrEqual(50000);
    expect(layer.effects.map((e) => e.type)).toEqual(TYPES);
  });

  test(`effects-only regenerate of six effects stays within ${BUDGET_MS} ms (first measurement ${FIRST_MEASUREMENT_MS} ms x 1.5) and never re-runs the algorithm`, () => {
    const { engine, id, layer } = dense();
    const algo = V.Algorithms[layer.type];
    const orig = algo && algo.generate;
    let generated = 0;
    if (algo) algo.generate = (...a) => { generated += 1; return orig.apply(algo, a); };
    const samples = [];
    try {
      for (let i = 0; i < 3; i += 1) {
        layer._fxCache = {};
        const t0 = performance.now();
        engine.regenerateEffects([id]);
        samples.push(performance.now() - t0);
      }
    } finally { if (algo) algo.generate = orig; }
    expect(generated).toBe(0);
    expect(total(layer.paths)).toBeGreaterThan(0);
    samples.sort((a, b) => a - b);
    console.log(`effects pipeline: six effects, ${total(layer.paths)} output points, cold effects-only regenerate samples ${samples.map((x) => x.toFixed(0)).join(', ')} ms`);
    expect(samples[1], `samples ${samples.map((s) => s.toFixed(0)).join(', ')} ms`).toBeLessThanOrEqual(BUDGET_MS);
  }, 120000);

  test('a slider-drag preview stays in the fast-preview tier, the release pass is full quality', () => {
    const { engine, id, layer } = dense();
    engine.regenerateEffects([id]);
    const full = total(layer.paths);
    const cap = V.EFFECTS_CONFIG.adaptive.previewOutputPoints;
    // Dragging the Ripple amplitude: many preview frames, each bounded, none slower than a cold release.
    const ripple = layer.effects[0];
    for (let i = 0; i < 5; i += 1) {
      ripple.params.amplitude = 0.6 + i * 0.1;
      engine.regenerateEffects([id], { preview: true });
      expect(total(layer.paths)).toBeLessThanOrEqual(cap * 1.3);
    }
    const previewPts = total(layer.paths);
    engine.regenerateEffects([id], { preview: false });
    expect(total(layer.paths)).toBeGreaterThan(previewPts);
    expect(full).toBeGreaterThan(0);
  }, 120000);
});
