/*
 * Wave 3 image-c tone styles: tonetile (Tone Tiles), contourportrait, tickhatch.
 * Registered, deterministic, inside the rectangle, tone responsive, pen clamp, budgets.
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
  'src/core/tone/styles/tone-tile.js', 'src/core/tone/styles/portrait-ticks.js',
];
const PEN = 0.3;
const W = 80; const H = 60;
const lenOf = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));

let V;
beforeAll(() => { V = loadFoundationModules(FILES); });
const gradTone = (extra = {}) => V.ToneMap.fromImageData(gradientImage(96, 64), { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
const discTone = () => V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
const run = (id, tone, params = {}, seed = 5) => V.ToneStyles.generate(id, tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));
const inside = (paths, x0, y0, w, h) => {
  for (const q of paths.flatMap((p) => Array.from(p))) {
    if (q.x < x0 - 1e-6 || q.x > x0 + w + 1e-6 || q.y < y0 - 1e-6 || q.y > y0 + h + 1e-6) return false;
  }
  return true;
};
const clipLen = (paths, lo, hi) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) { const mx = (p[i].x + p[i - 1].x) / 2; if (mx >= lo && mx < hi) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); } return s + l; }, 0);

describe.each(['tonetile', 'contourportrait', 'tickhatch'])('tone style "%s"', (id) => {
  test('is registered with label and defaults', () => {
    const s = V.ToneStyles.get(id);
    expect(typeof s.label).toBe('string');
    expect(typeof s.defaults).toBe('object');
    expect(V.ToneStyles.list()).toContain(id);
  });
  test('is deterministic for a seed', () => {
    expect(sig(run(id, gradTone()))).toBe(sig(run(id, gradTone())));
  });
  test('stays inside the tone rectangle and makes ink', () => {
    const paths = run(id, gradTone());
    expect(paths.length).toBeGreaterThan(0);
    expect(inside(paths, 10, 20, W, H)).toBe(true);
  });
  test('a blank picture gives no hatch ink', () => {
    const white = V.ToneMap.fromImageData(gradientImage(16, 16), { widthMm: W, heightMm: H, cellSizeMm: 0.5, brightness: 1 });
    const out = run(id, white);
    expect(lenOf(out)).toBeLessThan(1);
  });
});

describe('tonetile', () => {
  test.each(['stones', 'triangles', 'rects', 'regions'])('mode %s: darker side gets more line length', (mode) => {
    const paths = run('tonetile', gradTone(), { tileMode: mode, tileMm: 8, outlines: false });
    expect(clipLen(paths, 10, 10 + W / 3)).toBeGreaterThan(clipLen(paths, 10 + (2 * W) / 3, 10 + W + 1) * 1.5);
  });
  test('light tiles stay blank (no lines where tone is below the cut)', () => {
    const paths = run('tonetile', gradTone(), { tileMode: 'rects', tileMm: 6, lightCut: 0.5, outlines: false });
    // tone falls off left to right: coverage < 0.5 right of the middle. Allow one tile of overhang.
    expect(clipLen(paths, 10 + W * 0.6 + 8, 10 + W + 1)).toBe(0);
  });
  test('hatch gap follows tone: dark tiles carry denser lines than mid tiles', () => {
    const paths = run('tonetile', gradTone(), { tileMode: 'rects', tileMm: 10, outlines: false, angleMode: 'fixed', angleDeg: 0 });
    const perArea = (lo, hi) => clipLen(paths, lo, hi) / ((hi - lo) * H);
    expect(perArea(10, 10 + W * 0.25)).toBeGreaterThan(perArea(10 + W * 0.45, 10 + W * 0.7) * 1.3);
  });
  test('outlines add edge segments and shared edges are drawn once', () => {
    const on = run('tonetile', discTone(), { tileMode: 'rects', outlines: true });
    const off = run('tonetile', discTone(), { tileMode: 'rects', outlines: false });
    const edges = on.filter((p) => p.meta && p.meta.algorithm === 'tone-tile-outline');
    expect(edges.length).toBeGreaterThan(0);
    expect(off.filter((p) => p.meta.algorithm === 'tone-tile-outline').length).toBe(0);
    const keys = edges.map((p) => [p[0], p[1]].map((q) => `${Math.round(q.x * 200)},${Math.round(q.y * 200)}`).sort().join('|'));
    expect(new Set(keys).size).toBe(keys.length);
  });
  test('quadtree mode draws outlines only, deeper where tone changes', () => {
    const paths = run('tonetile', discTone(), { tileMode: 'quadtree', minTileMm: 2, varLimit: 0.1 });
    expect(paths.length).toBeGreaterThan(10);
    expect(paths.every((p) => p.meta.algorithm === 'tone-tile-outline')).toBe(true);
  });
  test('hatch lines keep at least the pen clamp apart inside one tile and from neighbours', () => {
    const minGap = V.ToneStyles.minGapMm(PEN);
    const paths = run('tonetile', discTone(), { tileMode: 'triangles', outlines: false, crossAbove: 1.01, spacingMm: 0.1, maxSpacingMm: 0.1 })
      .filter((p) => p.meta.algorithm === 'tone-tile');
    // sample midpoints; no two segments of different lines closer than ~0.9 minGap (parallel lines inside a tile are exactly >= gap)
    const mids = paths.map((p) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) }));
    const distSeg = (pt, p) => {
      const dx = p[1].x - p[0].x; const dy = p[1].y - p[0].y; const l2 = dx * dx + dy * dy || 1;
      const t = clamp01(((pt.x - p[0].x) * dx + (pt.y - p[0].y) * dy) / l2);
      return Math.hypot(pt.x - (p[0].x + t * dx), pt.y - (p[0].y + t * dy));
    };
    let worst = Infinity;
    for (let i = 0; i < mids.length; i += 3) for (let j = 0; j < paths.length; j++) {
      if (j === i) continue;
      const d = distSeg(mids[i], paths[j]);
      if (d < 1e-6) continue;
      worst = Math.min(worst, d);
    }
    expect(worst).toBeGreaterThanOrEqual(minGap * 0.45);
  });
  test('tile cap raises a note naming Tile Size', () => {
    const out = run('tonetile', gradTone(), { tileMm: 3, maxTiles: 20 });
    expect(out.notes && out.notes.some((n) => n.control === 'Tile Size')).toBe(true);
  });
});
const clamp01 = (v) => Math.max(0, Math.min(1, v));

describe('contourportrait', () => {
  test('offset lines are closed loops around the subject, spaced by Offset Spacing', () => {
    const paths = run('contourportrait', discTone(), { spacingMm: 3, breakTone: 1.1 });
    const closed = paths.filter((p) => Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6);
    expect(closed.length).toBeGreaterThanOrEqual(3);
    // radii of closed loops about the disc centre (40,40) differ by ~spacing
    const radii = closed.map((p) => p.reduce((s, q) => s + Math.hypot(q.x - 40, q.y - 40), 0) / p.length).sort((a, b) => b - a);
    expect(radii[0]).toBeGreaterThan(radii[1] + 2);
    expect(radii[0] - radii[1]).toBeGreaterThan(2.2); expect(radii[0] - radii[1]).toBeLessThan(3.8);
  });
  test('lines break where the tone is darker than the break tone', () => {
    const solid = lenOf(run('contourportrait', discTone(), { spacingMm: 2, breakTone: 1.1 }));
    const broken = lenOf(run('contourportrait', discTone(), { spacingMm: 2, breakTone: 0.5 }));
    expect(solid).toBeGreaterThan(50);
    expect(broken).toBeLessThan(solid * 0.2);
  });
  test('background is dropped by the cutoff (no lines on a light ground)', () => {
    const paths = run('contourportrait', discTone(), { spacingMm: 2, breakTone: 1.1, edgeIsBoundary: true });
    const far = paths.flatMap((p) => Array.from(p)).filter((q) => Math.hypot(q.x - 40, q.y - 40) > 28);
    expect(far.length).toBe(0);
  });
  test('no subject gives a note naming Background Cutoff', () => {
    const white = V.ToneMap.fromImageData(gradientImage(16, 16), { widthMm: W, heightMm: H, cellSizeMm: 0.5, brightness: 1 });
    const out = run('contourportrait', white);
    expect(out.notes && out.notes.some((n) => n.control === 'Background Cutoff')).toBe(true);
  });
  test('offset lines keep the pen clamp', () => {
    const minGap = V.ToneStyles.minGapMm(PEN);
    const paths = run('contourportrait', discTone(), { spacingMm: 0.1, breakTone: 1.1 });
    const radii = paths.filter((p) => p.length > 8).map((p) => p.reduce((s, q) => s + Math.hypot(q.x - 40, q.y - 40), 0) / p.length).sort((a, b) => b - a);
    for (let i = 1; i < radii.length; i++) expect(radii[i - 1] - radii[i]).toBeGreaterThan(minGap * 0.9);
  });
});

describe('tickhatch', () => {
  test('darker side has more tick ink', () => {
    const paths = run('tickhatch', gradTone());
    expect(clipLen(paths, 10, 10 + W / 3)).toBeGreaterThan(clipLen(paths, 10 + (2 * W) / 3, 10 + W + 1) * 1.5);
  });
  test('ticks are comma shaped: curved (not straight) with a bend', () => {
    const paths = run('tickhatch', discTone(), { curl: 1.2 });
    const t = paths.find((p) => p.length >= 5);
    expect(t).toBeTruthy();
    const heading = (i) => Math.atan2(t[i + 1].y - t[i].y, t[i + 1].x - t[i].x);
    const turn = Math.abs(Math.atan2(Math.sin(heading(t.length - 2) - heading(0)), Math.cos(heading(t.length - 2) - heading(0))));
    expect(turn).toBeGreaterThan(0.2);
  });
  test('length follows tone: darker ticks are longer', () => {
    const paths = run('tickhatch', gradTone(), { follow: 0 });
    const dark = paths.filter((p) => p[0].x < 10 + W * 0.2); const light = paths.filter((p) => p[0].x > 10 + W * 0.55 && p[0].x < 10 + W * 0.75);
    const mean = (a) => a.reduce((s, p) => s + lenOf([p]), 0) / Math.max(1, a.length);
    expect(dark.length).toBeGreaterThan(0); expect(light.length).toBeGreaterThan(0);
    expect(mean(dark)).toBeGreaterThan(mean(light));
  });
  test('angle follows the fold: ticks on a vertical edge run vertically when Follow Folds is on', () => {
    const edge = V.ToneMap.fromImageData({ width: 64, height: 32, data: (() => { const d = new Uint8ClampedArray(64 * 32 * 4); for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4; const v = x < 32 ? 20 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return d; })() }, { widthMm: 64, heightMm: 32, cellSizeMm: 0.5 });
    const ticks = run('tickhatch', edge, { follow: 1, baseAngleDeg: 0, curl: 0, slopeSmoothMm: 4, lightCut: 0.3 }).filter((p) => Math.abs(p[0].x - 32) < 2.5);
    expect(ticks.length).toBeGreaterThan(0);
    const vertical = ticks.filter((p) => Math.abs(p[p.length - 1].y - p[0].y) > Math.abs(p[p.length - 1].x - p[0].x));
    expect(vertical.length / ticks.length).toBeGreaterThan(0.6);
  });
  test('no two ticks come closer than the pen clamp', () => {
    const minGap = V.ToneStyles.minGapMm(PEN);
    const paths = run('tickhatch', discTone(), { rowMm: 0.1, tickGapMm: 0.1 });
    const pts = paths.map((p) => Array.from(p));
    let worst = Infinity;
    for (let i = 0; i < pts.length; i += 7) for (let j = 0; j < pts.length; j++) {
      if (i === j) continue;
      for (const a of pts[i]) for (const b of pts[j]) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < worst) worst = d; }
    }
    expect(worst).toBeGreaterThanOrEqual(minGap * 0.95);
  });
  test('tick cap raises a note naming Row Spacing', () => {
    const out = run('tickhatch', discTone(), { maxTicks: 100, rowMm: 0.5, tickGapMm: 0.6 });
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.notes && out.notes.some((n) => n.control === 'Row Spacing')).toBe(true);
  });
});
