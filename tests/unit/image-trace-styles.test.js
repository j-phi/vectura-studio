/*
 * Image Trace tone styles (hatch wrapper, cross-hatch, waves, contour): output stays inside the image
 * rectangle, spacing clamps hold, darker tone = more ink, and named-control notes replace blank output.
 */
const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const FILES = [
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js',
  'src/core/tone/contour-trace.js',
  'src/core/tone/styles/hatch.js', 'src/core/tone/styles/cross-hatch.js',
  'src/core/tone/styles/waves.js', 'src/core/tone/styles/contour.js',
  'src/core/algorithms/image-trace.js',
];

const gradient = (w, h) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round((x / (w - 1)) * 255); const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const flat = (v, w = 16, h = 16) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  return { width: w, height: h, data };
};
// Dark disc (soft edge) of radius r (fraction of the width) on white.
const disc = (r, w = 64, h = 64) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x / (w - 1) - 0.5, y / (h - 1) - 0.5);
    const t = Math.min(1, Math.max(0, (d - (r - 0.12)) / 0.24)); // 0 inside .. 1 outside
    const v = Math.round(255 * t); const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};

const RECT = { x0: 10, y0: 5, widthMm: 100, heightMm: 60 };
const inkOf = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
const allPts = (paths) => paths.flatMap((p) => Array.from(p));
const STYLES = ['hatch', 'crosshatch', 'waves', 'contour'];

