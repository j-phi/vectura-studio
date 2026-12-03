/*
 * Wave 4 image-d: Flow "petal rings" direction field, and the Superformula Marks style.
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js', 'src/core/noise.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js',
  'src/core/tone/styles/flow.js', 'src/core/tone/styles/superformula-marks.js',
];
const PEN = 0.3;
const lenOf = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));
const inside = (paths, x0, y0, w, h) => paths.every((p) => Array.from(p).every((q) => q.x >= x0 - 1e-6 && q.x <= x0 + w + 1e-6 && q.y >= y0 - 1e-6 && q.y <= y0 + h + 1e-6));

let V;
beforeAll(() => { V = loadFoundationModules(FILES); });
const discTone = () => V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
const gradTone = () => V.ToneMap.fromImageData(gradientImage(96, 64), { x0: 10, y0: 20, widthMm: 80, heightMm: 60, cellSizeMm: 0.5 });
const run = (id, tone, params = {}, seed = 5) => V.ToneStyles.generate(id, tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));

describe('flow petal rings', () => {
  test('petals mode makes lines, differs from circles, and is deterministic', () => {
    const base = { flowMode: 'circles', edgeBlend: 0 };
    const circ = run('flow', discTone(), base);
    const pet = run('flow', discTone(), { ...base, flowMode: 'petals', petalCount: 6, petalDepth: 0.4 });
    expect(pet.length).toBeGreaterThan(5);
    expect(sig(pet)).not.toBe(sig(circ));
    expect(sig(pet)).toBe(sig(run('flow', discTone(), { ...base, flowMode: 'petals', petalCount: 6, petalDepth: 0.4 })));
  });
  test('petal depth 0 equals plain circles', () => {
    const a = run('flow', discTone(), { flowMode: 'petals', petalDepth: 0, edgeBlend: 0 });
    const b = run('flow', discTone(), { flowMode: 'circles', edgeBlend: 0 });
    expect(sig(a)).toBe(sig(b));
  });
  test('petal count changes the field', () => {
    const p = (n) => sig(run('flow', discTone(), { flowMode: 'petals', petalCount: n, petalDepth: 0.4, edgeBlend: 0 }));
    expect(p(5)).not.toBe(p(8));
  });
});

describe('superflower (Superformula Marks)', () => {
  test('is registered with label and defaults', () => {
    const s = V.ToneStyles.get('superflower');
    expect(typeof s.label).toBe('string');
    expect(V.ToneStyles.list()).toContain('superflower');
  });
  test('deterministic, inside the rectangle, closed marks', () => {
    const a = run('superflower', gradTone());
    expect(a.length).toBeGreaterThan(5);
    expect(sig(a)).toBe(sig(run('superflower', gradTone())));
    expect(inside(a, 10, 20, 80, 60)).toBe(true);
    expect(a[0][0].x).toBeCloseTo(a[0][a[0].length - 1].x, 6);
  });
  test.each(['flower', 'star', 'blob'])('shape %s makes ink and darker side has bigger marks', (shape) => {
    const paths = run('superflower', gradTone(), { shape });
    const size = (lo, hi) => { let s = 0; let n = 0; for (const p of paths) { const cx = p.reduce((m, q) => m + q.x, 0) / p.length; if (cx >= lo && cx < hi) { s += lenOf([p]); n++; } } return n ? s / n : 0; };
    expect(size(10, 40)).toBeGreaterThan(size(60, 91));
  });
  test('white picture gives no marks', () => {
    const white = V.ToneMap.fromImageData(gradientImage(16, 16), { widthMm: 60, heightMm: 60, cellSizeMm: 0.5, brightness: 1 });
    expect(lenOf(run('superflower', white))).toBeLessThan(1);
  });
  test('marks keep at least 1.45 pen widths apart from neighbours', () => {
    const paths = run('superflower', discTone(), { cellMm: 5 });
    const pts = paths.map((p) => Array.from(p));
    let min = Infinity;
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      if (Math.hypot(pts[a][0].x - pts[b][0].x, pts[a][0].y - pts[b][0].y) > 14) continue;
      for (const p of pts[a]) for (const q of pts[b]) min = Math.min(min, Math.hypot(p.x - q.x, p.y - q.y));
    }
    expect(min).toBeGreaterThan(1.45 * PEN * 0.9);
  });
  test('mark cap names Cell Size', () => {
    const out = run('superflower', discTone(), { cellMm: 1, maxMarks: 20 });
    expect(out.capped).toBe(true);
    expect(out.message).toMatch(/Cell Size/);
    expect(out.length).toBeLessThanOrEqual(20);
  });
});
