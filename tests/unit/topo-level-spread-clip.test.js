/*
 * Topo: levelSpread / levelOffset (the Wave Interference level controls), clipShape / clipRadius
 * (circular clip) and bounds in the noise evaluate meta. A linear-ramp stub rack (value = world x)
 * turns every contour into a vertical line at x = threshold, so the level formula is checked exactly.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Topo level spread / offset / circle clip', () => {
  let runtime;
  let V;
  let realCreate;
  let seenMeta;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    realCreate = V.NoiseRack.createEvaluator;
  });
  afterAll(() => {
    V.NoiseRack.createEvaluator = realCreate;
    runtime.cleanup();
  });
  afterEach(() => { V.NoiseRack.createEvaluator = realCreate; });

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false };
  const params = (extra) => ({ ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.topo)), seed: 3, ...extra });
  const gen = (extra, b = bounds) =>
    V.AlgorithmRegistry.topo.generate(params(extra), new V.SeededRNG(3), new V.SimpleNoise(3), b);
  const useRamp = () => {
    seenMeta = null;
    V.NoiseRack.createEvaluator = () => ({
      evaluate: (x, y, def, meta) => { seenMeta = meta; return meta.worldX; },
      sampleScalar: (x, y, def, meta) => meta.worldX,
    });
  };
  const signature = (paths) => JSON.stringify(paths.map((q) => [q.meta, q.map((pt) => [pt.x, pt.y])]));
  // Contour x positions (vertical lines), one per level, sorted.
  const levelXs = (extra) => {
    useRamp();
    const byLevel = new Map();
    gen({ resolution: 40, noises: [{ type: 'simplex', amplitude: 1 }], ...extra }).forEach((q) => {
      byLevel.set(q.meta.level, q[0].x);
    });
    return [...byLevel.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  };

  test('defaults are 100 % spread, 0 offset, page clip', () => {
    const d = V.ALGO_DEFAULTS.topo;
    expect([d.levelSpread, d.levelOffset, d.clipShape, d.clipRadius]).toEqual([100, 0, 'rect', 80]);
  });

  test('spread 100 / offset 0 is byte-identical to leaving the keys out', () => {
    const plain = params({});
    delete plain.levelSpread; delete plain.levelOffset; delete plain.clipShape; delete plain.clipRadius;
    const legacy = V.AlgorithmRegistry.topo.generate(plain, new V.SeededRNG(3), new V.SimpleNoise(3), bounds);
    expect(signature(gen({ levelSpread: 100, levelOffset: 0, clipShape: 'rect' }))).toBe(signature(legacy));
  });

  test('level formula: minVal + span*((1-s)/2 + s*i/(n+1)) + o*span', () => {
    const n = 7;
    const check = (s, o) => {
      const xs = levelXs({ levels: n, levelSpread: s * 100, levelOffset: o * 100 });
      expect(xs).toHaveLength(n);
      xs.forEach((x, k) => {
        const i = k + 1;
        expect(x).toBeCloseTo(210 * ((1 - s) / 2 + (s * i) / (n + 1)) + o * 210, 6);
      });
    };
    check(1, 0);
    check(0.4, 0);
    check(1, 0.1);
    check(0.6, -0.15);
  });

  test('spread and offset clamp to 10..100 % and -50..50 %', () => {
    expect(levelXs({ levels: 4, levelSpread: 1 })).toEqual(levelXs({ levels: 4, levelSpread: 10 }));
    expect(levelXs({ levels: 4, levelOffset: 99 })).toEqual(levelXs({ levels: 4, levelOffset: 50 }));
  });

  test('bounds reach the noise evaluate meta', () => {
    useRamp();
    gen({ resolution: 20 });
    expect(seenMeta.bounds).toBe(bounds);
    expect(Number.isFinite(seenMeta.worldX) && Number.isFinite(seenMeta.worldY)).toBe(true);
  });

  test('circle clip keeps every point inside the radius about the page centre', () => {
    const r = 70;
    const clipped = gen({ clipShape: 'circle', clipRadius: r });
    const free = gen({ clipShape: 'rect' });
    expect(clipped.length).toBeGreaterThan(0);
    clipped.forEach((q) => q.forEach((pt) => {
      expect(Math.hypot(pt.x - 105, pt.y - 148.5)).toBeLessThanOrEqual(r + 1e-6);
    }));
    const outside = free.some((q) => q.some((pt) => Math.hypot(pt.x - 105, pt.y - 148.5) > r + 1));
    expect(outside).toBe(true); // the clip really removed something
    clipped.forEach((q) => expect(Number.isFinite(q.meta.level)).toBe(true));
  });

  test('a large radius leaves the output untouched', () => {
    expect(signature(gen({ clipShape: 'circle', clipRadius: 400 }))).toBe(signature(gen({ clipShape: 'rect' })));
  });
});
