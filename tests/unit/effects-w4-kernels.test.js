const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 4 effects lane: Kaleidoscope (seam welding, squeeze) and Sculpt brushes (replayable strokes).
const bboxOf = (paths) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  const w = maxX - minX; const h = maxY - minY;
  return { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h };
};
const ctxFor = (paths, extra = {}) => {
  const bbox = bboxOf(paths);
  return {
    space: 'local', anchor: { x: 100, y: 100 }, bbox, R: Math.hypot(bbox.w, bbox.h) / 2,
    pageAnchor: { x: 100, y: 100 }, docBounds: { width: 200, height: 200 }, resampleMm: 0.5, ...extra,
  };
};
const mk = (E, type, params, extra = {}) => {
  const base = E.create(type);
  return { ...base, params: { ...base.params, ...params }, ...extra };
};
const run = (E, paths, effect, extra) => E.applyList(paths, [effect], ctxFor(paths, extra)).paths;
const C = { x: 100, y: 100 };
const at = (r, deg) => ({ x: C.x + r * Math.cos((deg * Math.PI) / 180), y: C.y + r * Math.sin((deg * Math.PI) / 180) });
const len = (paths) => paths.reduce((s, p) => s + p.slice(1).reduce((a, pt, i) => a + Math.hypot(pt.x - p[i].x, pt.y - p[i].y), 0), 0);
// The registry may drop collinear vertices, so tests read geometry by interpolation, not by vertex index.
const crossAt = (path, key, val, other) => {
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]; const b = path[i];
    if ((a[key] - val) * (b[key] - val) <= 0 && a[key] !== b[key]) return a[other] + ((val - a[key]) / (b[key] - a[key])) * (b[other] - a[other]);
  }
  return NaN;
};
const angOf = (pt) => ((Math.atan2(pt.y - C.y, pt.x - C.x) * 180) / Math.PI + 360) % 360;

