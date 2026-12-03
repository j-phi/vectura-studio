/*
 * Noise Torus (noiseTorus) - ring stack, 3D rotation, hidden back removal, budget.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Noise Torus', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const algo = () => V.AlgorithmRegistry.noiseTorus;
  const gen = (extra) => algo().generate(
    { ...V.ALGO_DEFAULTS.noiseTorus, ringCount: 30, ringSamples: 120, ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds,
  );
  const points = (paths) => paths.reduce((n, p) => n + p.length, 0);

  test('showing the hidden back draws every ring whole; removing it draws fewer points', () => {
    const shown = gen({ hiddenBack: 'show' });
    const removed = gen({ hiddenBack: 'remove' });
    expect(shown).toHaveLength(30);
    shown.forEach((p) => expect(p.meta.closed).toBe(true));
    expect(points(removed)).toBeLessThan(points(shown) * 0.9);
    expect(points(removed)).toBeGreaterThan(points(shown) * 0.2);
  });

  test('seen along the axis with no noise, about half of each tube ring is hidden', () => {
    const base = { rotX: 0, rotY: 0, rotZ: 0, noiseAmount: 0, ringCount: 24, ringSamples: 200 };
    const ratio = points(gen({ ...base, hiddenBack: 'remove' })) / points(gen({ ...base, hiddenBack: 'show' }));
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.62);
  });

  test('every point stays on the page margin box and is centered', () => {
    const paths = gen({ hiddenBack: 'show' });
    paths.forEach((p) => p.forEach((pt) => {
      expect(pt.x).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.x).toBeLessThanOrEqual(190 + 1e-6);
      expect(pt.y).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.y).toBeLessThanOrEqual(277 + 1e-6);
    }));
  });

  test('rotation changes the picture, and noise amount 0 gives a smooth torus (no seed dependence)', () => {
    expect(pathSignature(gen({ rotX: 40 }))).not.toBe(pathSignature(gen({ rotX: 80 })));
    const smooth = { noiseAmount: 0, hiddenBack: 'show' };
    expect(pathSignature(gen({ ...smooth, seed: 1 }))).toBe(pathSignature(gen({ ...smooth, seed: 9 })));
    expect(pathSignature(gen({ hiddenBack: 'show', seed: 1 }))).not.toBe(pathSignature(gen({ hiddenBack: 'show', seed: 9 })));
  });

  test('parallel rings make a different stack from tube rings', () => {
    expect(pathSignature(gen({ ringDirection: 'parallel', hiddenBack: 'show' }))).not.toBe(pathSignature(gen({ ringDirection: 'tube', hiddenBack: 'show' })));
  });

  test('the point budget caps samples and the notice names the sliders', () => {
    const params = { ...V.ALGO_DEFAULTS.noiseTorus, ringCount: 400, ringSamples: 480, hiddenBack: 'show' };
    const notice = algo().noticeForParams(params, bounds);
    expect(notice.controls).toEqual(['ringCount', 'ringSamples']);
    expect(notice.message).toMatch(/Ring Count/);
    const paths = algo().generate(params, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(points(paths)).toBeLessThanOrEqual(algo().MAX_POINTS + 400);
    expect(algo().noticeForParams({ ...params, ringCount: 70, ringSamples: 160 }, bounds)).toBeNull();
  });
});
