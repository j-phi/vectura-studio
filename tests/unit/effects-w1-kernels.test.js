const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 1 effects lane: Vortex, Polar wrap, Mirror N-fold, Dash chop.
const DEG = Math.PI / 180;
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

describe('Vortex effect', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());

  // A horizontal line through the layer center, plus a frame so the bbox center is (100, 100).
  const art = () => [line(40, 100, 160, 100), line(100, 40, 100, 160)];

  test('is registered in the distort category', () => {
    expect(E.get('vortex')).toBeTruthy();
    expect(E.get('vortex').category).toBe('distort');
  });

  test('radius 0 (the center) stays put and turns by the full strength; beyond the radius nothing moves', () => {
    const ctx = bboxCtx(art());
    const fx = mk(E, 'vortex', { strength: 90, radius: 30, falloff: 0, center: 'layer', cx: 0, cy: 0 });
    const out = E.get('vortex').apply([[{ x: 100, y: 100 }, { x: 100.001, y: 100 }, { x: 130, y: 100 }, { x: 170, y: 100 }]], fx.params, ctx)[0];
    expect(out[0]).toMatchObject({ x: 100, y: 100 });
    // Just off the center the turn is the full 90 degrees (a point east of the center ends up south of it).
    expect(out[1].x).toBeCloseTo(100, 4);
    expect(out[1].y).toBeCloseTo(100.001, 4);
    // At the radius and beyond the falloff, the point is not touched.
    expect(out[2]).toMatchObject({ x: 130, y: 100 });
    expect(out[3]).toMatchObject({ x: 170, y: 100 });
    // Through the pipeline the far ends of the line are unchanged too.
    const piped = E.applyList(art(), [fx], ctx).paths;
    expect(piped[0][0]).toMatchObject({ x: 40, y: 100 });
    expect(piped[0][piped[0].length - 1]).toMatchObject({ x: 160, y: 100 });
  });

  test('the stretch beyond the radius stays dead straight after the bezier pass', () => {
    const paths = [line(0, 100, 200, 100)];
    const ctx = bboxCtx(paths, { anchor: { x: 100, y: 100 } });
    const out = E.applyList(paths, [mk(E, 'vortex', { strength: 120, radius: 30, falloff: 60 })], ctx).paths[0];
    const anchors = out.meta && out.meta.anchors;
    expect(anchors && anchors.length).toBeGreaterThan(3);
    anchors.filter((a) => a.x >= 132 || a.x <= 68).forEach((a) => {
      expect(a.y).toBeCloseTo(100, 6);
      if (a.in) expect(a.in.y).toBeCloseTo(100, 6);
      if (a.out) expect(a.out.y).toBeCloseTo(100, 6);
    });
  });

  test('rotation at a given radius follows the falloff and direction', () => {
    const paths = [line(120, 100, 200, 100), line(0, 100, 20, 100)];
    const ctx = bboxCtx(paths, { anchor: { x: 100, y: 100 } });
    const run = (direction) => E.applyList(paths, [mk(E, 'vortex', { strength: 80, radius: 40, falloff: 0, direction, center: 'layer' })], ctx).paths[0][0];
    // First point is at r = 20, t = 0.5, linear falloff -> weight 0.5 -> 40 degrees.
    const cw = run('cw');
    const ccw = run('ccw');
    expect(Math.atan2(cw.y - 100, cw.x - 100) / DEG).toBeCloseTo(40, 3);
    expect(Math.atan2(ccw.y - 100, ccw.x - 100) / DEG).toBeCloseTo(-40, 3);
    expect(dist(cw, { x: 100, y: 100 })).toBeCloseTo(20, 6);
  });

  test('strength 0 is the identity and long lines are resampled before the twist', () => {
    const paths = [line(60, 100, 140, 100)];
    const ctx = bboxCtx(paths, { anchor: { x: 100, y: 100 } });
    const same = E.applyList(paths, [mk(E, 'vortex', { strength: 0 })], ctx).paths[0];
    expect(same.every((pt) => Math.abs(pt.y - 100) < 1e-9)).toBe(true);
    const out = E.applyList(paths, [mk(E, 'vortex', { strength: 180, radius: 60, falloff: 50 })], ctx).paths[0];
    expect(out.length).toBeGreaterThan(8);
    expect(Math.max(...out.map((pt) => Math.abs(pt.y - 100)))).toBeGreaterThan(3);
  });

  test('guides expose a center handle and a radius handle', () => {
    const ctx = bboxCtx([line(0, 0, 100, 100)]);
    const g = E.get('vortex').guides(E.create('vortex').params, ctx);
    const ids = g.flatMap((x) => (x.handles || []).map((h) => h.id));
    expect(ids).toEqual(expect.arrayContaining(['center', 'radius']));
  });
});

