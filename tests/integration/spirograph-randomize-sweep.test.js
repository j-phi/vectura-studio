/**
 * Spirograph Randomize must always give a closed, clean roulette.
 *
 * Bug (v1.5.79): Randomize rolled Main Teeth and Gear Teeth uniformly (up to 500 / 499). The curve closes only
 * after gear / gcd(main, gear) polar loops, but the generator capped that at 80, so most rolls ended in an open
 * tail (a chord back to the start) and the rest were sparse, notched meshes. Measured over 60 seeded rolls before
 * the fix: 36 open, 10 with more than 6 % sharp turns. After: 0 and 0.
 * Runs the real UI path (ui.randomizeLayerParams) and the real engine generate.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const RUNS = Number(process.env.SPIRO_RUNS || 40);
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
const closureGap = (path) => {
  const n = path.length;
  const seg = [];
  for (let i = 1; i < n; i++) seg.push(Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const med = seg.sort((a, b) => a - b)[seg.length >> 1] || 1;
  // path[n - 1] is the forced close; the real last sample must already sit one step from the start.
  return Math.hypot(path[n - 2].x - path[0].x, path[n - 2].y - path[0].y) / med;
};
const sharpFraction = (path) => {
  let sharp = 0;
  for (let i = 2; i < path.length; i++) {
    const a = Math.atan2(path[i - 1].y - path[i - 2].y, path[i - 1].x - path[i - 2].x);
    const b = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > Math.PI / 3) sharp += 1;
  }
  return sharp / path.length;
};

describe('spirograph Randomize sweep', () => {
  let runtime;
  let app;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    runtime.window.app = new runtime.window.Vectura.App();
    app = runtime.window.app;
  });
  afterAll(() => runtime?.cleanup?.());

  test('every seeded randomize is closed, not sparse and has a period of 3 to 40 loops', () => {
    const { window } = runtime;
    const layer = app.engine.layers.find((l) => l.id === app.engine.addLayer('spirograph'));
    const real = window.Math.random;
    window.Math.random = mulberry32(12345);
    const open = [];
    const zigzag = [];
    const period = [];
    try {
      for (let i = 0; i < RUNS; i++) {
        app.ui.randomizeLayerParams(layer);
        app.engine.generate(layer.id);
        const { mainTeeth: M, gearTeeth: G } = layer.params;
        let g = G; let h = M;
        while (h) [g, h] = [h, g % h];
        const loops = G / g;
        if (loops < 3 || loops > 40 || G > M) period.push(`run ${i}: main ${M}, gear ${G}, loops ${loops}`);
        layer.paths.forEach((path) => {
          if (closureGap(path) > 4.5) open.push(`run ${i}: gap ${closureGap(path).toFixed(1)}`);
          if (sharpFraction(path) > 0.06) zigzag.push(`run ${i}: sharp ${sharpFraction(path).toFixed(3)}`);
        });
      }
    } finally {
      window.Math.random = real;
    }
    expect(open).toEqual([]);
    expect(zigzag).toEqual([]);
    expect(period).toEqual([]);
  }, 300000);

  test('a ratio with a period above 80 loops still closes (no capped period)', () => {
    const V = runtime.window.Vectura;
    const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.spirograph)), mainTeeth: 191, gearTeeth: 357, rollMode: 'outside', mainShape: 'circle' };
    const paths = V.Algorithms.spirograph.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true });
    expect(closureGap(paths[0])).toBeLessThan(4.5);
  });
});