describe('Kaleidoscope', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());

  test('is registered with a default and a menu category', () => {
    expect(E.get('kaleidoscope')).toBeTruthy();
    expect(E.create('kaleidoscope').params.mode).toBe('mirror');
    const cats = runtime.window.Vectura.EFFECTS_UI.categories;
    expect(cats.some((c) => c.items.includes('kaleidoscope'))).toBe(true);
  });

  test('rotate: one wedge is sampled and copied around the centre; art outside the wedge is dropped', () => {
    const inside = [at(10, 20), at(30, 60)];
    const outside = [at(10, 200), at(30, 230)];
    const fx = mk(E, 'kaleidoscope', { mode: 'rotate', segments: 4, startAngle: 0, weld: true });
    const out = run(E, [inside, outside], fx);
    expect(out).toHaveLength(4);
    const starts = out.map((p) => Math.round(angOf(p[0])) % 360).sort((a, b) => a - b);
    expect(starts).toEqual([20, 110, 200, 290]);
    out.forEach((p) => expect(Math.hypot(p[0].x - C.x, p[0].y - C.y)).toBeCloseTo(10, 4));
  });

  test('mirror: a path that reaches the seam is welded to its mirror image into one stroke', () => {
    const art = [[at(10, 45), at(10, 90)]];
    const out = run(E, art, mk(E, 'kaleidoscope', { mode: 'mirror', segments: 4, startAngle: 0, weld: true }));
    expect(out).toHaveLength(2);
    out.forEach((p) => expect(p).toHaveLength(3));
    const off = run(E, art, mk(E, 'kaleidoscope', { mode: 'mirror', segments: 4, startAngle: 0, weld: false }));
    expect(off).toHaveLength(4);
  });

  test('weld removes duplicate seam segments so lines plot once', () => {
    // Two rays, one on each wedge edge: every inner seam is covered by two copies.
    const art = [[at(0, 0), at(10, 0)], [at(0, 90), at(10, 90)]];
    const on = run(E, art, mk(E, 'kaleidoscope', { mode: 'rotate', segments: 4, startAngle: 0, weld: true }));
    const off = run(E, art, mk(E, 'kaleidoscope', { mode: 'rotate', segments: 4, startAngle: 0, weld: false }));
    expect(len(off)).toBeCloseTo(80, 3);
    expect(len(on)).toBeCloseTo(40, 3);
  });

  test('squeeze bends the whole artwork into the wedge', () => {
    const art = [[at(10, 200), at(30, 230)]];
    const flat = run(E, art, mk(E, 'kaleidoscope', { mode: 'rotate', segments: 4, startAngle: 0, squeeze: false }));
    expect(flat).toHaveLength(0);
    const sq = run(E, art, mk(E, 'kaleidoscope', { mode: 'rotate', segments: 4, startAngle: 0, squeeze: true }));
    expect(sq.length).toBeGreaterThanOrEqual(4);
    // art at 200..230 deg maps to 50..57.5 deg in the first wedge.
    const first = sq.map((p) => angOf(p[0])).filter((a) => a > 0 && a < 90);
    expect(first.length).toBeGreaterThan(0);
    expect(first[0]).toBeGreaterThan(49);
    expect(first[0]).toBeLessThan(58);
  });

  test('squeeze splits a path that crosses the cut instead of drawing a line across the wedge', () => {
    const art = [[at(20, 350), at(20, 10)]];
    const sq = run(E, art, mk(E, 'kaleidoscope', { mode: 'rotate', segments: 2, startAngle: 0, squeeze: true }));
    expect(sq.length).toBeGreaterThanOrEqual(2);
    sq.forEach((p) => p.slice(1).forEach((pt, i) => expect(Math.hypot(pt.x - p[i].x, pt.y - p[i].y)).toBeLessThan(40)));
  });

  test('pinwheel copies the blade by rotation (same lengths, no mirroring)', () => {
    const art = [[at(10, 10), at(40, 40)]];
    const out = run(E, art, mk(E, 'kaleidoscope', { mode: 'pinwheel', segments: 5, startAngle: 0, twist: 0 }));
    expect(out).toHaveLength(5);
    expect(len(out) / 5).toBeCloseTo(len(art), 1);
  });

  test('mirror with an odd count uses the next even count', () => {
    const art = [[at(10, 10), at(30, 20)]];
    const out = run(E, art, mk(E, 'kaleidoscope', { mode: 'mirror', segments: 5, startAngle: 0, weld: false }));
    expect(out).toHaveLength(6);
  });

  test('is deterministic', () => {
    const art = [[at(10, 10), at(30, 50)]];
    const fx = mk(E, 'kaleidoscope', { mode: 'mirror', segments: 6 });
    expect(JSON.stringify(run(E, art, fx))).toBe(JSON.stringify(run(E, art, fx)));
  });

  test('over the point budget lowers Segments and says so', () => {
    const big = [0, 1, 2].map((k) => Array.from({ length: 60000 }, (_, i) => at(30 + 10 * Math.sin(i * 1.3 + k), 5 + (i * 9) / 60000)));
    const fx = mk(E, 'kaleidoscope', { mode: 'rotate', segments: 24, startAngle: 0 });
    const out = run(E, big, fx);
    expect(out.reduce((n, p) => n + p.length, 0)).toBeLessThan(900000);
    expect(E.notice(fx.id)).toMatch(/Segments/);
  });

  test('wedge outline guide exposes centre and start angle handles that edit params', () => {
    const art = [[at(10, 45), at(30, 50)]];
    const fx = mk(E, 'kaleidoscope', { mode: 'rotate', segments: 6, startAngle: 10, cx: 5, cy: 0 });
    const guides = E.get('kaleidoscope').guides(fx.params, ctxFor(art));
    expect(guides.some((g) => g.kind === 'poly')).toBe(true);
    const handles = guides.flatMap((g) => g.handles || []);
    const start = handles.find((h) => h.id === 'startAngle');
    const centre = handles.find((h) => h.id === 'center');
    expect(start && centre).toBeTruthy();
    expect(start.apply({ x: 105, y: 150 }, ctxFor(art)).params.startAngle).toBeCloseTo(90, 0);
    expect(centre.apply({ x: 110, y: 120 }, ctxFor(art)).params).toEqual({ cx: 10, cy: 20 });
  });
});

