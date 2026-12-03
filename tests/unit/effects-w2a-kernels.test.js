const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Wave 2 effects-a: Shatter, Split (cell cutting), Warp, Lens.
const bboxCtx = (paths, extra = {}) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  const w = maxX - minX; const h = maxY - minY;
  return {
    space: 'local', anchor: { x: minX + w / 2, y: minY + h / 2 },
    bbox: { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h },
    R: Math.hypot(w, h) / 2, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5, seed: 7, ...extra,
  };
};
const mk = (E, type, params) => ({ ...E.create(type), params: { ...E.create(type).params, ...params } });
const line = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y1 }];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const plen = (p) => p.reduce((s, pt, i) => (i ? s + dist(p[i - 1], pt) : 0), 0);
const total = (paths) => paths.reduce((s, p) => s + plen(p), 0);

describe('wave 2 effects-a kernels', () => {
  let runtime; let E; let CC;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); E = runtime.window.Vectura.Effects; CC = E.CellCut; });
  afterAll(() => runtime.cleanup());

  const frame = () => [line(0, 0, 100, 0), line(0, 50, 100, 50), line(0, 100, 100, 100), line(50, 0, 50, 100)];
  const box = { minX: 0, minY: 0, w: 100, h: 100, maxX: 100, maxY: 100 };

  test('all four are registered with the right categories', () => {
    expect(E.get('shatter').category).toBe('shape');
    expect(E.get('split').category).toBe('shape');
    expect(E.get('warp').category).toBe('distort');
    expect(E.get('lens').category).toBe('distort');
  });

  describe('cell cutting', () => {
    test('grid cut lands exactly on the cell boundary and preserves total length with no transform', () => {
      const model = CC.gridModel(box, 4, 1);
      const ident = () => ({ cx: 0, cy: 0, cos: 1, sin: 0, s: 1, dx: 0, dy: 0 });
      const res = CC.cut([line(10, 20, 90, 20)], model, ident, { minPieceMm: 0 });
      expect(res.paths).toHaveLength(4);
      expect(res.paths[0][1].x).toBeCloseTo(25, 6);
      expect(res.paths[1][0].x).toBeCloseTo(25, 6);
      expect(total(res.paths)).toBeCloseTo(80, 6);
    });

    test('voronoi cut pieces each lie in one cell (nearest site at the midpoint and quarter points) and reassemble to full length', () => {
      const model = CC.voronoiModel(box, 12, 3);
      const ident = () => ({ cx: 0, cy: 0, cos: 1, sin: 0, s: 1, dx: 0, dy: 0 });
      const src = [line(0, 10, 100, 90)];
      const res = CC.cut(src, model, ident, { minPieceMm: 0 });
      expect(res.paths.length).toBeGreaterThan(1);
      expect(total(res.paths)).toBeCloseTo(total(src), 5);
      const at = (path, f) => {
        const L = plen(path); let want = L * f;
        for (let i = 1; i < path.length; i += 1) {
          const seg = dist(path[i - 1], path[i]);
          if (want <= seg) { const t = seg ? want / seg : 0; return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t }; }
          want -= seg;
        }
        return path[path.length - 1];
      };
      const ids = res.paths.map((piece) => {
        const mid = model.locate(at(piece, 0.5).x, at(piece, 0.5).y);
        [0.25, 0.75].forEach((f) => { const q = at(piece, f); expect(model.locate(q.x, q.y)).toBe(mid); });
        return mid;
      });
      // neighbouring pieces belong to different cells
      for (let i = 1; i < ids.length; i += 1) expect(ids[i]).not.toBe(ids[i - 1]);
    });

    test('glass cut splits a line through the impact into rays and rings and keeps its length', () => {
      const model = CC.glassModel(box, { x: 50, y: 50 }, 24, 1);
      const ident = () => ({ cx: 0, cy: 0, cos: 1, sin: 0, s: 1, dx: 0, dy: 0 });
      const src = [line(0, 50, 100, 50)];
      const res = CC.cut(src, model, ident, { minPieceMm: 0 });
      expect(res.paths.length).toBeGreaterThan(2);
      expect(total(res.paths)).toBeCloseTo(100, 4);
    });

    test('budget trips: remaining paths are left whole and a notice is recorded by the effect', () => {
      const model = CC.gridModel(box, 10, 1);
      const ident = () => ({ cx: 0, cy: 0, cos: 1, sin: 0, s: 1, dx: 0, dy: 0 });
      const res = CC.cut([line(1, 5, 99, 5), line(1, 9, 99, 9)], model, ident, { maxPieces: 12 });
      expect(res.tripped).toBe(true);
      expect(res.paths[1]).toHaveLength(2);
    });
  });

  describe('Shatter', () => {
    test('is deterministic per seed, differs between seeds, and moves pieces away from the impact', () => {
      const art = frame();
      const ctx = bboxCtx(art);
      const eff = mk(E, 'shatter', { pieces: 30, spread: 8, rotation: 0, scaleVar: 0, falloff: 0 });
      const a = E.get('shatter').apply(art, eff.params, ctx);
      const b = E.get('shatter').apply(art, eff.params, ctx);
      const c = E.get('shatter').apply(art, eff.params, { ...ctx, seed: 99 });
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
      expect(a.length).toBeGreaterThan(art.length);
      // Pure translation: cutting never changes length.
      expect(total(a)).toBeCloseTo(total(art), 3);
    });

    test('spread 0 with no rotation or scale leaves the geometry in place', () => {
      const art = frame();
      const eff = mk(E, 'shatter', { spread: 0, rotation: 0, scaleVar: 0 });
      const out = E.get('shatter').apply(art, eff.params, bboxCtx(art));
      const xs = out.flat().map((p) => p.x);
      expect(Math.min(...xs)).toBeCloseTo(0, 6);
      expect(Math.max(...xs)).toBeCloseTo(100, 6);
    });

    test('voronoi mode and the impact point both change the result', () => {
      const art = frame();
      const ctx = bboxCtx(art);
      const g = E.get('shatter').apply(art, mk(E, 'shatter', { mode: 'glass' }).params, ctx);
      const v = E.get('shatter').apply(art, mk(E, 'shatter', { mode: 'voronoi' }).params, ctx);
      const g2 = E.get('shatter').apply(art, mk(E, 'shatter', { mode: 'glass', cx: 30, cy: -20 }).params, ctx);
      expect(JSON.stringify(g)).not.toBe(JSON.stringify(v));
      expect(JSON.stringify(g)).not.toBe(JSON.stringify(g2));
    });

    test('exposes a draggable impact guide that writes cx / cy relative to the anchor', () => {
      const art = frame();
      const ctx = bboxCtx(art);
      const gs = E.get('shatter').guides(mk(E, 'shatter', {}).params, ctx);
      const h = gs[0].handles[0];
      expect(h.apply({ x: ctx.anchor.x + 12, y: ctx.anchor.y - 5 }).params).toEqual({ cx: 12, cy: -5 });
    });
  });

  describe('Split', () => {
    const params = (o) => mk(E, 'split', { offset: 6, gap: 0, rotation: 0, scatter: 0, angle: 0, ...o }).params;

    test('columns slide alternate strips in opposite directions', () => {
      const art = [line(10, 50, 90, 50)];
      const out = E.get('split').apply(art, params({ mode: 'columns', cols: 4 }), bboxCtx([line(0, 0, 100, 100)]));
      expect(out).toHaveLength(4);
      // Direction 0 = up (negative y); even strips up, odd strips down.
      expect(out[0][0].y).toBeCloseTo(44, 6);
      expect(out[1][0].y).toBeCloseTo(56, 6);
      expect(out[2][0].y).toBeCloseTo(44, 6);
    });

    test('alternate off moves every tile the same way', () => {
      const art = [line(10, 50, 90, 50)];
      const out = E.get('split').apply(art, params({ mode: 'columns', cols: 4, alternate: false }), bboxCtx([line(0, 0, 100, 100)]));
      out.forEach((p) => expect(p[0].y).toBeCloseTo(44, 6));
    });

    test('rows mode slides sideways; gap opens space between rows', () => {
      const art = [line(50, 10, 50, 90)];
      const out = E.get('split').apply(art, params({ mode: 'rows', rows: 2, offset: 0, gap: 4 }), bboxCtx([line(0, 0, 100, 100)]));
      expect(out).toHaveLength(2);
      expect(out[1][0].y - out[0][1].y).toBeCloseTo(4, 6);
    });

    test('checkerboard of 2x2 cuts a cross-shaped line into four pieces', () => {
      const art = [line(10, 25, 90, 25), line(10, 75, 90, 75)];
      const out = E.get('split').apply(art, params({ mode: 'checker', cols: 2, rows: 2 }), bboxCtx([line(0, 0, 100, 100)]));
      expect(out).toHaveLength(4);
    });

    test('rotation turns a piece about its tile center and keeps its length', () => {
      const art = [line(10, 25, 40, 25)];
      const out = E.get('split').apply(art, params({ mode: 'columns', cols: 1, rotation: 30, offset: 0 }), bboxCtx([line(0, 0, 100, 100)]));
      expect(plen(out[0])).toBeCloseTo(30, 6);
      expect(out[0][1].y).not.toBeCloseTo(out[0][0].y, 3);
    });

    test('scatter is seeded', () => {
      const art = [line(10, 50, 90, 50)];
      const ctx = bboxCtx([line(0, 0, 100, 100)]);
      const a = E.get('split').apply(art, params({ mode: 'columns', cols: 4, scatter: 80 }), ctx);
      const b = E.get('split').apply(art, params({ mode: 'columns', cols: 4, scatter: 80 }), { ...ctx, seed: 5 });
      expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    });
  });

  describe('Warp', () => {
    const W = () => E.kernels.warp;
    const ctx = bboxCtx([line(0, 0, 100, 100)]);
    const pt = (style, bend, x, y, extra = {}) => W().warpPoint({ style, bend, hDistort: 0, vDistort: 0, ...extra }, W().boxOf(ctx), x, y);

    test('bend 0 is the identity for every style', () => {
      ['arc', 'bulge', 'flag', 'wave'].forEach((s) => {
        const q = pt(s, 0, 37, 61);
        expect(q.x).toBeCloseTo(37, 9);
        expect(q.y).toBeCloseTo(61, 9);
      });
    });

    test('arc lifts the middle of the top edge and pins the corners; negative bend reverses', () => {
      expect(pt('arc', 100, 50, 0).y).toBeCloseTo(-50, 6);
      expect(pt('arc', 100, 0, 0).y).toBeCloseTo(0, 6);
      expect(pt('arc', -100, 50, 0).y).toBeCloseTo(50, 6);
    });

    test('flag pins the left edge', () => {
      expect(pt('flag', 80, 0, 40).y).toBeCloseTo(40, 9);
      expect(Math.abs(pt('flag', 80, 25, 40).y - 40)).toBeGreaterThan(5);
    });

    test('bulge pushes the right-middle outward', () => {
      expect(pt('bulge', 100, 100, 50).x).toBeGreaterThan(100);
    });

    test('horizontal distortion squeezes one edge and stretches the other', () => {
      const top = pt('arc', 0, 0, 0, { hDistort: 100 });
      const bottom = pt('arc', 0, 0, 100, { hDistort: 100 });
      expect(Math.abs(top.x - 50)).toBeLessThan(50);
      expect(Math.abs(bottom.x - 50)).toBeGreaterThan(50);
    });

    test('stepHint follows the axis that bends: a wide, short box with Wave still gets fine vertical steps', () => {
      // 200 x 10 mm art, Wave at Bend 100: a vertical line swings +-20 mm sideways over one 10 mm period
      const art = [line(0, 0, 200, 0), line(0, 0, 0, 10), line(200, 10, 200, 0), line(0, 10, 200, 10)];
      const eff = mk(E, 'warp', { style: 'wave', bend: 100, hDistort: 0, vDistort: 0 });
      expect(E.get('warp').stepHint(eff.params, bboxCtx(art))).toBeLessThan(0.5);
      // same for Bulge
      expect(E.get('warp').stepHint({ ...eff.params, style: 'bulge' }, bboxCtx(art))).toBeLessThan(1);
    });

    test('art outside the box bends smoothly across the box edge (no kink where the clamp used to start)', () => {
      const slope = (x0, x1) => (pt('arc', 100, x1, 0).y - pt('arc', 100, x0, 0).y) / (x1 - x0);
      const inside = slope(98, 99.9);
      const outside = slope(100.1, 102);
      expect(Math.abs(inside)).toBeGreaterThan(1);
      expect(Math.abs(outside - inside) / Math.abs(inside)).toBeLessThan(0.15);
      // bounded far away (no runaway), and inside the box nothing changed
      expect(Math.abs(pt('arc', 100, 5000, 0).y)).toBeLessThan(200);
      expect(pt('arc', 100, 50, 0).y).toBeCloseTo(-50, 6);
    });

    test('stepHint asks the registry to split long segments finely enough for a smooth bend', () => {
      const art = [line(0, 0, 100, 0)];
      const eff = mk(E, 'warp', { style: 'arc', bend: 60 });
      expect(E.get('warp').stepHint(eff.params, bboxCtx(art))).toBeLessThan(50);
      expect(E.get('warp').stepHint({ ...eff.params, bend: 0 }, bboxCtx(art))).toBe(Infinity);
    });
  });

  describe('Lens', () => {
    const lensAt = (p, r) => E.kernels.lens.lensAt({ mode: 'expand', amount: 60, twist: 0, radius: 50, ...p }, r);

    test('the center and the rim stay put; nothing outside the radius moves', () => {
      expect(lensAt({}, 0).r).toBe(0);
      expect(lensAt({}, 50).r).toBeCloseTo(50, 9);
      expect(lensAt({}, 80).r).toBe(80);
    });

    test('expand pushes points outward, contract pulls them in, and neither folds back (monotonic)', () => {
      expect(lensAt({}, 10).r).toBeGreaterThan(10);
      expect(lensAt({ mode: 'contract' }, 10).r).toBeLessThan(10);
      [['expand', 100], ['contract', 100]].forEach(([mode, amount]) => {
        let last = -1;
        for (let r = 0; r <= 50; r += 0.5) {
          const v = lensAt({ mode, amount }, r).r;
          expect(v).toBeGreaterThan(last - 1e-9);
          last = v;
        }
      });
    });

    test('twist is full at the center and zero at the rim', () => {
      expect(lensAt({ twist: 90 }, 0).turn).toBeCloseTo(Math.PI / 2, 9);
      expect(lensAt({ twist: 90 }, 50).turn).toBe(0);
    });

    test('apply moves a point inside the lens and leaves one outside; handles write radius and center', () => {
      const art = [line(40, 50, 60, 50), line(200, 50, 210, 50)];
      const ctx = bboxCtx([line(0, 0, 100, 100)]);
      const p = mk(E, 'lens', { radius: 30, amount: 100, cx: 0, cy: 0 }).params;
      const out = E.get('lens').apply(art, p, ctx);
      expect(out[0][0].x).toBeLessThan(40);
      expect(out[1][0].x).toBe(200);
      const gs = E.get('lens').guides(p, ctx);
      const ring = gs.find((g) => g.kind === 'ring');
      expect(ring.handles[0].apply({ x: ctx.anchor.x + 20, y: ctx.anchor.y }).params.radius).toBeCloseTo(20, 9);
      const pointGuide = gs.find((g) => g.kind === 'point');
      expect(pointGuide.handles[0].apply({ x: ctx.anchor.x + 3, y: ctx.anchor.y + 4 }).params).toEqual({ cx: 3, cy: 4 });
    });
  });
});
