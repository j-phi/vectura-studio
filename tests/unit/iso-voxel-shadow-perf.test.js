// Randomize run 0 (seed 47010) once cost isoVoxel ~8 s CPU: the cast shadow on lit faces ran a general polygon
// boolean (face triangles x union of shadow pieces) and one near-degenerate piece sent polygon-clipping into its
// "infinite loop" guard (~0.7 s) before it threw, twice per layer. Cast pieces and face triangles are convex, so
// they are now clipped directly (Sutherland-Hodgman) and only the small union per face is left to polygon-clipping.
// No assertion here reads a clock: under V8 coverage on a CI runner a CPU-ms budget measures the instrumentation.
// The tests check which guard tripped and at what limit. The Randomize time budget itself is checked by
// tests/integration/randomize-never-blank.test.js.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: true };
const SLOW_PARAMS = {"mode":"noise","gridSize":16,"maxHeight":9,"fill":0.66,"radialFalloff":1.2,"radialNoise":0.3,"ringWidth":1,"ringGap":1,"ringDrop":1,"doorway":true,"doorWidth":1,"erosion":0.18,"erosionNoise":0.55,"bandHeight":3,"bandShift":-1,"floatingBlocks":true,"sizePct":136,"offsetX":-16,"offsetY":48,"hatchMode":"shared","hatchSpacing":1.4000000000000001,"perFaceSpacing":false,"topSpacing":1.4,"leftSpacing":1.4,"rightSpacing":1.4,"shadowSpacing":1.4,"topCross":false,"leftCross":false,"rightCross":true,"shadowCross":false,"topFillStyle":"dots","leftFillStyle":"weave","rightFillStyle":"maze","shadowFillStyle":"weave","sharedAngle":65,"topAngle":0,"leftAngle":90,"rightAngle":30,"shadowAngle":30,"topFill":3,"leftFill":2,"rightFill":1,"shadeFaces":true,"outline":false,"topPen":3,"leftPen":3,"rightPen":4,"shadowPen":2,"outlinePen":1,"castShadow":false,"lightAzimuth":280,"lightDirectionSpace":"screen","lightElevation":21,"smoothing":0,"simplify":0,"curves":false,"clipShape":"circle","terraceStep":2,"heightJitter":0.1,"hatchJitter":3,"crossHatch":"off","seed":47010};
// Second draw of the same class (PR #267 CI, 5.1 s): the per-face shadow union of 41 clipped pieces ran polygon-clipping
// up to its 1e6-event guard (~0.9 s CPU locally) before it threw into the loose-ring fallback. isoVoxel now caps the
// guard at 150x the input events for those calls, so the doomed union fails in tens of ms with the same fallback output.
const UNION_PARAMS = {"mode":"nested","gridSize":13,"fill":0.56,"radialFalloff":2.9000000000000004,"radialNoise":0.15000000000000002,"ringWidth":4,"ringGap":2,"doorWidth":5,"erosion":0.12,"erosionNoise":0.55,"bandHeight":8,"bandShift":-1,"floatingBlocks":true,"sizePct":86,"offsetX":8,"offsetY":-18,"hatchSpacing":1.5,"perFaceSpacing":true,"topSpacing":7,"leftSpacing":1.2000000000000002,"rightSpacing":2.5,"shadowSpacing":2.4000000000000004,"leftCross":true,"rightCross":true,"shadowCross":true,"topFillStyle":"radial","leftFillStyle":"flowlines","rightFillStyle":"weave","shadowFillStyle":"truchet","sharedAngle":44,"topAngle":70,"leftAngle":148,"rightAngle":135,"shadowAngle":123,"topFill":2,"leftFill":1,"rightFill":0,"topPen":2,"leftPen":4,"rightPen":4,"lightAzimuth":285,"lightElevation":41,"clipShape":"diamond","terraceStep":2,"heightJitter":0.31,"hatchJitter":9,"seed":1851};

// Records every polygon-clipping call: input sweep events, the queue guard in force, and the error if it threw.
const recordCalls = (pc) => {
  const calls = [];
  const originals = {};
  ['union', 'intersection', 'difference', 'xor'].forEach((k) => {
    originals[k] = pc[k];
    pc[k] = (...args) => {
      let events = 0;
      args.forEach((mp) => mp.forEach((poly) => [].concat(poly).forEach((ring) => { events += ring.length * 2; })));
      const cap = pc.setMaxQueueSize(1); // returns the limit in force; put it straight back
      pc.setMaxQueueSize(cap);
      const call = { events, cap, error: null };
      calls.push(call);
      try {
        return originals[k](...args);
      } catch (err) {
        call.error = err.message;
        throw err;
      }
    };
  });
  return { calls, restore: () => Object.assign(pc, originals) };
};
const RUNAWAY = /Infinite loop/; // polygon-clipping's queue guard tripped

describe('isoVoxel shadow fill styles stay cheap on a degenerate cast-shadow scene', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  test('no shadow boolean of the run-0 scene spins into the queue guard', () => {
    const { calls, restore } = recordCalls(rt.window.polygonClipping);
    try {
      const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...clone(SLOW_PARAMS) };
      const paths = V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(p.seed), new V.SimpleNoise(p.seed), BOUNDS);
      expect(paths.length).toBeGreaterThan(1000);
      expect(calls.length).toBeGreaterThan(0);
      // A cheap early "Unable to find segment" throw is tolerated (the loose-ring fallback handles it); the 0.7 s
      // "Infinite loop" guard is not.
      expect(calls.filter((c) => RUNAWAY.test(c.error))).toEqual([]);
    } finally {
      restore();
    }
  });

  test('a degenerate per-face shadow union trips the capped guard instead of the 1e6-event one', () => {
    const { calls, restore } = recordCalls(rt.window.polygonClipping);
    try {
      // Through the engine, as Randomize does: the seed, bounds and layer defaults all feed the same scene.
      const engine = new V.VectorEngine();
      const id = engine.addLayer('isoVoxel');
      const layer = engine.layers.find((l) => l.id === id);
      Object.assign(layer.params, clone(UNION_PARAMS));
      calls.length = 0;
      engine.generate(id);
      expect(layer.paths.length).toBeGreaterThan(1000);
      const runaway = calls.filter((c) => RUNAWAY.test(c.error));
      expect(runaway.length).toBeGreaterThan(0); // the scene still hits the degenerate union; only its cost changed
      // The guard that stopped it is sized to the input (~850 ms CPU per call at the default 1e6, ~30 ms capped).
      runaway.forEach((c) => expect(c.cap).toBeLessThanOrEqual(Math.max(20000, c.events * 150)));
    } finally {
      restore();
    }
  });

  // The cap above is only worth something if the vendored library enforces it.
  test('the vendored polygon-clipping stops at the queue limit that setMaxQueueSize sets', () => {
    const pc = rt.window.polygonClipping;
    const square = (x) => [[[x, 0], [x + 2, 0], [x + 2, 2], [x, 2], [x, 0]]];
    const prev = pc.setMaxQueueSize(4);
    try {
      expect(() => pc.union(square(0), square(1))).toThrow(/queue size too big/);
    } finally {
      pc.setMaxQueueSize(prev);
    }
    expect(pc.union(square(0), square(1)).length).toBe(1);
  });
});
