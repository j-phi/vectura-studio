const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('Vectura.InfluenceMaps store', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const makeLayer = () => ({ params: {} });
  const dims = { widthMm: 100, heightMm: 80, cellSizeMm: 1 };

  test('a layer without maps samples as null and has no generator accessor', () => {
    const layer = makeLayer();
    expect(V.InfluenceMaps.sample(layer, 'density', 5, 5)).toBeNull();
    expect(V.InfluenceMaps.forGenerator(layer.params)).toBeNull();
    expect(V.InfluenceMaps.getField({ params: { influenceMaps: undefined } })).toBeNull();
  });

  test('paint, commit and JSON round-trip preserve samples', () => {
    const layer = makeLayer();
    const f = V.InfluenceMaps.ensure(layer, dims);
    V.InfluenceMaps.paint(f, 'density', [{ x: 20, y: 20 }, { x: 60, y: 20 }], { radiusMm: 6, strength: 1, mode: 'set', value: 1 });
    V.InfluenceMaps.paint(f, 'angle', [{ x: 20, y: 50 }, { x: 60, y: 50 }], { radiusMm: 6, strength: 1, mode: 'set' });
    V.InfluenceMaps.commit(layer, f);
    const reloaded = { params: JSON.parse(JSON.stringify(layer.params)) };
    expect(V.InfluenceMaps.sample(reloaded, 'density', 40, 20)).toBeGreaterThan(0.95);
    expect(V.InfluenceMaps.sample(reloaded, 'density', 40, 70)).toBeLessThan(0.01);
    // Angle painted along +x reads back near 0 rad with high confidence.
    expect(Math.abs(V.InfluenceMaps.sample(reloaded, 'angle', 40, 50))).toBeLessThan(0.1);
    expect(V.InfluenceMaps.strength(reloaded, 'angle', 40, 50)).toBeGreaterThan(0.9);
    expect(V.InfluenceMaps.strength(reloaded, 'angle', 40, 5)).toBe(0);
    expect(reloaded.params.influenceMaps.v).toBe(1);
  });

  test('subtract and smooth modes change the channel', () => {
    const layer = makeLayer();
    const f = V.InfluenceMaps.ensure(layer, dims);
    const pts = [{ x: 50, y: 40 }];
    V.InfluenceMaps.paint(f, 'density', pts, { radiusMm: 8, strength: 1, mode: 'set', value: 1 });
    const before = f.sample('density', 50, 40);
    V.InfluenceMaps.paint(f, 'density', pts, { radiusMm: 8, strength: 1, mode: 'subtract' });
    expect(f.sample('density', 50, 40)).toBeLessThan(before);
    V.InfluenceMaps.paint(f, 'density', [{ x: 54, y: 40 }], { radiusMm: 10, strength: 1, mode: 'set', value: 1 });
    const edge = f.sample('density', 62, 40); // on the steep falloff
    V.InfluenceMaps.paint(f, 'density', [{ x: 62, y: 40 }], { radiusMm: 12, strength: 1, mode: 'smooth' });
    expect(f.sample('density', 62, 40)).not.toBeCloseTo(edge, 4);
  });

  test('stroke undo snapshot restores the exact pre-stroke field', () => {
    const layer = makeLayer();
    const f = V.InfluenceMaps.ensure(layer, dims);
    V.InfluenceMaps.paint(f, 'density', [{ x: 30, y: 30 }], { radiusMm: 6, strength: 1, mode: 'set', value: 0.6 });
    const snap = V.InfluenceMaps.beginStroke(f);
    const ref = f.serialize();
    V.InfluenceMaps.paint(f, 'density', [{ x: 10, y: 10 }, { x: 80, y: 60 }], { radiusMm: 9, strength: 1, mode: 'add' });
    V.InfluenceMaps.paint(f, 'angle', [{ x: 10, y: 10 }, { x: 80, y: 60 }], { radiusMm: 9, strength: 1, mode: 'set' });
    expect(f.serialize()).not.toEqual(ref);
    V.InfluenceMaps.cancelStroke(f, snap);
    expect(f.serialize()).toEqual(ref);
  });

  test('a document written by params clone keeps a stale cache honest (new doc object re-deserializes)', () => {
    const layer = makeLayer();
    const f = V.InfluenceMaps.ensure(layer, dims);
    V.InfluenceMaps.paint(f, 'density', [{ x: 30, y: 30 }], { radiusMm: 6, strength: 1, mode: 'set', value: 1 });
    V.InfluenceMaps.commit(layer, f);
    const older = clone(layer.params);
    V.InfluenceMaps.clearChannel(f, 'density');
    V.InfluenceMaps.commit(layer, f);
    expect(V.InfluenceMaps.sample(layer, 'density', 30, 30)).toBeLessThan(0.01);
    expect(V.InfluenceMaps.sample({ params: older }, 'density', 30, 30)).toBeGreaterThan(0.95);
  });

  test('a corrupt or newer document is ignored, not thrown', () => {
    expect(V.InfluenceMaps.getField({ params: { influenceMaps: { v: 1, field: { v: 1, junk: true } } } })).toBeNull();
    expect(V.InfluenceMaps.getField({ params: { influenceMaps: { v: 99, field: {} } } })).toBeNull();
  });
});