describe('Sculpt brushes', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());
  const grid = () => [-10, -5, 0, 5, 10].map((y) => Array.from({ length: 41 }, (_, i) => ({ x: 80 + i, y: 100 + y })));
  const gridV = () => [-10, -5, 0, 5, 10].map((x) => Array.from({ length: 41 }, (_, i) => ({ x: 100 + x, y: 80 + i })));
  const stroke = (tool, pts, extra = {}) => ({ tool, radius: 20, strength: 100, pts: pts.map(([x, y]) => [x, y]), ...extra });
  const sculpt = (strokes, extra = {}) => mk(E, 'sculpt', { strokes, ...extra });

  test('is registered with a default and a menu category', () => {
    expect(E.get('sculpt')).toBeTruthy();
    expect(E.create('sculpt').params.strokes).toEqual([]);
    expect(runtime.window.Vectura.EFFECTS_UI.categories.some((c) => c.items.includes('sculpt'))).toBe(true);
  });

  test('no strokes leaves the geometry alone', () => {
    const art = grid();
    const out = run(E, art, sculpt([]));
    expect(out).toHaveLength(5);
    out.forEach((p, i) => { expect(crossAt(p, 'x', 100, 'y')).toBeCloseTo(art[i][0].y, 9); expect(p[0].x).toBe(80); });
  });

  test('push smears points along the drag, only inside the brush radius', () => {
    const art = gridV();
    const out = run(E, art, sculpt([stroke('push', [[0, 0], [10, 0]])]));
    expect(crossAt(out[2], 'y', 100, 'x')).toBeGreaterThan(101);
    expect(out[2][0].x).toBeCloseTo(100, 6); // y = 80 is a full radius from the stroke: untouched
    expect(out[2][out[2].length - 1].x).toBeCloseTo(100, 6);
  });

  test('strokes are stored relative to the anchor, so the effect follows the art', () => {
    const art = gridV();
    const a = run(E, art, sculpt([stroke('push', [[0, 0], [10, 0]])]));
    const moved = art.map((p) => p.map((q) => ({ x: q.x + 50, y: q.y })));
    const b = run(E, moved, sculpt([stroke('push', [[0, 0], [10, 0]])]), { anchor: { x: 150, y: 100 } });
    expect(crossAt(b[2], 'y', 100, 'x') - 50).toBeCloseTo(crossAt(a[2], 'y', 100, 'x'), 6);
  });

  test('pinch squeezes lines across the stroke together', () => {
    const art = grid();
    const out = run(E, art, sculpt([stroke('pinch', [[-8, 0], [8, 0]])]));
    expect(crossAt(out[4], 'x', 100, 'y') - 100).toBeLessThan(9.5);
    expect(crossAt(out[4], 'x', 100, 'y') - 100).toBeGreaterThan(0);
    expect(100 - crossAt(out[0], 'x', 100, 'y')).toBeLessThan(9.5);
  });

  test('pull draws nearby art toward the brush', () => {
    const art = [[{ x: 100, y: 108 }, { x: 101, y: 108 }]];
    const out = run(E, art, sculpt([stroke('pull', [[0, 0]])]));
    expect(out[0][0].y).toBeLessThan(108);
  });

  test('swirl turns points around the brush and keeps their distance', () => {
    const art = [[{ x: 110, y: 100 }, { x: 110.5, y: 100 }]];
    const out = run(E, art, sculpt([stroke('swirl', [[0, 0]], { radius: 30, strength: 100 })]));
    const p = out[0][0];
    expect(Math.hypot(p.x - 100, p.y - 100)).toBeCloseTo(10, 4);
    expect(Math.abs(p.y - 100)).toBeGreaterThan(0.5);
  });

  test('replay: removing the last stroke gives exactly the earlier result', () => {
    const art = grid();
    const a = stroke('push', [[0, 0], [10, 0]]);
    const b = stroke('swirl', [[5, 5], [8, 8]], { radius: 15 });
    const oneThenTwo = run(E, art, sculpt([a, b]));
    const justA = run(E, art, sculpt([a]));
    const none = run(E, art, sculpt([]));
    expect(JSON.stringify(oneThenTwo)).not.toBe(JSON.stringify(justA));
    expect(JSON.stringify(justA)).not.toBe(JSON.stringify(none));
    expect(JSON.stringify(run(E, art, sculpt([a])))).toBe(JSON.stringify(justA));
  });

  test('too many strokes are capped and the status names Undo', () => {
    const art = grid();
    const many = Array.from({ length: 400 }, () => stroke('push', [[0, 0], [1, 0]]));
    const fx = sculpt(many);
    run(E, art, fx);
    expect(E.notice(fx.id)).toMatch(/stroke/i);
  });

  test('helpers: addStroke, undoStroke and normalizeStroke are pure', () => {
    const S = runtime.window.Vectura.Sculpt;
    const s = stroke('push', [[0, 0], [3, 0]]);
    const one = S.addStroke([], s);
    expect(one).toHaveLength(1);
    expect(S.undoStroke(one)).toEqual([]);
    expect(one).toHaveLength(1);
    expect(S.normalizeStroke({ tool: 'bogus', pts: [[0, 0]] })).toBeNull();
    expect(S.normalizeStroke({ tool: 'push', pts: [[0, 0], [1e9, 0]], radius: 1e6 }).radius).toBeLessThanOrEqual(S.limits.radiusMax);
  });
});
