const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 2 effects lane B: Roughen, Line filter, Image overlay (kernels through the registry).
const bboxCtx = (paths, extra = {}) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  const w = maxX - minX; const h = maxY - minY;
  return {
    space: 'local', anchor: { x: minX + w / 2, y: minY + h / 2 },
    bbox: { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h },
    R: Math.hypot(w, h) / 2, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5, ...extra,
  };
};
const mk = (E, type, params, extra = {}) => {
  const base = E.create(type);
  return { ...base, params: { ...base.params, ...params }, ...extra };
};
const line = (x0, y0, x1, y1, n = 2) =>
  Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), y: y0 + ((y1 - y0) * i) / (n - 1) }));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const plen = (p) => p.reduce((s, pt, i) => (i ? s + dist(p[i - 1], pt) : 0), 0);
const maxDev = (path, y0) => path.reduce((m, pt) => Math.max(m, Math.abs(pt.y - y0)), 0);
// Sample a bezier-anchored path densely, as the renderer would.
const sampleAnchors = (path) => {
  const a = path.meta && path.meta.anchors;
  if (!a || a.length < 2) return path;
  const out = [];
  for (let i = 0; i < a.length - 1; i += 1) {
    const p0 = a[i]; const p3 = a[i + 1];
    const c1 = p0.out || p0; const c2 = p3.in || p3;
    for (let k = 0; k < 8; k += 1) {
      const t = k / 8; const s = 1 - t;
      out.push({
        x: s * s * s * p0.x + 3 * s * s * t * c1.x + 3 * s * t * t * c2.x + t * t * t * p3.x,
        y: s * s * s * p0.y + 3 * s * s * t * c1.y + 3 * s * t * t * c2.y + t * t * t * p3.y,
      });
    }
  }
  out.push({ x: a[a.length - 1].x, y: a[a.length - 1].y });
  return out;
};
const maxTurnDeg = (pts) => {
  let m = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const ux = pts[i].x - pts[i - 1].x; const uy = pts[i].y - pts[i - 1].y;
    const vx = pts[i + 1].x - pts[i].x; const vy = pts[i + 1].y - pts[i].y;
    const lu = Math.hypot(ux, uy); const lv = Math.hypot(vx, vy);
    if (lu < 1e-9 || lv < 1e-9) continue;
    m = Math.max(m, Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) * 180 / Math.PI);
  }
  return m;
};

// Zero crossings of y about y0, ignoring points that sit exactly on it (anchors land on the axis).
const zeroCrossings = (pts, y0) => {
  let n = 0; let last = 0;
  pts.forEach((pt) => {
    const d = pt.y - y0;
    if (Math.abs(d) < 1e-9) return;
    const sg = d > 0 ? 1 : -1;
    if (last && sg !== last) n += 1;
    last = sg;
  });
  return n;
};

