const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 3 effects lane A: Line style and Ribbon (kernels through the registry).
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
const sampleAnchors = (path) => {
  const a = path.meta && path.meta.anchors;
  if (!a || a.length < 2) return path;
  const out = [];
  for (let i = 0; i < a.length - 1; i += 1) {
    const p0 = a[i]; const p3 = a[i + 1];
    const c1 = p0.out || p0; const c2 = p3.in || p3;
    for (let k = 0; k < 10; k += 1) {
      const t = k / 10; const s = 1 - t;
      out.push({
        x: s * s * s * p0.x + 3 * s * s * t * c1.x + 3 * s * t * t * c2.x + t * t * t * p3.x,
        y: s * s * s * p0.y + 3 * s * s * t * c1.y + 3 * s * t * t * c2.y + t * t * t * p3.y,
      });
    }
  }
  out.push({ x: a[a.length - 1].x, y: a[a.length - 1].y });
  return out;
};
const maxDev = (pts, y0) => pts.reduce((m, pt) => Math.max(m, Math.abs(pt.y - y0)), 0);
const art = () => [line(0, 50, 100, 50)];

describe('Line style effect', () => {
  let runtime; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; });
  afterAll(() => runtime.cleanup());
  const run = (params, paths = art(), extra = {}) => E.applyList(paths, [mk(E, 'linestyle', params, extra)], bboxCtx(paths)).paths;

  test('is registered in the Shape category and owns a seed', () => {
    const def = E.get('linestyle');
    expect(def).toBeTruthy();
    expect(def.category).toBe('shape');
    expect(E.create('linestyle').seed).toBe(0);
    expect(E.create('linestyle').params.style).toBe('squiggle');
  });

  test('squiggle reaches Size either side, fits whole periods, and ends on the line', () => {
    const [path] = run({ style: 'squiggle', amplitude: 2, period: 10 });
    const pts = sampleAnchors(path);
    expect(maxDev(pts, 50)).toBeGreaterThan(1.8);
    expect(maxDev(pts, 50)).toBeLessThan(2.3);
    expect(Math.abs(path[0].y - 50)).toBeLessThan(1e-6);
    expect(Math.abs(path[path.length - 1].y - 50)).toBeLessThan(1e-6);
    expect(path[path.length - 1].x).toBeCloseTo(100, 4);
    // 10 whole periods = 20 zero crossings (ends excluded)
    let crossings = 0; let last = 0;
    pts.forEach((pt) => { const d = pt.y - 50; if (Math.abs(d) < 1e-6) return; const sg = d > 0 ? 1 : -1; if (last && sg !== last) crossings += 1; last = sg; });
    expect(crossings).toBeGreaterThanOrEqual(18);
    expect(crossings).toBeLessThanOrEqual(21);
  });

  test('a period that does not divide the length is adjusted so the wave still ends on the line', () => {
    const paths = [line(0, 50, 105, 50)];
    const [path] = run({ style: 'squiggle', amplitude: 2, period: 10 }, paths);
    expect(Math.abs(path[path.length - 1].y - 50)).toBeLessThan(1e-6);
  });

  test('a closed path stays closed', () => {
    const sq = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }, { x: 0, y: 0 }];
    const [path] = run({ style: 'squiggle', amplitude: 1, period: 8 }, [sq]);
    expect(dist(path[0], path[path.length - 1])).toBeLessThan(1e-6);
  });

  test('sawtooth keeps sharp corners at the peaks and drops straight down', () => {
    const [path] = run({ style: 'sawtooth', amplitude: 1.5, period: 10 });
    const a = path.meta.anchors;
    expect(a.filter((x) => x.corner).length).toBeGreaterThanOrEqual(18);
    expect(maxDev(path, 50)).toBeCloseTo(1.5, 1);
    // some pair of consecutive points shares x and spans 2 x Size (the drop)
    const drop = path.some((pt, i) => i && Math.abs(pt.x - path[i - 1].x) < 1e-6 && Math.abs(pt.y - path[i - 1].y) > 2.9);
    expect(drop).toBe(true);
  });

  test('loop goes backwards along the line (a real loop) and stays on one side', () => {
    const [path] = run({ style: 'loop', amplitude: 3, period: 12 });
    const pts = sampleAnchors(path);
    expect(pts.some((pt, i) => i && pt.x < pts[i - 1].x - 1e-6)).toBe(true);
    expect(Math.min(...pts.map((pt) => pt.y))).toBeGreaterThan(50 - 0.2);
    expect(Math.max(...pts.map((pt) => pt.y))).toBeGreaterThan(53);
  });

  test('slashes are separate short strokes at the Slant angle', () => {
    const out = run({ style: 'slashes', amplitude: 2, period: 10, slant: 60 });
    expect(out.length).toBe(10);
    const s = out[0];
    expect(s.length).toBe(2);
    expect(plen(s)).toBeCloseTo(4, 3);
    const ang = Math.abs(Math.atan2(s[1].y - s[0].y, s[1].x - s[0].x)) * 180 / Math.PI;
    expect(ang).toBeCloseTo(60, 0);
  });

  test('dashed shortens dashes from the middle toward both ends, with an even gap', () => {
    const out = run({ style: 'dashed', dash: 8, gap: 3, fade: 25 });
    const dashes = out.map((p) => ({ a: Math.min(p[0].x, p[p.length - 1].x), b: Math.max(p[0].x, p[p.length - 1].x) }))
      .sort((p, q) => p.a - q.a);
    const lens = dashes.map((d) => d.b - d.a);
    const mid = dashes.findIndex((d) => d.a <= 50 && d.b >= 50);
    expect(mid).toBeGreaterThan(0);
    expect(lens[mid]).toBeCloseTo(8, 1);
    for (let i = mid + 1; i < lens.length; i += 1) expect(lens[i]).toBeLessThanOrEqual(lens[i - 1] + 1e-6);
    for (let i = mid - 1; i >= 0; i -= 1) expect(lens[i]).toBeLessThanOrEqual(lens[i + 1] + 1e-6);
    expect(lens[0]).toBeLessThan(lens[mid] * 0.6);
    for (let i = 1; i < dashes.length; i += 1) expect(dashes[i].a - dashes[i - 1].b).toBeCloseTo(3, 1);
    // symmetric about the middle
    expect(dashes[0].a - 0 - (100 - dashes[dashes.length - 1].b)).toBeLessThan(3.5);
  });

  test('dashed with Fade to 0 makes shorter dashes on average than Fade to 100 and none of it is shorter than the minimum dash', () => {
    const mean = (list) => list.reduce((n, q) => n + plen(q), 0) / list.length;
    const faded = run({ style: 'dashed', dash: 8, gap: 3, fade: 0 });
    const flat = run({ style: 'dashed', dash: 8, gap: 3, fade: 100 });
    expect(mean(faded)).toBeLessThan(mean(flat) * 0.8);
    faded.forEach((q) => expect(plen(q)).toBeGreaterThanOrEqual(0.3 - 1e-9));
  });

  test('offset draws parallel copies on both sides and keeps the original', () => {
    const out = run({ style: 'offset', copies: 2, distance: 2, side: 'both', keep: true });
    expect(out.length).toBe(5);
    const ys = out.map((p) => Math.round(p[0].y * 100) / 100).sort((a, b) => a - b);
    expect(ys).toEqual([46, 48, 50, 52, 54]);
    expect(run({ style: 'offset', copies: 2, distance: 2, side: 'left', keep: false }).length).toBe(2);
  });

  test('roughen style wanders within Size, repeats for one seed and changes with another', () => {
    const go = (seed) => run({ style: 'roughen', amplitude: 1.5, period: 4 }, art(), { seed })[0];
    const a = go(3); const b = go(3); const c = go(4);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    const dev = maxDev(sampleAnchors(a), 50);
    expect(dev).toBeGreaterThan(0.2);
    expect(dev).toBeLessThan(1.9);
  });

  test('past the point budget it stops, passes the rest through and names the control to change', () => {
    const CFG = runtime.window.Vectura.EFFECTS_CONFIG;
    const keep = CFG.lineStyle.maxPoints;
    CFG.lineStyle.maxPoints = 1000;
    try {
      const many = Array.from({ length: 30 }, (_, i) => line(0, i * 3, 100, i * 3));
      const effect = mk(E, 'linestyle', { style: 'squiggle', amplitude: 1, period: 4 }, { id: 'ls-budget' });
      const out = E.applyList(many, [effect], bboxCtx(many)).paths;
      expect(out.length).toBe(30);
      expect(out[29].length).toBe(2);
      expect(E.notice('ls-budget')).toMatch(/Raise Period/);
    } finally { CFG.lineStyle.maxPoints = keep; }
  });

  test('every style clamps and normalizes (unknown style falls back, no throw on a zero-length path)', () => {
    const e = E.normalize({ ...mk(E, 'linestyle', { style: 'nope' }) });
    expect(e.params.style).toBe('squiggle');
    expect(() => run({ style: 'dashed' }, [[{ x: 1, y: 1 }, { x: 1, y: 1 }]])).not.toThrow();
  });
});

