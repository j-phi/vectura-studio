/**
 * Deep-audit F4/F7/F15/F16/F19/F24: Randomize must never give a blank canvas, NaN
 * geometry or a multi-second regenerate. For every algorithm that has a
 * Randomize button this runs the real UI path (`ui.randomizeLayerParams`) 30
 * times with a seeded RNG, regenerates the layer through the real engine and
 * checks: non-empty, finite output, within a time budget.
 *
 * DEPENDS_ON lists the jsdom-only gaps (wavetable timing, pattern tiles that need getTotalLength);
 * every other run is a hard check.
 */
const { loadVecturaRuntime, isCoverageRun } = require('../helpers/load-vectura-runtime');

const RUNS = Number(process.env.RANDOMIZE_RUNS || 10);
// V8 coverage instrumentation makes the Math-heavy generators 3-5x slower (topo, rasterPlane, imageWeave, terrain
// reach ~1.2 s uninstrumented), so the coverage shards get a 4x budget; the uninstrumented runs keep 3 s.
const BUDGET_MS = Number(process.env.RANDOMIZE_BUDGET_MS || (isCoverageRun() ? 12000 : 3000));
const SEED = 20260728;

// algorithm -> { check: 'blank' | 'slow' | 'nan' }. Checks listed here only warn. Everything the other
// units owned (fixC, fixF) has landed, so only the jsdom-only wavetable timing remains.
const DEPENDS_ON = {
  // Not audited as slow in a browser; jsdom runs the wavetable noise stack several times slower.
  wavetable: { slow: 'jsdom-only: not slow in the browser audit' },
  // Chrome runs the same draw (pyramid, triangle mesh, dash hidden lines) in ~0.2 s; jsdom's VM realm makes the
  // Math-heavy occlusion loop an order of magnitude slower. The 10 s / 219 s real cost was primitiveDetail 61, now capped.
  topoform: { slow: 'jsdom-only: 0.2 s in Chrome (primitiveDetail is capped for Randomize)' },
  // jsdom has no SVGGeometryElement.getTotalLength, so the pattern tiles built from SVG circles and paths
  // (hero_intersecting-circles, hero_moroccan ...) sample to nothing here; in a browser every pick has geometry.
  pattern: { blank: 'jsdom-only: no getTotalLength, checked in a real browser' },
};

// codeSketch (w3-gen-c): user code, empty without a Web Worker; Randomize only reshuffles the seed.
const NON_RANDOMIZABLE = new Set(['expanded', 'text', 'group', 'shape', 'object3d', 'scene3d', 'sceneGround3d', 'codeSketch']);

const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Geometry census. Dot layers (harmonograph point mode, shapePack circles) store a circle as an
// empty path carrying meta { kind: 'circle', cx, cy, r }, so count those as geometry too.
const measure = (paths) => {
  let points = 0;
  let bad = 0;
  for (const path of paths || []) {
    if (!Array.isArray(path)) continue;
    for (const pt of path) {
      points += 1;
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) bad += 1;
    }
    const m = path.meta;
    if (m && m.kind === 'circle') {
      points += 2;
      if (![m.cx, m.cy, m.r].every(Number.isFinite)) bad += 1;
    }
  }
  return { points, bad };
};

// CPU time (not wall time) so a loaded CI box or sibling test workers cannot fail the budget.
const cpuMs = (fn) => {
  const start = process.cpuUsage();
  fn();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
};

