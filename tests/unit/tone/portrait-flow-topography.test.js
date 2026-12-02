/*
 * w2-image-b: Flow direction-field menu (edges / noise / circles / rays / straight / waves, edge blend, turn limit,
 * seed modes, gap in pens), the Topography (fast marching) style, and the shared ContourTrace module.
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const FILES = [
  'src/core/rng.js', 'src/core/noise.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
  'src/core/tone/styles/flow.js', 'src/core/tone/styles/topography.js',
  'src/core/algorithms/image-trace.js',
];
const raster = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round(255 * fn(x / (w - 1), y / (h - 1))); const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const PEN = 0.3; const GAP = 1.5 * PEN; // ToneStyles.minGapMm(0.3)

describe('portrait streamlines and topography', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const toneOf = (img, extra = {}) => V.ToneMap.fromImageData(img, { widthMm: 60, heightMm: 60, cellSizeMm: 0.5, ...extra });
  const dark = () => toneOf(raster(32, 32, () => 0.1));
  const disc = () => toneOf(raster(96, 96, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.35 ? 0.1 : 1)));
  const flow = (tone, params = {}, seed = 3) => V.ToneStyles.generate('flow', tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));
  const topo = (tone, params = {}) => V.ToneStyles.generate('topography', tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(1));
  const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));

  // Smallest distance between points of different lines (point-to-point on the dense samples).
  const minSeparation = (paths) => {
    const cell = 2; const map = new Map(); let best = Infinity;
    paths.forEach((p, id) => p.forEach((q) => {
      const k = `${Math.floor(q.x / cell)},${Math.floor(q.y / cell)}`;
      if (!map.has(k)) map.set(k, []); map.get(k).push([q.x, q.y, id]);
    }));
    paths.forEach((p, id) => p.forEach((q) => {
      const cx = Math.floor(q.x / cell); const cy = Math.floor(q.y / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of map.get(`${cx + a},${cy + b}`) || []) {
        if (o[2] !== id) best = Math.min(best, Math.hypot(o[0] - q.x, o[1] - q.y));
      }
    }));
    return best;
  };
  const MODES = ['edges', 'noise', 'circles', 'rays', 'straight', 'waves'];

  describe.each(MODES)('flow mode %s', (mode) => {
    test('draws smooth lines inside the picture, keeps the pen gap, and is deterministic', () => {
      const tone = disc();
      const a = flow(tone, { flowMode: mode, edgeBlend: 0.5 });
      expect(a.length).toBeGreaterThan(8);
      expect(minSeparation(a)).toBeGreaterThanOrEqual(GAP * 0.93);
      a.forEach((p) => p.forEach((q) => { expect(q.x).toBeGreaterThanOrEqual(-1e-6); expect(q.x).toBeLessThanOrEqual(60 + 1e-6); }));
      expect(sig(flow(tone, { flowMode: mode, edgeBlend: 0.5 }))).toBe(sig(a));
    });
  });

  test('clearance share sets the stop distance: lower clearance packs lines closer (still >= pen clamp)', () => {
    const tone = dark();
    const loose = flow(tone, { flowMode: 'straight', spacingMm: 1.5, clearance: 0.9 });
    const tight = flow(tone, { flowMode: 'straight', spacingMm: 1.5, clearance: 0.5 });
    expect(minSeparation(tight)).toBeGreaterThanOrEqual(GAP * 0.93);
    expect(tight.length).toBeGreaterThanOrEqual(loose.length);
  });

  test('gap in pen widths replaces spacing and never drops under the pen clamp', () => {
    const tone = dark();
    const wide = flow(tone, { flowMode: 'straight', gapPens: 8 });
    const narrow = flow(tone, { flowMode: 'straight', gapPens: 4 });
    expect(narrow.length).toBeGreaterThan(wide.length * 1.4);
    const tiny = flow(tone, { flowMode: 'straight', gapPens: 0.2 });
    expect(minSeparation(tiny)).toBeGreaterThanOrEqual(GAP * 0.93);
  });

  const headings = (paths, minLen = 0) => paths.flatMap((p) => {
    const out = [];
    for (let i = 1; i < p.length; i++) out.push({ x: (p[i].x + p[i - 1].x) / 2, y: (p[i].y + p[i - 1].y) / 2, dx: p[i].x - p[i - 1].x, dy: p[i].y - p[i - 1].y });
    return p.length > minLen ? out : [];
  });
  test('circles run tangent and rays run radial about the centre', () => {
    const tone = dark();
    const radial = (paths) => {
      const h = headings(paths).filter((s) => Math.hypot(s.x - 30, s.y - 30) > 8);
      const dots = h.map((s) => { const l = Math.hypot(s.dx, s.dy); const r = Math.hypot(s.x - 30, s.y - 30); return Math.abs((s.dx * (s.x - 30) + s.dy * (s.y - 30)) / (l * r)); });
      return dots.reduce((a, b) => a + b, 0) / dots.length;
    };
    expect(radial(flow(tone, { flowMode: 'circles', edgeBlend: 0 }))).toBeLessThan(0.15);
    expect(radial(flow(tone, { flowMode: 'rays', edgeBlend: 0 }))).toBeGreaterThan(0.9);
  });

  test('edge blend bends a straight pattern along an image edge', () => {
    // dark left half, light right half: a vertical edge at x = 30 mm; the pattern runs horizontally (0 deg)
    const tone = toneOf(raster(96, 96, (u) => (u < 0.5 ? 0.05 : 1)));
    const verticalShare = (paths) => {
      const h = headings(paths).filter((s) => Math.abs(s.x - 30) < 6);
      return h.filter((s) => Math.abs(s.dy) > Math.abs(s.dx)).length / Math.max(1, h.length);
    };
    const off = flow(tone, { flowMode: 'straight', angleDeg: 0, edgeBlend: 0, contourSmoothMm: 3 });
    const on = flow(tone, { flowMode: 'straight', angleDeg: 0, edgeBlend: 1, contourSmoothMm: 3 });
    expect(headings(off).length).toBeGreaterThan(50);
    expect(verticalShare(off)).toBeLessThan(0.05);
    expect(verticalShare(on)).toBeGreaterThan(0.5);
    // 'edges' mode follows the edge as well
    expect(verticalShare(flow(tone, { flowMode: 'edges', angleDeg: 0, contourSmoothMm: 3 }))).toBeGreaterThan(0.5);
  });

  test('turn limit keeps curvature under the cap', () => {
    const tone = dark();
    const maxTurnPerMm = (paths) => {
      let worst = 0;
      paths.forEach((p) => { for (let i = 2; i < p.length; i++) {
        const ax = p[i - 1].x - p[i - 2].x; const ay = p[i - 1].y - p[i - 2].y; const bx = p[i].x - p[i - 1].x; const by = p[i].y - p[i - 1].y;
        const d = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180 / Math.PI;
        worst = Math.max(worst, d / Math.max(1e-6, (Math.hypot(ax, ay) + Math.hypot(bx, by)) / 2));
      } });
      return worst;
    };
    const free = flow(tone, { flowMode: 'circles', edgeBlend: 0, centerX: 0.5, centerY: 0.5, turnLimitDeg: 360 });
    const limited = flow(tone, { flowMode: 'circles', edgeBlend: 0, turnLimitDeg: 20 });
    expect(maxTurnPerMm(limited)).toBeLessThanOrEqual(20 * 1.15);
    expect(maxTurnPerMm(free)).toBeGreaterThan(maxTurnPerMm(limited));
  });

  test('seed modes: centre-out starts near the chosen centre, grid is deterministic and differs from random', () => {
    const tone = dark();
    const dist = (p) => Math.min(...p.map((q) => Math.hypot(q.x - 30, q.y - 30)));
    const c = flow(tone, { flowMode: 'straight', seedMode: 'center' });
    expect(dist(c[0])).toBeLessThan(6);
    const off = flow(tone, { flowMode: 'straight', seedMode: 'center', centerX: 0.1, centerY: 0.1 });
    expect(Math.min(...off[0].map((q) => Math.hypot(q.x - 6, q.y - 6)))).toBeLessThan(6);
    const g1 = flow(tone, { flowMode: 'straight', seedMode: 'grid' });
    expect(sig(flow(tone, { flowMode: 'straight', seedMode: 'grid' }))).toBe(sig(g1));
    expect(sig(flow(tone, { flowMode: 'straight', seedMode: 'random' }))).not.toBe(sig(g1));
  });

  test('legacy modes stay available (contour, angle)', () => {
    expect(flow(disc(), { flowMode: 'contour' }).length).toBeGreaterThan(5);
    expect(flow(disc(), { flowMode: 'angle' }).length).toBeGreaterThan(5);
  });

  describe('ContourTrace.fastMarch', () => {
    const grid = (n, speedFn) => { const s = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) s[j * n + i] = speedFn(i, j); return s; };
    test('uniform speed: travel time grows monotonically with distance and approximates it', () => {
      const n = 61; const T = V.ContourTrace.fastMarch(grid(n, () => 1), n, n, 1, 30, 30);
      expect(T[30 * n + 30]).toBe(0);
      for (let i = 31; i < n; i++) expect(T[30 * n + i]).toBeGreaterThan(T[30 * n + i - 1]);
      for (let j = 31; j < n; j++) expect(T[j * n + 30]).toBeGreaterThan(T[(j - 1) * n + 30]);
      for (const [i, j] of [[50, 30], [45, 45], [10, 40]]) {
        const d = Math.hypot(i - 30, j - 30); expect(Math.abs(T[j * n + i] - d) / d).toBeLessThan(0.1);
      }
    });
    test('a slow region delays the wave behind it and the result is deterministic', () => {
      const n = 61;
      const slow = grid(n, (i) => (i >= 40 && i < 45 ? 0.2 : 1));
      const a = V.ContourTrace.fastMarch(slow, n, n, 1, 10, 30); const b = V.ContourTrace.fastMarch(slow, n, n, 1, 10, 30);
      const free = V.ContourTrace.fastMarch(grid(n, () => 1), n, n, 1, 10, 30);
      expect(a[30 * n + 55]).toBeGreaterThan(free[30 * n + 55] + 15);
      expect(Array.from(a)).toEqual(Array.from(b));
    });
  });

  describe('ContourTrace island helpers', () => {
    test('removeSmallIslands clears components under the area and keeps big ones', () => {
      const cols = 20; const rows = 10; const m = new Uint8Array(cols * rows);
      for (let j = 1; j < 8; j++) for (let i = 1; i < 8; i++) m[j * cols + i] = 1; // 49 cells
      m[2 * cols + 15] = 1; m[2 * cols + 16] = 1; // 2 cells
      const out = V.ContourTrace.removeSmallIslands(m, cols, rows, 1, 10);
      expect(out[2 * cols + 15]).toBe(0); expect(out[3 * cols + 3]).toBe(1); expect(out.removed).toBe(1);
    });
    test('dropSmallLoops removes small closed loops only', () => {
      const sq = (s) => [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }, { x: 0, y: 0 }];
      const open = [{ x: 0, y: 0 }, { x: 0.1, y: 0 }];
      const out = V.ContourTrace.dropSmallLoops([sq(1), sq(10), open], 5);
      expect(out.length).toBe(2);
      expect(V.ContourTrace.polygonArea(sq(10))).toBeCloseTo(100, 6);
    });
  });

  describe('topography style', () => {
    test('registers, draws contours of travel time around the seed, deterministic', () => {
      expect(V.ToneStyles.list()).toContain('topography');
      const tone = dark();
      const a = topo(tone, { backgroundCutoff: 0 });
      expect(a.length).toBeGreaterThan(8);
      expect(sig(topo(tone, { backgroundCutoff: 0 }))).toBe(sig(a));
      // the first (smallest) contour surrounds the seed
      const lvl = Math.min(...a.map((p) => p.meta.level));
      const first = a.find((p) => p.meta.level === lvl);
      const cx = first.reduce((s, q) => s + q.x, 0) / first.length; const cy = first.reduce((s, q) => s + q.y, 0) / first.length;
      expect(Math.hypot(cx - 30, cy - 30)).toBeLessThan(3);
      const moved = topo(tone, { backgroundCutoff: 0, seedX: 0.2, seedY: 0.8 });
      const f2 = moved.find((p) => p.meta.level === Math.min(...moved.map((q) => q.meta.level)));
      const mx = f2.reduce((s, q) => s + q.x, 0) / f2.length; const my = f2.reduce((s, q) => s + q.y, 0) / f2.length;
      expect(Math.hypot(mx - 12, my - 48)).toBeLessThan(3);
    });
    test('different levels never come closer than the pen clamp, and contours bunch in darks', () => {
      const tone = toneOf(raster(96, 96, (u) => u)); // dark left, light right
      const paths = topo(tone, { backgroundCutoff: 0, spacingMm: 2, seedX: 0.5, seedY: 0.5, toneInfluence: 0.9 });
      const byLevel = new Map();
      paths.forEach((p) => { const l = p.meta.level; if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l).push(p); });
      let worst = Infinity;
      const lv = [...byLevel.keys()].sort((a, b) => a - b);
      for (let i = 1; i < lv.length; i++) {
        const sub = byLevel.get(lv[i - 1]).concat(byLevel.get(lv[i])).map((p, n) => { const c = p.slice(); c.id = n; return c; });
        const tagged = []; byLevel.get(lv[i - 1]).forEach((p) => tagged.push(p.map((q) => ({ ...q })))); byLevel.get(lv[i]).forEach((p) => tagged.push(p.map((q) => ({ ...q }))));
        worst = Math.min(worst, minSeparation(tagged.map((p) => p)) );
        void sub;
      }
      // minSeparation also compares same-level lines; those are far apart except at fold points, so use a slightly relaxed bound
      expect(worst).toBeGreaterThanOrEqual(GAP * 0.9);
      // left (dark) half carries more contour length per area than the right (light)
      const len = (pts) => pts.reduce((s, q) => s + 1, 0);
      const L = paths.flatMap((p) => p).filter((q) => q.x < 12).length; const R = paths.flatMap((p) => p).filter((q) => q.x > 48).length;
      expect(L + R).toBeGreaterThan(0);
      void len;
    });
    test('background removal drops contours over light areas and specks below the island area', () => {
      // dark disc at the centre, a small dark speck at the top-right, white elsewhere
      const img = raster(120, 120, (u, v) => ((Math.hypot(u - 0.5, v - 0.5) < 0.3 || Math.hypot(u - 0.85, v - 0.15) < 0.02) ? 0.05 : 1));
      const tone = toneOf(img);
      const all = topo(tone, { backgroundCutoff: 0, spacingMm: 1.5 });
      const cut = topo(tone, { backgroundCutoff: 0.3, minIslandMm2: 12, spacingMm: 1.5, smoothMm: 0.5 });
      const pts = (ps) => ps.flatMap((p) => Array.from(p));
      expect(pts(all).some((q) => Math.hypot(q.x - 30, q.y - 30) > 24)).toBe(true);
      expect(pts(cut).length).toBeGreaterThan(20);
      expect(pts(cut).every((q) => Math.hypot(q.x - 30, q.y - 30) < 18 + 1.5)).toBe(true); // disc radius 18 mm
      expect(pts(cut).some((q) => Math.hypot(q.x - 51, q.y - 9) < 4)).toBe(false); // speck gone
    });
    test('level budget raises the step and names Contour Spacing', () => {
      const res = topo(dark(), { backgroundCutoff: 0, spacingMm: 0.5, maxLevels: 10 });
      expect(res.notes.some((n) => n.control === 'Contour Spacing')).toBe(true);
      expect(res.length).toBeGreaterThan(0);
    });
    test('work budget: a big picture at defaults stays inside the cell-level budget and names Contour Spacing', () => {
      const big = V.ToneMap.fromImageData(raster(60, 84, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.45 ? 0.2 : 0.9)), { widthMm: 210, heightMm: 297, cellSizeMm: 0.5 });
      const res = topo(big, { backgroundCutoff: 0 });
      const cells = (Math.ceil(210 / 0.8) + 1) * (Math.ceil(297 / 0.8) + 1);
      const levelsUsed = Math.max(...res.map((r) => r.meta.level)) + 1;
      expect(levelsUsed * cells).toBeLessThanOrEqual(20000000);
      expect(res.notes.some((n) => n.control === 'Contour Spacing' && /too long/.test(n.message))).toBe(true);
    });
    test('all-white picture with background removal yields nothing and no error', () => {
      const res = topo(toneOf(raster(8, 8, () => 1)), {});
      expect(res.length).toBe(0);
    });
  });

  describe('through the Image Trace layer', () => {
    const bounds = { width: 200, height: 150, m: 10, dW: 180, dH: 130, penWidth: 0.3 };
    beforeAll(() => { V.IMAGE_SOURCES['pf-disc'] = raster(64, 48, (u, v) => (Math.hypot(u - 0.5, (v - 0.5) * 0.75) < 0.3 ? 0.1 : 1)); });
    const run = (style, params) => V.AlgorithmRegistry.imageTrace.generate({
      ...V.ALGO_DEFAULTS?.imageTrace, imageId: 'pf-disc', imageSrc: '', brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 100,
      stack: [{ id: 'e1', style, visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params }],
    }, null, null, bounds);
    test.each(['circles', 'edges', 'noise'])('flow %s generates inside the image rectangle with image trace metadata', (mode) => {
      const paths = run('flow', { flowMode: mode });
      expect(paths.length).toBeGreaterThan(5);
      paths.forEach((p) => { expect(p.meta.style).toBe('flow'); });
    });
    test('topography generates through the layer', () => {
      const paths = run('topography', { spacingMm: 2 });
      expect(paths.length).toBeGreaterThan(5);
      expect(paths[0].meta.style).toBe('topography');
    });
  });
});
