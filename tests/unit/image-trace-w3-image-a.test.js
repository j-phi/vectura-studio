/**
 * w3-image-a: Image Trace multi-ink separation, registration marks, and the residual-darkness style stack.
 */
const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const BASE_FILES = [
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
  'src/core/tone/styles/hatch.js', 'src/core/tone/styles/cross-hatch.js',
  'src/core/tone/styles/waves.js', 'src/core/tone/styles/contour.js',
];
const INK = 'src/core/tone/ink-separation.js';
const TRACE = 'src/core/algorithms/image-trace.js';

const colorRaster = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x / (w - 1), y / (h - 1)); const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 };
const PENS = [
  { id: 'p1', name: 'P1', color: '#00aeef', width: 0.3 }, { id: 'p2', name: 'P2', color: '#ec008c', width: 0.3 },
  { id: 'p3', name: 'P3', color: '#fff200', width: 0.3 }, { id: 'p4', name: 'P4', color: '#111111', width: 0.3 },
];

const load = (withInk) => {
  const V = loadFoundationModules(withInk ? [...BASE_FILES, INK, TRACE] : [...BASE_FILES, TRACE]);
  V.SETTINGS = { pens: PENS.map((p) => ({ ...p })), paper: { color: '#ffffff' } };
  V.IMAGE_SOURCES['grad'] = colorRaster(48, 36, (u) => { const v = Math.round(255 * u); return [v, v, v]; });
  // left half pure red, right half mid grey
  V.IMAGE_SOURCES['rg'] = colorRaster(48, 36, (u) => (u < 0.5 ? [255, 0, 0] : [128, 128, 128]));
  return V;
};
const params = (V, extra = {}) => ({ ...V.ALGO_DEFAULTS?.imageTrace, imageId: 'grad', imageSrc: '', stack: V.ImageTrace.defaultStack(), ...extra });
const gen = (V, p) => V.AlgorithmRegistry.imageTrace.generate(p, null, null, BOUNDS);
const flat = (paths) => JSON.stringify(paths.map((pa) => [pa.map((q) => [q.x, q.y]), pa.meta]));

describe('Image Trace w3-image-a', () => {
  test('RGR: with every new option off the output is identical to the build without the module', () => {
    const a = load(false); const b = load(true);
    const pa = gen(a, params(a)); const pb = gen(b, params(b));
    expect(pa.length).toBeGreaterThan(50);
    expect(flat(pb)).toBe(flat(pa));
    const pc = gen(b, params(b, { inkSeparation: 'off', registrationMarks: false, residualStack: false }));
    expect(flat(pc)).toBe(flat(pa));
  });

  test('CMYK: red area prints magenta and yellow only, grey prints black only; each ink on its own pen', () => {
    const V = load(true);
    const paths = gen(V, params(V, { imageId: 'rg', inkSeparation: 'cmyk' }));
    const pen = { cyan: 'p1', magenta: 'p2', yellow: 'p3', black: 'p4' };
    paths.forEach((pa) => expect(pa.meta.penId).toBe(pen[pa.meta.ink]));
    const midX = BOUNDS.m + BOUNDS.dW / 2;
    const count = (ink, left) => paths.filter((pa) => pa.meta.ink === ink && pa.every((q) => (left ? q.x < midX - 1 : q.x > midX + 1))).length;
    expect(count('magenta', true)).toBeGreaterThan(5);
    expect(count('yellow', true)).toBeGreaterThan(5);
    expect(count('cyan', true)).toBe(0);
    expect(count('black', true)).toBe(0);
    expect(count('black', false)).toBeGreaterThan(5);
    expect(count('magenta', false)).toBe(0);
  });

  test('duotone inks use different hatch angles', () => {
    const V = load(true);
    const paths = gen(V, params(V, { imageId: 'grad', inkSeparation: 'duotone' }));
    const ang = (ink) => { const pa = paths.find((q) => q.meta.ink === ink && q.length >= 2); return Math.round((Math.atan2(pa[1].y - pa[0].y, pa[1].x - pa[0].x) * 180) / Math.PI); };
    expect(ang('shadow')).not.toBe(ang('accent'));
  });

  test('fewer pens than inks reports a message and still draws', () => {
    const V = load(true); V.SETTINGS.pens = [PENS[0]];
    const p = params(V, { inkSeparation: 'cmyk' });
    expect(gen(V, p).length).toBeGreaterThan(0);
    expect(V.ImageTrace.reportFor(p).messages.some((m) => m.control === 'Ink separation')).toBe(true);
  });

  test('registration marks: same geometry on every ink pen, inside the sheet, none when off', () => {
    const V = load(true);
    const on = gen(V, params(V, { inkSeparation: 'cmyk', registrationMarks: true }));
    const marks = on.filter((pa) => pa.meta.registration);
    const byPen = {};
    marks.forEach((m) => { (byPen[m.meta.penId] = byPen[m.meta.penId] || []).push(JSON.stringify(m.map((q) => [q.x, q.y]))); });
    expect(Object.keys(byPen).sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
    const ref = byPen.p1;
    expect(ref.length).toBe(12);
    Object.values(byPen).forEach((g) => expect(g).toEqual(ref));
    marks.forEach((m) => m.forEach((q) => {
      // inside the margin box, so margin truncation keeps them
      expect(q.x).toBeGreaterThanOrEqual(BOUNDS.m); expect(q.x).toBeLessThanOrEqual(BOUNDS.width - BOUNDS.m);
      expect(q.y).toBeGreaterThanOrEqual(BOUNDS.m); expect(q.y).toBeLessThanOrEqual(BOUNDS.height - BOUNDS.m);
    }));
    // the picture strokes stay clear of the mark circles
    const circles = marks.filter((m) => m.length > 3);
    on.filter((pa) => !pa.meta.registration).forEach((pa) => pa.forEach((q) => circles.forEach((c) => {
      expect(Math.hypot(q.x - c[0].x - 1.5, q.y - c[0].y)).toBeGreaterThan(1.5);
    })));
    expect(gen(V, params(V, { inkSeparation: 'cmyk' })).some((pa) => pa.meta.registration)).toBe(false);
  });

  test('residual stack: the second style fills only what is left; usage scales the effect', () => {
    const V = load(true);
    const stack = (usageA) => [
      { id: 'a', style: 'hatch', visible: true, mask: 'all', maskLo: 0, maskHi: 1, penId: '', params: { angleDeg: 0 }, usage: usageA },
      { id: 'b', style: 'hatch', visible: true, mask: 'all', maskLo: 0, maskHi: 1, penId: '', params: { angleDeg: 90 }, usage: 1 },
    ];
    const inkOf = (extra, usageA) => {
      const p = params(V, { imageId: 'grad', stack: stack(usageA), ...extra }); gen(V, p);
      return V.ImageTrace.reportFor(p).entries.map((e) => e.inkMm);
    };
    const off = inkOf({}, 1);
    const full = inkOf({ residualStack: true }, 1);
    const low = inkOf({ residualStack: true }, 0.05);
    expect(full[0]).toBeCloseTo(off[0], 3);
    expect(full[1]).toBeLessThan(off[1] * 0.7);
    expect(low[1]).toBeGreaterThan(full[1]);
    expect(low[1]).toBeGreaterThan(off[1] * 0.8);
  });

  test('InkSeparation.consume floors at zero and clamps usage', () => {
    const V = load(true);
    const out = V.InkSeparation.consume(Float32Array.from([0.5, 0.1]), Float32Array.from([0.4, 0.4]), 99);
    expect(Array.from(out).map((v) => +v.toFixed(3))).toEqual([0.1, 0]);
  });
});
