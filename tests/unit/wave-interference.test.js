/*
 * Wave Interference (waveInterference) — iso-contours of summed/multiplied circular waves.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Wave Interference', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 300, height: 300, m: 20, dW: 260, dH: 260 };
  const gen = (extra, b = bounds) =>
    V.AlgorithmRegistry.waveInterference.generate(
      { ...V.ALGO_DEFAULTS.waveInterference, ...extra },
      new V.SeededRNG(2), new V.SimpleNoise(2), b,
    );
  const levelsOf = (paths) => new Set(paths.map((p) => p.meta.level));

  test('is registered with defaults (3 sources, add) and a description', () => {
    expect(V.AlgorithmRegistry.waveInterference).toBeTruthy();
    const d = V.ALGO_DEFAULTS.waveInterference;
    expect(d.label).toBe('Wave Interference');
    expect(d.sourceCount).toBe(3);
    expect(d.combine).toBe('add');
    expect(V.DESCRIPTIONS.waveInterference).toMatch(/contour/i);
  });

  test('draws one contour group per requested level', () => {
    [6, 14, 25].forEach((contourCount) => {
      const paths = gen({ contourCount });
      expect(levelsOf(paths).size).toBe(contourCount);
      expect(paths.length).toBeGreaterThanOrEqual(contourCount);
    });
  });

  test('every point is finite and inside the page', () => {
    const paths = gen({});
    paths.forEach((path) => path.forEach((pt) => {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
      expect(pt.x).toBeGreaterThanOrEqual(-1e-6);
      expect(pt.x).toBeLessThanOrEqual(300 + 1e-6);
    }));
  });

  test('contours are smooth: Chaikin output has no sharp corners on closed rings', () => {
    const paths = gen({ contourSmoothing: 2, sourceCount: 2, resolution: 120 });
    const closed = paths.filter((p) => p.meta.closed && p.length > 20);
    expect(closed.length).toBeGreaterThan(0);
    closed.forEach((p) => {
      expect(p[0].x).toBeCloseTo(p[p.length - 1].x, 6);
      let worst = 0;
      for (let i = 2; i < p.length; i++) {
        const a = Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x);
        const b = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
        let d = Math.abs(b - a);
        if (d > Math.PI) d = Math.PI * 2 - d;
        worst = Math.max(worst, d);
      }
      expect(worst).toBeLessThan(1.2);
    });
    const raw = gen({ contourSmoothing: 0, sourceCount: 2, resolution: 120 });
    expect(paths.reduce((s, p) => s + p.length, 0)).toBeGreaterThan(raw.reduce((s, p) => s + p.length, 0));
  });

  test('combine mode changes the field; source params matter; extra sources are ignored', () => {
    const add = pathSignature(gen({ combine: 'add' }));
    const mul = pathSignature(gen({ combine: 'multiply' }));
    expect(add).not.toBe(mul);
    expect(pathSignature(gen({ s2wavelength: 90 }))).not.toBe(add);
    expect(pathSignature(gen({ s1phase: 90 }))).not.toBe(add);
    expect(pathSignature(gen({ s1x: 10 }))).not.toBe(add);
    // s7 is beyond the 3 active sources, so it has no effect; raising the count does
    expect(pathSignature(gen({ s7x: 5, s7wavelength: 9 }))).toBe(add);
    expect(pathSignature(gen({ sourceCount: 7 }))).not.toBe(add);
  });

  test('works for the whole 2-12 source range and clamps out-of-range counts', () => {
    for (let n = 2; n <= 12; n++) {
      const paths = gen({ sourceCount: n, resolution: 80 });
      expect(paths.length, `sources=${n}`).toBeGreaterThan(0);
    }
    expect(pathSignature(gen({ sourceCount: 99, resolution: 80 }))).toBe(pathSignature(gen({ sourceCount: 12, resolution: 80 })));
    expect(pathSignature(gen({ sourceCount: 0, resolution: 80 }))).toBe(pathSignature(gen({ sourceCount: 2, resolution: 80 })));
  });

  test('is deterministic', () => {
    expect(pathSignature(gen({}))).toBe(pathSignature(gen({})));
  });

  test('point budget: trims with a message naming the controls, never an empty result', () => {
    const p = {
      ...V.ALGO_DEFAULTS.waveInterference,
      sourceCount: 12, contourCount: 80, resolution: 400, contourSmoothing: 3,
      s1wavelength: 4, s2wavelength: 4, s3wavelength: 4, s4wavelength: 4, s5wavelength: 4, s6wavelength: 4,
    };
    const big = { width: 420, height: 594, m: 20, dW: 380, dH: 554 };
    const notice = V.AlgorithmRegistry.waveInterference.getNotice(p, big);
    expect(notice).toBeTruthy();
    expect(notice.message).toMatch(/Contour Count/);
    expect(notice.message).toMatch(/Resolution/);
    const paths = V.AlgorithmRegistry.waveInterference.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), big);
    const total = paths.reduce((s, q) => s + q.length, 0);
    expect(total).toBeGreaterThan(1000);
    expect(total).toBeLessThanOrEqual(V.AlgorithmRegistry.waveInterference.MAX_POINTS);
    expect(V.AlgorithmRegistry.waveInterference.getNotice({ ...V.ALGO_DEFAULTS.waveInterference }, bounds)).toBeNull();
  });
});