describe('Roughen effect', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());
  const art = () => [line(0, 50, 200, 50)];

  test('is registered, distinct from Noise displace, and owns a seed', () => {
    const def = E.get('roughen');
    expect(def).toBeTruthy();
    expect(def.category).toBe('distort');
    expect(E.get('noise')).toBeTruthy();
    expect(E.create('roughen').seed).toBe(0);
    expect(E.create('roughen').params.noises).toBeUndefined();
  });

  test('a drag preview uses a much smaller point budget than the release pass, on the same noise field', () => {
    const long = [line(0, 50, 20000, 50)]; // 20000 mm at Detail 1: 20000 points at full detail
    const def = E.get('roughen');
    const params = { ...E.create('roughen').params, size: 2, detail: 1, mode: 'corner' };
    const ctx = (preview) => ({ ...bboxCtx(long), seed: 3, effect: { id: 'rough-prev' }, preview });
    const CFG = runtime.window.Vectura.EFFECTS_CONFIG;
    const keep = CFG.roughen.previewMaxPointsTotal;
    CFG.roughen.previewMaxPointsTotal = 1000;
    try {
      const full = def.apply(long, params, ctx(false))[0];
      const prev = def.apply(long, params, ctx(true))[0];
      expect(full.length).toBeGreaterThan(15000);
      expect(prev.length).toBeLessThan(1200);
      // same field: where a preview point lands on a full-detail point (x = 20 k, with the preview spacing of 20 mm)
      // the displaced position matches
      const at = (path, x) => path.find((pt) => Math.abs(pt.x - x) < 1e-6);
      [0, 2000, 10000].forEach((x) => {
        const a = at(full, x); const b = at(prev, x);
        expect(a && b).toBeTruthy();
        expect(Math.abs(a.y - b.y)).toBeLessThan(1e-6);
      });
    } finally { CFG.roughen.previewMaxPointsTotal = keep; }
  });

  test('size 0 leaves the line where it was', () => {
    const out = E.applyList(art(), [mk(E, 'roughen', { size: 0 })], bboxCtx(art())).paths[0];
    expect(maxDev(out, 50)).toBeLessThan(1e-9);
  });

  test('displacement stays within Size, is repeatable, and the seed changes it', () => {
    const run = (seed, extra = {}) => E.applyList(art(), [mk(E, 'roughen', { size: 2, detail: 1, ...extra }, { seed })], bboxCtx(art())).paths[0];
    const a = run(3); const b = run(3); const c = run(4);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    const dev = maxDev(sampleAnchors(a), 50);
    expect(dev).toBeGreaterThan(0.4);
    expect(dev).toBeLessThanOrEqual(2.2); // Size, plus the little a fitted curve swings past its points
  });

  test('Detail sets how many points are roughened per millimeter', () => {
    const pts = (detail) => E.applyList(art(), [mk(E, 'roughen', { size: 1, detail, mode: 'corner' })], bboxCtx(art())).paths[0].length;
    expect(pts(0.5)).toBeLessThan(pts(2));
    const n = pts(1);
    expect(n).toBeGreaterThan(150);
    expect(n).toBeLessThan(260);
  });

  test('Smooth mode leaves bezier anchors with no corners; Corner mode keeps every point sharp', () => {
    const smooth = E.applyList(art(), [mk(E, 'roughen', { size: 1.5, detail: 1, mode: 'smooth' })], bboxCtx(art())).paths[0];
    const sa = smooth.meta.anchors;
    expect(sa.length).toBeGreaterThan(20);
    expect(sa.slice(1, -1).some((a) => a.corner)).toBe(false);
    expect(maxTurnDeg(sampleAnchors(smooth))).toBeLessThan(60); // C1 curve; small bumps between anchors only
    const corner = E.applyList(art(), [mk(E, 'roughen', { size: 1.5, detail: 1, mode: 'corner' })], bboxCtx(art())).paths[0];
    const ca = corner.meta.anchors;
    expect(ca.slice(1, -1).every((a) => a.corner)).toBe(true);
  });

  test('Size in percent of the bounding box scales with the art', () => {
    const wide = [line(0, 50, 400, 50)];
    const out = E.applyList(wide, [mk(E, 'roughen', { size: 2, sizeUnit: 'pct', detail: 0.5 })], bboxCtx(wide)).paths[0];
    const dev = maxDev(sampleAnchors(out), 50);
    expect(dev).toBeGreaterThan(1.5);
    expect(dev).toBeLessThanOrEqual(8.8);
    const mm = E.applyList(wide, [mk(E, 'roughen', { size: 2, sizeUnit: 'mm', detail: 0.5 })], bboxCtx(wide)).paths[0];
    expect(maxDev(sampleAnchors(mm), 50)).toBeLessThanOrEqual(2.2);
  });

  test('a closed path stays closed and a source corner stays a corner in Smooth mode', () => {
    const sq = [[{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 80 }, { x: 20, y: 80 }, { x: 20, y: 20 }]];
    const out = E.applyList(sq, [mk(E, 'roughen', { size: 1, detail: 1, mode: 'smooth' })], bboxCtx(sq)).paths[0];
    expect(dist(out[0], out[out.length - 1])).toBeLessThan(1e-6);
    expect(out.meta.anchors.filter((a) => a.corner).length).toBeGreaterThanOrEqual(4);
  });

  test('scaling the effect scales size in mm but not in percent', () => {
    const mm = E.scaleEffect(mk(E, 'roughen', { size: 2, sizeUnit: 'mm', detail: 1 }), 2);
    expect(mm.params.size).toBe(4);
    expect(mm.params.detail).toBeCloseTo(0.5);
    const pct = E.scaleEffect(mk(E, 'roughen', { size: 2, sizeUnit: 'pct', detail: 1 }), 2);
    expect(pct.params.size).toBe(2);
  });
});

