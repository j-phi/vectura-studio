const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// A radial / axis ripple r' = r + A sin(2 pi r / L) folds (the line doubles back on itself) once
// 2 pi A / L > 1, which draws caustic rings. The default must not fold, and Limit extremes must
// prevent folding for any amplitude.
const TAU = Math.PI * 2;
const line = (n = 800, len = 80) => [Array.from({ length: n + 1 }, (_, i) => ({ x: 100 - len / 2 + (len * i) / n, y: 100 }))];
const ctxFor = (paths) => ({
  space: 'local', anchor: { x: 100, y: 100 }, bbox: { minX: 60, minY: 100, maxX: 140, maxY: 100, cx: 100, cy: 100, w: 80, h: 0 },
  R: 40, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5,
});
const monotone = (out) => out[0].every((pt, i, a) => i === 0 || pt.x >= a[i - 1].x - 1e-9);

describe('Ripple does not fold', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());

  test('default ripple is gentle but visible: 2 pi A / wavelength < 1 and amplitude >= 0.5 mm', () => {
    const p = E.create('ripple').params;
    expect(TAU * p.amplitude / p.wavelength).toBeLessThan(1);
    expect(TAU * p.amplitude / p.wavelength).toBeGreaterThan(0.5);
    expect(p.amplitude).toBeGreaterThanOrEqual(0.5);
  });

  test('default horizontal ripple keeps points in order (no fold)', () => {
    const paths = line();
    const eff = { ...E.create('ripple'), params: { ...E.create('ripple').params, direction: 'x' } };
    expect(monotone(E.applyList(paths, [eff], ctxFor(paths)).paths)).toBe(true);
  });

  test('an over-amplitude ripple folds, and Limit extremes prevents it (x and radial)', () => {
    const paths = line();
    const base = E.create('ripple');
    const big = { amplitude: 3.2, wavelength: 9, direction: 'x' };
    const folded = E.applyList(paths, [{ ...base, params: { ...base.params, ...big } }], ctxFor(paths)).paths;
    expect(monotone(folded)).toBe(false);
    const limited = E.applyList(paths, [{ ...base, params: { ...base.params, ...big, limitExtremes: true } }], ctxFor(paths)).paths;
    expect(monotone(limited)).toBe(true);
    // radial: the distance from the anchor along a ray stays monotone
    const ray = line().map((pth) => pth.filter((pt) => pt.x >= 100));
    const rad = E.applyList(ray, [{ ...base, params: { ...base.params, amplitude: 3.2, wavelength: 9, direction: 'radial', limitExtremes: true } }], ctxFor(ray)).paths;
    expect(monotone(rad)).toBe(true);
    const radFold = E.applyList(ray, [{ ...base, params: { ...base.params, amplitude: 3.2, wavelength: 9, direction: 'radial' } }], ctxFor(ray)).paths;
    expect(monotone(radFold)).toBe(false);
  });

  test('Limit extremes leaves a gentle ripple visible (not flattened)', () => {
    const paths = line();
    const base = E.create('ripple');
    const out = E.applyList(paths, [{ ...base, params: { ...base.params, amplitude: 1.1, wavelength: 9, direction: 'x', limitExtremes: true } }], ctxFor(paths)).paths;
    const peak = Math.max(...out[0].map((pt, i) => Math.abs(pt.x - (60 + (80 * i) / 800))));
    expect(peak).toBeGreaterThan(0.6);
  });
});