describe('Polar wrap effect', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());

  test('maps a horizontal line to a circular arc of constant radius spanning the sweep', () => {
    // Two lines: y=0 (top: outer radius) and y=40 (bottom: inner radius).
    const paths = [line(0, 0, 120, 0), line(0, 40, 120, 40)];
    const ctx = bboxCtx(paths);
    const fx = mk(E, 'polarwrap', { innerRadius: 20, outerRadius: 60, startAngle: 0, sweep: 180, flip: false, center: 'layer' });
    const out = E.applyList(paths, [fx], ctx).paths;
    const c = ctx.anchor;
    out[0].forEach((pt) => expect(dist(pt, c)).toBeCloseTo(60, 6));
    out[1].forEach((pt) => expect(dist(pt, c)).toBeCloseTo(20, 6));
    expect(out[0].length).toBeGreaterThan(10); // resampled: a curve, not a chord
    const ang = (pt) => Math.atan2(pt.y - c.y, pt.x - c.x) / DEG;
    // 0 degrees is straight up (-90 in screen space); sweeping clockwise.
    expect(ang(out[0][0])).toBeCloseTo(-90, 6);
    expect(ang(out[0][out[0].length - 1])).toBeCloseTo(90, 6);
  });

  test('flip swaps which edge goes to the inner radius', () => {
    const paths = [line(0, 0, 120, 0), line(0, 40, 120, 40)];
    const ctx = bboxCtx(paths);
    const out = E.applyList(paths, [mk(E, 'polarwrap', { innerRadius: 20, outerRadius: 60, sweep: 90, flip: true })], ctx).paths;
    out[0].forEach((pt) => expect(dist(pt, ctx.anchor)).toBeCloseTo(20, 6));
    out[1].forEach((pt) => expect(dist(pt, ctx.anchor)).toBeCloseTo(60, 6));
  });

  test('a vertical line becomes a straight radial spoke', () => {
    const paths = [line(60, 0, 60, 40), line(0, 0, 120, 0)];
    const ctx = bboxCtx(paths);
    const spoke = E.applyList(paths, [mk(E, 'polarwrap', { innerRadius: 10, outerRadius: 50, sweep: 360 })], ctx).paths[0];
    const a0 = Math.atan2(spoke[0].y - ctx.anchor.y, spoke[0].x - ctx.anchor.x);
    spoke.forEach((pt) => expect(Math.atan2(pt.y - ctx.anchor.y, pt.x - ctx.anchor.x)).toBeCloseTo(a0, 6));
  });
});

describe('Mirror N-fold radial mode', () => {
  let runtime; let V; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; E = V.Effects; });
  afterAll(() => runtime.cleanup());

  const src = () => [[{ x: 150, y: 90 }, { x: 170, y: 100 }, { x: 160, y: 118 }]];
  const bounds = { width: 200, height: 200 };

  test('count N gives N rotated copies of the whole art, no wedge clipping', () => {
    const m = V.Modifiers.createRadialMirror(0, { count: 5, mode: 'nfold', reflect: false });
    const out = V.Modifiers.applyModifierToPaths(src(), { type: 'mirror', enabled: true, mirrors: [m] }, bounds);
    expect(out).toHaveLength(5);
    out.forEach((p) => expect(p).toHaveLength(3));
    const c = { x: 100, y: 100 };
    const a = out.map((p) => Math.atan2(p[0].y - c.y, p[0].x - c.x) / DEG).map((x) => ((x % 360) + 360) % 360).sort((p, q) => p - q);
    for (let i = 1; i < a.length; i += 1) expect(a[i] - a[i - 1]).toBeCloseTo(72, 6);
    out.forEach((p) => expect(dist(p[0], c)).toBeCloseTo(dist(src()[0][0], c), 6));
  });

  test('reflect adds one mirrored copy per wedge; fold count goes to 36', () => {
    const m = V.Modifiers.createRadialMirror(0, { count: 36, mode: 'nfold', reflect: true });
    const out = V.Modifiers.applyModifierToPaths(src(), { type: 'mirror', enabled: true, mirrors: [m] }, bounds);
    expect(out).toHaveLength(72);
  });

  test('center offset moves the pivot; the effect wrapper honors it', () => {
    const m = V.Modifiers.createRadialMirror(0, { count: 4, mode: 'nfold', centerX: 10, centerY: -5 });
    const ctx = { ...bboxCtx(src()), anchor: { x: 100, y: 100 } };
    const out = E.get('mirror').apply(src(), { center: 'layer', mirrors: [m] }, ctx);
    expect(out).toHaveLength(4);
    out.forEach((p) => expect(dist(p[0], { x: 110, y: 95 })).toBeCloseTo(dist(src()[0][0], { x: 110, y: 95 }), 6));
  });

  test('existing modes are unchanged', () => {
    ['rotation', 'dihedral', 'edge'].forEach((mode) => {
      const m = V.Modifiers.createRadialMirror(0, { count: 6, mode });
      const out = V.Modifiers.applyModifierToPaths(src(), { type: 'mirror', enabled: true, mirrors: [m] }, bounds);
      expect(out.length).toBeGreaterThan(0);
    });
  });
});

