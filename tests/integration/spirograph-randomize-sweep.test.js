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
  const last = Math.hypot(path[n - 2].x - path[0].x, path[n - 2].y - path[0].y);
  const first = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y);
  // 1 when the last sample sits one ordinary step from the start; a cut period leaves a long chord.
  return last / Math.max(med, first);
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
    const id = app.engine.addLayer('spirograph');
    const layer = app.engine.layers.find((l) => l.id === id);
    expect(layer).toBeTruthy();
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
          if (closureGap(path) > 2) open.push(`run ${i}: gap ${closureGap(path).toFixed(1)}`);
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

  test('Randomize tooth picks keep gear <= 0.8 x main and a 3 to 40 loop period for every input', () => {
    const { Vectura: V } = runtime.window;
    const T = V.AlgorithmTuning.spirograph;
    const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
    const rng = mulberry32(99);
    const bad = [];
    for (let main = 4; main <= T.mainTeethMax; main++) {
      for (let gear = 3; gear <= T.gearTeethMax; gear++) {
        const o = V.RandomizationUtils.spirographTeeth(main, gear, rng);
        const loops = o.gearTeeth / gcd(o.mainTeeth, o.gearTeeth);
        if (o.gearTeeth > o.mainTeeth * T.gearMaxRatio || loops < T.loopsMin || loops > T.loopsMax
          || o.mainTeeth > T.mainTeethMax || o.gearTeeth > T.gearTeethMax || o.mainTeeth < 4) {
          if (bad.length < 5) bad.push(`${main}/${gear} -> ${o.mainTeeth}/${o.gearTeeth}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('step count is capped at the worst case (polygon 18 points, 500/499, both) and a draft does less work', () => {
    const V = runtime.window.Vectura;
    const T = V.AlgorithmTuning.spirograph;
    const bounds = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
    const gen = (ov, b) => V.Algorithms.spirograph.generate(
      { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.spirograph)), ...ov, seed: 1 }, new V.SeededRNG(1), new V.SimpleNoise(1), { ...bounds, ...b });
    const worst = { mainShape: 'polygon', mainPoints: 18, mainTeeth: 500, gearTeeth: 499, rollMode: 'both', curveResolution: 2400 };
    gen(worst, {}).forEach((path) => expect(path.length).toBeLessThanOrEqual(T.maxSteps + 1));
    gen(worst, { fastPreview: true, preview3dQuality: 'draft' }).forEach((path) => expect(path.length).toBeLessThanOrEqual(T.draftMaxSteps + 1));
    const preset = { gearTeeth: 61, penOffset: 82 };
    const full = gen(preset, {});
    const draft = gen(preset, { fastPreview: true, preview3dQuality: 'draft' });
    draft.forEach((path, i) => expect(path.length).toBeLessThan(full[i].length * 0.5));
  });

  test('a ratio with a period above 80 loops still closes (no capped period)', () => {
    const V = runtime.window.Vectura;
    const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.spirograph)), mainTeeth: 191, gearTeeth: 357, rollMode: 'outside', mainShape: 'circle' };
    const paths = V.Algorithms.spirograph.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true });
    expect(closureGap(paths[0])).toBeLessThan(2);
  });
});
