const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 3 effects lane B: Follow path and Duplicator (kernels through the registry).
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
    space: 'local', anchor: { x: bbox.cx, y: bbox.cy }, bbox, R: Math.hypot(bbox.w, bbox.h) / 2,
    pageAnchor: { x: 148.5, y: 105 }, docBounds: { width: 297, height: 210 }, resampleMm: 0.5, ...extra,
  };
};
const mk = (E, type, params, extra = {}) => {
  const base = E.create(type);
  return { ...base, params: { ...base.params, ...params }, ...extra };
};
const line = (x0, y0, x1, y1, n = 2) =>
  Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), y: y0 + ((y1 - y0) * i) / (n - 1) }));
const run = (E, paths, effect, extra) => E.applyList(paths, [effect], ctxFor(paths, extra)).paths;

describe('Follow path', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());

  test('is registered with a default and a menu category', () => {
    expect(E.get('followpath')).toBeTruthy();
    expect(E.create('followpath').params.mode).toBe('repeat');
    const cats = runtime.window.Vectura.EFFECTS_UI.categories;
    expect(cats.some((c) => c.items.includes('followpath'))).toBe(true);
    expect(cats.some((c) => c.items.includes('duplicator'))).toBe(true);
  });

  test('repeat: copies sit evenly along a line guide, centered on it', () => {
    const art = [line(0, 0, 10, 0)];
    const fx = mk(E, 'followpath', { mode: 'repeat', guide: 'line', guideSize: 100, count: 3, scaleStart: 100, scaleEnd: 100 });
    const out = run(E, art, fx);
    expect(out).toHaveLength(3);
    const cxs = out.map((p) => bboxOf([p]).cx);
    expect(cxs[0]).toBeCloseTo(0, 1);
    expect(cxs[1]).toBeCloseTo(148.5, 1);
    expect(cxs[2]).toBeCloseTo(297, 1);
    out.forEach((p) => expect(bboxOf([p]).cy).toBeCloseTo(105, 1));
  });

  test('repeat: Face along path turns each copy to the guide tangent; off keeps copies upright', () => {
    const art = [line(0, 0, 10, 0)];
    const base = { mode: 'repeat', guide: 'arc', guideSize: 60, count: 5, scaleStart: 100, scaleEnd: 100 };
    const faced = run(E, art, mk(E, 'followpath', { ...base, align: true }));
    // The arc starts going straight up: the first copy is vertical, the middle one horizontal.
    expect(bboxOf([faced[0]]).w).toBeLessThan(0.5);
    expect(bboxOf([faced[0]]).h).toBeGreaterThan(9);
    expect(bboxOf([faced[2]]).h).toBeLessThan(0.5);
    const upright = run(E, art, mk(E, 'followpath', { ...base, align: false }));
    upright.forEach((p) => expect(bboxOf([p]).h).toBeLessThan(0.01));
  });

  test('repeat: sizes ease from Scale start to Scale end', () => {
    const art = [line(0, 0, 10, 0)];
    const out = run(E, art, mk(E, 'followpath', { mode: 'repeat', guide: 'line', count: 3, scaleStart: 100, scaleEnd: 50 }));
    const w = out.map((p) => bboxOf([p]).w);
    expect(w[0]).toBeCloseTo(10, 1);
    expect(w[1]).toBeCloseTo(7.5, 1);
    expect(w[2]).toBeCloseTo(5, 1);
  });

  test('repeat: a closed guide spaces copies without doubling the seam', () => {
    const art = [line(0, 0, 4, 0)];
    const out = run(E, art, mk(E, 'followpath', { mode: 'repeat', guide: 'circle', guideSize: 80, count: 4, scaleStart: 100, scaleEnd: 100, align: false }));
    const centers = out.map((p) => { const b = bboxOf([p]); return { x: b.cx, y: b.cy }; });
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let i = 0; i < 4; i += 1) expect(d(centers[i], centers[(i + 1) % 4])).toBeGreaterThan(5);
  });

  test('repeat: over the point budget it lowers Count and the notice names Count', () => {
    const art = [line(0, 0, 10, 0, 5000)];
    const fx = mk(E, 'followpath', { mode: 'repeat', guide: 'line', count: 200 });
    const out = run(E, art, fx);
    expect(out.length).toBeLessThan(200);
    expect(E.notice(fx.id)).toMatch(/Count/);
    const small = mk(E, 'followpath', { mode: 'repeat', guide: 'line', count: 3 });
    run(E, [line(0, 0, 10, 0)], small);
    expect(E.notice(small.id)).toBe('');
  });

  test('bend: a straight design wraps onto a circle guide at a constant radius', () => {
    const art = [line(0, 0, 100, 0, 101), line(0, 5, 100, 5, 101), line(0, -5, 100, -5, 101)];
    const fx = mk(E, 'followpath', { mode: 'bend', guide: 'circle', guideSize: 100, stretch: 'fit' });
    const out = run(E, art, fx);
    expect(out).toHaveLength(3);
    const r = 297 / (2 * Math.PI);
    const radii = out.map((p) => {
      const rr = p.map((pt) => Math.hypot(pt.x - 148.5, pt.y - 105));
      return { min: Math.min(...rr), max: Math.max(...rr) };
    });
    // The center line sits on the guide, the others stand off by the line's distance from it (design y is centered).
    const mid = radii.find((q) => Math.abs((q.min + q.max) / 2 - r) < 0.6);
    expect(mid).toBeTruthy();
    const spread = radii.map((q) => (q.min + q.max) / 2).sort((a, b) => a - b);
    expect(spread[2] - spread[0]).toBeCloseTo(10, 0);
  });

  test('bend: Keep length leaves the design its own length along the guide', () => {
    const art = [line(0, 0, 40, 0, 41)];
    const fx = mk(E, 'followpath', { mode: 'bend', guide: 'line', guideSize: 100, stretch: 'keep' });
    const out = run(E, art, fx);
    const b = bboxOf(out);
    expect(b.w).toBeCloseTo(40, 0);
  });

  test('guide from a layer: follows the longest guide path; offset moves the result off it', () => {
    const art = [line(0, 0, 10, 0)];
    const guide = [line(50, 10, 50, 110, 11), line(0, 0, 5, 0)];
    const extra = { guideLayerPaths: (id) => (id === 'g1' ? guide : []) };
    const fx = mk(E, 'followpath', { mode: 'repeat', guide: 'layer', guideLayerId: 'g1', count: 3, scaleStart: 100, scaleEnd: 100 });
    const out = run(E, art, fx, extra);
    out.forEach((p) => expect(bboxOf([p]).cx).toBeCloseTo(50, 1));
    const ys = out.map((p) => bboxOf([p]).cy);
    expect(ys[0]).toBeCloseTo(10, 1);
    expect(ys[2]).toBeCloseTo(110, 1);
    const shifted = run(E, art, mk(E, 'followpath', { mode: 'repeat', guide: 'layer', guideLayerId: 'g1', count: 1, offset: 5 }), extra);
    // Guide runs down (+y); its normal (-ty, tx) points to -x.
    expect(bboxOf(shifted).cx).toBeCloseTo(45, 1);
  });

  test('missing guide: art passes through and a notice says what to do', () => {
    const art = [line(0, 0, 10, 0)];
    const fx = mk(E, 'followpath', { guide: 'layer', guideLayerId: '' });
    const out = run(E, art, fx);
    expect(out).toHaveLength(1);
    expect(E.notice(fx.id)).toMatch(/guide/i);
    const gone = mk(E, 'followpath', { guide: 'layer', guideLayerId: 'zzz' });
    run(E, art, gone, { guideLayerPaths: () => [] });
    expect(E.notice(gone.id)).toMatch(/no path/i);
  });

  test('is deterministic and keeps path meta (pens ride along)', () => {
    const art = [line(0, 0, 10, 0)];
    art[0].meta = { penId: 'pen-2' };
    const fx = mk(E, 'followpath', { mode: 'repeat', guide: 'wave', count: 4 });
    const a = run(E, art, fx);
    const b = run(E, art, fx);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    a.forEach((p) => expect(p.meta && p.meta.penId).toBe('pen-2'));
  });
});

