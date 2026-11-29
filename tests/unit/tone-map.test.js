const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules([
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
]);

// w x h RGBA image: horizontal gradient from black (left) to white (right), or flat gray.
const gradient = (w, h) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round((x / (w - 1)) * 255); const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const flat = (v, w = 8, h = 8) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  return { width: w, height: h, data };
};

describe('ToneMap', () => {
  const opts = { widthMm: 100, heightMm: 20, cellSizeMm: 1 };

  test('image luminance becomes ink coverage (black = 1, white = 0)', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(gradient(64, 8), opts);
    expect(t.sample(0, 10)).toBeCloseTo(1, 1);
    expect(t.sample(100, 10)).toBeCloseTo(0, 1);
    expect(t.sample(50, 10)).toBeCloseTo(0.5, 1);
  });

  test('invert, brightness, contrast, gamma, levels behave', () => {
    const V = load();
    const g = flat(128); // L ~ 0.502, coverage ~ 0.498
    const base = V.ToneMap.fromImageData(g, opts).sample(10, 10);
    expect(V.ToneMap.fromImageData(g, { ...opts, invert: true }).sample(10, 10)).toBeCloseTo(1 - base, 3);
    expect(V.ToneMap.fromImageData(g, { ...opts, brightness: 0.2 }).sample(10, 10)).toBeLessThan(base - 0.15);
    const dark = V.ToneMap.fromImageData(flat(64), opts);
    const darkHi = V.ToneMap.fromImageData(flat(64), { ...opts, contrast: 0.8 });
    expect(darkHi.sample(5, 5)).toBeGreaterThan(dark.sample(5, 5)); // L<0.5 gets darker
    expect(V.ToneMap.fromImageData(flat(64), { ...opts, gamma: 2 }).sample(5, 5)).toBeLessThan(dark.sample(5, 5));
    // levels: white point at 0.5 pushes mid-gray to full white (no ink)
    expect(V.ToneMap.fromImageData(g, { ...opts, whitePoint: 0.5 }).sample(5, 5)).toBeCloseTo(0, 2);
    expect(V.ToneMap.fromImageData(g, { ...opts, blackPoint: 0.6 }).sample(5, 5)).toBeCloseTo(1, 2);
  });

  test('auto-invert flips coverage only for dark paper', () => {
    const V = load();
    const g = flat(30);
    const light = V.ToneMap.fromImageData(g, { ...opts, autoInvert: true, paperLuminance: 1 }).sample(5, 5);
    const darkPaper = V.ToneMap.fromImageData(g, { ...opts, autoInvert: true, paperLuminance: 0.1 }).sample(5, 5);
    expect(light).toBeGreaterThan(0.8);
    expect(darkPaper).toBeLessThan(0.2);
  });

  test('blur softens a hard edge and keeps the mean', () => {
    const V = load();
    const img = flat(255, 200, 4); // hard black|white step at 50%
    for (let y = 0; y < 4; y++) for (let x = 0; x < 100; x++) { const i = (y * 200 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; }
    const hard = V.ToneMap.fromImageData(img, opts);
    const soft = V.ToneMap.fromImageData(img, { ...opts, blurMm: 10 });
    const slope = (t) => Math.abs(t.sample(45, 10) - t.sample(55, 10));
    expect(slope(soft)).toBeLessThan(slope(hard));
    expect(soft.mean()).toBeCloseTo(hard.mean(), 1);
  });

  test('withAdjustments re-derives from the source and matches a direct build', () => {
    const V = load();
    const a = V.ToneMap.fromImageData(gradient(32, 4), opts).withAdjustments({ gamma: 2 });
    const b = V.ToneMap.fromImageData(gradient(32, 4), { ...opts, gamma: 2 });
    expect(Array.from(a.coverage)).toEqual(Array.from(b.coverage));
  });

  test('builds from a FieldMap scalar channel', () => {
    const V = load();
    const f = new V.FieldMap({ widthMm: 50, heightMm: 50, cellSizeMm: 1, channels: { density: { type: 'scalar' } } });
    f.stamp('density', 25, 25, { radiusMm: 8, mode: 'set', value: 1, falloff: 'constant', softness: 0 });
    const t = V.ToneMap.fromField(f, 'density');
    expect(t.sample(25, 25)).toBeCloseTo(1, 2);
    expect(t.sample(2, 2)).toBeCloseTo(0, 2);
    expect(() => V.ToneMap.fromField(f, 'nope')).toThrow();
  });
});

describe('ToneMap hardening', () => {
  test('negative or zero sizes clamp instead of throwing', () => {
    const V = load();
    expect(() => V.ToneMap.fromImageData(flat(128), { widthMm: -10, heightMm: -5, cellSizeMm: 1 })).not.toThrow();
    const t = V.ToneMap.fromImageData(flat(128), { widthMm: -10, heightMm: 0, cellSizeMm: 1 });
    expect(t.widthMm).toBeGreaterThan(0);
    expect(t.heightMm).toBeGreaterThan(0);
    expect(Number.isFinite(t.sample(0, 0))).toBe(true);
  });

  test('sample at NaN / non-finite coordinates returns 0 coverage, never NaN', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(gradient(16, 4), { widthMm: 20, heightMm: 10, cellSizeMm: 1 });
    expect(t.sample(NaN, 5)).toBe(0);
    expect(t.sample(5, NaN)).toBe(0);
    expect(t.sample(undefined, 5)).toBe(0);
  });
});

