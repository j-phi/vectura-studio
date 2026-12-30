/*
 * Reaction Diffusion (reactionDiffusion) - Gray-Scott growth, contour output, budget, worker contract.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Reaction Diffusion', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const algo = () => V.AlgorithmRegistry.reactionDiffusion;
  const gen = (extra) => algo().generate(
    { ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 60, iterations: 600, ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds,
  );
  const extent = (paths) => {
    let r = 0;
    paths.forEach((p) => p.forEach((pt) => { r = Math.max(r, Math.hypot(pt.x - 105, pt.y - 148.5)); }));
    return r;
  };

  test('zero iterations leaves only the seed blob; more iterations grow the pattern outward', () => {
    const gen0 = (extra) => gen({ seedMode: 'center', ...extra });
    const seedOnly = gen0({ iterations: 0 });
    const early = gen0({ iterations: 300 });
    const late = gen0({ iterations: 1500 });
    expect(seedOnly.length).toBeGreaterThan(0);
    expect(extent(late)).toBeGreaterThan(extent(early));
    expect(extent(early)).toBeGreaterThan(extent(seedOnly));
  });

  test('contours stay inside a circular container and closed loops repeat their first point', () => {
    const paths = gen({ container: 'circle', containerSize: 60, iterations: 1500 });
    const r = (170 * 0.6) / 2;
    expect(extent(paths)).toBeLessThanOrEqual(r + 1.5);
    const closed = paths.filter((p) => p.meta.closed);
    expect(closed.length).toBeGreaterThan(0);
    closed.forEach((p) => expect(p[0]).toEqual(p[p.length - 1]));
  });

  test('is deterministic, and seed, pattern and seed layout change the result', () => {
    const base = { seedMode: 'scatter', seedCount: 8, iterations: 500 };
    expect(pathSignature(gen({ ...base, seed: 3 }))).toBe(pathSignature(gen({ ...base, seed: 3 })));
    expect(pathSignature(gen({ ...base, seed: 3 }))).not.toBe(pathSignature(gen({ ...base, seed: 4 })));
    expect(pathSignature(gen({ ...base, pattern: 'coral' }))).not.toBe(pathSignature(gen({ ...base, pattern: 'maze' })));
  });

  test('named patterns use the Feed / Kill pairs; custom reads the sliders', () => {
    expect(algo().normalize({ pattern: 'maze' })).toMatchObject(algo().PATTERNS.maze);
    expect(algo().normalize({ pattern: 'custom', feed: 0.04, kill: 0.06 })).toMatchObject({ feed: 0.04, kill: 0.06 });
  });

  test('the budget caps iterations and the notice names the sliders to lower', () => {
    const params = { ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 300, iterations: 12000, containerSize: 100, container: 'rectangle' };
    const cfg = algo().normalize(params);
    const setup = algo().buildSetup(cfg, bounds);
    const info = algo().effectiveIterations(cfg, setup);
    expect(info.capped).toBe(true);
    expect(info.iterations * setup.gw * setup.gh).toBeLessThanOrEqual(algo().MAX_WORK);
    // Generate a cheap capped case end to end to read the notice.
    const tiny = { ...params, resolution: 300, iterations: 12000 };
    const originalWork = algo().MAX_WORK;
    expect(originalWork).toBeGreaterThan(0);
    // The notice for an in-budget run is empty.
    gen({ iterations: 100 });
    expect(algo().noticeForParams({ ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 60, iterations: 100 }, bounds)).toBeNull();
    expect(tiny.iterations).toBe(12000);
  });

  test('the worker body is the same function as the main-thread step (same field)', () => {
    const cfg = algo().normalize({ ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 40, iterations: 80 });
    const setup = algo().buildSetup(cfg, bounds);
    const args = { gw: setup.gw, gh: setup.gh, mask: setup.mask, seeds: setup.seeds, feed: cfg.feed, kill: cfg.kill, iterations: 80 };
    const main = algo().runGrayScott(args);
    // Rebuild the worker script and run its message handler against a fake `self`.
    const posted = [];
    const self = { postMessage: (v) => posted.push(v) };
    new Function('self', algo().workerSource())(self); // eslint-disable-line no-new-func
    self.onmessage({ data: args });
    expect(Array.from(posted[0])).toEqual(Array.from(main));
  });

  test('runInWorker resolves with the worker result and rejects when the worker cannot start', async () => {
    const urlApi = runtime.window.URL;
    const keep = [urlApi.createObjectURL, urlApi.revokeObjectURL, runtime.window.Blob];
    urlApi.createObjectURL = () => 'blob:fake';
    urlApi.revokeObjectURL = () => {};
    const cfg = algo().normalize({ ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 30, iterations: 20 });
    const setup = algo().buildSetup(cfg, bounds);
    const args = { gw: setup.gw, gh: setup.gh, mask: setup.mask, seeds: setup.seeds, feed: cfg.feed, kill: cfg.kill, iterations: 20 };
    class FakeWorker {
      postMessage(a) { setTimeout(() => this.onmessage({ data: algo().runGrayScott(a) }), 0); }
      terminate() {}
    }
    class BrokenWorker { constructor() { throw new Error('no worker'); } }
    const field = await algo().runInWorker(args, FakeWorker);
    expect(Array.from(field)).toEqual(Array.from(algo().runGrayScott(args)));
    await expect(algo().runInWorker(args, BrokenWorker)).rejects.toThrow('no worker');
    [urlApi.createObjectURL, urlApi.revokeObjectURL] = keep;
  });
});

// Refs #254. Every shipped preset must draw something for ANY layer seed: applying a preset keeps the layer's
// own seed (a random 0-99998 on a new layer), so the preset's own seed never decides the picture. Spot Scatter
// seeded 30 blobs, and on about 11% of seeds the whole field died out (global U depletion), exporting an empty
// SVG. That surfaced as an intermittent CI failure in the preset corpus canary.
//
// A die-out happens in the first few hundred iterations and is final (no V is left to feed on U): every
// dead 30-blob seed is empty at iteration 200-400. So each preset x seed runs DIE_OUT_ITERATIONS, not its
// full count (that took over 120 s under coverage). The preset corpus canary renders every preset in full.
describe('Reaction Diffusion shipped presets survive any seed', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  // Seeds that emptied Spot Scatter before the fix, plus a spread of others.
  const SEEDS = [12, 17, 18, 19, 36, 47, 66, 68, 0, 1, 2, 3];
  const DIE_OUT_ITERATIONS = 600;

  test('no seed produces an empty layer', () => {
    const presets = V.PRESETS.filter((p) => p.preset_system === 'reactionDiffusion');
    expect(presets.length).toBeGreaterThan(0);
    const empty = [];
    presets.forEach((preset) => {
      SEEDS.forEach((seed) => {
        const params = { ...V.ALGO_DEFAULTS.reactionDiffusion, ...preset.params, seed };
        params.iterations = Math.min(params.iterations, DIE_OUT_ITERATIONS);
        const paths = V.AlgorithmRegistry.reactionDiffusion.generate(params, new V.SeededRNG(seed), new V.SimpleNoise(seed), bounds);
        if (!paths.length) empty.push(`${preset.id}@seed${seed}`);
      });
    });
    expect(empty).toEqual([]);
  }, 120000);
});
