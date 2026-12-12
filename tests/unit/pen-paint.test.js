const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FILES = [
  'src/vendor/polygon-clipping.umd.js',
  'src/core/geometry-utils.js',
  'src/core/path-draw.js',
  'src/core/path-boolean.js',
  'src/core/fill-boolean.js',
  'src/core/pen-paint.js',
];

const P = (pts, meta) => { const a = pts.map(([x, y]) => ({ x, y })); if (meta) a.meta = meta; return a; };
const len = (path) => { let s = 0; for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y); return s; };

describe('PenPaint core', () => {
  let runtime; let PP;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ profile: 'feature', files: FILES });
    PP = runtime.window.Vectura.PenPaint;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const box = (x0, y0, x1, y1) => PP.makeRegion([[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }]]);

  test('single sample builds a disc', () => {
    const r = PP.buildBrushRegion([{ x: 10, y: 10 }], 5);
    expect(PP.pointInRegion(r, 10, 10)).toBe(true);
    expect(PP.pointInRegion(r, 14, 10)).toBe(true);
    expect(PP.pointInRegion(r, 16, 10)).toBe(false);
    expect(r.bbox.minX).toBeCloseTo(5, 5);
    expect(r.bbox.maxX).toBeCloseTo(15, 5);
    expect(r.index).toBeTruthy();
  });

  test('looping stroke encloses a hole (even-odd)', () => {
    const c = { x: 50, y: 50 }; const samples = [];
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; samples.push({ x: c.x + 30 * Math.cos(a), y: c.y + 30 * Math.sin(a) }); }
    const r = PP.buildBrushRegion(samples, 4);
    expect(PP.pointInRegion(r, 80, 50)).toBe(true);
    expect(PP.pointInRegion(r, 50, 50)).toBe(false);
    expect(r.rings.length).toBeGreaterThanOrEqual(2);
  });

  test('open line crossing the region twice gives 3 pieces with right pens', () => {
    const line = P([[0, 5], [30, 5]], { penId: 'red' });
    const res = PP.paintPaths([line], box(10, 0, 20, 10), 'blue');
    expect(res.changed).toBe(true);
    expect(res.paths).toHaveLength(3);
    expect(res.paths.map((p) => p.meta.penId)).toEqual(['red', 'blue', 'red']);
    expect(res.paths[1][0].x).toBeCloseTo(10); expect(res.paths[1][1].x).toBeCloseTo(20);
    expect(res.stats).toMatchObject({ split: 1, pieces: 3 });
    const o = res.paths[0].meta.paintOrigin;
    expect(o).toBeTruthy();
    res.paths.forEach((p) => expect(p.meta.paintOrigin).toBe(o));
  });

  test('closed square half painted gives 2 pieces (wrap merged)', () => {
    const sq = P([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], { penId: 'red', kind: 'polygon', closed: true, straight: true });
    const res = PP.paintPaths([sq], box(-5, -5, 5, 15), 'blue');
    expect(res.paths).toHaveLength(2);
    expect(res.paths.map((p) => p.meta.penId).sort()).toEqual(['blue', 'red']);
    expect(res.paths.reduce((s, p) => s + len(p), 0)).toBeCloseTo(40, 5);
  });

  test('fully inside retags without flattening, keeps points and curve meta', () => {
    const anchors = [{ x: 1, y: 1 }];
    const path = P([[1, 1], [2, 2], [3, 1]], { anchors, kind: 'shape', penId: 'red' });
    const res = PP.paintPaths([path], box(0, 0, 10, 10), 'blue');
    expect(res.changed).toBe(true);
    const out = res.paths[0];
    expect(out).not.toBe(path);
    expect(out[0]).toBe(path[0]);
    expect(out.meta.anchors).toBe(anchors);
    expect(out.meta.penId).toBe('blue');
    expect(path.meta.penId).toBe('red');
    expect(res.stats.retagged).toBe(1);
  });

  test('fully outside keeps identity and returns the same array', () => {
    const paths = [P([[100, 100], [110, 110]]), P([[200, 0], [210, 0]])];
    const res = PP.paintPaths(paths, box(0, 0, 10, 10), 'blue');
    expect(res.changed).toBe(false);
    expect(res.paths).toBe(paths);
    expect(res.stats.skipped).toBe(2);
  });

  test('bbox overlap without crossing keeps identity', () => {
    const near = P([[-5, -5], [-5, 20], [20, 20]]);
    const res = PP.paintPaths([near], box(2, 2, 8, 8), 'blue');
    expect(res.paths[0]).toBe(near);
    expect(res.changed).toBe(false);
  });

  test('already same pen is untouched, also via resolvePen', () => {
    const a = P([[0, 5], [30, 5]], { penId: 'blue' });
    const b = P([[0, 6], [30, 6]]);
    const res = PP.paintPaths([a, b], box(10, 0, 20, 10), 'blue', { resolvePen: (p) => (p.meta && p.meta.penId) || 'blue' });
    expect(res.changed).toBe(false);
    expect(res.paths[0]).toBe(a);
  });

  test('painting back with the original pen then coalesce rejoins to one path', () => {
    const resolvePen = (p) => (p.meta && p.meta.penId) || 'red';
    const line = P([[0, 5], [30, 5]]);
    const r1 = PP.paintPaths([line], box(10, 0, 20, 10), 'blue', { resolvePen });
    expect(r1.paths).toHaveLength(3);
    const r2 = PP.paintPaths(r1.paths, box(8, 0, 22, 10), 'red', { resolvePen });
    const joined = PP.coalesce(r2.paths, { resolvePen });
    expect(joined).toHaveLength(1);
    expect(len(joined[0])).toBeCloseTo(30, 5);
    expect(joined[0][0].x).toBeCloseTo(0);
    expect(joined[0][joined[0].length - 1].x).toBeCloseTo(30);
  });

  test('coalesce re-closes a full loop and leaves paths without origin untouched', () => {
    const sq = P([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], { penId: 'red', kind: 'polygon', closed: true, straight: true });
    const plain = P([[50, 50], [60, 60]]);
    const r1 = PP.paintPaths([sq, plain], box(-5, -5, 5, 15), 'blue');
    const r2 = PP.paintPaths(r1.paths, box(-50, -50, 40, 50), 'red');
    const joined = PP.coalesce(r2.paths);
    const loops = joined.filter((p) => p.meta && p.meta.paintOrigin);
    expect(loops).toHaveLength(1);
    expect(loops[0][0].x).toBeCloseTo(loops[0][loops[0].length - 1].x);
    expect(loops[0].meta.closed).toBe(true);
    expect(joined.some((p) => p === plain)).toBe(true);
  });

  test('coalesce leaves paths without paintOrigin identical', () => {
    const a = P([[0, 0], [1, 1]]); const b = P([[1, 1], [2, 2]]);
    const arr = [a, b];
    expect(PP.coalesce(arr)).toBe(arr);
  });

  test('empty-point circle meta expands to polygon pieces', () => {
    const circle = []; circle.meta = { kind: 'circle', cx: 0, cy: 0, r: 10, penId: 'red' };
    const res = PP.paintPaths([circle], box(0, -20, 20, 20), 'blue');
    expect(res.paths.length).toBe(2);
    res.paths.forEach((p) => { expect(p.length).toBeGreaterThan(5); expect(p.meta.kind).toBeUndefined(); });
    expect(res.paths.map((p) => p.meta.penId).sort()).toEqual(['blue', 'red']);
    const whole = PP.paintPaths([circle], box(-20, -20, 20, 20), 'blue');
    expect(whole.paths[0].meta.kind).toBe('circle');
    expect(whole.paths[0].meta.penId).toBe('blue');
  });

  test('transformRegion applies rotation and scale', () => {
    const r = box(0, 0, 10, 2);
    const t = PP.transformRegion(r, (p) => ({ x: -p.y * 2, y: p.x * 2 }));
    expect(t.bbox.minX).toBeCloseTo(-4); expect(t.bbox.maxX).toBeCloseTo(0);
    expect(t.bbox.minY).toBeCloseTo(0); expect(t.bbox.maxY).toBeCloseTo(20);
    expect(PP.pointInRegion(t, -2, 10)).toBe(true);
    expect(PP.pointInRegion(t, 5, 10)).toBe(false);
  });

  test('boundary touch makes no zero-length pieces', () => {
    const line = P([[0, 0], [10, 0], [10, 10]], { penId: 'red' });
    const res = PP.paintPaths([line], box(10, 0, 20, 10), 'blue');
    res.paths.forEach((p) => expect(len(p)).toBeGreaterThan(1e-6));
  });

  test('pathBBox is cached per array', () => {
    const p = P([[1, 2], [5, 9]]);
    expect(PP.pathBBox(p)).toBe(PP.pathBBox(p));
    expect(PP.pathBBox(p)).toEqual({ minX: 1, minY: 2, maxX: 5, maxY: 9 });
  });

  describe('review fix-ups', () => {
    const poly = () => P([[0, 0], [10, 0], [10, 10], [20, 10]], { penId: 'red' });

    test('straight polylines are not smoothed when useCurves is off (default)', () => {
      const res = PP.paintPaths([poly()], box(4, -1, 6, 1), 'blue');
      expect(res.changed).toBe(true);
      const total = res.paths.reduce((n, p) => n + p.length, 0);
      expect(total).toBeLessThan(10); // 22 smoothed points before the fix
      const tail = res.paths[res.paths.length - 1];
      expect(tail.some((p) => p.x === 10 && p.y === 0)).toBe(true); // corner kept
    });

    test('a brush over the corner of a straight polyline paints it', () => {
      const res = PP.paintPaths([poly()], box(9, -1, 11, 1), 'blue');
      expect(res.changed).toBe(true);
      expect(res.paths.some((p) => p.meta.penId === 'blue')).toBe(true);
    });

    test('coalesce rejoins a path that revisits a vertex (A,B,C,B,D)', () => {
      const path = P([[0, 0], [10, 0], [10, 10], [10, 0], [30, 0]], { penId: 'red' });
      let found = 0;
      for (const b of [[5, -1, 7, 1], [10.5, -1, 11.5, 1], [9, 4, 11, 6], [20, -1, 22, 1]]) {
        const r1 = PP.paintPaths([path], box(...b), 'blue');
        const r2 = PP.paintPaths(r1.paths, box(-5, -5, 40, 15), 'red');
        const joined = PP.coalesce(r2.paths);
        expect(joined).toHaveLength(1);
        expect(joined[0][0]).toMatchObject({ x: 0, y: 0 });
        expect(joined[0][joined[0].length - 1]).toMatchObject({ x: 30, y: 0 });
        expect(len(joined[0])).toBeCloseTo(50, 5);
        found++;
      }
      expect(found).toBe(4);
    });

    test('coalesce does not join same-pen pieces separated by a different-pen piece at a shared vertex', () => {
      const path = P([[0, 0], [10, 0], [10, 10], [10, 0], [30, 0]], { penId: 'red' });
      const r1 = PP.paintPaths([path], box(9, 4, 11, 6), 'blue');
      const joined = PP.coalesce(r1.paths);
      const reds = joined.filter((p) => p.meta.penId !== 'blue');
      expect(reds.length).toBe(3);
      expect(reds.some((p) => p.some((q) => q.x === 0) && p.some((q) => q.x === 30))).toBe(false);
    });

    test('paint origins do not collide across module reloads', () => {
      const mk = () => {
        const code = require('fs').readFileSync(require('path').join(__dirname, '../../src/core/pen-paint.js'), 'utf8');
        const g = { Vectura: { FillBoolean: runtime.window.Vectura.FillBoolean, GeometryUtils: runtime.window.Vectura.GeometryUtils, PathDraw: runtime.window.Vectura.PathDraw } };
        // eslint-disable-next-line no-new-func
        new Function('window', 'globalThis', 'module', code)(g, g, undefined);
        return g.Vectura.PenPaint;
      };
      const a = mk(); const b = mk();
      const run = (api) => api.paintPaths([P([[0, 0], [30, 0]])], box(10, -1, 20, 1), 'blue').paths[0].meta.paintOrigin;
      expect(run(a)).not.toBe(run(b));
    });

    test('wouldPaint agrees with paintPaths.changed and allocates no pieces', () => {
      const region = box(10, 0, 20, 10);
      const hit = [P([[0, 5], [30, 5]])];
      const miss = [P([[0, 50], [30, 50]])];
      const same = [P([[0, 5], [30, 5]], { penId: 'blue' })];
      expect(PP.wouldPaint(hit, region, 'blue')).toBe(true);
      expect(PP.wouldPaint(miss, region, 'blue')).toBe(false);
      expect(PP.wouldPaint(same, region, 'blue')).toBe(false);
      // fully inside the brush: retag counts as a paint
      expect(PP.wouldPaint([P([[12, 5], [18, 5]])], region, 'blue')).toBe(true);
    });
  });
});