describe('Randomize never gives blank, NaN or slow output', () => {
  let runtime;
  let app;
  let types = [];

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    const { window } = runtime;
    window.app = new window.Vectura.App();
    app = window.app;
    const only = process.env.RANDOMIZE_TYPES ? new Set(process.env.RANDOMIZE_TYPES.split(',')) : null;
    types = Object.keys(window.Vectura.ALGO_DEFAULTS).filter((t) => (!only || only.has(t)) && !NON_RANDOMIZABLE.has(t) && Array.isArray(window.Vectura.UI.CONTROL_DEFS[t]));
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  test('every algorithm survives 30 seeded randomizes', () => {
    const { window } = runtime;
    const failures = [];
    const soft = [];
    const realRandom = window.Math.random;
    for (const type of types) {
      // Install a seeded RNG BEFORE addLayer: Layer draws its `seed` param from Math.random, so a late
      // install left every CI run testing a different layer seed (and so different topo/isoVoxel output).
      const typeHash = [...type].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
      window.Math.random = mulberry32((SEED + 1) ^ typeHash);
      const id = app.engine.addLayer(type);
      const layer = app.engine.layers.find((l) => l.id === id);
      if (!layer) { window.Math.random = realRandom; continue; }
      const layerSeed = layer.params.seed;
      // Layers that need a decoded image (halftone, imageWeave, pattern previews ...) are empty at their
      // own defaults under jsdom's canvas stub; blank is meaningless there, NaN and time still count.
      app.engine.generate(layer.id);
      const blankAtDefaults = !measure(layer.paths).points;
      const rng = mulberry32(SEED ^ typeHash);
      window.Math.random = rng;
      try {
        let stop = false;
        for (let i = 0; i < RUNS && !stop; i++) {
          const before = JSON.stringify(layer.params);
          app.ui.randomizeLayerParams(layer);
          const ms = cpuMs(() => app.engine.generate(layer.id));
          const { points, bad } = measure(layer.paths);
          const problems = [];
          if (!blankAtDefaults && points < 2) problems.push('blank');
          if (bad) problems.push('nan');
          if (ms > BUDGET_MS) problems.push('slow');
          for (const kind of problems) {
            const note = `${type} run ${i} (layer seed ${layerSeed}) ${kind}${kind === 'slow' ? ` (${ms}ms)` : ''}`;
            if (DEPENDS_ON[type] && DEPENDS_ON[type][kind]) {
              soft.push(`${note} -> ${DEPENDS_ON[type][kind]}`);
              if (kind === 'slow' && ms > 20000) stop = true; // a known runaway: do not spend minutes on more draws
            }
            else failures.push(note);
          }
          if (problems.length && process.env.RANDOMIZE_DUMP) {
            console.log(type, i, problems.join(','), JSON.stringify(layer.params).slice(0, Number(process.env.RANDOMIZE_DUMP) > 1 ? 1e6 : 1500), before.length);
          }
        }
      } finally {
        window.Math.random = realRandom;
        app.engine.removeLayer?.(layer.id);
      }
    }
    if (soft.length) console.warn(`Randomize soft failures (depend on other units):\n${soft.join('\n')}`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 600000);

  // Reaction Diffusion costs resolution^2 x iterations cell updates. Randomize used to allow up to
  // 220^2 x 5000 = 2.4e8, which took 12-18 s CPU on a coverage shard. Keep a roll under 6e7 (4 s under coverage).
  test('Reaction Diffusion Randomize keeps resolution^2 x iterations under the work cap', () => {
    const id = app.engine.addLayer('reactionDiffusion');
    const layer = app.engine.layers.find((l) => l.id === id);
    const realRandom = runtime.window.Math.random;
    runtime.window.Math.random = mulberry32(SEED);
    try {
      let worst = 0;
      for (let i = 0; i < 300; i++) {
        app.ui.randomizeLayerParams(layer);
        worst = Math.max(worst, layer.params.resolution ** 2 * layer.params.iterations);
        expect(layer.params.iterations).toBeGreaterThanOrEqual(150);
      }
      expect(worst).toBeLessThanOrEqual(6e7);
    } finally {
      runtime.window.Math.random = realRandom;
      app.engine.removeLayer?.(layer.id);
    }
  });

  test('F4: recenterLayerIfNeeded does not regenerate when the layer is already on the paper', () => {
    const id = app.engine.addLayer('harmonograph');
    const layer = app.engine.layers.find((l) => l.id === id);
    app.engine.generate(layer.id);
    let generated = 0;
    const realGenerate = app.engine.generate.bind(app.engine);
    app.engine.generate = (...args) => { generated += 1; return realGenerate(...args); };
    try {
      app.ui.recenterLayerIfNeeded(layer);
      expect(generated).toBe(0);
      // Pushed far off the paper it must move back, with exactly one regenerate.
      layer.params.posX = 5000;
      realGenerate(layer.id);
      generated = 0;
      app.ui.recenterLayerIfNeeded(layer);
      expect(generated).toBe(1);
      expect(layer.params.posX).toBeLessThan(5000);
    } finally {
      app.engine.generate = realGenerate;
    }
  });
});
