/**
 * Two Iso Voxel Randomize rolls (found by sweeping 150 seeded rolls) took 1.2-3.7 s of CPU and failed the
 * Randomize budget (3 s) on CI. Both put a many-ring shadow composite on a page-wide grid:
 *  - Contour fill ran a whole-grid chamfer and marching squares per level, with a global `Math.min` lookup
 *    per cell (slow in the jsdom/vm realm).
 *  - Wave fill sampled every row across the whole composite width, even where no ring is.
 * This pins their CPU cost and the exact geometry digest, so a speed-up cannot change the art.
 */
const crypto = require('crypto');
const { loadVecturaRuntime, isCoverageRun } = require('../helpers/load-vectura-runtime');
const CASES = require('./fixtures/iso-voxel-randomize-cost-cases.json');

// V8 coverage instrumentation makes these loops several times slower (the same 4x ratio randomize-never-blank
// uses: 3000 -> 12000), so the coverage shards get a 4x budget. Uninstrumented runs keep 1500 ms.
const BUDGET_MS = isCoverageRun() ? 6000 : 1500;

const cpuMs = (fn) => {
  const start = process.cpuUsage();
  fn();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
};

describe('Iso Voxel heavy Randomize rolls stay cheap', () => {
  let runtime;
  let app;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    app = new runtime.window.Vectura.App();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  Object.entries(CASES).forEach(([name, { params, digest }]) => {
    test(name, () => {
      const id = app.engine.addLayer('isoVoxel');
      const layer = app.engine.layers.find((l) => l.id === id);
      Object.assign(layer.params, params);
      app.engine.generate(id); // warm the JIT: the budget is about steady-state cost, as in Randomize
      const ms = cpuMs(() => app.engine.generate(id));
      const hash = crypto.createHash('md5').update(JSON.stringify(layer.paths.map((p) => Array.from(p, (q) => [q.x, q.y])))).digest('hex');
      expect(hash).toBe(digest);
      expect(ms).toBeLessThan(BUDGET_MS);
    });
  });
});
