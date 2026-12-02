/*
 * Differential Growth (diffGrowth) - bounded, deterministic, folds without crossing itself.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Differential Growth', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const algo = () => V.AlgorithmRegistry.diffGrowth;
  const gen = (extra) => algo().generate(
    { ...V.ALGO_DEFAULTS.diffGrowth, iterations: 120, ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds,
  );

  test('returns one closed path that grows and stays inside a circular boundary', () => {
    const paths = gen({ boundary: 'circle', boundarySize: 60 });
    expect(paths).toHaveLength(1);
    const path = paths[0];
    expect(path.meta.closed).toBe(true);
    expect(path[0]).toEqual(path[path.length - 1]);
    expect(path.length).toBeGreaterThan(100);
    const cx = 20 + 85; const cy = 20 + 128.5; const r = (170 * 0.6) / 2;
    path.forEach((pt) => expect(Math.hypot(pt.x - cx, pt.y - cy)).toBeLessThanOrEqual(r + 1e-6));
  });

  test('is deterministic for a seed and changes with the seed', () => {
    expect(pathSignature(gen({ seed: 3 }))).toBe(pathSignature(gen({ seed: 3 })));
    expect(pathSignature(gen({ seed: 3 }))).not.toBe(pathSignature(gen({ seed: 4 })));
  });

  test('open line mode returns an open path', () => {
    const [path] = gen({ startShape: 'line', boundary: 'margin' });
    expect(path.meta.closed).toBeUndefined();
    expect(path[0]).not.toEqual(path[path.length - 1]);
  });

  test('rectangle and margin boundaries confine the nodes', () => {
    [['rectangle', 50], ['margin', 100]].forEach(([boundary, boundarySize]) => {
      const [path] = gen({ boundary, boundarySize, startSize: 30 });
      const w = boundary === 'margin' ? 170 : 170 * 0.5;
      const h = boundary === 'margin' ? 257 : 257 * 0.5;
      path.forEach((pt) => {
        expect(Math.abs(pt.x - 105)).toBeLessThanOrEqual(w / 2 + 1e-6);
        expect(Math.abs(pt.y - 148.5)).toBeLessThanOrEqual(h / 2 + 1e-6);
      });
    });
  });

  test('the folded curve does not cross itself', () => {
    const [path] = gen({ iterations: 250, boundarySize: 70 });
    const xs = path.slice(0, -1).map((pt) => pt.x);
    const ys = path.slice(0, -1).map((pt) => pt.y);
    expect(algo().countSelfIntersections(xs, ys, true)).toBe(0);
  });

  test('node budget stops growth and the notice names the Max Nodes slider', () => {
    const p = { ...V.ALGO_DEFAULTS.diffGrowth, iterations: 600, maxNodes: 300, spacing: 1.2, growth: 6 };
    const [path] = algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(path.meta.nodes).toBeLessThanOrEqual(300);
    const notice = algo().noticeForParams(p);
    expect(notice.message).toMatch(/Max Nodes/);
    expect(notice.controls).toContain('maxNodes');
  });

  test('at the hard node ceiling the notice names Spacing and Growth Iterations instead', () => {
    const cfg = algo().normalize({ maxNodes: 999999 });
    expect(cfg.maxNodes).toBe(algo().HARD_MAX_NODES);
    const p = { ...V.ALGO_DEFAULTS.diffGrowth, iterations: 2000, maxNodes: 999999, spacing: 0.5, growth: 8, boundary: 'margin', boundarySize: 100 };
    const [path] = algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(path.meta.nodes).toBeLessThanOrEqual(12000);
    const notice = algo().noticeForParams(p, bounds);
    expect(notice.controls).toEqual(['spacing', 'iterations']);
    expect(notice.message).toMatch(/Spacing/);
    expect(notice.message).toMatch(/Growth Iterations/);
    expect(notice.message).not.toMatch(/Raise Max Nodes/);
  });

  test('Start Size is the full length of a line and the diameter of a loop', () => {
    const bnd = algo().resolveBoundary({ boundary: 'margin', boundarySize: 100 }, bounds);
    const extent = (shape) => {
      const cfg = algo().normalize({ startShape: shape, startSize: 40, spacing: 2 });
      const { xs } = algo().initialNodes(cfg, bnd, new V.SeededRNG(1));
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(extent('line')).toBeCloseTo(40, 0);
    expect(extent('loop')).toBeCloseTo(40, 0);
  });

  test('the cached hint is keyed by page size and margin', () => {
    const p = { ...V.ALGO_DEFAULTS.diffGrowth, iterations: 600, maxNodes: 300, spacing: 1.2, growth: 6 };
    algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(algo().noticeForParams(p, bounds)).not.toBeNull();
    expect(algo().noticeForParams(p, { ...bounds, width: 420, height: 594 })).toBeNull();
    expect(algo().noticeForParams(p, { ...bounds, m: 5 })).toBeNull();
  });

  test('no notice when the run finishes inside the budget', () => {
    const p = { ...V.ALGO_DEFAULTS.diffGrowth, iterations: 40 };
    algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(algo().noticeForParams(p)).toBeNull();
  });

  test('curl bias changes the shape', () => {
    expect(pathSignature(gen({ curl: 0.8 }))).not.toBe(pathSignature(gen({ curl: 0 })));
  });

  test('a Noise Rack stack changes where growth happens', () => {
    const base = V.NoiseRack.defaultConfigFor('diffGrowth', {}).layer;
    const noises = [{ ...base, id: 'n1', enabled: true, amplitude: 1, zoom: 0.03 }];
    expect(pathSignature(gen({ noises, noiseInfluence: 1 }))).not.toBe(pathSignature(gen({ noises: [] })));
  });
});