describe('Line filter effect', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());
  const lines = (n = 10) => Array.from({ length: n }, (_, i) => { const p = line(0, i * 5, 100, i * 5); p.meta = { id: i }; return p; });
  const ids = (paths) => paths.map((p) => p.meta.id);
  const run = (params, paths = lines()) => E.applyList(paths, [mk(E, 'linefilter', params)], bboxCtx(paths)).paths;

  test('is registered in the shape group and defaults to showing everything', () => {
    expect(E.get('linefilter').category).toBe('shape');
    expect(ids(run({}))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test('a window keeps only the chosen share of the drawing order, in order', () => {
    expect(ids(run({ mode: 'window', start: 0, end: 50 }))).toEqual([0, 1, 2, 3, 4]);
    expect(ids(run({ mode: 'window', start: 20, end: 70 }))).toEqual([2, 3, 4, 5, 6]);
  });

  test('offset slides the window around the order and wraps', () => {
    expect(ids(run({ mode: 'window', start: 0, end: 30, offset: 50 }))).toEqual([5, 6, 7]);
    expect(ids(run({ mode: 'window', start: 0, end: 30, offset: 90 }))).toEqual([0, 1, 9]);
  });

  test('a Start after the End wraps around the end of the order instead of swapping', () => {
    expect(ids(run({ mode: 'window', start: 80, end: 20 }))).toEqual([0, 1, 8, 9]);
    expect(ids(run({ mode: 'window', start: 80, end: 20, show: 'outside' }))).toEqual([2, 3, 4, 5, 6, 7]);
    // Start equal to End keeps nothing (an empty window), as before
    expect(ids(run({ mode: 'window', start: 40, end: 40 }))).toEqual([]);
  });

  test('outside shows the complement of the window', () => {
    expect(ids(run({ mode: 'window', start: 0, end: 50, show: 'outside' }))).toEqual([5, 6, 7, 8, 9]);
  });

  test('every Nth path with a phase, inside and outside', () => {
    expect(ids(run({ mode: 'nth', every: 3, phase: 0 }))).toEqual([0, 3, 6, 9]);
    expect(ids(run({ mode: 'nth', every: 3, phase: 1 }))).toEqual([1, 4, 7]);
    expect(ids(run({ mode: 'nth', every: 3, phase: 1, show: 'outside' }))).toEqual([0, 2, 3, 5, 6, 8, 9]);
  });

  test('uses the plot order (meta.lineSortOrder) when every path carries it', () => {
    const paths = lines(6);
    paths.forEach((p, i) => { p.meta.lineSortOrder = 5 - i; });
    expect(ids(run({ mode: 'window', start: 0, end: 50 }, paths)).sort()).toEqual([3, 4, 5]);
  });

  test('kept paths are the same geometry and keep their curve anchors', () => {
    const paths = lines(4);
    paths[0].meta.anchors = [{ x: 0, y: 0, in: null, out: { x: 10, y: 4 } }, { x: 100, y: 0, in: { x: 90, y: 4 }, out: null }];
    const out = run({ mode: 'nth', every: 2, phase: 0 }, paths);
    expect(out[0].meta.anchors).toBe(paths[0].meta.anchors);
    expect(out[0]).toHaveLength(2);
  });

  test('filtering never mutates the input', () => {
    const paths = lines();
    const before = JSON.stringify(paths);
    run({ mode: 'nth', every: 2 }, paths);
    expect(JSON.stringify(paths)).toBe(before);
  });
});

describe('Image overlay effect', () => {
  let runtime; let E; let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
    // 16 x 4 picture: dark left half, white right half.
    const w = 16; const h = 4; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4; const v = x < w / 2 ? 0 : 255;
      data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
    V.IMAGE_SOURCES['w2b-test'] = { width: w, height: h, data };
  });
  afterAll(() => runtime.cleanup());
  const hatch = () => Array.from({ length: 6 }, (_, i) => line(0, 10 + i * 16, 100, 10 + i * 16));
  const base = { imageId: 'w2b-test', imageSrc: 'data:image/png;base64,AAAA', amplitude: 1, frequency: 0.8, fit: 'stretch' };
  const run = (params, paths = hatch(), ctxExtra = {}) =>
    E.applyList(paths, [mk(E, 'imageoverlay', { ...base, ...params })], bboxCtx(paths, { penWidthMm: 0.3, ...ctxExtra })).paths;
  const devIn = (path, y0, x0, x1) => sampleAnchors(path).filter((pt) => pt.x >= x0 && pt.x <= x1).reduce((m, pt) => Math.max(m, Math.abs(pt.y - y0)), 0);

  test('is registered and reuses the shared image source and tone map', () => {
    expect(E.get('imageoverlay')).toBeTruthy();
    expect(typeof V.ToneMap.fromImageData).toBe('function');
    expect(typeof V.ImageSource.sampleRaster).toBe('function');
  });

  test('the picture shows through motion: dark areas wiggle, light areas stay straight', () => {
    const out = run({});
    const p = out[2]; const y0 = 10 + 2 * 16;
    expect(devIn(p, y0, 5, 35)).toBeGreaterThan(0.7);
    expect(devIn(p, y0, 65, 95)).toBeLessThan(0.05);
  });

  test('invert swaps which side wiggles', () => {
    const p = run({ invert: true })[2]; const y0 = 10 + 2 * 16;
    expect(devIn(p, y0, 5, 35)).toBeLessThan(0.05);
    expect(devIn(p, y0, 65, 95)).toBeGreaterThan(0.7);
  });

  test('amplitude 0 leaves the lines straight and amplitude bounds the wiggle', () => {
    expect(devIn(run({ amplitude: 0 })[0], 10, 0, 100)).toBeLessThan(1e-6);
    expect(devIn(run({ amplitude: 2 })[0], 10, 5, 35)).toBeLessThanOrEqual(2.05);
  });

  test('frequency sets wiggles per millimeter', () => {
    const crossings = (f) => {
      const pts = sampleAnchors(run({ frequency: f, amplitude: 0.5 })[0]).filter((pt) => pt.x >= 2 && pt.x <= 40);
      return zeroCrossings(pts, 10);
    };
    const lo = crossings(0.4); const hi = crossings(0.8);
    expect(hi).toBeGreaterThan(lo * 1.6);
    // 38 mm at 0.8 per mm is about 30 wiggles, 61 zero crossings.
    expect(hi).toBeGreaterThan(50);
    expect(hi).toBeLessThan(70);
  });

  test('frequency is capped against the pen width and the effect says so', () => {
    const fx = mk(E, 'imageoverlay', { ...base, frequency: 3 });
    const paths = hatch();
    const out = E.applyList(paths, [fx], bboxCtx(paths, { penWidthMm: 0.3 })).paths[0];
    const pts = sampleAnchors(out).filter((pt) => pt.x >= 2 && pt.x <= 40);
    const n = zeroCrossings(pts, 10);
    const capPerMm = 1 / (V.EFFECTS_CONFIG.imageOverlay.minWavelengthPenFactor * 0.3);
    expect(n / 2 / 38).toBeLessThanOrEqual(capPerMm * 1.1);
    expect(E.notice(fx.id)).toMatch(/Frequency/);
    // A thinner pen lifts the cap.
    const thin = E.applyList(paths, [mk(E, 'imageoverlay', { ...base, frequency: 3 })], bboxCtx(paths, { penWidthMm: 0.1 })).paths[0];
    const tp = sampleAnchors(thin).filter((pt) => pt.x >= 2 && pt.x <= 40);
    const tn = zeroCrossings(tp, 10);
    expect(tn).toBeGreaterThan(n * 1.5);
  });

  test('the sine wiggle is sampled finely: no corner turns sharper than a smooth curve', () => {
    const out = run({ shape: 'sine', frequency: 1, amplitude: 1 })[0];
    expect(out.length).toBeGreaterThan(100);
    const curve = sampleAnchors(out);
    expect(maxTurnDeg(curve.slice(0, curve.findIndex((pt) => pt.x > 40)))).toBeLessThan(40);
    expect(out.meta.anchors.slice(1, -1).some((a) => a.corner)).toBe(false);
  });

  test('zigzag is straight segments meeting at the peaks', () => {
    const out = run({ shape: 'zigzag', frequency: 1, amplitude: 1 })[2];
    const a = out.meta.anchors.filter((an) => an.x > 5 && an.x < 35);
    expect(a.some((an) => an.corner)).toBe(true);
    const peaks = sampleAnchors(out).filter((pt) => pt.x >= 5 && pt.x <= 35 && Math.abs(Math.abs(pt.y - 42) - 1) < 0.15);
    expect(peaks.length).toBeGreaterThan(5);
  });

  test('fit keeps the picture’s aspect, fill covers the box, stretch fills it exactly', () => {
    // Picture is 4:1. In a 100 x 100 box, Fit covers a 100 x 25 band in the middle; the rest stays straight.
    const sq = Array.from({ length: 11 }, (_, i) => line(0, i * 10, 100, i * 10));
    const fitOut = E.applyList(sq, [mk(E, 'imageoverlay', { ...base, fit: 'fit' })], bboxCtx(sq, { penWidthMm: 0.3 })).paths;
    expect(devIn(fitOut[5], 50, 5, 35)).toBeGreaterThan(0.7);
    expect(devIn(fitOut[0], 0, 0, 100)).toBeLessThan(0.05);
    expect(devIn(fitOut[10], 100, 0, 100)).toBeLessThan(0.05);
    const stretchOut = E.applyList(sq, [mk(E, 'imageoverlay', { ...base, fit: 'stretch' })], bboxCtx(sq, { penWidthMm: 0.3 })).paths;
    expect(devIn(stretchOut[0], 0, 5, 35)).toBeGreaterThan(0.7);
    expect(devIn(stretchOut[10], 100, 5, 35)).toBeGreaterThan(0.7);
    const fillOut = E.applyList(sq, [mk(E, 'imageoverlay', { ...base, fit: 'fill' })], bboxCtx(sq, { penWidthMm: 0.3 })).paths;
    // Fill scales the 4:1 picture to cover: 400 wide, so only its central 25 percent is seen: all white at x 0..100? No: the dark/white split sits at the middle.
    expect(devIn(fillOut[5], 50, 0, 40)).toBeGreaterThan(0.7);
    expect(devIn(fillOut[5], 50, 72, 100)).toBeLessThan(0.05);
  });

  test('wiggles hatch, grid and text-like curve paths alike', () => {
    const grid = [line(0, 20, 100, 20), line(0, 60, 100, 60), line(20, 0, 20, 100), line(60, 0, 60, 100)];
    const out = E.applyList(grid, [mk(E, 'imageoverlay', { ...base, fit: 'stretch' })], bboxCtx(grid, { penWidthMm: 0.3 })).paths;
    expect(out).toHaveLength(4);
    expect(out[0].length).toBeGreaterThan(100);
    expect(out[2].length).toBeGreaterThan(100);
    const glyph = [Array.from({ length: 61 }, (_, i) => ({ x: 20 + 20 * Math.cos(i / 60 * Math.PI * 2), y: 50 + 20 * Math.sin(i / 60 * Math.PI * 2) }))];
    glyph[0].meta = { anchors: [] };
    const g = E.applyList(glyph, [mk(E, 'imageoverlay', { ...base, fit: 'stretch' })], bboxCtx(glyph, { penWidthMm: 0.3 })).paths;
    expect(g[0].length).toBeGreaterThan(60);
  });

  test('a picture that has not finished decoding passes the art through untouched', () => {
    const paths = hatch();
    const out = run({ imageId: 'not-decoded-yet', imageSrc: 'data:image/png;base64,AAAA' }, paths);
    expect(out[0]).toHaveLength(2);
  });

  test('a picture stored by id alone (no embedded data URL) is found in the shared image store', () => {
    V.NOISE_IMAGES = V.NOISE_IMAGES || {};
    const w = 16; const h = 4; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4; const v = x < w / 2 ? 0 : 255;
      data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
    V.NOISE_IMAGES['w2b-by-id'] = { width: w, height: h, data };
    const paths = hatch();
    const out = E.applyList(paths, [mk(E, 'imageoverlay', { imageId: 'w2b-by-id', imageSrc: '', amplitude: 1, frequency: 0.8, fit: 'stretch' })], bboxCtx(paths, { penWidthMm: 0.3 })).paths;
    expect(devIn(out[2], 42, 2, 40)).toBeGreaterThan(0.5); // dark half wiggles
    expect(devIn(out[2], 42, 62, 98)).toBeLessThan(0.05); // light half stays straight
  });

  test('a picture still decoding is decoded once, not on every apply', () => {
    const IS = V.ImageSource;
    const orig = IS.decode; let calls = 0; let cb = null;
    IS.decode = (src, done) => { calls += 1; cb = done; return 'img-x'; };
    try {
      const src = 'data:image/png;base64,QUJDREVGRw==';
      for (let i = 0; i < 4; i += 1) run({ imageId: '', imageSrc: src }, hatch());
      expect(calls).toBe(1);
      cb(null); // decode failed or finished: a later apply may start a new one
      run({ imageId: '', imageSrc: src }, hatch());
      expect(calls).toBe(2);
    } finally { IS.decode = orig; }
  });

  test('the effect cache key never carries a picture data URL', () => {
    const big = `data:image/jpeg;base64,${'A'.repeat(50000)}`;
    const key = JSON.stringify(E.paramsKey({ amplitude: 1, imageSrc: big }));
    expect(key.length).toBeLessThan(500);
    expect(key).toBe(JSON.stringify(E.paramsKey({ amplitude: 1, imageSrc: big })));
    expect(key).not.toBe(JSON.stringify(E.paramsKey({ amplitude: 1, imageSrc: `${big}B` })));
  });

  test('with no picture chosen the built-in sphere shows through', () => {
    const sq = Array.from({ length: 11 }, (_, i) => line(0, i * 10, 100, i * 10));
    const out = E.applyList(sq, [mk(E, 'imageoverlay', { imageSrc: '', imageId: '', amplitude: 1, frequency: 0.8, fit: 'stretch' })], bboxCtx(sq, { penWidthMm: 0.3 })).paths;
    expect(out[5].length).toBeGreaterThan(50);
  });

  test('is deterministic and does not mutate its input', () => {
    const paths = hatch();
    const before = JSON.stringify(paths);
    const a = run({}, paths);
    const b = run({}, paths);
    expect(JSON.stringify(paths)).toBe(before);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  test('stays within the point budget on a very dense drawing', () => {
    const dense = Array.from({ length: 400 }, (_, i) => line(0, i * 0.5, 600, i * 0.5));
    const t0 = Date.now();
    const out = E.applyList(dense, [mk(E, 'imageoverlay', { ...base, fit: 'stretch', frequency: 1 })], bboxCtx(dense, { penWidthMm: 0.3 })).paths;
    const total = out.reduce((n, p) => n + p.length, 0);
    expect(total).toBeLessThan((V.EFFECTS_CONFIG.maxTotalPoints || 1500000) * 1.05);
    expect(Date.now() - t0).toBeLessThan(40000);
  }, 60000);
});
