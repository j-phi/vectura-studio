/**
 * Effect drag work, counted (layer-effects F3). Count-based, never wall-clock: this box runs under heavy load.
 *
 * Recorded 2026-11 on a dense flowfield (seed 4242, 42.8k source vertices) with Ripple + Noise displace + Twist,
 * editing Ripple Amplitude:
 *   before F3: a drag frame handed 150,884 vertices to the kernels (largest single call 55,007);
 *              the release pass was one 251,269-vertex kernel call (706,350 in all).
 *   after F3:  a drag frame hands 86,797 (largest 29,010); the release pass moves the same 706,350 vertices
 *              but in calls of at most a few thousand, with a yield between them.
 * The guards below allow x1.5 over the "after" figures, so a regression back to the old tier fails.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const total = (paths) => paths.reduce((n, p) => n + p.length, 0);

const AFTER = { frameVertices: 86797, frameMaxCall: 29010, releaseVertices: 706350 };
const BEFORE = { frameVertices: 150884 };

describe('effect drag work', () => {
  let runtime; let V; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const mk = (type, params = {}) => { const e = E.create(type); e.params = { ...e.params, ...params }; return e; };
  const setup = () => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer('flowfield');
    const layer = engine.layers.find((l) => l.id === id);
    layer.params.seed = 4242;
    engine.generate(id);
    layer.effects = [mk('ripple', { amplitude: 1.2, wavelength: 6 }), mk('noise'), mk('twist', { angle: 30 })];
    return { engine, id, layer };
  };
  const counting = (fn) => {
    const c = { calls: 0, vertices: 0, max: 0 };
    const orig = {};
    ['ripple', 'noise', 'twist'].forEach((t) => {
      const d = E.get(t);
      orig[t] = d.apply;
      d.apply = function counted(paths, ...rest) {
        const n = total(paths);
        c.calls += 1; c.vertices += n; c.max = Math.max(c.max, n);
        return orig[t].call(this, paths, ...rest);
      };
    });
    try { fn(); } finally { ['ripple', 'noise', 'twist'].forEach((t) => { E.get(t).apply = orig[t]; }); }
    return c;
  };

  test('a drag frame hands the kernels far fewer vertices than the pre-F3 tier, within x1.5 of the recorded figure', () => {
    const { engine, id, layer } = setup();
    engine.regenerateEffects([id], { preview: true });
    let c;
    for (let i = 1; i <= 4; i += 1) {
      layer.effects[0].params.amplitude = 1.2 + 0.3 * i;
      c = counting(() => engine.regenerateEffects([id], { preview: true }));
    }
    expect(c.vertices).toBeLessThanOrEqual(AFTER.frameVertices * 1.5);
    expect(c.max).toBeLessThanOrEqual(AFTER.frameMaxCall * 1.5);
    expect(c.vertices).toBeLessThan(BEFORE.frameVertices * 0.95);
  }, 120000);

  test('the release pass runs in small kernel calls with the same total work, and the UI turns come between them', async () => {
    const { engine, id, layer } = setup();
    engine.regenerateEffects([id]);
    layer.effects[0].params.amplitude = 2.4;
    engine.regenerateEffects([id], { preview: true });
    const sync = counting(() => engine.regenerateEffects([id]));
    expect(sync.max).toBeGreaterThan(100000); // the unsliced pass is one huge call per stage

    layer.effects[0].params.amplitude = 2.7;
    engine.regenerateEffects([id], { preview: true });
    let turns = 0;
    const c = { calls: 0, vertices: 0, max: 0 };
    const orig = {};
    ['ripple', 'noise', 'twist'].forEach((t) => {
      const d = E.get(t);
      orig[t] = d.apply;
      d.apply = function counted(paths, ...rest) { const n = total(paths); c.calls += 1; c.vertices += n; c.max = Math.max(c.max, n); return orig[t].call(this, paths, ...rest); };
    });
    let finished = false;
    try {
      expect(engine.regenerateEffectsAsync([id], { onDone: () => { finished = true; } })).toBe(true);
      while (!finished && turns < 20000) { turns += 1; await new Promise((r) => setTimeout(r, 0)); }
    } finally { ['ripple', 'noise', 'twist'].forEach((t) => { E.get(t).apply = orig[t]; }); }
    expect(finished).toBe(true);
    expect(c.max).toBeLessThanOrEqual(12000);
    expect(c.max).toBeLessThan(sync.max / 8);
    expect(c.vertices).toBeLessThanOrEqual(AFTER.releaseVertices * 1.5);
    expect(c.calls).toBeGreaterThan(sync.calls * 10);
    expect(turns).toBeGreaterThan(10); // the browser got turns between the steps
  }, 180000);
});