describe('Duplicator', () => {
  let runtime; let E; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; E = V.Effects; });
  afterAll(() => runtime.cleanup());

  test('N copies with a cumulative translate; the original stays', () => {
    const art = [line(0, 0, 10, 0)];
    const out = run(E, art, mk(E, 'duplicator', { count: 3, dx: 10, dy: 4 }));
    expect(out).toHaveLength(4);
    out.forEach((p, k) => { expect(p[0].x).toBeCloseTo(10 * k, 6); expect(p[0].y).toBeCloseTo(4 * k, 6); });
  });

  test('Keep original off keeps only the copies', () => {
    const art = [line(0, 0, 10, 0)];
    const out = run(E, art, mk(E, 'duplicator', { count: 2, dx: 10, keepOriginal: false }));
    expect(out).toHaveLength(2);
    expect(out[0][0].x).toBeCloseTo(10, 6);
  });

  test('rotation is cumulative about the layer center', () => {
    const art = [line(0, 0, 20, 0)];
    const out = run(E, art, mk(E, 'duplicator', { count: 2, dx: 0, dy: 0, rotate: 90 }));
    // Center (10, 0). Copy 2 is turned 180 degrees: the ends swap.
    expect(out[2][0].x).toBeCloseTo(20, 6);
    expect(out[2][0].y).toBeCloseTo(0, 6);
    expect(out[1][0].x).toBeCloseTo(10, 6);
    expect(Math.abs(out[1][0].y)).toBeCloseTo(10, 6);
  });

  test('scale compounds per copy', () => {
    const art = [line(0, 0, 20, 0)];
    const out = run(E, art, mk(E, 'duplicator', { count: 2, dx: 0, scale: 50 }));
    const w = out.map((p) => bboxOf([p]).w);
    expect(w[1]).toBeCloseTo(10, 6);
    expect(w[2]).toBeCloseTo(5, 6);
  });

  test('page pivot turns copies about the page center', () => {
    const art = [line(0, 0, 20, 0)];
    const out = run(E, art, mk(E, 'duplicator', { count: 1, dx: 0, dy: 0, rotate: 180, pivot: 'page' }));
    // (0,0) about (148.5,105) by 180 degrees is (297, 210).
    expect(out[1][0].x).toBeCloseTo(297, 6);
    expect(out[1][0].y).toBeCloseTo(210, 6);
  });

  test('seeded variation: same seed repeats, another seed differs, zero amounts change nothing', () => {
    const art = [line(0, 0, 10, 0)];
    const v = { count: 4, dx: 10, varMove: 5, varRotate: 20, varScale: 20 };
    const a = run(E, art, mk(E, 'duplicator', v, { seed: 7 }));
    const b = run(E, art, mk(E, 'duplicator', v, { seed: 7 }));
    const c = run(E, art, mk(E, 'duplicator', v, { seed: 8 }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    const plain = run(E, art, mk(E, 'duplicator', { count: 4, dx: 10 }, { seed: 7 }));
    const plain2 = run(E, art, mk(E, 'duplicator', { count: 4, dx: 10 }, { seed: 99 }));
    expect(JSON.stringify(plain)).toBe(JSON.stringify(plain2));
  });

  test('pen step cycles the document pens per copy', () => {
    const saved = V.SETTINGS.pens;
    V.SETTINGS.pens = [{ id: 'a', width: 0.3 }, { id: 'b', width: 0.3 }, { id: 'c', width: 0.3 }];
    try {
      const art = [line(0, 0, 10, 0)];
      const out = run(E, art, mk(E, 'duplicator', { count: 4, dx: 5, penStep: 1 }), { penId: 'a' });
      expect(out.map((p) => p.meta && p.meta.penId)).toEqual([undefined, 'b', 'c', 'a', 'b']);
      const none = run(E, art, mk(E, 'duplicator', { count: 2, dx: 5, penStep: 0 }), { penId: 'a' });
      none.forEach((p) => expect(p.meta && p.meta.penId).toBeUndefined());
    } finally { V.SETTINGS.pens = saved; }
  });

  test('over the point budget it lowers Copies and the notice names Copies', () => {
    const art = [line(0, 0, 10, 0, 20000)];
    const fx = mk(E, 'duplicator', { count: 100, dx: 1 });
    const out = run(E, art, fx);
    expect(out.length).toBeLessThan(101);
    expect(E.notice(fx.id)).toMatch(/Copies/);
  });
});
