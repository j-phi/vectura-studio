/**
 * Time-sliced release pass (layer-effects F3). The sliced drain of Effects.applyListGen must equal the
 * synchronous Effects.applyList bit for bit (chunking only ever splits per-path work), and the engine's
 * regenerateEffectsAsync must leave the layer untouched until it swaps the finished geometry in.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const total = (paths) => paths.reduce((n, p) => n + p.length, 0);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('effects time-sliced release', () => {
  let runtime; let V; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const mk = (type, params = {}, extra = {}) => { const e = E.create(type); e.params = { ...e.params, ...params }; return Object.assign(e, extra); };
  const dense = (seed = 4242) => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer('flowfield');
    const layer = engine.layers.find((l) => l.id === id);
    layer.params.seed = seed;
    engine.generate(id);
    return { engine, id, layer };
  };
  const ctxFor = (paths) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    paths.forEach((p) => p.forEach((pt) => { minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y); }));
    const w = maxX - minX; const h = maxY - minY;
    return {
      space: 'local', anchor: { x: minX + w / 2, y: minY + h / 2 },
      bbox: { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h },
      R: Math.hypot(w, h) / 2, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5, captureStages: true,
    };
  };
  const drainSliced = (paths, list, ctx, points) => {
    const gen = E.applyListGen(paths, list, { ...ctx, slice: { points } });
    let yields = 0;
    let r = gen.next();
    while (!r.done) { yields += 1; r = gen.next(); }
    return { out: r.value, yields };
  };

  const chains = {
    'ripple + noise + twist': () => [mk('ripple', { amplitude: 1.2, wavelength: 7 }), mk('noise'), mk('twist', { angle: 40 })],
    'jitter + taper + ripple with a falloff and strength': () => [
      mk('jitter', { amount: 0.6 }), mk('taper', { amount: 35 }),
      mk('ripple', { amplitude: 0.8 }, { envelope: { strength: 70, falloffs: [{ id: 'f1', enabled: true, type: 'radial', from: 20, to: 90, shape: 'smooth' }] } }),
    ],
    'clip then ripple (a non-pointwise stage in the middle)': () => [mk('ripple', { amplitude: 1 }), mk('clip'), mk('twist', { angle: 25 })],
  };

  Object.entries(chains).forEach(([name, make]) => {
    test(`sliced drain equals the synchronous pass: ${name}`, () => {
      const { layer } = dense();
      const raw = layer._fxRaw.rawPaths;
      const ctx = ctxFor(raw);
      const list = make();
      const sync = E.applyList(raw, list, { ...ctx });
      const sliced = drainSliced(raw, list, ctx, 1500);
      expect(sliced.yields).toBeGreaterThan(20); // it really did step
      expect(sliced.out.paths).toEqual(sync.paths);
      expect(sliced.out.stages).toEqual(sync.stages);
    }, 120000);
  });

  test('a filled cache serves the synchronous pass the identical result (no recompute of the full-quality stages)', () => {
    const { layer } = dense();
    const raw = layer._fxRaw.rawPaths;
    const ctx = ctxFor(raw);
    const list = chains['ripple + noise + twist']();
    const cache = {};
    const sliced = drainSliced(raw, list, { ...ctx, cache }, 2000).out;
    const calls = [];
    const orig = E.get('ripple').apply;
    E.get('ripple').apply = (...a) => { calls.push(1); return orig(...a); };
    try {
      const again = E.applyList(raw, list, { ...ctx, cache });
      expect(calls.length).toBe(0);
      expect(again.paths).toBe(sliced.paths); // the cached final result, same array
    } finally { E.get('ripple').apply = orig; }
    // mutation proof: changing a param misses the cache and recomputes
    list[0].params = { ...list[0].params, amplitude: 2.2 };
    E.get('ripple').apply = (...a) => { calls.push(1); return orig(...a); };
    try {
      E.applyList(raw, list, { ...ctx, cache });
      expect(calls.length).toBe(1);
    } finally { E.get('ripple').apply = orig; }
  }, 120000);

  describe('engine.regenerateEffectsAsync', () => {
    const setup = () => {
      const ctx = dense();
      ctx.layer.effects = [mk('ripple', { amplitude: 1.2 }), mk('noise'), mk('twist', { angle: 30 })];
      ctx.engine.regenerateEffects([ctx.id]); // the full result of the first state
      ctx.layer.effects[0].params.amplitude = 2.4;
      ctx.engine.regenerateEffects([ctx.id], { preview: true }); // a drag frame
      return ctx;
    };
    const finalPaths = (seed) => {
      const { engine, id, layer } = dense(seed);
      layer.effects = [mk('ripple', { amplitude: 2.4 }), mk('noise'), mk('twist', { angle: 30 })];
      layer.effects[0].params.amplitude = 2.4;
      engine.regenerateEffects([id]);
      return layer.paths;
    };

    test('the layer keeps its preview geometry until the finished result swaps in, and the result equals the synchronous pass', async () => {
      const { engine, id, layer } = setup();
      const previewPaths = layer.paths;
      const previewPts = total(previewPaths);
      let done = 0;
      expect(engine.regenerateEffectsAsync([id], { onDone: () => { done += 1; } })).toBe(true);
      expect(engine.hasPendingEffects()).toBe(true);
      await tick(5);
      expect(layer.paths).toBe(previewPaths); // stale preview stays; nothing half-built is visible
      expect(done).toBe(0);
      for (let i = 0; i < 4000 && engine.hasPendingEffects(); i += 1) await tick(2);
      expect(done).toBe(1);
      expect(engine.hasPendingEffects()).toBe(false);
      expect(layer.paths).not.toBe(previewPaths);
      expect(total(layer.paths)).toBeGreaterThan(previewPts * 2);
      expect(layer.paths).toEqual(finalPaths(4242));
    }, 120000);

    test('flushPendingEffects finishes the job at once with the same result; a new regeneration supersedes it', async () => {
      const a = setup();
      expect(a.engine.regenerateEffectsAsync([a.id])).toBe(true);
      expect(a.engine.flushPendingEffects()).toBe(true);
      expect(a.engine.hasPendingEffects()).toBe(false);
      expect(a.layer.paths).toEqual(finalPaths(4242));
      await tick(30); // the cancelled timer never fires a second pass
      expect(a.layer.paths).toEqual(finalPaths(4242));

      const b = setup();
      let done = 0;
      b.engine.regenerateEffectsAsync([b.id], { onDone: () => { done += 1; } });
      b.engine.regenerateEffects([b.id]);
      expect(b.engine.hasPendingEffects()).toBe(false);
      await tick(30);
      expect(done).toBe(0);
      expect(b.layer.paths).toEqual(finalPaths(4242));
    }, 120000);

    test('small layers decline (the caller then runs the synchronous pass)', () => {
      const engine = new V.VectorEngine();
      const id = engine.addLayer('harmonograph');
      const layer = engine.layers.find((l) => l.id === id);
      engine.generate(id);
      layer.effects = [mk('ripple')];
      engine.regenerateEffects([id]);
      expect(engine.regenerateEffectsAsync([id])).toBe(false);
      expect(engine.hasPendingEffects()).toBe(false);
    });
  });
});