describe('Image Trace tone styles', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const toneOf = (img, extra = {}) => V.ToneMap.fromImageData(img, { ...RECT, cellSizeMm: 0.5, ...extra });
  const run = (styleId, tone, params = {}, penWidthMm = 0.4) => V.ImageTrace.generateEntry(tone, { style: styleId, mask: 'all', params }, penWidthMm, null);

  test('all four styles are registered and listed', () => {
    STYLES.forEach((id) => expect(V.ToneStyles.list()).toContain(id));
  });

  test.each(STYLES)('%s output stays inside the image rectangle', (id) => {
    const tone = toneOf(id === 'contour' ? disc(0.3) : gradient(64, 8));
    const { paths } = run(id, tone, id === 'waves' ? { amplitudeMm: 4, spacingMm: 5, angleDeg: 20 } : {});
    expect(paths.length).toBeGreaterThan(0);
    const eps = 1e-6;
    allPts(paths).forEach((pt) => {
      expect(pt.x).toBeGreaterThanOrEqual(RECT.x0 - eps); expect(pt.x).toBeLessThanOrEqual(RECT.x0 + RECT.widthMm + eps);
      expect(pt.y).toBeGreaterThanOrEqual(RECT.y0 - eps); expect(pt.y).toBeLessThanOrEqual(RECT.y0 + RECT.heightMm + eps);
    });
  });

  test('darker tone produces more ink (hatch, cross-hatch, waves)', () => {
    ['hatch', 'crosshatch', 'waves'].forEach((id) => {
      const dark = inkOf(run(id, toneOf(flat(40))).paths);
      const light = inkOf(run(id, toneOf(flat(215))).paths);
      expect(dark).toBeGreaterThan(light);
    });
  });

  test('contour: a larger dark region draws more ink', () => {
    const small = inkOf(run('contour', toneOf(disc(0.22))).paths);
    const large = inkOf(run('contour', toneOf(disc(0.4))).paths);
    expect(large).toBeGreaterThan(small);
  });

  test('hatch spacing never goes below 1.45 x the pen width', () => {
    const pen = 0.5; const min = 1.45 * pen;
    const { paths } = run('hatch', toneOf(flat(0)), { angleDeg: 0, spacingMm: 0.05 }, pen);
    const ys = Array.from(new Set(paths.map((p) => p[0].y.toFixed(5)))).map(Number).sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(10);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(min - 1e-6);
  });

  test('cross-hatch: each angle layer keeps the clamp and deeper layers only appear in darker areas', () => {
    const pen = 0.5; const min = 1.45 * pen;
    const { paths } = run('crosshatch', toneOf(flat(0)), { angleDeg: 0, spacingMm: 0.05, layers: 2 }, pen);
    const layer0 = paths.filter((p) => p.meta.layer === 0);
    const ys = Array.from(new Set(layer0.map((p) => p[0].y.toFixed(5)))).map(Number).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(min - 1e-6);
    expect(new Set(paths.map((p) => p.meta.layer)).size).toBe(2);
    // Light grey: only the first layer has ink.
    const light = run('crosshatch', toneOf(flat(215)), { layers: 4 }).paths;
    expect(new Set(light.map((p) => p.meta.layer))).toEqual(new Set([0]));
  });

  test('waves: amplitude is capped so neighbouring lines keep the pen clamp', () => {
    const pen = 0.4; const min = 1.45 * pen;
    // spacing at the clamp: no room to swing, lines stay straight and min-gap apart.
    const tight = run('waves', toneOf(flat(0)), { angleDeg: 0, spacingMm: 0.1, amplitudeMm: 3 }, pen).paths;
    const ys = Array.from(new Set(tight.map((p) => p[0].y.toFixed(4)))).map(Number).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(min - 1e-4);
    tight.forEach((p) => { const sp = Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)); expect(sp).toBeLessThan(1e-3); });
    // spacing 3: swing limited to (3 - min) / 2 each side.
    const loose = run('waves', toneOf(flat(0)), { angleDeg: 0, spacingMm: 3, amplitudeMm: 5 }, pen).paths;
    const cap = (3 - min) / 2;
    loose.forEach((p) => { const sp = Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)); expect(sp).toBeLessThanOrEqual(2 * cap + 1e-3); });
  });

  test('contour: different levels keep the pen clearance', () => {
    const pen = 0.4; const min = 1.45 * pen;
    const tone = toneOf(disc(0.3));
    const { paths } = run('contour', tone, { levels: 8, smoothMm: 0.5 }, pen);
    expect(paths.length).toBeGreaterThan(0);
    const dense = paths.map((p) => {
      const pts = [];
      for (let i = 1; i < p.length; i++) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) / 0.12));
        for (let s = 0; s < n; s++) pts.push([p[i - 1].x + ((p[i].x - p[i - 1].x) * s) / n, p[i - 1].y + ((p[i].y - p[i - 1].y) * s) / n]);
      }
      return { level: p.meta.level, pts };
    });
    let worst = Infinity;
    for (let a = 0; a < dense.length; a++) for (let b = a + 1; b < dense.length; b++) {
      if (dense[a].level === dense[b].level) continue;
      for (const q of dense[a].pts) for (const r of dense[b].pts) { const d = Math.hypot(q[0] - r[0], q[1] - r[1]); if (d < worst) worst = d; }
    }
    expect(worst).toBeGreaterThanOrEqual(min * 0.9);
  });

  test('curved styles are not flagged straight; hatch is', () => {
    expect(run('waves', toneOf(flat(0))).paths[0].meta.straight).toBeFalsy();
    expect(run('hatch', toneOf(flat(0))).paths[0].meta.straight).toBe(true);
  });

  test('heavy hatch reports a named-control note instead of going blank', () => {
    const big = V.ToneMap.fromImageData(flat(0), { x0: 0, y0: 0, widthMm: 2000, heightMm: 2000, cellSizeMm: 20 });
    const res = run('hatch', big, { spacingMm: 0.1 }, 0.3);
    expect(res.paths.length).toBeGreaterThan(0);
    expect(res.notes.some((n) => n.control === 'Spacing')).toBe(true);
  });

  test('contour reports Detail when the grid had to coarsen', () => {
    const big = V.ToneMap.fromImageData(disc(0.3), { x0: 0, y0: 0, widthMm: 1500, heightMm: 1500, cellSizeMm: 15 });
    const res = run('contour', big, { detailMm: 0.2 });
    expect(res.notes.some((n) => n.control === 'Detail')).toBe(true);
  });
});
