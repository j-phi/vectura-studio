/**
 * Layer Effects performance guards (layer-effects W2/2E).
 *
 * Count-based, never wall-clock ratios (this box runs under heavy parallel load).
 * Baseline = what the 1A pipeline did: a fixed 0.5 mm resample for every
 * displacing effect (Effects.resamplePaths(raw, 0.5)), measured in-test on the
 * same raw geometry. Pinned from the 1A measurement: a dense flowfield grew
 * from ~22k to ~429k points with Ripple + Noise + Twist.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const total = (paths) => paths.reduce((n, p) => n + p.length, 0);
const anchorTotal = (paths) => paths.reduce((n, p) => n + ((p.meta && p.meta.anchors) ? p.meta.anchors.length : 0), 0);
const lineLen = (paths) => paths.reduce((s, p) => {
  let l = 0;
  for (let i = 1; i < p.length; i += 1) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return s + l;
}, 0);
const ctxFor = (paths) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  const w = maxX - minX; const h = maxY - minY;
  return {
    space: 'local', anchor: { x: minX + w / 2, y: minY + h / 2 },
    bbox: { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h },
    R: Math.hypot(w, h) / 2, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5,
  };
};

describe('Layer Effects performance', () => {
  let runtime; let V; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const mk = (type, params = {}) => { const e = E.create(type); e.params = { ...e.params, ...params }; return e; };
  const denseLayer = () => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer('flowfield');
    const layer = engine.layers.find((l) => l.id === id);
    layer.params.seed = 4242;
    engine.generate(id);
    return { engine, id, layer };
  };

  test('adaptive resample stays within ~4x of the input and far below the fixed 0.5 mm baseline', () => {
    const { engine, id, layer } = denseLayer();
    const raw = layer._fxRaw.rawPaths;
    const input = total(raw);
    const fixedBaseline = total(E.resamplePaths(raw, 0.5));
    layer.effects = [mk('ripple'), mk('noise'), mk('twist')];
    engine.regenerateEffects([id]);
    const out = total(layer.paths);
    expect(fixedBaseline).toBeGreaterThan(input * 8); // the 1A blow-up this unit removes
    expect(out).toBeLessThanOrEqual(input * 4.5);
    expect(out).toBeLessThan(fixedBaseline * 0.5);
    // Output leaves as compact bezier anchors, fewer than the input vertex count x 3.
    expect(anchorTotal(layer.paths)).toBeGreaterThan(0);
    expect(anchorTotal(layer.paths)).toBeLessThanOrEqual(input * 3);
  });

  test('editing the last effect re-runs only that effect (prefix cache) and matches a cold run', () => {
    const { engine, id, layer } = denseLayer();
    layer.effects = [mk('ripple'), mk('noise'), mk('twist')];
    engine.regenerateEffects([id]);
    const calls = { ripple: 0, noise: 0, twist: 0 };
    const restores = [];
    Object.keys(calls).forEach((type) => {
      const def = E.get(type);
      const orig = def.apply;
      def.apply = function counted(...a) { calls[type] += 1; return orig.apply(this, a); };
      restores.push(() => { def.apply = orig; });
    });
    try {
      layer.effects[2].params.angle = 60;
      engine.regenerateEffects([id]);
      expect(calls).toEqual({ ripple: 0, noise: 0, twist: 1 });
      const cachedOut = JSON.stringify(layer.paths.map((p) => p.map((q) => [q.x, q.y])));
      // Mutation proof: drop the cache and every effect runs again.
      layer._fxCache = {};
      engine.regenerateEffects([id]);
      expect(calls).toEqual({ ripple: 1, noise: 1, twist: 2 });
      const coldOut = JSON.stringify(layer.paths.map((p) => p.map((q) => [q.x, q.y])));
      expect(cachedOut).toBe(coldOut);
      // Editing the first effect invalidates the whole chain.
      layer.effects[0].params.amplitude = 1;
      engine.regenerateEffects([id]);
      expect(calls).toEqual({ ripple: 2, noise: 2, twist: 3 });
    } finally { restores.forEach((r) => r()); }
  });

  test('drag preview is capped and cheaper; the release pass restores full quality deterministically', () => {
    const { engine, id, layer } = denseLayer();
    // New Flowfield layers are born with Curves on (d6b2585), and the layer's own fit carries bezier
    // anchors even in a draft frame. This test is about the effect stage's anchors (the post-effect
    // fit the preview skips), so take the layer fit out of the picture.
    layer.params.curves = false;
    engine.generate(id);
    layer.effects = [mk('ripple')];
    engine.regenerateEffects([id]);
    const full = JSON.stringify(layer.paths.map((p) => p.map((q) => [q.x, q.y])));
    const fullPts = total(layer.paths);
    engine.regenerateEffects([id], { preview: true });
    const prevPts = total(layer.paths);
    expect(prevPts).toBeLessThan(fullPts * 0.8);
    expect(anchorTotal(layer.paths)).toBe(0); // draft stays a plain polyline
    engine.regenerateEffects([id]);
    expect(JSON.stringify(layer.paths.map((p) => p.map((q) => [q.x, q.y])))).toBe(full);
    expect(anchorTotal(layer.paths)).toBeGreaterThan(0);
  });

  test('effect-only edits never run the algorithm', () => {
    const { engine, id, layer } = denseLayer();
    layer.effects = [mk('ripple')];
    engine.regenerateEffects([id]);
    const algo = V.Algorithms.flowfield;
    const orig = algo.generate;
    let n = 0;
    algo.generate = (...a) => { n += 1; return orig.apply(algo, a); };
    try {
      layer.effects[0].params.amplitude = 2;
      engine.regenerateEffects([id]);
      engine.regenerateEffects([id], { preview: true });
      expect(n).toBe(0);
      engine.generate(id); // mutation proof: a normal generate does run it
      expect(n).toBe(1);
    } finally { algo.generate = orig; }
  });

  test('segments outside the falloff and along an axis-aligned ripple are not subdivided', () => {
    const paths = [[{ x: 0, y: 0 }, { x: 0, y: 40 }], [{ x: 10, y: 0 }, { x: 50, y: 0 }]];
    expect(total(E.resamplePaths(paths, 1, { weight: () => 0 }))).toBe(4);
    const alongY = E.resamplePaths(paths, 1, { axis: 'x' });
    expect(alongY[0]).toHaveLength(2); // vertical segment: x never changes
    expect(alongY[1].length).toBeGreaterThan(30);
    const ctx = ctxFor(paths);
    const out = E.applyList(paths, [mk('ripple', { direction: 'x', amplitude: 1, wavelength: 8 })], ctx).paths;
    expect(out[0].length).toBeLessThanOrEqual(3);
  });

  test('zero amplitude / angle effects do not densify; strength 0 is a no-op', () => {
    const paths = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]];
    const ctx = ctxFor(paths);
    expect(E.applyList(paths, [mk('ripple', { amplitude: 0 })], ctx).paths[0]).toHaveLength(2);
    expect(E.applyList(paths, [mk('twist', { angle: 0 })], ctx).paths[0]).toHaveLength(2);
    const off = mk('ripple'); off.envelope.strength = 0;
    expect(E.applyList(paths, [off], ctx).paths[0]).toHaveLength(2);
  });

  test('bezier output tracks the true ripple curve and keeps source corners sharp', () => {
    const sq = [[{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 60 }, { x: 0, y: 60 }, { x: 0, y: 0 }]];
    const ctx = ctxFor(sq);
    const out = E.applyList(sq, [mk('ripple', { direction: 'y', amplitude: 1.5, wavelength: 9 })], ctx).paths[0];
    const anchors = out.meta.anchors;
    expect(anchors.length).toBeLessThan(out.length);
    expect(anchors.filter((a) => a.corner).length).toBeGreaterThanOrEqual(3); // square corners survive
    // Every sampled vertex lies within the fit tolerance of the flattened bezier chain.
    const cfg = V.EFFECTS_CONFIG.adaptive;
    const flat = [];
    const cubic = (a, b, c, d, t) => { const s = 1 - t; return { x: s * s * s * a.x + 3 * s * s * t * b.x + 3 * s * t * t * c.x + t * t * t * d.x, y: s * s * s * a.y + 3 * s * s * t * b.y + 3 * s * t * t * c.y + t * t * t * d.y }; };
    for (let i = 0; i < anchors.length - 1; i += 1) {
      const a = anchors[i]; const b = anchors[i + 1];
      for (let k = 0; k <= 24; k += 1) flat.push(cubic(a, a.out || a, b.in || b, b, k / 24));
    }
    let worst = 0;
    out.forEach((pt) => {
      let best = Infinity;
      flat.forEach((f) => { best = Math.min(best, Math.hypot(f.x - pt.x, f.y - pt.y)); });
      worst = Math.max(worst, best);
    });
    expect(worst).toBeLessThanOrEqual(cfg.fitTolMm * 1.5 + 0.05);
    expect(lineLen([out])).toBeGreaterThan(240);
  });

  test('smoke ceiling: the dense three-effect pass finishes (generous, load-proof)', () => {
    const { engine, id, layer } = denseLayer();
    layer.effects = [mk('ripple'), mk('noise'), mk('twist')];
    const t0 = performance.now();
    engine.regenerateEffects([id]);
    expect(performance.now() - t0).toBeLessThan(15000);
  });
});
