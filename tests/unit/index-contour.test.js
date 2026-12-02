/**
 * Index contours: every Nth contour (and an optional sea-level coastline) tagged for a second pen.
 * Covers the shared helper, the topo algorithm and the tone "contour" style.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('IndexContour helper', () => {
  const IC = require('../../src/core/fills/index-contour.js');
  const mk = (level, extra = {}) => { const p = [{ x: 0, y: 0 }, { x: 1, y: 1 }]; p.meta = { level, ...extra }; return p; };
  const pens = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  test('tags the Nth, 2Nth ... contours with role index and the chosen pen', () => {
    const paths = Array.from({ length: 12 }, (_, k) => mk(k));
    IC.apply(paths, { every: 4, penSlot: 2, pens });
    const idx = paths.filter((p) => p.meta.role === 'index');
    expect(idx.map((p) => p.meta.level)).toEqual([3, 7, 11]);
    idx.forEach((p) => expect(p.meta.penId).toBe('b'));
    paths.filter((p) => p.meta.role !== 'index').forEach((p) => expect(p.meta.penId).toBeUndefined());
  });

  test('every = 0 leaves paths untouched; slot 0 tags the role without changing the pen', () => {
    const off = Array.from({ length: 6 }, (_, k) => mk(k));
    IC.apply(off, { every: 0, penSlot: 1, pens });
    off.forEach((p) => expect(p.meta.role).toBeUndefined());
    const same = Array.from({ length: 6 }, (_, k) => mk(k));
    IC.apply(same, { every: 2, penSlot: 0, pens });
    expect(same.filter((p) => p.meta.role === 'index').length).toBe(3);
    same.forEach((p) => expect(p.meta.penId).toBeUndefined());
  });

  test('coast paths get role coast and their own pen', () => {
    const paths = [mk(0), mk(-1, { role: 'coast' })];
    IC.apply(paths, { every: 5, penSlot: 1, coastPenSlot: 3, pens });
    expect(paths[1].meta.role).toBe('coast');
    expect(paths[1].meta.penId).toBe('c');
  });

  test('slot beyond the pen list resolves to no pen', () => {
    expect(IC.penIdForSlot(9, pens)).toBeNull();
    expect(IC.penIdForSlot(0, pens)).toBeNull();
    expect(IC.penIdForSlot(3, pens)).toBe('c');
  });
});

describe('index contours on topo and the tone contour style', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const topo = (extra) => {
    const { Algorithms, ALGO_DEFAULTS, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const p = { ...JSON.parse(JSON.stringify(ALGO_DEFAULTS.topo)), seed: 7, resolution: 80, levels: 20, ...extra };
    return Algorithms.topo.generate(p, new SeededRNG(7), new SimpleNoise(7), bounds) || [];
  };

  test('topo has index off by default and levels are numbered on every path', () => {
    const paths = topo({});
    expect(paths.length).toBeGreaterThan(10);
    expect(paths.every((p) => p.meta && Number.isFinite(p.meta.level))).toBe(true);
    expect(paths.some((p) => p.meta.role)).toBe(false);
  });

  test('topo indexEvery tags every 5th contour onto the second pen', () => {
    runtime.window.Vectura.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }];
    const paths = topo({ indexEvery: 5, indexPenSlot: 2 });
    const idx = paths.filter((p) => p.meta.role === 'index');
    expect(idx.length).toBeGreaterThan(0);
    idx.forEach((p) => { expect((p.meta.level + 1) % 5).toBe(0); expect(p.meta.penId).toBe('p2'); });
    expect(paths.filter((p) => p.meta.penId).length).toBe(idx.length);
  });

  test('topo coastline adds an extra sea-level contour tagged coast', () => {
    runtime.window.Vectura.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }];
    const without = topo({});
    const withCoast = topo({ indexCoast: true, seaLevel: 0.5, indexPenSlot: 1 });
    const coast = withCoast.filter((p) => p.meta.role === 'coast');
    expect(coast.length).toBeGreaterThan(0);
    expect(withCoast.length).toBeGreaterThan(without.length);
    coast.forEach((p) => expect(p.meta.penId).toBe('p1'));
  });

  test('tone contour style tags every Nth level for a second pen', () => {
    const V = runtime.window.Vectura;
    runtime.window.Vectura.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }];
    const tone = { widthMm: 100, heightMm: 80, x0: 0, y0: 0, sample: (x, y) => 0.1 + 0.8 * (x / 100) };
    const base = V.ToneStyles.generate('contour', tone, { levels: 8, detailMm: 1 });
    expect(base.length).toBeGreaterThan(3);
    expect(base.some((p) => p.meta && p.meta.role)).toBe(false);
    const tagged = V.ToneStyles.generate('contour', tone, { levels: 8, detailMm: 1, indexEvery: 4, indexPenSlot: 2 });
    const idx = tagged.filter((p) => p.meta.role === 'index');
    expect(idx.length).toBeGreaterThan(0);
    idx.forEach((p) => { expect([3, 7]).toContain(p.meta.level); expect(p.meta.penId).toBe('p2'); });
  });
});
