// Randomize run 0 (seed 47010) once cost isoVoxel ~8 s CPU: the cast shadow on lit faces ran a general polygon
// boolean (face triangles x union of shadow pieces) and one near-degenerate piece sent polygon-clipping into its
// "infinite loop" guard (~0.7 s) before it threw, twice per layer. Cast pieces and face triangles are convex, so
// they are now clipped directly (Sutherland-Hodgman) and only the small union per face is left to polygon-clipping.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: true };
const SLOW_PARAMS = {"mode":"noise","gridSize":16,"maxHeight":9,"fill":0.66,"radialFalloff":1.2,"radialNoise":0.3,"ringWidth":1,"ringGap":1,"ringDrop":1,"doorway":true,"doorWidth":1,"erosion":0.18,"erosionNoise":0.55,"bandHeight":3,"bandShift":-1,"floatingBlocks":true,"sizePct":136,"offsetX":-16,"offsetY":48,"hatchMode":"shared","hatchSpacing":1.4000000000000001,"perFaceSpacing":false,"topSpacing":1.4,"leftSpacing":1.4,"rightSpacing":1.4,"shadowSpacing":1.4,"topCross":false,"leftCross":false,"rightCross":true,"shadowCross":false,"topFillStyle":"dots","leftFillStyle":"weave","rightFillStyle":"maze","shadowFillStyle":"weave","sharedAngle":65,"topAngle":0,"leftAngle":90,"rightAngle":30,"shadowAngle":30,"topFill":3,"leftFill":2,"rightFill":1,"shadeFaces":true,"outline":false,"topPen":3,"leftPen":3,"rightPen":4,"shadowPen":2,"outlinePen":1,"castShadow":false,"lightAzimuth":280,"lightDirectionSpace":"screen","lightElevation":21,"smoothing":0,"simplify":0,"curves":false,"clipShape":"circle","terraceStep":2,"heightJitter":0.1,"hatchJitter":3,"crossHatch":"off","seed":47010};
// Second draw of the same class (PR #267 CI, 5.1 s): the per-face shadow union of 41 clipped pieces ran polygon-clipping
// up to its 1e6-event guard (~0.9 s CPU locally) before it threw into the loose-ring fallback. isoVoxel now caps the
// guard at 150x the input events for those calls, so the doomed union fails in tens of ms with the same fallback output.
const UNION_PARAMS = {"mode":"nested","gridSize":13,"fill":0.56,"radialFalloff":2.9000000000000004,"radialNoise":0.15000000000000002,"ringWidth":4,"ringGap":2,"doorWidth":5,"erosion":0.12,"erosionNoise":0.55,"bandHeight":8,"bandShift":-1,"floatingBlocks":true,"sizePct":86,"offsetX":8,"offsetY":-18,"hatchSpacing":1.5,"perFaceSpacing":true,"topSpacing":7,"leftSpacing":1.2000000000000002,"rightSpacing":2.5,"shadowSpacing":2.4000000000000004,"leftCross":true,"rightCross":true,"shadowCross":true,"topFillStyle":"radial","leftFillStyle":"flowlines","rightFillStyle":"weave","shadowFillStyle":"truchet","sharedAngle":44,"topAngle":70,"leftAngle":148,"rightAngle":135,"shadowAngle":123,"topFill":2,"leftFill":1,"rightFill":0,"topPen":2,"leftPen":4,"rightPen":4,"lightAzimuth":285,"lightElevation":41,"clipShape":"diamond","terraceStep":2,"heightJitter":0.31,"hatchJitter":9,"seed":1851};

describe('isoVoxel shadow fill styles stay cheap on a degenerate cast-shadow scene', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  test('failing polygon-clipping calls stay cheap and the layer generates well inside the Randomize budget', () => {
    const pc = rt.window.polygonClipping;
    const originals = {};
    let thrown = 0;
    let failedMs = 0; // wall time burnt inside calls that ended in an exception
    ['union', 'intersection', 'difference', 'xor'].forEach((k) => {
      originals[k] = pc[k];
      pc[k] = (...args) => {
        const t0 = Date.now();
        try {
          return originals[k](...args);
        } catch (err) {
          thrown += 1;
          failedMs += Date.now() - t0;
          throw err;
        }
      };
    });
    try {
      const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...clone(SLOW_PARAMS) };
      const start = process.cpuUsage();
      const paths = V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(p.seed), new V.SimpleNoise(p.seed), BOUNDS);
      const used = process.cpuUsage(start);
      const ms = (used.user + used.system) / 1000;
      expect(paths.length).toBeGreaterThan(1000);
      // A cheap early "Unable to find segment" throw is tolerated (the loose-ring fallback handles it); the 0.7 s
      // "Infinite loop" guard is not.
      expect(failedMs).toBeLessThan(150);
      expect(ms).toBeLessThan(3000);
    } finally {
      Object.assign(pc, originals);
    }
  });
  test('a degenerate per-face shadow union trips the capped guard instead of the 1e6-event one', () => {
    const pc = rt.window.polygonClipping;
    const originals = {};
    let thrown = 0;
    let failedMs = 0;
    ['union', 'intersection', 'difference', 'xor'].forEach((k) => {
      originals[k] = pc[k];
      pc[k] = (...args) => {
        const t0 = process.cpuUsage();
        try {
          return originals[k](...args);
        } catch (err) {
          thrown += 1;
          const used = process.cpuUsage(t0);
          failedMs += (used.user + used.system) / 1000;
          throw err;
        }
      };
    });
    try {
      // Through the engine, as Randomize does: the seed, bounds and layer defaults all feed the same scene.
      const engine = new V.VectorEngine();
      const id = engine.addLayer('isoVoxel');
      const layer = engine.layers.find((l) => l.id === id);
      Object.assign(layer.params, clone(UNION_PARAMS));
      engine.generate(id);
      expect(layer.paths.length).toBeGreaterThan(1000);
      expect(thrown).toBeGreaterThan(0); // the scene still hits the degenerate union; only its cost changed
      // Uncapped, each failing call burns ~850 ms CPU; capped, ~30 ms.
      expect(failedMs).toBeLessThan(250);
    } finally {
      Object.assign(pc, originals);
    }
  });
});
