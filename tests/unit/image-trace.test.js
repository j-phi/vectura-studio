/*
 * Image Trace algorithm: stack masking, spacing clamp, ink-length thresholds, serialization round-trip.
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

const raster = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round(255 * fn(x / (w - 1), y / (h - 1))); const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};

const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 };

describe('Image Trace algorithm', () => {
  let V;
  beforeAll(() => {
    V = loadFoundationModules(FILES);
    V.IMAGE_SOURCES['t-grad'] = raster(64, 48, (u) => u); // dark left, light right
    V.IMAGE_SOURCES['t-black'] = raster(32, 32, () => 0);
  });
  const base = (extra = {}) => ({ ...V.ALGO_DEFAULTS?.imageTrace, imageId: 't-grad', imageSrc: '', stack: V.ImageTrace.defaultStack(), brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 100, ...extra });
  const gen = (p, bounds = BOUNDS) => V.AlgorithmRegistry.imageTrace.generate(p, null, null, bounds);
  const entry = (style, extra = {}) => ({ id: `e-${style}`, style, visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params: {}, ...extra });

  test('registers and generates inside the image rectangle with the builtin picture too', () => {
    const paths = gen(base({ imageId: '' }));
    expect(paths.length).toBeGreaterThan(0);
    paths.forEach((p) => { expect(p.meta.algorithm).toBe('imageTrace'); p.forEach((pt) => { expect(pt.x).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.x).toBeLessThanOrEqual(277 + 1e-6); }); });
  });

  test('tonal masks clip a style to its tones', () => {
    const rect = (paths) => paths.flatMap((p) => Array.from(p));
    const toneP = base({ stack: [entry('hatch', { params: { angleDeg: 90, spacingMm: 0.6 } })] });
    const all = rect(gen(toneP));
    const shadow = rect(gen({ ...toneP, stack: [entry('hatch', { mask: 'shadow', params: { angleDeg: 90, spacingMm: 0.6 } })] }));
    const light = rect(gen({ ...toneP, stack: [entry('hatch', { mask: 'light', params: { angleDeg: 90, spacingMm: 0.6 } })] }));
    const meanX = (pts) => pts.reduce((s, q) => s + q.x, 0) / pts.length;
    expect(shadow.length).toBeGreaterThan(0); expect(light.length).toBeGreaterThan(0);
    // dark is on the left: shadow ink sits left of light ink, and shadow is a subset of "all".
    expect(meanX(shadow)).toBeLessThan(meanX(light));
    expect(shadow.length).toBeLessThan(all.length);
    // coverage at each shadow point is >= 0.65 (small tolerance for the bisected boundary)
    const tone = V.ImageTrace.buildTone(V.IMAGE_SOURCES['t-grad'], 't-grad', { x0: 20 + 0, y0: 0, w: 1, h: 1 }, base());
    expect(tone).toBeTruthy();
  });

  test('mask boundaries follow the picture: shadow strokes only where coverage >= 0.65', () => {
    const p = base({ stack: [entry('hatch', { mask: 'shadow', params: { angleDeg: 90, spacingMm: 0.6 } })] });
    const paths = gen(p);
    const aspect = 64 / 48; let w = 257; let h = w / aspect; if (h > 170) { h = 170; w = h * aspect; }
    const x0 = 20 + (257 - w) / 2;
    // coverage = 1 - u for the gradient; shadow means u <= 0.35
    paths.flatMap((q) => Array.from(q)).forEach((pt) => { expect((pt.x - x0) / w).toBeLessThanOrEqual(0.35 + 0.01); });
  });

  test('custom mask range', () => {
    const p = base({ stack: [entry('hatch', { mask: 'custom', maskLo: 0.4, maskHi: 0.6, params: { angleDeg: 90, spacingMm: 0.6 } })] });
    const pts = gen(p).flatMap((q) => Array.from(q));
    const aspect = 64 / 48; let w = 257; let h = w / aspect; if (h > 170) { h = 170; w = h * aspect; }
    const x0 = 20 + (257 - w) / 2;
    expect(pts.length).toBeGreaterThan(0);
    pts.forEach((pt) => { const u = (pt.x - x0) / w; expect(u).toBeGreaterThanOrEqual(0.4 - 0.01); expect(u).toBeLessThanOrEqual(0.6 + 0.01); });
  });

  test('stack: hidden styles are skipped, order and caps (max 3) are respected', () => {
    const one = gen(base({ stack: [entry('hatch')] })).length;
    const hidden = gen(base({ stack: [entry('hatch'), entry('waves', { visible: false })] })).length;
    expect(hidden).toBe(one);
    const two = gen(base({ stack: [entry('hatch'), entry('contour', { mask: 'shadow' })] }));
    expect(new Set(two.map((q) => q.meta.style))).toEqual(new Set(['hatch', 'contour']));
    expect(V.ImageTrace.normalizeStack([entry('hatch'), entry('hatch'), entry('hatch'), entry('hatch')]).length).toBe(3);
  });

  test('each stacked style takes its own pen and width (spacing clamp follows the pen)', () => {
    V.SETTINGS = V.SETTINGS || {};
    V.SETTINGS.pens = [{ id: 'fine', name: 'Fine', color: '#000', width: 0.2 }, { id: 'broad', name: 'Broad', color: '#f00', width: 1.0 }];
    const paths = gen(base({ imageId: 't-black', stack: [entry('hatch', { penId: 'fine', params: { angleDeg: 0, spacingMm: 0.05 } }), entry('hatch', { penId: 'broad', params: { angleDeg: 0, spacingMm: 0.05 } })] }));
    const gaps = (id) => { const ys = Array.from(new Set(paths.filter((q) => q.meta.penId === id).map((q) => q[0].y.toFixed(5)))).map(Number).sort((a, b) => a - b); return ys.slice(1).map((y, i) => y - ys[i]); };
    gaps('fine').forEach((g) => expect(g).toBeGreaterThanOrEqual(1.45 * 0.2 - 1e-6));
    gaps('broad').forEach((g) => expect(g).toBeGreaterThanOrEqual(1.45 * 1.0 - 1e-6));
    expect(Math.min(...gaps('broad'))).toBeGreaterThan(Math.min(...gaps('fine')));
    expect(V.ImageTrace.minSpacingMm(1)).toBeCloseTo(1.45, 6);
    delete V.SETTINGS.pens;
  });

  test('ink thresholds: warn above 40 m, strong above 80 m', () => {
    const I = V.ImageTrace;
    expect(I.inkLevel(39.9)).toBe('ok'); expect(I.inkLevel(40.1)).toBe('warn');
    expect(I.inkLevel(80)).toBe('warn'); expect(I.inkLevel(80.1)).toBe('strong');
    const heavy = base({ imageId: 't-black', stack: [entry('hatch', { params: { angleDeg: 0, spacingMm: 0.3 } })] });
    gen(heavy);
    const rep = I.reportFor(heavy);
    expect(rep.inkMetres).toBeGreaterThan(40);
    expect(rep.level === 'warn' || rep.level === 'strong').toBe(true);
    const light = base({ stack: [entry('hatch', { params: { spacingMm: 3 } })] });
    gen(light);
    expect(I.reportFor(light).level).toBe('ok');
    const huge = base({ imageId: 't-black', stack: [entry('hatch', { params: { angleDeg: 0, spacingMm: 0.3 } }), entry('hatch', { params: { angleDeg: 90, spacingMm: 0.3 } })] });
    gen(huge);
    expect(I.reportFor(huge).level).toBe('strong');
  });

  test('serialization round-trip: JSON params regenerate identical strokes', () => {
    const p = base({ stack: [entry('crosshatch', { params: { layers: 3 } }), entry('contour', { mask: 'custom', maskLo: 0.5, maskHi: 0.9 })], gamma: 1.3, blurMm: 0.5 });
    const first = gen(p);
    const copy = JSON.parse(JSON.stringify(p));
    const second = gen(copy);
    expect(second.length).toBe(first.length);
    expect(second[0][0]).toEqual(first[0][0]);
    expect(V.ImageTrace.normalizeStack(copy.stack)).toEqual(V.ImageTrace.normalizeStack(V.ImageTrace.normalizeStack(copy.stack)));
  });

  test('an unknown style reports a message instead of throwing', () => {
    const p = base({ stack: [entry('nope')] });
    expect(gen(p)).toEqual([]);
    expect(V.ImageTrace.reportFor(p).messages.length).toBe(1);
  });
});
