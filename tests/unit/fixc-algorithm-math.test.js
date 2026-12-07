/**
 * Deep-audit fixC: attractor integrator (F3/F10), Harmonograph sampling (F2/F26),
 * Harmonograph dash budget (F4), Flowfield min steps (F7/F26), new-layer
 * curve defaults (F20/F21). The HASH block proves unchanged output for every
 * saved-document case the fixes must not touch.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

const BASE_HASHES = {
  "attractorLorenz": "292142c661c37d7115071bd61aaa5ad14962c939900a1ca56cce7aa0611b0a23",
  "attractorAizawa": "0ee147db64483364e12bf395cfcf2f6e54b74d69b98d76177453f50e8632d48d",
  "attractorLorenzDt02": "581ad11cbe1f9ae9edadcc7bd55953be5b9dba31737a20058624dac0ecb0866e",
  "flowfieldDefault": "6d2c5fd558f7b1027a3bf5e9c7b7aff83ca8426da942c1fd5766eaf0ab9ae8fb",
  "flowfieldMinSteps": "21bf189067b1642c9680ece5822b918c370023781f805c72abda1f07710fc09b",
  "hyphae": "d984608da643e8bcbb9f287ba8e84dc3db83f9dd850c0786236e52cf67bbfcfa",
  "spirograph": "29da2ec11f921d2dfa6916fb78b36074c8167afa2086e7e7f1f5f3498cac1406",
  "harmoLine": "8e45dc3e1ce2a83c53d839ceb187a9fd97786188d7be405258071ecd41930f2b",
  "harmoDashed": "eadd5792e99149365c861f3790e4de48883c0c01bddd6e231bae8496b75251b8",
  "pendulaDefaultDashed": "ceb45c66ebba23c614318859b8f2a7c074fcc032fc2669478642e32b8aa8142f"
};

describe('fixC algorithm math', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (type, ov = {}, bounds = BOUNDS) => {
    const p = { ...clone(V.ALGO_DEFAULTS[type] || V.ALGO_DEFAULTS.harmonograph), ...ov, seed: 4242 };
    return V.Algorithms[type].generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), bounds);
  };
  const allFinite = (paths) => paths.every((path) => path.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));
  const maxTurnDeg = (path) => {
    let worst = 0;
    for (let i = 1; i < path.length - 1; i++) {
      const ax = path[i].x - path[i - 1].x;
      const ay = path[i].y - path[i - 1].y;
      const bx = path[i + 1].x - path[i].x;
      const by = path[i + 1].y - path[i].y;
      if (Math.hypot(ax, ay) < 1e-9 || Math.hypot(bx, by) < 1e-9) continue;
      const d = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180 / Math.PI;
      worst = Math.max(worst, d);
    }
    return worst;
  };

  describe('unchanged output (hash)', () => {
    const cases = {
      attractorLorenz: ['attractor', {}], attractorAizawa: ['attractor', { type: 'aizawa' }],
      attractorLorenzDt02: ['attractor', { dt: 0.02 }],
      flowfieldDefault: ['flowfield', {}], flowfieldMinSteps: ['flowfield', { minSteps: 20, maxSteps: 60 }],
      hyphae: ['hyphae', {}], spirograph: ['spirograph', {}],
      harmoLine: ['harmonograph', {}], harmoDashed: ['harmonograph', { renderMode: 'dashed' }],
      // The retired Pendula factory defaults (its own two pendulums) on the harmonograph generator: the saved
      // Pendula documents migrate to exactly these params, so their dashed output must stay byte-identical.
      pendulaDefaultDashed: ['harmonograph', {
        renderMode: 'dashed', widthMultiplier: 2,
        pendulums: [
          { id: 'pend-1', enabled: true, ampX: 100, ampY: 100, phaseX: 90, phaseY: 0, damp: 0.0008, freq: 2, micro: 0 },
          { id: 'pend-2', enabled: true, ampX: 40, ampY: 40, phaseX: 0, phaseY: 90, damp: 0.0008, freq: 3, micro: 0 },
        ],
      }],
    };
    Object.entries(cases).forEach(([name, [type, ov]]) => {
      test(name, () => {
        expect(pathSignature(gen(type, ov))).toBe(BASE_HASHES[name]);
      });
    });
  });

  describe('attractor (F3, F10)', () => {
    test('Lorenz at the slider max dt stays finite and keeps its length', () => {
      const paths = gen('attractor', { dt: 0.03, iter: 1200 });
      expect(allFinite(paths)).toBe(true);
      expect(paths[0].length).toBe(1200);
    });
    test('extreme sigma/rho/dt never emits a non-finite point', () => {
      const paths = gen('attractor', { dt: 0.03, sigma: 40, rho: 100, beta: 8, iter: 3000 });
      expect(allFinite(paths)).toBe(true);
      expect(paths[0].length).toBeGreaterThan(10);
    });
    test('Aizawa mode (the Aizawa/Langford system) is finite at max dt', () => {
      expect(allFinite(gen('attractor', { type: 'aizawa', dt: 0.03 }))).toBe(true);
    });
  });

  describe('engine safety net (F3)', () => {
    test('generate() drops non-finite points from any algorithm', () => {
      V.Algorithms.fixcNan = {
        generate: () => [[{ x: 1, y: 1 }, { x: NaN, y: 2 }, { x: 3, y: Infinity }, { x: 4, y: 4 }, { x: 5, y: 5 }]],
      };
      V.ALGO_DEFAULTS.fixcNan = { smoothing: 0, simplify: 0, curves: false };
      const engine = new V.VectorEngine();
      const id = engine.addLayer('fixcNan');
      engine.generate(id);
      const layer = engine.layers.find((l) => l.id === id);
      expect(layer.paths.length).toBeGreaterThan(0);
      expect(allFinite(layer.paths)).toBe(true);
    });
  });

  describe('harmonograph sampling (F2, F26)', () => {
    // A two-frequency figure is a two-pendulum harmonograph (one pendulum per axis). The Lissajous-only
    // per-cycle sampling floor (Resolution) is gone with that algorithm; Samples is now explicit.
    const twoPendulumFigure = (samples, duration = 10) => ({
      pendulums: [
        { id: 'pend-1', enabled: true, ampX: 84, ampY: 0, phaseX: 86, phaseY: 0, freq: 3, micro: 0, damp: 0.002 },
        { id: 'pend-2', enabled: true, ampX: 0, ampY: 84, phaseX: 0, phaseY: 0, freq: 2, micro: 0, damp: 0.002 },
      ],
      duration,
      samples,
    });
    test('a densely sampled figure has no big facets', () => {
      const path = gen('harmonograph', twoPendulumFigure(6000))[0];
      expect(path.length).toBeGreaterThan(2000);
      expect(maxTurnDeg(path)).toBeLessThan(12);
    });
    test('Plot Start 100, Plot End 0 and both together emit no zero-point path', () => {
      [{ plotStart: 100 }, { plotEnd: 0 }, { plotStart: 100, plotEnd: 0 }].forEach((range) => {
        const out = gen('harmonograph', { ...twoPendulumFigure(1200), ...range });
        expect(out.every((path) => path.length >= 2), JSON.stringify(range)).toBe(true);
      });
    });
  });

  describe('harmonograph dash budget (F4)', () => {
    test('thick sinusoidal dashes are bounded and fast', () => {
      const t0 = Date.now();
      const paths = gen('harmonograph', {
        renderMode: 'dashed', widthMultiplier: 6, thickeningMode: 'sinusoidal', dashLength: 0.5, dashGap: 0, samples: 6000, duration: 120,
      });
      expect(paths.length).toBeLessThanOrEqual(30000);
      expect(paths.length).toBeGreaterThan(1000);
      expect(Date.now() - t0).toBeLessThan(2500);
    });
  });

  describe('flowfield min steps (F7, F26)', () => {
    test('minSteps above maxSteps is clamped, not blank', () => {
      const paths = gen('flowfield', { minSteps: 200, maxSteps: 40, density: 300, stepLen: 3 });
      expect(paths.length).toBeGreaterThan(0);
    });
  });

  describe('new-layer stroke defaults (F20, F21)', () => {
    test('new layers are born with curve fitting; saved-document defaults are untouched', () => {
      const engine = new V.VectorEngine();
      ['flowfield', 'hyphae', 'attractor'].forEach((type) => {
        const id = engine.addLayer(type);
        expect(engine.layers.find((l) => l.id === id).params.curves).toBe(true);
        expect(V.ALGO_DEFAULTS[type].curves).toBe(false);
      });
    });
  });
});
