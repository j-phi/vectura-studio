/*
 * w3-image-b: Point network (voronoi / delaunay / mst / route, loops) and Halftone gradient (dots / lines / bands,
 * linear / radial, one or two inks) tone styles.
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js', 'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js',
  'src/core/tone/styles/stipple.js', 'src/core/fills/index-contour.js',
  'src/core/tone/styles/network.js', 'src/core/tone/styles/halftone-gradient.js',
];
const PEN = 0.3; const GAP = 1.5 * PEN;
const W = 80; const H = 60;
const lenOf = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return l; };
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));

describe('w3 image-b tone styles', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const grad = (extra = {}) => V.ToneMap.fromImageData(gradientImage(96, 64), { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
  const disc = () => V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
  const net = (tone, params = {}, seed = 4) => V.ToneStyles.generate('network', tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));
  const ht = (tone, params = {}) => V.ToneStyles.generate('halftone', tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(1));
  const inside = (paths, x0 = 10, y0 = 20, w = W, h = H) => paths.flatMap((p) => Array.from(p)).every((q) => q.x >= x0 - 1e-6 && q.x <= x0 + w + 1e-6 && q.y >= y0 - 1e-6 && q.y <= y0 + h + 1e-6);
  // Mass atoms: a closed band polygon counts its area (at its centroid), anything else its segment lengths.
  const atoms = (paths) => {
    const out = [];
    for (const p of paths) {
      if (p.meta && p.meta.closed && p.meta.kind !== 'circle') {
        let a = 0; let cx = 0; let cy = 0;
        for (let i = 1; i < p.length; i++) { a += p[i - 1].x * p[i].y - p[i].x * p[i - 1].y; cx += p[i].x; cy += p[i].y; }
        out.push({ x: cx / (p.length - 1), y: cy / (p.length - 1), m: Math.abs(a) / 2 });
      } else for (let i = 1; i < p.length; i++) out.push({ x: (p[i].x + p[i - 1].x) / 2, y: (p[i].y + p[i - 1].y) / 2, m: Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) });
    }
    return out;
  };
  const inkIn = (paths, lo, hi) => atoms(paths).reduce((s, q) => (q.x >= lo && q.x < hi ? s + q.m : s), 0);

  test('both styles are registered', () => {
    expect(V.ToneStyles.list()).toEqual(expect.arrayContaining(['network', 'halftone']));
  });

  describe.each(['voronoi', 'delaunay', 'mst', 'route'])('network mode %s', (mode) => {
    test('draws strokes inside the picture, deterministic, more ink in the darks', () => {
      const a = net(grad(), { mode });
      expect(a.length).toBeGreaterThan(5);
      expect(inside(a)).toBe(true);
      expect(sig(a)).toBe(sig(net(grad(), { mode })));
      expect(sig(a)).not.toBe(sig(net(grad(), { mode }, 9)));
      expect(inkIn(a, 10, 10 + W / 3)).toBeGreaterThan(inkIn(a, 10 + (2 * W) / 3, 100) * 1.3);
    });
    test('white picture gives no strokes', () => {
      expect(net(V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(255) }, { widthMm: 60, heightMm: 60, cellSizeMm: 0.5 }), { mode })).toHaveLength(0);
    });
  });

  test('network: delaunay edges are limited by Link Limit and mst is a forest (fewer links than delaunay)', () => {
    const segCount = (paths) => paths.reduce((s, p) => s + Math.max(0, p.length - 1), 0);
    const dl = net(disc(), { mode: 'delaunay', linkFactor: 2.2 });
    const tight = net(disc(), { mode: 'delaunay', linkFactor: 1.1 });
    const mst = net(disc(), { mode: 'mst', linkFactor: 2.2 });
    expect(segCount(tight)).toBeLessThan(segCount(dl));
    expect(segCount(mst)).toBeLessThan(segCount(dl));
    // longer link limit never lengthens a link beyond limit x local radius: longest edge bounded by 2.2 * rMax
    const longest = Math.max(...dl.flatMap((p) => p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.y - p[i].y))));
    expect(longest).toBeLessThan(2.2 * 2.2 * 3 + 1e-6);
  });

  test('network: cut twigs - a smaller Link Limit leaves less mst ink', () => {
    const tot = (ps) => ps.reduce((s, p) => s + lenOf(p), 0); expect(tot(net(disc(), { mode: 'mst', linkFactor: 1.3 }))).toBeLessThan(tot(net(disc(), { mode: 'mst', linkFactor: 3 })));
  });

  test('network: loops add a closed circle per point and edges stop at the loop', () => {
    const noLoop = net(disc(), { mode: 'delaunay' });
    const withLoop = net(disc(), { mode: 'delaunay', loops: true, loopMm: 0.5 });
    const circles = withLoop.filter((p) => p.meta && p.meta.kind === 'circle');
    expect(circles.length).toBeGreaterThan(20);
    expect(noLoop.filter((p) => p.meta && p.meta.kind === 'circle')).toHaveLength(0);
    circles.forEach((c) => expect(c.meta.r).toBeCloseTo(0.5, 6));
    // an edge end sits on a loop (distance 0.5 from some circle centre)
    const centres = circles.map((c) => [c.meta.cx, c.meta.cy]);
    const edge = withLoop.find((p) => !(p.meta && p.meta.kind === 'circle'));
    const d = Math.min(...centres.map(([x, y]) => Math.hypot(edge[0].x - x, edge[0].y - y)));
    expect(d).toBeCloseTo(0.5, 3);
  });

  test('network: pen clamp keeps points apart and a point cap names Point Spacing', () => {
    const circlesOn = net(disc(), { mode: 'delaunay', loops: true, loopMm: 0.4, spacingMm: 0.1 });
    const cs = circlesOn.filter((p) => p.meta && p.meta.kind === 'circle');
    let best = Infinity;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < Math.min(cs.length, i + 60); j++) best = Math.min(best, Math.hypot(cs[i].meta.cx - cs[j].meta.cx, cs[i].meta.cy - cs[j].meta.cy));
    expect(best).toBeGreaterThanOrEqual(2 * 0.4 + GAP - 1e-6);
    const capped = net(disc(), { mode: 'voronoi', spacingMm: 0.3, maxPoints: 300 });
    expect(capped.notes && capped.notes.some((n) => n.control === 'Point Spacing')).toBe(true);
  });

  test('network: route tidy effort shortens the route', () => {
    const total = (paths) => paths.reduce((s, p) => s + lenOf(p), 0);
    const raw = net(disc(), { mode: 'route', tidyEffort: 0, linkFactor: 1e6 });
    const tidy = net(disc(), { mode: 'route', tidyEffort: 100, linkFactor: 1e6 });
    expect(total(tidy)).toBeLessThan(total(raw));
  });

  describe.each(['dots', 'lines', 'bands'])('halftone family %s', (family) => {
    test('linear gradient: left (start density 1) has more ink than right; inside the picture; deterministic', () => {
      const a = ht(grad({ gamma: 1 }), { family, spacingMm: 3 });
      expect(a.length).toBeGreaterThan(10);
      expect(inside(a)).toBe(true);
      expect(sig(a)).toBe(sig(ht(grad(), { family, spacingMm: 3 })));
      // pure gradient: the image tone (dark left) must not matter, so flip the picture and compare
      const flip = ht(V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(0) }, { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5 }), { family, spacingMm: 3 });
      expect(sig(flip)).toBe(sig(a));
      expect(inkIn(a, 10, 10 + W / 3)).toBeGreaterThan(inkIn(a, 10 + (2 * W) / 3, 100) * 2);
    });
    test('radial gradient is densest at the centre', () => {
      const a = ht(grad(), { family, shape: 'radial', spacingMm: 3 });
      const cx = 10 + W / 2; const cy = 20 + H / 2;
      const ink = (rLo, rHi) => atoms(a).reduce((t, q) => { const r = Math.hypot(q.x - cx, q.y - cy); return r >= rLo && r < rHi ? t + q.m : t; }, 0);
      // per unit area: annulus area ~ r
      expect(ink(0, 12) / (Math.PI * 144)).toBeGreaterThan(ink(24, 36) / (Math.PI * (36 * 36 - 24 * 24)) * 2);
    });
    test('two inks: second ink is the complement and lands on its own pen slot', () => {
      V.SETTINGS = { pens: [{ id: 'p1' }, { id: 'p2' }] };
      const a = ht(grad(), { family, inks: 2, spacingMm: 4, ink2PenSlot: 2 });
      const one = a.filter((p) => p.meta.ink === 1); const two = a.filter((p) => p.meta.ink === 2);
      expect(one.length).toBeGreaterThan(0); expect(two.length).toBeGreaterThan(0);
      expect(two.every((p) => p.meta.penId === 'p2')).toBe(true);
      expect(one.every((p) => !p.meta.penId)).toBe(true);
      expect(inkIn(two, 10 + (2 * W) / 3, 100)).toBeGreaterThan(inkIn(two, 10, 10 + W / 3) * 2);
    });
    test('imageMix lets the picture lighten the ramp', () => {
      const pure = ht(grad(), { family, spacingMm: 3 }); const mixed = ht(grad(), { family, spacingMm: 3, imageMix: 1 });
      expect(inkIn(pure, -1e9, 1e9)).toBeGreaterThan(inkIn(mixed, -1e9, 1e9));
    });
  });

  test('halftone: dot radius follows density and neighbouring dots keep the pen gap', () => {
    const all = ht(grad(), { family: 'dots', spacingMm: 3 }).filter((p) => p.meta.kind === 'circle');
    const byCentre = new Map();
    all.forEach((p) => { const k = `${p.meta.cx.toFixed(3)},${p.meta.cy.toFixed(3)}`; const o = byCentre.get(k); if (!o || p.meta.r > o.meta.r) byCentre.set(k, p); });
    const dots = Array.from(byCentre.values()).filter((p) => p.meta.r > 0.3);
    const left = dots.filter((p) => p.meta.cx < 30); const right = dots.filter((p) => p.meta.cx > 60);
    const avg = (a) => a.reduce((s, p) => s + p.meta.r, 0) / (a.length || 1);
    expect(avg(left)).toBeGreaterThan(avg(right));
    let min = Infinity;
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < Math.min(dots.length, i + 120); j++) {
      const a = dots[i].meta; const b = dots[j].meta;
      min = Math.min(min, Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - b.r);
    }
    expect(min).toBeGreaterThanOrEqual(GAP * 1.35);
  });

  test('halftone: lines strands keep the pen gap between neighbours', () => {
    const a = ht(grad(), { family: 'lines', spacingMm: 3, screenAngleDeg: 0 });
    const ys = new Set(); a.forEach((p) => ys.add(Math.round(p[0].y * 1000)));
    const sorted = Array.from(ys).sort((m, n) => m - n).map((v) => v / 1000);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(GAP * 0.99 - 1e-6);
  });

  test('halftone: path budget raises the spacing and names Screen Spacing', () => {
    const a = ht(grad(), { family: 'dots', spacingMm: 0.5, maxPaths: 400 });
    expect(a.length).toBeLessThanOrEqual(400);
    expect(a.notes && a.notes.some((n) => n.control === 'Screen Spacing')).toBe(true);
  });
});
