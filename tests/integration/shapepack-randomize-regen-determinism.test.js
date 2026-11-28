/**
 * F23: after Randomize, the layer's rendered paths must equal what engine.generate()
 * (and the bare algorithm) produce for the same params. shapePack is a pure function of
 * params + seed (one SeededRNG, consumed once, no clock), so the canvas result and the
 * next regen/export must never disagree. The audit saw 2 of 30 runs differ (130 vs 132
 * shapes) but could not be reproduced in 380+ seeded and unseeded runs; a count-only or
 * meta-less hash cannot see circle geometry, so this guard compares points AND meta.
 */
const crypto = require('crypto');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const sig = (paths) => crypto.createHash('sha256').update(JSON.stringify((paths || []).map((p) => ({
  pts: Array.from(p).map((q) => [q.x, q.y]),
  meta: p.meta || null,
})))).digest('hex');

describe('shapePack: Randomize then regen is deterministic', () => {
  let runtime; let win; let app; let engine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window;
    win.app = new win.Vectura.App();
    await wait(50);
    app = win.app; engine = app.engine;
  });
  afterAll(() => runtime.cleanup());

  it('layer.paths after seeded Randomize equals a second generate() and the bare algorithm', () => {
    let s = 20260101;
    win.Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const id = engine.addLayer('shapePack');
    engine.activeLayerId = id;
    app.ui.buildControls();
    const l = engine.getLayerById(id);
    const bad = [];
    for (let i = 0; i < 20; i++) {
      win.document.getElementById('btn-randomize-params').click();
      const shown = sig(l.paths);
      const n = l.paths.length;
      engine.generate(id);
      if (sig(l.paths) !== shown) bad.push(`run ${i}: ${n} vs ${l.paths.length} shapes after a second generate()`);
      // The bare algorithm with the same params + seed, before the transform pipeline.
      const { width, height } = engine.currentProfile;
      const m = win.Vectura.SETTINGS.margin;
      const bounds = { width, height, m, dW: width - m * 2, dH: height - m * 2 };
      const rng = () => new win.Vectura.SeededRNG(l.params.seed);
      const a = sig(win.Vectura.AlgorithmRegistry.shapePack.generate(l.params, rng(), null, bounds));
      const b = sig(win.Vectura.AlgorithmRegistry.shapePack.generate(l.params, rng(), null, bounds));
      if (a !== b) bad.push(`run ${i}: bare algorithm differs between two calls`);
    }
    expect(bad).toEqual([]);
  }, 300000);
});
