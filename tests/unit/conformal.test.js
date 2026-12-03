const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('conformal grid generator', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
    V.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }];
  });
  afterAll(() => rt.cleanup());

  const gen = (ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.conformal), ...ov, seed: 5 };
    return V.AlgorithmRegistry.conformal.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const fam = (paths, f) => paths.filter((q) => q.meta.family === f);
  const MAPS = ['bipolar', 'elliptic', 'logPolar', 'power', 'inverse'];

  test('is registered with a default preset marker', () => {
    expect(V.AlgorithmRegistry.conformal).toBeTruthy();
    expect(V.ALGO_DEFAULTS.conformal.mapType).toBe('bipolar');
  });

  test.each(MAPS)('%s: finite points, on the page, inside the disc', (mapType) => {
    const paths = gen({ mapType });
    expect(paths.length).toBeGreaterThan(8);
    paths.forEach((q) => q.forEach((pt) => {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
      expect(Math.hypot(pt.x - 160, pt.y - 110)).toBeLessThanOrEqual(90.01);
      expect(pt.x).toBeGreaterThanOrEqual(19.99);
      expect(pt.x).toBeLessThanOrEqual(300.01);
    }));
  });

  test('bipolar ring lines are circles that enclose a focus (Apollonian family)', () => {
    const paths = gen({ mapType: 'bipolar', clip: 'page', output: 'lines', vLines: 0, uLines: 9, scale: 20, extent: 2 });
    // Every closed ring around one focus: points are equidistant from a centre on the x axis (circle test).
    const ring = paths.filter((q) => q.length > 100).find((q) => q[0].x > 175);
    expect(ring).toBeTruthy();
    const xs = ring.map((pt) => pt.x);
    const cxm = (Math.max(...xs) + Math.min(...xs)) / 2;
    const r = (Math.max(...xs) - Math.min(...xs)) / 2;
    const dist = ring.map((pt) => Math.hypot(pt.x - cxm, pt.y - 110));
    expect(Math.max(...dist) - Math.min(...dist)).toBeLessThan(0.02 * r + 0.05);
  });

  test('focus density crowds the ring lines toward the foci', () => {
    // Count of rings tight round a focus (narrower than 12 mm). The end rings stay put; the law moves the ones between.
    const tight = (law) => {
      const paths = fam(gen({ mapType: 'bipolar', clip: 'page', vLines: 0, uLines: 15, focusDensity: law, scale: 30 }), 'u');
      return paths.map((q) => { const xs = q.map((pt) => pt.x); return Math.max(...xs) - Math.min(...xs); }).filter((w) => w > 0.5 && w < 20).length;
    };
    expect(tight(1)).toBeGreaterThan(tight(0));
  });

  test('log-polar with zero twist draws rings and straight rays; twist turns them into spirals', () => {
    const rays = fam(gen({ mapType: 'logPolar', twist: 0, clip: 'page' }), 'v');
    expect(rays.length).toBeGreaterThan(5);
    const q = rays.find((r) => r.length > 20);
    const a = Math.atan2(q[1].y - q[0].y, q[1].x - q[0].x);
    const b = Math.atan2(q[q.length - 1].y - q[q.length - 2].y, q[q.length - 1].x - q[q.length - 2].x);
    expect(Math.abs(Math.sin(a - b))).toBeLessThan(0.02);
    const spiral = fam(gen({ mapType: 'logPolar', twist: 0.6, clip: 'page' }), 'v').find((r) => r.length > 20);
    const c = Math.atan2(spiral[1].y - spiral[0].y, spiral[1].x - spiral[0].x);
    const d = Math.atan2(spiral[spiral.length - 1].y - spiral[spiral.length - 2].y, spiral[spiral.length - 1].x - spiral[spiral.length - 2].x);
    expect(Math.abs(Math.sin(c - d))).toBeGreaterThan(0.05);
  });

  test('dashes: short, tangent to the field, each of the chosen length', () => {
    const paths = gen({ output: 'dashes', mapType: 'elliptic', dashLength: 5, clip: 'page', dashRows: 6, dashCols: 10, vLines: 1 });
    expect(paths.length).toBeGreaterThan(30);
    const full = paths.filter((q) => q.length === 2 && Math.abs(Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) - 5) < 1e-6);
    expect(full.length).toBeGreaterThan(paths.length * 0.8);
  });

  test('page clip keeps more ink than a small disc clip', () => {
    const len = (ps) => ps.reduce((s, q) => s + q.length, 0);
    expect(len(gen({ clip: 'page' }))).toBeGreaterThan(len(gen({ clip: 'disc', clipRadius: 30 })));
  });

  test('one pen per family when pens exist', () => {
    const paths = gen({ clip: 'page' });
    expect(new Set(paths.map((q) => q.meta.penId)).size).toBe(2);
    const none = gen({ clip: 'page', familyPens: false });
    expect(new Set(none.map((q) => q.meta.penId)).size).toBe(1);
  });

  test('budget thins lines and dashes with a notice that names the slider', () => {
    // Line counts are capped by the slider limits (80 + 80), so only dashes can overrun the budget.
    const lines = gen({ uLines: 300, vLines: 300, clip: 'page' });
    expect(lines.notice).toBeUndefined();
    expect(lines.length).toBeGreaterThan(50);
    const dashes = gen({ output: 'dashes', dashRows: 120, dashCols: 160, vLines: 10, clip: 'page' });
    expect(dashes.notice.control).toBe('dashRows');
    expect(dashes.length).toBeGreaterThan(100);
    expect(dashes.length).toBeLessThanOrEqual(V.ConformalMath.MAX_DASHES + 5);
    expect(dashes.notice.message).toMatch(/Dash Rows/);
    expect(V.AlgorithmRegistry.conformal.noticeForParams({ output: 'dashes', dashRows: 120, dashCols: 160 })).toBeTruthy();
    expect(V.AlgorithmRegistry.conformal.noticeForParams({})).toBeNull();
  });

  test('is deterministic', () => {
    expect(JSON.stringify(gen())).toBe(JSON.stringify(gen()));
  });
});