describe('ToneStyles / hatch', () => {
  const region = { widthMm: 60, heightMm: 40, cellSizeMm: 0.5 };
  const length = (paths) => paths.reduce((s, p) => s + Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), 0);

  test('registry: register/get/list and the hatch reference style', () => {
    const V = load();
    expect(V.ToneStyles.list()).toContain('hatch');
    V.ToneStyles.register('noop', { generate: () => [] });
    expect(V.ToneStyles.get('noop').id).toBe('noop');
    expect(V.ToneStyles.generate('noop', null, {})).toEqual([]);
    expect(V.ToneStyles.get('missing')).toBeNull();
    expect(() => V.ToneStyles.register('bad', {})).toThrow();
  });

  test('no ink on white; ink length grows monotonically with tone', () => {
    const V = load();
    const run = (v) => length(V.ToneStyles.generate('hatch', V.ToneMap.fromImageData(flat(v), region), { spacingMm: 1 }));
    expect(run(255)).toBe(0);
    const l = [200, 140, 80, 20].map(run);
    expect(l[0]).toBeGreaterThan(0);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
  });

  test('ink length is roughly proportional to coverage', () => {
    const V = load();
    const full = length(V.ToneStyles.generate('hatch', V.ToneMap.fromImageData(flat(0), region), { spacingMm: 1 }));
    const half = length(V.ToneStyles.generate('hatch', V.ToneMap.fromImageData(flat(128), region), { spacingMm: 1 }));
    expect(half / full).toBeGreaterThan(0.4);
    expect(half / full).toBeLessThan(0.6);
  });

  test('local line density follows a left-to-right tone ramp', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(gradient(64, 4), { widthMm: 100, heightMm: 60, cellSizeMm: 0.5 });
    const paths = V.ToneStyles.generate('hatch', t, { spacingMm: 1, angleDeg: 90 }); // vertical lines
    const inLeft = paths.filter((p) => p[0].x < 25).length;
    const inRight = paths.filter((p) => p[0].x > 75).length;
    expect(inLeft).toBeGreaterThan(inRight * 3);
  });

  test('pen-width-aware clamp: parallel lines are never closer than 1.5 x pen width', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(flat(0), region);
    const pen = 0.8;
    const paths = V.ToneStyles.generate('hatch', t, { spacingMm: 0.1, penWidthMm: pen, angleDeg: 0 }); // horizontal
    const ys = Array.from(new Set(paths.map((p) => Math.round(p[0].y * 1e6) / 1e6))).sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(5);
    let minGap = Infinity;
    for (let i = 1; i < ys.length; i++) minGap = Math.min(minGap, ys[i] - ys[i - 1]);
    expect(minGap).toBeGreaterThanOrEqual(1.5 * pen - 1e-6);
  });

  test('paths use the engine format, stay inside the region, and are deterministic', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(gradient(32, 4), region);
    const a = V.ToneStyles.generate('hatch', t, { angleDeg: 30 });
    const b = V.ToneStyles.generate('hatch', t, { angleDeg: 30 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.length).toBeGreaterThan(0);
    a.forEach((p) => {
      expect(Array.isArray(p)).toBe(true);
      expect(p.meta.algorithm).toBe('tone-hatch');
      p.forEach((pt) => {
        expect(pt.x).toBeGreaterThanOrEqual(-1e-6); expect(pt.x).toBeLessThanOrEqual(60 + 1e-6);
        expect(pt.y).toBeGreaterThanOrEqual(-1e-6); expect(pt.y).toBeLessThanOrEqual(40 + 1e-6);
      });
    });
  });

  test('work is capped: a 1000 mm sheet with a 0.02 mm pen stays inside the sample budget and the pen clamp', () => {
    const V = load();
    const t = V.ToneMap.fromImageData(flat(0, 4, 4), { widthMm: 1000, heightMm: 1000, cellSizeMm: 2 });
    const spy = vi.spyOn(t, 'sample');
    const pen = 0.02;
    const budget = 200000;
    const t0 = Date.now();
    const paths = V.ToneStyles.generate('hatch', t, { penWidthMm: pen, spacingMm: 0.01, angleDeg: 0, stepMm: 0.01, maxSamples: budget, maxLines: 2000 });
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(budget * 1.25 + 5000);
    const ys = Array.from(new Set(paths.map((p) => Math.round(p[0].y * 1e6) / 1e6))).sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(10);
    expect(ys.length).toBeLessThanOrEqual(2001);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(1.5 * pen - 1e-6);
  });

  test('config declares the hatch caps', () => {
    const V = load();
    expect(V.TONE_CONFIG.hatch.maxLines).toBeGreaterThan(0);
    expect(V.TONE_CONFIG.hatch.maxSamples).toBeGreaterThan(0);
  });

  test('runs extend to the true end sample and single-sample runs are kept', () => {
    const V = load();
    const stub = (x0, x1) => ({ x0: 0, y0: 0, widthMm: 100, heightMm: 10, sample: (x) => (x >= x0 && x <= x1 ? 1 : 0) });
    const one = V.ToneStyles.generate('hatch', stub(19.8, 20.3), { angleDeg: 0, stepMm: 1, spacingMm: 5 });
    expect(one.length).toBeGreaterThan(0);
    one.forEach((p) => expect(Math.abs(p[1].x - p[0].x)).toBeCloseTo(1, 6)); // one step, not dropped
    const wide = V.ToneStyles.generate('hatch', stub(20, 30), { angleDeg: 0, stepMm: 1, spacingMm: 5 });
    wide.forEach((p) => expect(Math.abs(p[1].x - p[0].x)).toBeCloseTo(11, 6)); // 11 samples -> (11) steps incl. half-step ends
  });
});