describe('Dash chop effect', () => {
  let runtime; let V; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; E = V.Effects; });
  afterAll(() => runtime.cleanup());

  const params = (o = {}) => ({
    minRun: 2, maxRun: 5, minGap: 1, maxGap: 3, fieldScale: 40, penScale: 60, bandAngle: 0,
    pens: [{ id: 'pen-1', weight: 1 }, { id: 'pen-2', weight: 1 }, { id: 'pen-3', weight: 1 }], ...o,
  });
  const art = () => [line(0, 10, 200, 10), line(0, 30, 200, 30), line(0, 50, 200, 50)];

  test('every path becomes separate dashes with round caps', () => {
    const paths = art();
    const out = E.applyList(paths, [mk(E, 'dashchop', params())], bboxCtx(paths)).paths;
    expect(out.length).toBeGreaterThan(60);
    out.forEach((p) => {
      expect(p.meta && p.meta.strokeCap).toBe('round');
      expect(plen(p)).toBeGreaterThan(0);
    });
  });

  test('run and gap lengths stay inside their min/max and the minimum dash length holds', () => {
    const paths = [line(0, 10, 300, 10)];
    const out = E.applyList(paths, [mk(E, 'dashchop', params())], bboxCtx(paths)).paths;
    const minLen = (V.EFFECTS_CONFIG.dashChop || {}).minDashMm || 0.3;
    out.forEach((p, i) => {
      const L = plen(p);
      expect(L).toBeGreaterThanOrEqual(minLen - 1e-9);
      if (i < out.length - 1) {
        expect(L).toBeGreaterThanOrEqual(2 - 1e-6);
        expect(L).toBeLessThanOrEqual(5 + 1e-6);
        const gap = dist(p[p.length - 1], out[i + 1][0]);
        expect(gap).toBeGreaterThanOrEqual(1 - 1e-6);
        expect(gap).toBeLessThanOrEqual(3 + 1e-6);
      }
    });
  });

  test('is deterministic and the seed changes the layout', () => {
    const paths = art();
    const a = E.applyList(paths, [mk(E, 'dashchop', params(), { seed: 3 })], bboxCtx(paths)).paths;
    const b = E.applyList(paths, [mk(E, 'dashchop', params(), { seed: 3 })], bboxCtx(paths)).paths;
    const c = E.applyList(paths, [mk(E, 'dashchop', params(), { seed: 4 })], bboxCtx(paths)).paths;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  test('pen weights pick the pens; weight 0 excludes a pen; several pens appear with equal weights', () => {
    const paths = art();
    const ctx = bboxCtx(paths);
    const only = E.applyList(paths, [mk(E, 'dashchop', params({ pens: [{ id: 'pen-1', weight: 0 }, { id: 'pen-2', weight: 3 }, { id: 'pen-3', weight: 0 }] }))], ctx).paths;
    expect(new Set(only.map((p) => p.meta.penId))).toEqual(new Set(['pen-2']));
    const all = E.applyList(paths, [mk(E, 'dashchop', params({ penScale: 8 }))], ctx).paths;
    expect(new Set(all.map((p) => p.meta.penId)).size).toBeGreaterThan(1);
  });

  test('the path budget stops dashing and names the control to change', () => {
    const cfg = V.EFFECTS_CONFIG.dashChop;
    const prev = cfg.maxDashes;
    cfg.maxDashes = 40;
    try {
      const paths = [line(0, 10, 400, 10)];
      const fx = mk(E, 'dashchop', params({ minRun: 0.5, maxRun: 1, minGap: 0.5, maxGap: 1 }));
      const out = E.applyList(paths, [fx], bboxCtx(paths)).paths;
      expect(out.length).toBeGreaterThan(0);
      expect(out.length).toBeLessThanOrEqual(41);
      const note = E.notice(fx.id);
      expect(note).toMatch(/Min run/);
    } finally { cfg.maxDashes = prev; }
  });
});
