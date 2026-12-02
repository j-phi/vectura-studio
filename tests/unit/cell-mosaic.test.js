/*
 * Cellular Mosaic (cellMosaic) - graded Voronoi cells, nested contours, gap, fillet, clipping.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Cellular Mosaic', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const algo = () => V.AlgorithmRegistry.cellMosaic;
  const params = (extra) => ({ ...V.ALGO_DEFAULTS.cellMosaic, cells: 80, relax: 3, ...extra });
  const gen = (extra, b = bounds) => algo().generate(params(extra), new V.SeededRNG(1), new V.SimpleNoise(1), b);

  const area = (poly) => Math.abs(algo().polyArea(poly));
  // Sutherland-Hodgman clip of convex a by convex b; returns intersection area.
  const overlap = (a, b) => {
    const sgn = algo().polyArea(b) >= 0 ? 1 : -1;
    let out = a;
    for (let i = 0; i < b.length && out.length; i++) {
      const p = b[i]; const q = b[(i + 1) % b.length];
      const ex = q.x - p.x; const ey = q.y - p.y;
      const inside = (pt) => sgn * (ex * (pt.y - p.y) - ey * (pt.x - p.x)) >= 0;
      const next = [];
      for (let k = 0; k < out.length; k++) {
        const s = out[k]; const e = out[(k + 1) % out.length];
        const si = inside(s); const ei = inside(e);
        if (si) next.push(s);
        if (si !== ei) {
          const ds = sgn * (ex * (s.y - p.y) - ey * (s.x - p.x));
          const de = sgn * (ex * (e.y - p.y) - ey * (e.x - p.x));
          const t = ds / (ds - de);
          next.push({ x: s.x + (e.x - s.x) * t, y: s.y + (e.y - s.y) * t });
        }
      }
      out = next;
    }
    return out.length >= 3 ? area(out) : 0;
  };

  test('cells tile the margin window without overlapping', () => {
    const { cells } = algo().buildCells(params({ cells: 120 }), bounds, new V.SimpleNoise(1));
    expect(cells.length).toBe(120);
    const total = cells.reduce((s, c) => s + area(c), 0);
    expect(total).toBeCloseTo(170 * 257, 0);
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        expect(overlap(cells[i], cells[j])).toBeLessThan(1e-6);
      }
    }
  });

  test('drawn outer contours of different cells do not overlap and stay in the margin', () => {
    const paths = gen({ contours: 1 });
    expect(paths.length).toBeGreaterThan(40);
    for (let i = 0; i < paths.length; i += 3) {
      for (let j = i + 1; j < paths.length; j += 5) {
        expect(overlap(paths[i].slice(0, -1), paths[j].slice(0, -1))).toBeLessThan(1e-6);
      }
    }
    paths.forEach((path) => path.forEach((pt) => {
      expect(pt.x).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.x).toBeLessThanOrEqual(190 + 1e-6);
      expect(pt.y).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.y).toBeLessThanOrEqual(277 + 1e-6);
    }));
  });

  test('is deterministic for a seed and changes with it', () => {
    expect(pathSignature(gen({ seed: 5 }))).toBe(pathSignature(gen({ seed: 5 })));
    expect(pathSignature(gen({ seed: 5 }))).not.toBe(pathSignature(gen({ seed: 6 })));
  });

  test('radial size field makes cells larger away from the center', () => {
    const { cells } = algo().buildCells(params({ cells: 300, relax: 6, sizeRatio: 5 }), bounds, new V.SimpleNoise(1));
    const cx = 105; const cy = 148.5;
    const centroid = (c) => ({ x: c.reduce((s, p) => s + p.x, 0) / c.length, y: c.reduce((s, p) => s + p.y, 0) / c.length });
    const near = []; const far = [];
    cells.forEach((c) => {
      const m = centroid(c);
      const d = Math.hypot(m.x - cx, m.y - cy);
      if (d < 35) near.push(area(c)); else if (d > 95) far.push(area(c));
    });
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(far)).toBeGreaterThan(mean(near) * 2);
  });

  test('uniform field gives similar areas; invert flips the gradient', () => {
    const a = algo().buildCells(params({ sizeField: 'linear', sizeRatio: 5, cells: 200, relax: 6 }), bounds, new V.SimpleNoise(1));
    const b = algo().buildCells(params({ sizeField: 'linear', sizeRatio: 5, cells: 200, relax: 6, invertField: true }), bounds, new V.SimpleNoise(1));
    const left = (res) => {
      const l = []; const r = [];
      res.cells.forEach((c) => { const mx = c.reduce((s, p) => s + p.x, 0) / c.length; (mx < 60 ? l : mx > 150 ? r : []).push(area(c)); });
      const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
      return mean(l) / mean(r);
    };
    expect(left(a)).toBeLessThan(0.7);
    expect(left(b)).toBeGreaterThan(1.4);
  });

  test('contours per cell are nested, and gap leaves a space between cells', () => {
    const paths = gen({ contours: 3, gap: 2, contourSpacing: 1, fillet: 0 });
    const byCell = new Map();
    paths.forEach((p) => { const k = p.meta.cell; byCell.set(k, [...(byCell.get(k) || []), p]); });
    let nested = 0;
    byCell.forEach((list) => {
      for (let k = 1; k < list.length; k++) {
        expect(area(list[k])).toBeLessThan(area(list[k - 1]));
        nested++;
      }
    });
    expect(nested).toBeGreaterThan(20);
    const { cells } = algo().buildCells(params(), bounds, new V.SimpleNoise(1));
    const first = paths.find((p) => p.meta.contour === 0);
    expect(area(first)).toBeLessThan(area(cells[first.meta.cell]));
  });

  test('fillet rounds corners with arcs: more points, no area gain', () => {
    const sharp = gen({ contours: 1, fillet: 0, gap: 1 });
    const round = gen({ contours: 1, fillet: 3, gap: 1 });
    const pts = (ps) => ps.reduce((s, p) => s + p.length, 0);
    expect(pts(round)).toBeGreaterThan(pts(sharp) * 1.5);
    const areaOf = (ps) => ps.reduce((s, p) => s + area(p.slice(0, -1)), 0);
    expect(areaOf(round)).toBeLessThan(areaOf(sharp));
  });

  test('clip to page extends beyond the margin', () => {
    const paths = gen({ clip: 'page', contours: 1 });
    const minX = Math.min(...paths.map((p) => Math.min(...p.map((pt) => pt.x))));
    expect(minX).toBeLessThan(10);
  });

  test('path budget thins contours and the notice names Contours Per Cell', () => {
    const p = params({ cells: 2500, contours: 12, relax: 0 });
    const paths = algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(paths.length).toBeLessThanOrEqual(algo().MAX_PATHS);
    const notice = algo().noticeForParams(p);
    expect(notice.message).toMatch(/Contours Per Cell/);
    expect(notice.controls).toContain('contours');
  });

  test('no notice within budget; an oversized gap yields a notice rather than silence', () => {
    const ok = params();
    gen({});
    expect(algo().noticeForParams(ok)).toBeNull();
    const big = params({ gap: 20, cells: 2400, relax: 0 });
    const paths = algo().generate(big, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(paths.length).toBe(0);
    expect(algo().noticeForParams(big).message).toMatch(/Gap/);
  });

  test('noise size field responds to a Noise Rack stack', () => {
    const base = V.NoiseRack.defaultConfigFor('cellMosaic', {}).layer;
    const noises = [{ ...base, id: 'n1', enabled: true, amplitude: 1, zoom: 0.02 }];
    const a = pathSignature(gen({ sizeField: 'noise', noises }));
    const b = pathSignature(gen({ sizeField: 'noise', noises: [{ ...noises[0], zoom: 0.05 }] }));
    expect(a).not.toBe(b);
  });
});
