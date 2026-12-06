/*
 * Path carrier: a periodic wave carried along a path (shared by Spiral's Squiggle).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('path carrier', () => {
  let runtime;
  let U;
  let PC;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    U = runtime.window.Vectura.AlgorithmUtils;
    PC = runtime.window.Vectura.PathCarrier;
  });
  afterAll(() => runtime.cleanup());

  // A straight line along +x from (0,50), 0.1 mm per point.
  const line = (len = 100) => Array.from({ length: Math.round(len / 0.1) + 1 }, (_, i) => ({ x: i * 0.1, y: 50 }));

  test('is exposed on AlgorithmUtils and Vectura.PathCarrier', () => {
    expect(typeof U.applyCarrier).toBe('function');
    expect(typeof U.planCarrier).toBe('function');
    expect(typeof U.resampleByArc).toBe('function');
    expect(PC.MAX_POINTS).toBe(400000);
  });

  test('sine offset along the normal equals amp * sin(2 pi s / wavelength)', () => {
    const out = U.applyCarrier(line(), { wave: 'sine', wavelength: 10, detail: 16, maxAmp: 2, resample: false });
    out.forEach((pt, i) => {
      const s = i * 0.1;
      expect(pt.x).toBeCloseTo(s, 6); // normal offset leaves x alone on a straight x line
      expect(pt.y - 50).toBeCloseTo(-2 * Math.sin((2 * Math.PI * s) / 10), 6);
    });
  });

  test('offset magnitude never exceeds the max amplitude and reaches it', () => {
    const out = U.applyCarrier(line(), { wave: 'sine', wavelength: 10, detail: 16, maxAmp: 2, resample: false });
    const dev = out.map((pt) => Math.abs(pt.y - 50));
    expect(Math.max(...dev)).toBeLessThanOrEqual(2 + 1e-9);
    expect(Math.max(...dev)).toBeGreaterThan(1.99);
  });

  test('radial direction pushes along the radius from the centre', () => {
    const ring = Array.from({ length: 361 }, (_, i) => {
      const a = (i * Math.PI) / 180;
      return { x: 100 + 40 * Math.cos(a), y: 100 + 40 * Math.sin(a) };
    });
    const out = U.applyCarrier(ring, {
      wave: 'sine', wavelength: 20, detail: 16, maxAmp: 3, direction: 'radial', center: { x: 100, y: 100 }, resample: false,
    });
    out.forEach((pt, i) => {
      const r = Math.hypot(pt.x - 100, pt.y - 100);
      expect(Math.abs(r - 40)).toBeLessThanOrEqual(3 + 1e-9);
      // the offset is purely radial: the angle about the centre is unchanged
      const a0 = Math.atan2(pt.y - 100, pt.x - 100);
      const want = Math.atan2(Math.sin((i * Math.PI) / 180), Math.cos((i * Math.PI) / 180));
      expect(Math.abs(Math.atan2(Math.sin(a0 - want), Math.cos(a0 - want)))).toBeLessThan(1e-9);
    });
    expect(Math.max(...out.map((pt) => Math.hypot(pt.x - 100, pt.y - 100)))).toBeGreaterThan(42.9);
  });

  test('phase (degrees) shifts the wave', () => {
    const a = U.applyCarrier(line(), { wave: 'sine', wavelength: 10, detail: 16, maxAmp: 2, resample: false, phase: 0 });
    const b = U.applyCarrier(line(), { wave: 'sine', wavelength: 10, detail: 16, maxAmp: 2, resample: false, phase: 90 });
    // sin(x + 90deg) = cos(x): at s = 0 the 90 degree wave sits at full amplitude, the 0 degree wave at 0
    expect(Math.abs(a[0].y - 50)).toBeLessThan(1e-9);
    expect(Math.abs(b[0].y - 50)).toBeCloseTo(2, 6);
  });

  test('the envelope scales the amplitude between min and max', () => {
    const env = (x) => (x < 50 ? 0 : 1);
    const out = U.applyCarrier(line(), { wave: 'sine', wavelength: 10, detail: 16, maxAmp: 4, minAmp: 1, resample: false }, env);
    const lo = Math.max(...out.filter((pt) => pt.x < 50).map((pt) => Math.abs(pt.y - 50)));
    const hi = Math.max(...out.filter((pt) => pt.x >= 50).map((pt) => Math.abs(pt.y - 50)));
    expect(lo).toBeCloseTo(1, 1);
    expect(hi).toBeCloseTo(4, 1);
  });

  test('resample spaces points wavelength / detail apart along the path', () => {
    const out = U.resampleByArc(line(), 0.5);
    expect(out.length).toBe(201);
    for (let i = 1; i < out.length - 1; i++) expect(Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y)).toBeCloseTo(0.5, 6);
    const carried = U.applyCarrier(line(), { wave: 'sine', wavelength: 8, detail: 16, maxAmp: 1 });
    expect(carried.length).toBe(201);
  });

  test('planCarrier keeps the request when it fits the budget', () => {
    const plan = PC.planCarrier({ length: 1000, wavelength: 2.5, detail: 16 });
    expect(plan.limited).toBeNull();
    expect(plan.detail).toBe(16);
    expect(plan.wavelength).toBe(2.5);
    expect(plan.estimatedPoints).toBe(6400);
  });

  test('planCarrier drops detail first, then raises the wavelength', () => {
    // 100000 mm at wavelength 2 and detail 16 = 800000 points: halving detail to 8 fits (400000)
    const first = PC.planCarrier({ length: 100000, wavelength: 2, detail: 16 });
    expect(first.limited).toBe('detail');
    expect(first.detail).toBe(8);
    expect(first.wavelength).toBe(2);
    expect(first.estimatedPoints).toBeLessThanOrEqual(PC.MAX_POINTS);
    // 1,000,000 mm needs more than the detail floor (6) can give: the wavelength grows
    const second = PC.planCarrier({ length: 1000000, wavelength: 2, detail: 16 });
    expect(second.limited).toBe('wavelength');
    expect(second.detail).toBe(PC.MIN_DETAIL);
    expect(second.wavelength).toBeGreaterThan(2);
    expect(second.estimatedPoints).toBeLessThanOrEqual(PC.MAX_POINTS);
  });
});
