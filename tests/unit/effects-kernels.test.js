const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const ring = (cx, cy, r, n = 120) =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((i / n) * Math.PI * 2), y: cy + r * Math.sin((i / n) * Math.PI * 2) }));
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
const mk = (E, type, params, extra = {}) => ({ ...E.create(type), params: { ...E.create(type).params, ...params }, ...extra });

describe('Effect kernels', () => {
  let runtime; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    E = runtime.window.Vectura.Effects;
  });
  afterAll(() => runtime.cleanup());

  test('ripple radial displacement stays within the amplitude and is purely radial', () => {
    const paths = [ring(100, 100, 30)];
    const ctx = bboxCtx(paths);
    const out = E.applyList(paths, [mk(E, 'ripple', { amplitude: 2, wavelength: 7 })], ctx).paths;
    let maxDelta = 0;
    out[0].forEach((pt) => {
      const r = Math.hypot(pt.x - ctx.anchor.x, pt.y - ctx.anchor.y);
      maxDelta = Math.max(maxDelta, Math.abs(r - 30));
    });
    expect(maxDelta).toBeGreaterThan(1);
    expect(maxDelta).toBeLessThanOrEqual(2 + 1e-6);
    // polar angle of every point is unchanged (displacement is radial)
    out[0].forEach((pt, i) => {
      if (i % 20) return;
      const a = Math.atan2(pt.y - ctx.anchor.y, pt.x - ctx.anchor.x);
      const expected = (i / (out[0].length - 1)) * Math.PI * 2;
      expect(Math.cos(a - expected)).toBeGreaterThan(0.9);
    });
  });

  test('ripple direction x moves only x; limit extremes soft-clamps', () => {
    const paths = [[{ x: 90, y: 100 }, { x: 110, y: 100 }]];
    const ctx = bboxCtx(paths);
    const out = E.applyList(paths, [mk(E, 'ripple', { direction: 'x', amplitude: 3, wavelength: 5 })], ctx).paths[0];
    out.forEach((pt) => expect(pt.y).toBe(100));
    const hard = E.applyList(paths, [mk(E, 'ripple', { direction: 'x', amplitude: 3, wavelength: 5 })], ctx).paths[0];
    const soft = E.applyList(paths, [mk(E, 'ripple', { direction: 'x', amplitude: 3, wavelength: 5, limitExtremes: true })], ctx).paths[0];
    const peak = (p) => Math.max(...p.map((pt, i) => Math.abs(pt.x - (90 + (20 * i) / (p.length - 1)))));
    expect(peak(soft)).toBeLessThan(peak(hard));
  });

  test('twist preserves distance from the anchor and turns the rim by the angle', () => {
    const paths = [ring(100, 100, 30)];
    const ctx = bboxCtx(paths);
    const out = E.applyList(paths, [mk(E, 'twist', { angle: 40 })], ctx).paths[0];
    // twist resamples (needsResample): points are chord samples of the ring, so r stays within chord sag
    out.forEach((pt) => {
      expect(Math.hypot(pt.x - ctx.anchor.x, pt.y - ctx.anchor.y)).toBeCloseTo(30, 1);
    });
    const a0 = Math.atan2(paths[0][0].y - 100, paths[0][0].x - 100);
    const a1 = Math.atan2(out[0].y - 100, out[0].x - 100);
    const expected = (40 * Math.PI / 180) * (30 / ctx.R);
    expect(a1 - a0).toBeCloseTo(expected, 6);
  });

  test('taper keeps y and narrows x toward the bottom', () => {
    const paths = [[{ x: 80, y: 80 }, { x: 120, y: 80 }, { x: 120, y: 120 }, { x: 80, y: 120 }]];
    const ctx = bboxCtx(paths);
    const out = E.applyList(paths, [mk(E, 'taper', { amount: 50, axis: 'vertical' })], ctx).paths[0];
    out.forEach((pt, i) => expect(pt.y).toBeCloseTo(paths[0][i].y, 9));
    expect(out[0].x).toBeCloseTo(80, 6); // top edge untouched
    expect(out[2].x).toBeCloseTo(110, 6); // bottom edge halved around cx=100: 100 + 20*0.5
    expect(out[3].x).toBeCloseTo(90, 6);
  });

  test('clip keeps every point within the radius and cuts crossing paths at the circle', () => {
    const line = [[{ x: 0, y: 100 }, { x: 200, y: 100 }]];
    const ctx = { ...bboxCtx(line), anchor: { x: 100, y: 100 }, R: 100 };
    const out = E.applyList(line, [mk(E, 'clip', { radius: 30 })], ctx).paths;
    expect(out).toHaveLength(1);
    out[0].forEach((pt) => expect(Math.hypot(pt.x - 100, pt.y - 100)).toBeLessThanOrEqual(30 + 1e-6));
    expect(out[0][0].x).toBeCloseTo(70, 6);
    expect(out[0][out[0].length - 1].x).toBeCloseTo(130, 6);
    const crossing = [ring(100, 100, 50)];
    const cut = E.applyList(crossing, [mk(E, 'clip', { radius: 40 })], { ...bboxCtx(crossing), anchor: { x: 100, y: 100 }, R: 100 }).paths;
    expect(cut).toHaveLength(0); // ring lies entirely outside a 40 mm circle
    const whole = E.applyList(crossing, [mk(E, 'clip', { radius: 80 })], { ...bboxCtx(crossing), anchor: { x: 100, y: 100 }, R: 100 }).paths;
    expect(whole).toHaveLength(1);
    expect(whole[0]).toHaveLength(crossing[0].length);
  });

  test('clip joins the seam of a closed path that is cut by the circle', () => {
    const closed = [ring(100, 100, 30)];
    const ctx = { ...bboxCtx(closed), anchor: { x: 115, y: 100 }, R: 100 };
    const out = E.applyList(closed, [mk(E, 'clip', { radius: 20 })], ctx).paths;
    // the start point (130,100) lies inside the clip circle: one piece, not two
    expect(out).toHaveLength(1);
  });

  test('jitter is bounded by the amount and closure survives', () => {
    const closed = [ring(100, 100, 20, 40)];
    const ctx = bboxCtx(closed);
    const fx = mk(E, 'jitter', { amount: 0.6 }); fx.seed = 3;
    const out = E.applyList(closed, [fx], ctx).paths[0];
    const base = E.resamplePaths(E.flattenPaths(closed, 0.5), 0.5)[0];
    expect(out).toHaveLength(base.length);
    out.forEach((pt, i) => expect(Math.hypot(pt.x - base[i].x, pt.y - base[i].y)).toBeLessThanOrEqual(0.6 + 1e-9));
    expect(out[0].x).toBeCloseTo(out[out.length - 1].x, 9);
    expect(out[0].y).toBeCloseTo(out[out.length - 1].y, 9);
  });

  test('envelope: strength 0 is identity, strength 50 is the midpoint', () => {
    const paths = [ring(100, 100, 30, 60)];
    const ctx = bboxCtx(paths);
    // Preview ctx: plain polyline out (no post-effect simplify / bezier anchors), so
    // output index i still pairs with the resampled input index i.
    const pctx = { ...ctx, preview: true };
    const full = E.applyList(paths, [mk(E, 'twist', { angle: 60 })], pctx).paths[0];
    const half = E.applyList(paths, [{ ...mk(E, 'twist', { angle: 60 }), envelope: { strength: 50, falloffs: [] } }], pctx).paths[0];
    const none = E.applyList(paths, [{ ...mk(E, 'twist', { angle: 60 }), envelope: { strength: 0, falloffs: [] } }], pctx).paths[0];
    // strength 0 is a no-op: the input comes back untouched (no resample either).
    none.forEach((pt, i) => { expect(pt.x).toBeCloseTo(paths[0][i].x, 9); expect(pt.y).toBeCloseTo(paths[0][i].y, 9); });
    expect(none).toHaveLength(paths[0].length);
    const base = E.resamplePaths(E.flattenPaths(paths, 0.5), E.adaptiveStep(E.get('twist'), mk(E, 'twist', { angle: 60 }), pctx))[0];
    half.forEach((pt, i) => {
      expect(pt.x).toBeCloseTo((base[i].x + full[i].x) / 2, 9);
      expect(pt.y).toBeCloseTo((base[i].y + full[i].y) / 2, 9);
    });
  });

  test('envelope multiplies falloff weights when the Falloff core is present, and ignores them when absent', () => {
    const V = runtime.window.Vectura;
    const paths = [[{ x: 90, y: 100 }, { x: 110, y: 100 }]];
    const ctx = bboxCtx(paths);
    const fx = { ...mk(E, 'ripple', { direction: 'x', amplitude: 3, wavelength: 4 }), envelope: { strength: 100, falloffs: [{ id: 'fo1', mode: 'radial' }] } };
    const saved = V.Falloff;
    try {
      V.Falloff = { weight: () => 0 };
      const pctx = { ...ctx, preview: true };
      // Weight 0 everywhere: nothing is displaced and (adaptive) nothing is densified.
      const zero = E.applyList(paths, [fx], pctx).paths[0];
      expect(zero).toHaveLength(2);
      zero.forEach((pt, i) => expect(pt.x).toBeCloseTo(paths[0][i].x, 9));
      V.Falloff = undefined;
      const ignored = E.applyList(paths, [fx], pctx).paths[0];
      const base = E.resamplePaths(paths, E.adaptiveStep(E.get('ripple'), fx, pctx), { axis: 'x' })[0];
      expect(ignored).toHaveLength(base.length);
      expect(ignored.some((pt, i) => Math.abs(pt.x - base[i].x) > 0.5)).toBe(true);
    } finally {
      V.Falloff = saved;
    }
  });

  test('D18: anchors, circles and straight markers flatten; displacement resamples', () => {
    const anchored = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    anchored.meta = { anchors: [{ x: 0, y: 0 }, { x: 10, y: 0 }], straight: true, baked: true, penId: 'pen-2' };
    const circle = [];
    circle.meta = { kind: 'circle', cx: 50, cy: 50, rx: 5, ry: 5 };
    const flat = E.flattenPaths([anchored, circle], 0.5);
    expect(flat).toHaveLength(2);
    expect(flat[0].meta).toEqual({ penId: 'pen-2' });
    expect(flat[1].length).toBeGreaterThan(40);
    expect(flat[1].meta).toBeUndefined();
    const res = E.resamplePaths(E.flattenPaths([anchored], 0.5), 0.5)[0];
    expect(res.length).toBe(21);
    const pctx = { ...bboxCtx([anchored]), preview: true };
    const fx = mk(E, 'ripple', { amplitude: 1 });
    const out = E.applyList([anchored], [fx], pctx).paths[0];
    // Adaptive: the step follows the ripple wavelength, not the fixed 0.5 mm.
    expect(out.length).toBe(E.resamplePaths(E.flattenPaths([anchored], 0.5), E.adaptiveStep(E.get('ripple'), fx, pctx))[0].length);
    expect(out.length).toBeGreaterThan(2);
    expect(out.meta).toEqual({ penId: 'pen-2' });
    // The full pass keeps the pen metadata too.
    const full = E.applyList([anchored], [fx], bboxCtx([anchored])).paths[0];
    expect(full.meta.penId).toBe('pen-2');
    // A straight segment rippled along itself is still a straight segment: simplified to
    // its two ends, with no curve anchors invented for it.
    expect(full).toHaveLength(2);
    expect(full.meta.anchors).toBeUndefined();
  });

  test('vertex budget: resample coarsens the step instead of exploding a huge path', () => {
    const V = runtime.window.Vectura;
    const long = [[{ x: 0, y: 0 }, { x: 100000, y: 0 }]];
    const out = E.resamplePaths(long, 0.5)[0];
    expect(out.length).toBeLessThanOrEqual(V.EFFECTS_CONFIG.maxPointsPerPath + 1);
    expect(out[out.length - 1].x).toBe(100000);
  });
});