describe('Flowfield consumes influence maps', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const run = (extra = {}, seed = 11) => {
    const p = { ...clone(V.ALGO_DEFAULTS.flowfield), density: 150, maxSteps: 40, chaos: 0, ...extra, seed };
    return V.Algorithms.flowfield.generate(p, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
  };
  const withMap = (paint) => {
    const layer = { params: {} };
    const f = V.InfluenceMaps.ensure(layer, { widthMm: 320, heightMm: 220, cellSizeMm: 2 });
    paint(f);
    V.InfluenceMaps.commit(layer, f);
    return clone(layer.params);
  };

  test('no map (and an empty map) is byte-identical to the legacy output', () => {
    const base = pathSignature(run());
    expect(pathSignature(run({ influenceMaps: undefined }))).toBe(base);
    const empty = withMap(() => {});
    expect(pathSignature(run(empty))).toBe(base);
  });

  test('a painted angle map bends the flow toward the painted direction', () => {
    const params = withMap((f) => {
      V.InfluenceMaps.paint(f, 'angle', [{ x: 0, y: 110 }, { x: 320, y: 110 }], { radiusMm: 300, strength: 1, softness: 0, mode: 'set' });
      // second pass over the whole sheet so strength is ~1 everywhere
      V.InfluenceMaps.paint(f, 'angle', [{ x: 0, y: 50 }, { x: 320, y: 50 }], { radiusMm: 300, strength: 1, softness: 0, mode: 'set' });
    });
    const plain = run();
    const painted = run(params);
    expect(pathSignature(painted)).not.toBe(pathSignature(plain));
    // Painted +x everywhere: net displacement of each path leans along +x.
    const dirs = painted.filter((p) => p.length > 5).map((p) => p[p.length - 1].x - p[0].x);
    const mean = dirs.reduce((a, b) => a + b, 0) / dirs.length;
    expect(mean).toBeGreaterThan(0);
    const dy = painted.filter((p) => p.length > 5).map((p) => Math.abs(p[p.length - 1].y - p[0].y));
    expect(dy.reduce((a, b) => a + b, 0) / dy.length).toBeLessThan(3);
  });

  test('a painted density map adds seeds only inside the painted area', () => {
    const params = withMap((f) => {
      V.InfluenceMaps.paint(f, 'density', [{ x: 80, y: 110 }], { radiusMm: 40, strength: 1, softness: 0, mode: 'set', value: 1 });
    });
    const plain = run();
    const painted = run(params);
    expect(painted.length).toBeGreaterThan(plain.length);
    // Base paths come first and are unchanged.
    expect(pathSignature(painted.slice(0, plain.length))).toBe(pathSignature(plain));
    const starts = painted.slice(plain.length).map((p) => p[0]);
    expect(starts.length).toBeGreaterThan(5);
    starts.forEach((s) => expect(Math.hypot(s.x - 80, s.y - 110)).toBeLessThanOrEqual(41));
  });
});
