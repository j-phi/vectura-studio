/**
 * Hyphae keeps the segment where a branch leaves the margin box, cut at the box edge.
 * Before, a source that started within one segment of the edge, heading out, kept a single
 * point; when every source did that the layer drew nothing (effects-preset-corpus flake on
 * hyphae-default, about 1 seed in 3000 bare and more often after a Mirror effect).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Hyphae exit segment', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const DEFAULT = { sources: 2, steps: 50, branchProb: 0.05, angleVar: 0.5, segLen: 3, maxBranches: 1000 };
  const run = (seed, over = {}) => V.AlgorithmRegistry.hyphae.generate({ ...DEFAULT, ...over }, new V.SeededRNG(seed), null, BOUNDS);

  test('seeds whose sources both leave on the first steps still draw (were blank)', () => {
    [397, 6961, 12262, 17491, 18766].forEach((seed) => {
      const drawn = run(seed).filter((p) => p.length >= 2);
      expect(drawn.length, `seed ${seed}`).toBeGreaterThan(0);
    });
  });

  test('a branch that leaves ends exactly on the margin box, never outside it', () => {
    const { m, width, height } = BOUNDS;
    const eps = 1e-9;
    for (let seed = 0; seed < 200; seed++) {
      run(seed).forEach((path) => path.forEach((pt) => {
        expect(pt.x).toBeGreaterThanOrEqual(m - eps);
        expect(pt.x).toBeLessThanOrEqual(width - m + eps);
        expect(pt.y).toBeGreaterThanOrEqual(m - eps);
        expect(pt.y).toBeLessThanOrEqual(height - m + eps);
      }));
    }
  });

  test('no seed of the default figure is blank', () => {
    for (let seed = 0; seed < 20000; seed++) {
      if (!run(seed).some((p) => p.length >= 2)) throw new Error(`seed ${seed} drew nothing`);
    }
  });
});
