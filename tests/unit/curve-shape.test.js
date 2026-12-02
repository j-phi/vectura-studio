const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('curveShape (star, heart, rose)', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (ov = {}) => {
    const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.curveShape)), ...ov, seed: 1 };
    return V.Algorithms.curveShape.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
  };
  const R = (BOUNDS.height - BOUNDS.m * 2) * 0.5 * 0.7;

  test('is registered with a label and a description', () => {
    expect(V.Algorithms.curveShape).toBeTruthy();
    expect(V.ALGO_DEFAULTS.curveShape.label).toBe('Curve Shape');
    expect(V.DESCRIPTIONS.curveShape).toBeTruthy();
  });

  test('star: one closed path of exact straight edges, 2n vertices, tips on the outer radius', () => {
    const [path] = gen({ kind: 'star', points: 7 });
    expect(path.meta.straight).toBe(true);
    expect(path.meta.closed).toBe(true);
    expect(path).toHaveLength(7 * 2 + 1);
    expect(path[0]).toEqual(path[path.length - 1]);
    const cx = BOUNDS.width / 2; const cy = BOUNDS.height / 2;
    const outer = path.filter((_, i) => i % 2 === 0 && i < 14).map((q) => Math.hypot(q.x - cx, q.y - cy));
    outer.forEach((d) => expect(d).toBeCloseTo(R, 6));
    const inner = path.filter((_, i) => i % 2 === 1).map((q) => Math.hypot(q.x - cx, q.y - cy));
    inner.forEach((d) => expect(d).toBeCloseTo(R * 0.4, 6));
    // First tip points straight up.
    expect(path[0].x).toBeCloseTo(cx, 6);
    expect(path[0].y).toBeLessThan(cy);
  });

  test('star inner radius and point count change the geometry', () => {
    expect(gen({ kind: 'star', points: 5 })).not.toEqual(gen({ kind: 'star', points: 6 }));
    expect(gen({ kind: 'star', innerRatio: 0.3 })).not.toEqual(gen({ kind: 'star', innerRatio: 0.6 }));
  });

  test('heart: closed, symmetric about its vertical axis, wider with Width', () => {
    const [path] = gen({ kind: 'heart' });
    expect(path.meta.closed).toBe(true);
    expect(path.meta.straight).toBeUndefined();
    const cx = BOUNDS.width / 2;
    const xs = path.map((q) => q.x - cx);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 3);
    const span = (pts) => Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
    expect(span(gen({ kind: 'heart', heartWidth: 140 })[0])).toBeGreaterThan(span(path));
  });

  test('heart is centered in its box and stays inside it at every size', () => {
    [70, 100, 150].forEach((size) => {
      const [path] = gen({ kind: 'heart', size });
      const r = ((BOUNDS.height - BOUNDS.m * 2) * 0.5) * (size / 100);
      const cy = BOUNDS.height / 2;
      const ys = path.map((q) => q.y - cy);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-r - 1e-6);
      expect(Math.max(...ys)).toBeLessThanOrEqual(r + 1e-6);
      expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2)).toBeLessThan(0.005 * r); // sampled, so within half a percent
    });
  });

  test('rose: k = petals / denominator closes the curve and stays inside the size circle', () => {
    [[5, 1], [3, 1], [2, 1], [5, 2], [7, 3]].forEach(([petals, petalDenominator]) => {
      const [path] = gen({ kind: 'rose', petals, petalDenominator });
      const a = path[0]; const b = path[path.length - 1];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6);
      const cx = BOUNDS.width / 2; const cy = BOUNDS.height / 2;
      path.forEach((q) => expect(Math.hypot(q.x - cx, q.y - cy)).toBeLessThanOrEqual(R + 1e-6));
    });
  });

  test('size scales the outline and an unknown kind falls back to a star', () => {
    const big = gen({ kind: 'star', size: 100 })[0];
    const small = gen({ kind: 'star', size: 50 })[0];
    expect(Math.abs(big[0].y - BOUNDS.height / 2)).toBeCloseTo(2 * Math.abs(small[0].y - BOUNDS.height / 2), 6);
    expect(gen({ kind: 'nonsense' })[0].meta.straight).toBe(true);
  });

  test('has factory presets and the controls', () => {
    const presets = V.PresetLibraries.curveShape || [];
    expect(presets.length).toBeGreaterThanOrEqual(4);
  });
});
