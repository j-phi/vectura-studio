/**
 * Reaction Diffusion: the interior fast path must not change the simulation.
 *
 * runGrayScott skips the 8 zero-flux wall lookups for cells whose neighbours are all inside the container
 * mask. It made a Randomize regenerate ~1.8x faster under coverage (CI timed out on it), and it must give
 * the same field as the per-cell lookups it replaces. The hashes below are the field before the fast path
 * (circle, rectangle, page margin, and the anisotropic loop), so any drift in either loop fails here.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Reaction Diffusion interior fast path', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });

  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const hash = (v) => {
    let h = 0;
    for (let i = 0; i < v.length; i++) h = (Math.imul(h, 31) + Math.round(v[i] * 1e6)) | 0;
    return h;
  };

  test.each([
    ['circle', {}, -979191310],
    ['rectangle', {}, -1985513816],
    ['margin', {}, -1985513816],
    ['circle', { aniso: 0.5, anisoAngle: 30 }, 339450739],
  ])('%s %j gives the same field as the per-cell wall lookups', (container, extra, expected) => {
    const RD = runtime.window.Vectura.AlgorithmRegistry.reactionDiffusion;
    const cfg = RD.normalize({
      pattern: 'coral', resolution: 60, iterations: 400, container, containerSize: 90,
      seedMode: 'scatter', seedCount: 6, seedSize: 3, seed: 3,
    });
    const s = RD.buildSetup(cfg, bounds);
    const field = RD.runGrayScott({
      gw: s.gw, gh: s.gh, mask: s.mask, seeds: s.seeds, rngSeed: 3, feed: cfg.feed, kill: cfg.kill, iterations: 400, ...extra,
    });
    expect(hash(field)).toBe(expected);
  });
});
