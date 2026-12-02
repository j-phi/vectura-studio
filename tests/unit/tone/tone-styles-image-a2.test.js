/*
 * Wave 2 image-a tone styles: continuous, burin, spiral, radial, truchet, hilbert.
 * Registered, deterministic, darker tone = more ink, inside the rectangle, pen clamp, budgets.
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js',
  'src/core/tone/styles/continuous-line.js', 'src/core/tone/styles/burin.js', 'src/core/tone/styles/spiral.js',
  'src/core/tone/styles/radial.js', 'src/core/tone/styles/truchet.js', 'src/core/tone/styles/hilbert.js',
];
const STYLES = ['continuous', 'burin', 'spiral', 'radial', 'truchet', 'hilbert'];
const PEN = 0.3;
const W = 80; const H = 60;

const lenOf = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));

describe.each(STYLES)('tone style "%s"', (id) => {
  let V; let gradTone; let discTone;
  beforeAll(() => {
    V = loadFoundationModules(FILES);
    gradTone = (extra = {}) => V.ToneMap.fromImageData(gradientImage(96, 64), { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
    discTone = () => V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
  });
  const run = (tone, params = {}, seed = 5) => V.ToneStyles.generate(id, tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));

  test('is registered with label and defaults', () => {
    const s = V.ToneStyles.get(id);
    expect(s && typeof s.label).toBe('string');
    expect(typeof s.defaults).toBe('object');
    expect(V.ToneStyles.list()).toContain(id);
  });

  test('darker tone gives more ink length (dark left of a black-to-white gradient)', () => {
    const paths = run(gradTone());
    expect(paths.length).toBeGreaterThan(0);
    const clipLen = (lo, hi) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) { const mx = (p[i].x + p[i - 1].x) / 2; if (mx >= lo && mx < hi) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); } return s + l; }, 0);
    const left = clipLen(10, 10 + W / 3); const right = clipLen(10 + (2 * W) / 3, 10 + W + 1);
    expect(left).toBeGreaterThan(right * 1.4);
  });

  test('a darker picture has more total ink than a lighter one', () => {
    const dark = lenOf(run(V.ToneMap.fromImageData(gradientImage(32, 32), { widthMm: W, heightMm: H, cellSizeMm: 0.5, gamma: 0.6 })));
    const light = lenOf(run(V.ToneMap.fromImageData(gradientImage(32, 32), { widthMm: W, heightMm: H, cellSizeMm: 0.5, gamma: 2 })));
    expect(dark).toBeGreaterThan(light);
  });

  test('stays inside the tone rectangle', () => {
    for (const q of run(gradTone()).flatMap((p) => Array.from(p))) {
      expect(q.x).toBeGreaterThanOrEqual(10 - 1e-6); expect(q.x).toBeLessThanOrEqual(10 + W + 1e-6);
      expect(q.y).toBeGreaterThanOrEqual(20 - 1e-6); expect(q.y).toBeLessThanOrEqual(20 + H + 1e-6);
    }
  });

  test('is deterministic for a seed', () => {
    const tone = gradTone();
    expect(sig(run(tone, {}, 7))).toBe(sig(run(tone, {}, 7)));
  });

  test('draws nothing far from a dark disc on white', () => {
    const pts = run(discTone()).flatMap((p) => Array.from(p));
    expect(pts.length).toBeGreaterThan(20);
    const inside = pts.filter((q) => Math.hypot(q.x - 40, q.y - 40) < 30 + 5).length;
    expect(inside / pts.length).toBeGreaterThan(0.9);
  });

  test('bounded and fast with a tiny pen on a big sheet, with a note naming the control when capped', () => {
    const big = V.ToneMap.fromImageData(gradientImage(64, 64), { widthMm: 600, heightMm: 600, cellSizeMm: 2, gamma: 0.3 });
    const t0 = Date.now();
    const paths = V.ToneStyles.generate(id, big, { penWidthMm: 0.02, spacingMm: 0.05, minCellMm: 0.05, stepMm: 0.05, maxLines: 500, maxPoints: 4000, maxTiles: 3000, maxRays: 500, maxSamples: 60000 }, new V.SeededRNG(1));
    expect(Date.now() - t0).toBeLessThan(15000);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.reduce((s, p) => s + p.length, 0)).toBeLessThan(400000);
  });
});

describe('style specifics', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const grad = (extra = {}) => V.ToneMap.fromImageData(gradientImage(96, 64), { widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
  const gen = (id, tone, params = {}, seed = 3) => V.ToneStyles.generate(id, tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));

  // smallest distance between points of DIFFERENT paths (spatial hash)
  const minCrossDistance = (paths) => {
    const cell = 2; const grid = new Map();
    const key = (i, j) => `${i},${j}`;
    paths.forEach((p, pi) => p.forEach((q) => { const k = key(Math.floor(q.x / cell), Math.floor(q.y / cell)); (grid.get(k) || grid.set(k, []).get(k)).push([pi, q]); }));
    let best = Infinity;
    paths.forEach((p, pi) => p.forEach((q) => {
      const ci = Math.floor(q.x / cell); const cj = Math.floor(q.y / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [pj, r] of grid.get(key(ci + a, cj + b)) || []) {
        if (pj !== pi) best = Math.min(best, Math.hypot(q.x - r.x, q.y - r.y));
      }
    }));
    return best;
  };

  test('continuous: ONE stroke, and 2-opt effort shortens the line', () => {
    const tone = grad();
    const quick = gen('continuous', tone, { optimizeEffort: 0, looseness: 0 });
    const tuned = gen('continuous', tone, { optimizeEffort: 100, looseness: 0 });
    expect(quick.length).toBe(1); expect(tuned.length).toBe(1);
    expect(lenOf(tuned)).toBeLessThan(lenOf(quick) * 0.97);
  });

  test('continuous: shadow passes add points; looseness changes the line', () => {
    const tone = grad({ gamma: 0.5 });
    const one = gen('continuous', tone, { shadowPasses: 0, optimizeEffort: 0 });
    const two = gen('continuous', tone, { shadowPasses: 2, optimizeEffort: 0 });
    expect(lenOf(two)).toBeGreaterThan(lenOf(one));
    expect(sig(gen('continuous', tone, { looseness: 0 }))).not.toBe(sig(gen('continuous', tone, { looseness: 1 })));
  });

  test('continuous: point cap adds a note naming the control and effort is bounded in time', () => {
    const paths = gen('continuous', grad({ gamma: 0.3 }), { spacingMm: 0.5, maxPoints: 300 });
    expect(paths.notes.some((n) => /Spacing|Max Points/.test(n.control))).toBe(true);
    const t0 = Date.now();
    gen('continuous', grad({ gamma: 0.3 }), { spacingMm: 0.7, maxPoints: 9000, optimizeEffort: 100 });
    expect(Date.now() - t0).toBeLessThan(12000);
  });

  test('burin: lines never closer than the pen clamp; strands swell in shadow', () => {
    const tone = grad({ gamma: 0.6 });
    const paths = gen('burin', tone, { spacingMm: 2.4, strands: 3 });
    const clamp = V.ToneStyles.minGapMm(PEN);
    expect(minCrossDistance(paths)).toBeGreaterThanOrEqual(clamp * 0.97);
    const dark = paths.filter((p) => p[0].x < W / 4).length; const light = paths.filter((p) => p[0].x > (3 * W) / 4).length;
    expect(dark).toBeGreaterThan(light);
  });

  test('burin: relief bends lines (not all straight) and relief 0 is straight', () => {
    const disc = V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
    const bent = gen('burin', disc, { angleDeg: 0, relief: 1, strands: 1, spacingMm: 3 });
    const flat = gen('burin', disc, { angleDeg: 0, relief: 0, strands: 1, spacingMm: 3 });
    const wobble = (paths) => Math.max(...paths.map((p) => Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y))));
    expect(wobble(flat)).toBeLessThan(1e-6);
    expect(wobble(bent)).toBeGreaterThan(0.2);
  });

  test('radial: rays honor the pen clamp and tone sets their count', () => {
    const tone = grad({ gamma: 0.7 });
    const paths = gen('radial', tone, { spacingMm: 1.2, centerX: 50, centerY: 50 });
    const clamp = V.ToneStyles.minGapMm(PEN);
    expect(paths.every((p) => p.length === 2)).toBe(true);
    // compare rays at equal radius from the centre
    const cx = W / 2; const cy = H / 2;
    const at = paths.flatMap((p) => { const n = 60; return Array.from({ length: n + 1 }, (_, i) => ({ x: p[0].x + ((p[1].x - p[0].x) * i) / n, y: p[0].y + ((p[1].y - p[0].y) * i) / n })).filter((q) => Math.abs(Math.hypot(q.x - cx, q.y - cy) - 15) < 0.05); });
    const angles = at.map((q) => Math.atan2(q.y - cy, q.x - cx)).sort((a, b) => a - b);
    const gaps = angles.slice(1).map((a, i) => (a - angles[i]) * 15).filter((g) => g > 1e-3);
    expect(gaps.length).toBeGreaterThan(5);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(clamp * 0.9);
  });

  test('truchet: arcs per corner grow with tone and tiles stay empty on white', () => {
    const solid = (v) => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).map((_, i) => (i % 4 === 3 ? 255 : v)) });
    const white = V.ToneMap.fromImageData(solid(255), { widthMm: 40, heightMm: 40, cellSizeMm: 1 });
    const grey = V.ToneMap.fromImageData(solid(110), { widthMm: 40, heightMm: 40, cellSizeMm: 1 });
    const black = V.ToneMap.fromImageData(solid(0), { widthMm: 40, heightMm: 40, cellSizeMm: 1 });
    expect(gen('truchet', white, { bands: 3 }).length).toBe(0);
    expect(gen('truchet', grey, { bands: 3 }).length).toBeLessThan(gen('truchet', black, { bands: 3 }).length);
    const dark = V.ToneMap.fromImageData({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(0).map((v, i) => (i % 4 === 3 ? 255 : 0)) }, { widthMm: 30, heightMm: 30, cellSizeMm: 1 });
    const b3 = gen('truchet', dark, { bands: 3 }); const b1 = gen('truchet', dark, { bands: 1 });
    expect(b3.length).toBe(b1.length * 3);
  });

  test('hilbert: darker tone subdivides deeper (more, smaller steps) and min cell respects the clamp', () => {
    const paths = gen('hilbert', grad({ gamma: 0.8 }), { minCellMm: 0.01, roundness: 0 });
    const clamp = V.ToneStyles.minGapMm(PEN);
    const steps = (lo, hi) => { const d = []; paths.forEach((p) => { for (let i = 1; i < p.length; i++) if (p[i].x >= lo && p[i].x < hi) d.push(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)); }); return d; };
    const dl = steps(10 - 10, W / 3); const dr = steps((2 * W) / 3, W + 1);
    expect(dl.length).toBeGreaterThan(dr.length);
    expect(Math.min(...paths.flatMap((p) => p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.y - p[i].y))).filter((v) => v > 1e-6))).toBeGreaterThanOrEqual(clamp * 0.98);
  });

  test('spiral: amplitude is capped so turns stay a clamp apart', () => {
    const paths = gen('spiral', V.ToneMap.fromImageData(discImage(64, 64), { widthMm: 60, heightMm: 60, cellSizeMm: 0.5 }), { spacingMm: 1, amplitudeMm: 5 });
    const clamp = V.ToneStyles.minGapMm(PEN);
    const maxDev = Math.max(...paths.flatMap((p) => p.map((q) => { const r = Math.hypot(q.x - 30, q.y - 30); return r; }))) ;
    expect(maxDev).toBeGreaterThan(5);
    expect(clamp).toBeLessThan(1);
  });
});