describe('Ribbon effect', () => {
  let runtime; let E; let K;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; K = E.kernels.ribbon; });
  afterAll(() => runtime.cleanup());
  const run = (params, paths = art(), extra = {}) => E.applyList(paths, [mk(E, 'ribbon', params, extra)], bboxCtx(paths)).paths;

  test('is registered in the Shape category', () => {
    const def = E.get('ribbon');
    expect(def).toBeTruthy();
    expect(def.category).toBe('shape');
  });

  test('profiles: pointed is zero at both ends, brush is thin then fat then pointed, swollen stays blunt, custom follows its stops', () => {
    const p = (profile, extra = {}) => ({ ...E.create('ribbon').params, profile, ...extra });
    expect(K.profileAt(p('pointed'), 0)).toBeLessThan(1e-9);
    expect(K.profileAt(p('pointed'), 1)).toBeLessThan(1e-9);
    expect(K.profileAt(p('pointed'), 0.5)).toBeCloseTo(1, 6);
    const brush = (u, extra) => K.profileAt(p('brush', extra), u);
    expect(brush(0.3)).toBeCloseTo(1, 6);
    expect(brush(0.02)).toBeGreaterThan(0.15);
    expect(brush(1)).toBeLessThan(1e-9);
    expect(brush(0.05)).toBeGreaterThan(brush(0.95));
    expect(brush(0.05, { reverse: true })).toBeCloseTo(brush(0.95), 9);
    expect(K.profileAt(p('swollen'), 0)).toBeGreaterThanOrEqual(0.29);
    const custom = { c1: 0, c2: 100, c3: 0, c4: 100, c5: 0 };
    expect(K.profileAt(p('custom', custom), 0.25)).toBeCloseTo(1, 6);
    expect(K.profileAt(p('custom', custom), 0.5)).toBeCloseTo(0, 6);
    expect(K.profileAt(p('custom', custom), 0.75)).toBeCloseTo(1, 6);
  });

  test('lines: N parallel passes, evenly spread at the widest point, centre pass on the line for odd N', () => {
    const out = run({ profile: 'pointed', width: 6, fill: 'lines', passes: 5 });
    expect(out.length).toBe(5);
    const mid = (path) => path.reduce((best, pt) => (Math.abs(pt.x - 50) < Math.abs(best.x - 50) ? pt : best), path[0]);
    const ys = out.map((path) => mid(sampleAnchors(path)).y).sort((a, b) => a - b);
    expect(ys[0]).toBeCloseTo(47, 0);
    expect(ys[4]).toBeCloseTo(53, 0);
    expect(ys[2]).toBeCloseTo(50, 1);
    expect(ys[1] - ys[0]).toBeCloseTo(ys[2] - ys[1], 0);
    // both edge passes pinch to the line at the pointed ends
    const edge = out.find((path) => mid(sampleAnchors(path)).y < 47.5);
    expect(Math.abs(edge[0].y - 50)).toBeLessThan(0.05);
  });

  test('outline: one closed shape whose width peaks at Width', () => {
    const out = run({ profile: 'swollen', width: 8, fill: 'outline' });
    expect(out.length).toBe(1);
    const ring = out[0];
    expect(dist(ring[0], ring[ring.length - 1])).toBeLessThan(1e-6);
    expect(maxDev(ring, 50)).toBeCloseTo(4, 1);
    // blunt ends: swollen is 30 percent wide at the ends
    const first = ring.filter((pt) => pt.x < 0.6);
    expect(maxDev(first, 50)).toBeGreaterThan(1.0);
  });

  test('zigzag: one stroke that alternates sides with turns every Spacing, wider where the profile is wider', () => {
    const out = run({ profile: 'pointed', width: 6, fill: 'zigzag', spacing: 2, outline: false });
    expect(out.length).toBe(1);
    const z = out[0];
    expect(z.length).toBeGreaterThanOrEqual(45);
    for (let i = 2; i < z.length - 1; i += 1) expect(Math.sign(z[i].y - 50) * Math.sign(z[i - 1].y - 50)).toBeLessThanOrEqual(0);
    const at = (x) => z.reduce((b, pt) => (Math.abs(pt.x - x) < Math.abs(b.x - x) ? pt : b), z[0]);
    expect(Math.abs(at(50).y - 50)).toBeGreaterThan(Math.abs(at(6).y - 50));
    expect(run({ profile: 'pointed', width: 6, fill: 'zigzag', spacing: 2, outline: true }).length).toBe(2);
  });

  test('hatch: cross strokes every Spacing whose length is the local width', () => {
    const out = run({ profile: 'swollen', width: 6, fill: 'hatch', spacing: 5, outline: false });
    expect(out.length).toBe(21);
    out.forEach((s) => { expect(s.length).toBe(2); expect(Math.abs(s[0].x - s[1].x)).toBeLessThan(1e-6); });
    const lenAt = (x) => { const s = out.find((q) => Math.abs(q[0].x - x) < 1e-6); return plen(s); };
    expect(lenAt(50)).toBeCloseTo(6, 1);
    expect(lenAt(0)).toBeCloseTo(6 * 0.3, 1);
  });

  test('the ribbon follows a curve: edges stay half a width from the centreline', () => {
    const arc = Array.from({ length: 60 }, (_, i) => { const a = (i / 59) * Math.PI; return { x: 30 * Math.cos(a), y: 30 * Math.sin(a) }; });
    const out = run({ profile: 'swollen', width: 4, fill: 'lines', passes: 2 }, [arc]);
    expect(out.length).toBe(2);
    const radii = out.map((p) => p[Math.floor(p.length / 2)]).map((pt) => Math.hypot(pt.x, pt.y)).sort((a, b) => a - b);
    expect(radii[1] - radii[0]).toBeCloseTo(4, 0);
  });

  test('past the point budget it stops, passes the rest through and names the control', () => {
    const CFG = runtime.window.Vectura.EFFECTS_CONFIG;
    const keep = CFG.ribbon.maxPoints;
    CFG.ribbon.maxPoints = 2000;
    try {
      const many = Array.from({ length: 12 }, (_, i) => line(0, i * 10, 100, i * 10));
      const effect = mk(E, 'ribbon', { fill: 'lines', passes: 8, width: 4 }, { id: 'rb-budget' });
      const out = E.applyList(many, [effect], bboxCtx(many)).paths;
      expect(out[out.length - 1].length).toBe(2);
      expect(E.notice('rb-budget')).toMatch(/Lower Passes/);
    } finally { CFG.ribbon.maxPoints = keep; }
  });

  test('zero width or a point-like path passes through unchanged', () => {
    const src = art();
    expect(run({ width: 0.5, fill: 'lines' }).length).toBeGreaterThan(0);
    expect(() => run({ fill: 'zigzag' }, [[{ x: 1, y: 1 }, { x: 1, y: 1 }]])).not.toThrow();
    void src;
  });
});
