/**
 * w4-creative batch c: creative-depth params for cellMosaic, diffGrowth, lsystem, reactionDiffusion.
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- cellMosaic ----
{
  /*
   * w4-creative: Cellular Mosaic creative-depth params (cell style, hatch, size-scaled contours,
   * dropout, clip shape, stretch).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };

  describe('w4-creative: cellMosaic', () => {
    let rt;
    let V;
    beforeAll(async () => { rt = await loadVecturaRuntime(); V = rt.window.Vectura; });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.cellMosaic)), cells: 90, relax: 3, ...ov };
      return V.AlgorithmRegistry.cellMosaic.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const angleOf = (s) => {
      let a = Math.atan2(s[1].y - s[0].y, s[1].x - s[0].x) * 180 / Math.PI;
      a = ((a % 180) + 180) % 180;
      return a > 179.5 ? a - 180 : a;
    };

    test('new keys exist in ALGO_DEFAULTS with the old-behaviour values', () => {
      const d = V.ALGO_DEFAULTS.cellMosaic;
      expect(d).toMatchObject({
        cellStyle: 'contours', hatchAngle: 45, hatchJitter: 0, contourBySize: 0, dropout: 0,
        clipShape: 'rectangle', stretch: 1, stretchAngle: 0,
      });
    });

    test('Cell Style Hatch draws straight two-point strokes at Hatch Angle', () => {
      const h0 = gen({ cellStyle: 'hatch', hatchAngle: 0 });
      expect(h0.length).toBeGreaterThan(90);
      h0.forEach((s) => expect(s).toHaveLength(2));
      h0.forEach((s) => expect(Math.abs(angleOf(s))).toBeLessThan(0.01));
      const h90 = gen({ cellStyle: 'hatch', hatchAngle: 90 });
      h90.forEach((s) => expect(Math.abs(angleOf(s) - 90)).toBeLessThan(0.01));
    });

    test('Hatch Jitter turns each cell hatch to its own angle', () => {
      const plain = new Set(gen({ cellStyle: 'hatch', hatchAngle: 30 }).map((s) => Math.round(angleOf(s))));
      expect(plain.size).toBe(1);
      const jit = new Set(gen({ cellStyle: 'hatch', hatchAngle: 30, hatchJitter: 60 }).map((s) => Math.round(angleOf(s))));
      expect(jit.size).toBeGreaterThan(10);
    });

    test('Cell Style Circles draws closed rings of constant radius', () => {
      const paths = gen({ cellStyle: 'circles' });
      expect(paths.length).toBeGreaterThan(90);
      paths.forEach((path) => {
        expect(path.meta.closed).toBe(true);
        const n = path.length - 1;
        const cx = path.slice(0, n).reduce((s, q) => s + q.x, 0) / n;
        const cy = path.slice(0, n).reduce((s, q) => s + q.y, 0) / n;
        const rs = path.map((q) => Math.hypot(q.x - cx, q.y - cy));
        expect(Math.max(...rs) - Math.min(...rs)).toBeLessThan(0.05 * Math.max(...rs) + 1e-6);
      });
    });

    test('Cell Style Spokes adds centre-to-corner strokes to each outline', () => {
      const paths = gen({ cellStyle: 'spokes', contours: 1 });
      const spokes = paths.filter((p) => p.length === 2);
      const rings = paths.filter((p) => p.meta && p.meta.closed);
      expect(rings.length).toBeGreaterThan(60);
      expect(spokes.length).toBeGreaterThan(rings.length * 3);
    });

    test('Contours by Size gives big cells more contours than small ones', () => {
      const base = gen({ contours: 6, contourSpacing: 0.6, gap: 0.5, sizeRatio: 6 });
      const scaled = gen({ contours: 6, contourSpacing: 0.6, gap: 0.5, sizeRatio: 6, contourBySize: 1 });
      expect(scaled.length).toBeLessThan(base.length * 0.85);
      const per = new Map();
      scaled.forEach((p) => per.set(p.meta.cell, (per.get(p.meta.cell) || 0) + 1));
      const counts = [...per.values()];
      expect(Math.max(...counts)).toBeGreaterThanOrEqual(5);
      expect(Math.min(...counts)).toBeLessThanOrEqual(2);
    });

    test('Dropout removes about that share of cells', () => {
      const all = new Set(gen().map((p) => p.meta.cell)).size;
      const kept = new Set(gen({ dropout: 50 }).map((p) => p.meta.cell)).size;
      expect(kept).toBeGreaterThan(all * 0.3);
      expect(kept).toBeLessThan(all * 0.7);
    });

    test('Clip Shape Circle keeps every point inside the inscribed circle', () => {
      const paths = gen({ clipShape: 'circle' });
      const cx = 105; const cy = 148.5; const r = 85;
      expect(paths.length).toBeGreaterThan(30);
      paths.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - cx, q.y - cy)).toBeLessThan(r + 0.01)));
      const hex = gen({ clipShape: 'hexagon' });
      hex.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - cx, q.y - cy)).toBeLessThan(r + 0.01)));
      expect(hex).not.toEqual(paths);
    });

    test('Stretch elongates cells along Stretch Angle', () => {
      const ratio = (paths) => {
        let sum = 0; let n = 0;
        paths.filter((p) => p.meta.contour === 0).forEach((p) => {
          const xs = p.map((q) => q.x); const ys = p.map((q) => q.y);
          sum += Math.log((Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys)));
          n++;
        });
        return Math.exp(sum / n);
      };
      const base = ratio(gen({ sizeField: 'uniform' }));
      const wide = ratio(gen({ sizeField: 'uniform', stretch: 3, stretchAngle: 0 }));
      const tall = ratio(gen({ sizeField: 'uniform', stretch: 3, stretchAngle: 90 }));
      expect(base).toBeGreaterThan(0.7);
      expect(base).toBeLessThan(1.4);
      expect(wide).toBeGreaterThan(base * 1.6);
      expect(tall).toBeLessThan(base / 1.6);
    });
  });
}

// ---- diffGrowth ----
{
  /*
   * w4-creative: Differential Growth creative-depth params (start lobes, start offset, anisotropy,
   * radial growth, Brownian jitter, outline passes).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const CX = 105; const CY = 148.5;

  describe('w4-creative: diffGrowth', () => {
    let rt;
    let V;
    beforeAll(async () => { rt = await loadVecturaRuntime(); V = rt.window.Vectura; });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.diffGrowth)), iterations: 120, maxNodes: 2500, ...ov };
      return V.AlgorithmRegistry.diffGrowth.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const centroid = (path) => ({
      x: path.reduce((s, q) => s + q.x, 0) / path.length,
      y: path.reduce((s, q) => s + q.y, 0) / path.length,
    });
    const turning = (path) => {
      let sum = 0;
      for (let i = 1; i < path.length - 1; i++) {
        const a = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
        const b = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
        let d = b - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        sum += Math.abs(d);
      }
      return sum / (path.length - 2);
    };

    test('new keys exist in ALGO_DEFAULTS with the old-behaviour values', () => {
      expect(V.ALGO_DEFAULTS.diffGrowth).toMatchObject({
        startLobes: 0, startX: 50, startY: 50, anisotropy: 0, anisoAngle: 0, radialGrowth: 0, brownian: 0,
        outlineCount: 1, outlineGap: 0.8,
      });
    });

    test('Start Lobes turns the start loop into a lobed flower', () => {
      const radii = (path) => {
        const c = centroid(path);
        const rs = path.map((q) => Math.hypot(q.x - c.x, q.y - c.y));
        const mean = rs.reduce((s, r) => s + r, 0) / rs.length;
        return Math.sqrt(rs.reduce((s, r) => s + (r - mean) ** 2, 0) / rs.length) / mean;
      };
      const plain = gen({ iterations: 1, startSize: 60 })[0];
      const lobed = gen({ iterations: 1, startSize: 60, startLobes: 5 })[0];
      expect(radii(plain)).toBeLessThan(0.05);
      expect(radii(lobed)).toBeGreaterThan(0.15);
    });

    test('Start X / Start Y move the seed inside the boundary', () => {
      const c = centroid(gen({ iterations: 1, startX: 80, startY: 25 })[0]);
      expect(c.x).toBeGreaterThan(CX + 15);
      expect(c.y).toBeLessThan(CY - 15);
    });

    test('Anisotropy stretches the growth along its angle', () => {
      const aspect = (path) => {
        const xs = path.map((q) => q.x); const ys = path.map((q) => q.y);
        return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
      };
      const along = aspect(gen({ iterations: 200, anisotropy: 0.8, anisoAngle: 0 })[0]);
      const across = aspect(gen({ iterations: 200, anisotropy: 0.8, anisoAngle: 90 })[0]);
      expect(along).toBeGreaterThan(across * 1.25);
    });

    test('Radial Growth makes the outside fold more than the inside (and the reverse)', () => {
      const outer = gen({ iterations: 200, radialGrowth: 1 })[0];
      const inner = gen({ iterations: 200, radialGrowth: -1 })[0];
      expect(outer).not.toEqual(inner);
      expect(outer.meta.nodes).not.toBe(inner.meta.nodes);
    });

    test('Brownian jitter roughens the curve', () => {
      const calm = gen({ iterations: 60 })[0];
      const rough = gen({ iterations: 60, brownian: 1 })[0];
      expect(turning(rough)).toBeGreaterThan(turning(calm) * 1.3);
    });

    test('Outline Passes draws offset copies Outline Gap apart', () => {
      const paths = gen({ iterations: 40, outlineCount: 3, outlineGap: 1.5 });
      expect(paths).toHaveLength(3);
      paths.forEach((p) => expect(p.meta.closed).toBe(true));
      const a = paths[0]; const b = paths[1];
      let sum = 0;
      const N = 50;
      for (let k = 0; k < N; k++) {
        const q = a[Math.floor((k / N) * (a.length - 1))];
        let best = Infinity;
        b.forEach((r) => { best = Math.min(best, Math.hypot(r.x - q.x, r.y - q.y)); });
        sum += best;
      }
      expect(sum / N).toBeGreaterThan(0.9);
      expect(sum / N).toBeLessThan(1.6);
    });
  });
}

// ---- lsystem ----
{
  /*
   * w4-creative: Plants & L-Systems creative-depth params (leaves, radial symmetry, gravity,
   * turn bias, rotation, pruning).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };

  describe('w4-creative: lsystem', () => {
    let rt;
    let V;
    beforeAll(async () => { rt = await loadVecturaRuntime(); V = rt.window.Vectura; });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.lsystem)), iterations: 5, ...ov };
      return V.AlgorithmRegistry.lsystem.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const isClosed = (p) => p.length > 3 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-9;
    const extent = (paths) => {
      const xs = []; const ys = [];
      paths.forEach((p) => p.forEach((q) => { xs.push(q.x); ys.push(q.y); }));
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
    };

    test('new keys exist in ALGO_DEFAULTS with the old-behaviour values', () => {
      expect(V.ALGO_DEFAULTS.lsystem).toMatchObject({
        leafStyle: 'none', leafSize: 2.5, symmetry: 1, gravity: 0, turnBias: 0, rotation: 0, pruning: 0,
      });
    });

    test('Leaves add one closed shape at each branch tip, sized by Leaf Size', () => {
      const base = gen();
      expect(base.some(isClosed)).toBe(false);
      const dots = gen({ leafStyle: 'dot', leafSize: 3 });
      const leaves = dots.filter(isClosed);
      expect(leaves.length).toBeGreaterThan(20);
      expect(dots.length - leaves.length).toBe(base.length);
      const e = extent([leaves[0]]);
      expect(e.w).toBeCloseTo(3, 1);
      const lens = gen({ leafStyle: 'leaf', leafSize: 4 }).filter(isClosed);
      expect(lens.length).toBe(leaves.length);
      const le = extent([lens[0]]);
      expect(Math.max(le.w, le.h)).toBeLessThan(4.01);
    });

    test('Radial Symmetry repeats the plant around its base and centres it', () => {
      const one = gen({ angleJitter: 0, lengthJitter: 0 });
      const four = gen({ angleJitter: 0, lengthJitter: 0, symmetry: 4 });
      expect(four.length).toBe(one.length * 4);
      const e = extent(four);
      expect(e.cx).toBeCloseTo(105, 0);
      expect(e.cy).toBeCloseTo(148.5, 0);
      expect(e.w / e.h).toBeGreaterThan(0.85);
      expect(e.w / e.h).toBeLessThan(1.18);
    });

    test('Gravity bends the tips down (positive) or up (negative)', () => {
      const tipDy = (paths) => {
        let s = 0;
        paths.forEach((p) => {
          const a = p[p.length - 2]; const b = p[p.length - 1];
          s += (b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        });
        return s / paths.length;
      };
      const droop = tipDy(gen({ gravity: 40 }));
      const reach = tipDy(gen({ gravity: -40 }));
      const plain = tipDy(gen());
      expect(droop).toBeGreaterThan(plain + 0.15);
      expect(reach).toBeLessThan(plain - 0.05);
    });

    test('Turn Bias makes left and right turns unequal', () => {
      const dirs = (paths) => {
        const set = new Set();
        paths.forEach((p) => { for (let i = 1; i < p.length; i++) set.add(Math.round(Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x) * 180 / Math.PI)); });
        return set;
      };
      const square = dirs(gen({ grammar: 'dragon', iterations: 8, angleJitter: 0, lengthJitter: 0 }));
      [...square].forEach((d) => expect(Math.abs(d) % 90).toBe(0));
      const biased = dirs(gen({ grammar: 'dragon', iterations: 8, angleJitter: 0, lengthJitter: 0, turnBias: 0.25 }));
      expect([...biased].some((d) => Math.abs(d) % 90 !== 0)).toBe(true);
    });

    test('Rotation turns the whole drawing', () => {
      const up = extent(gen({ grammar: 'fern' }));
      const side = extent(gen({ grammar: 'fern', rotation: 90 }));
      expect(up.h / up.w).toBeGreaterThan(1.2);
      expect(side.w / side.h).toBeGreaterThan(1.2);
    });

    test('Pruning removes a share of the side branches', () => {
      const full = gen({ iterations: 6 });
      const pruned = gen({ iterations: 6, pruning: 40 });
      expect(pruned.length).toBeGreaterThan(5);
      expect(pruned.length).toBeLessThan(full.length * 0.8);
    });
  });
}

// ---- reactionDiffusion ----
{
  /*
   * w4-creative: Reaction Diffusion creative-depth params (feed/kill gradient, anisotropic diffusion,
   * stacked contour levels, line and grid seeds, hexagon and ring containers).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const CX = 105; const CY = 148.5;

  describe('w4-creative: reactionDiffusion', () => {
    let rt;
    let V;
    beforeAll(async () => { rt = await loadVecturaRuntime(); V = rt.window.Vectura; });
    afterAll(() => rt.cleanup());

    const algo = () => V.AlgorithmRegistry.reactionDiffusion;
    const gen = (ov = {}) => algo().generate(
      { ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 70, iterations: 1200, ...ov }, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS,
    );
    const sig = (paths) => paths.map((p) => p.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(' ')).join('|');

    test('new keys exist in ALGO_DEFAULTS with the old-behaviour values', () => {
      expect(V.ALGO_DEFAULTS.reactionDiffusion).toMatchObject({
        gradient: 'none', gradientTo: 'maze', gradientAngle: 90, anisotropy: 0, anisoAngle: 0, contourLevels: 1, levelSpread: 0.1,
      });
    });

    test('runGrayScott: per-cell feed/kill maps equal to the constants give the same field', () => {
      const setup = algo().buildSetup(algo().normalize({ ...V.ALGO_DEFAULTS.reactionDiffusion, resolution: 50 }), BOUNDS);
      const args = { gw: setup.gw, gh: setup.gh, mask: setup.mask, seeds: setup.seeds, rngSeed: 1, feed: 0.0545, kill: 0.062, iterations: 200 };
      const a = algo().runGrayScott(args);
      const n = setup.gw * setup.gh;
      const b = algo().runGrayScott({ ...args, feedMap: new Float32Array(n).fill(0.0545), killMap: new Float32Array(n).fill(0.062), aniso: 0 });
      let maxDiff = 0;
      for (let i = 0; i < n; i++) maxDiff = Math.max(maxDiff, Math.abs(a[i] - b[i]));
      expect(maxDiff).toBeLessThan(1e-4);
    });

    test('Feed/Kill Gradient morphs the pattern across the container', () => {
      const plain = gen({ container: 'margin', seedMode: 'scatter', seedCount: 20 });
      const grad = gen({ container: 'margin', seedMode: 'scatter', seedCount: 20, gradient: 'linear', gradientTo: 'spots' });
      expect(sig(grad)).not.toBe(sig(plain));
      const radial = gen({ container: 'margin', seedMode: 'scatter', seedCount: 20, gradient: 'radial', gradientTo: 'spots' });
      expect(sig(radial)).not.toBe(sig(grad));
      const turned = gen({ container: 'margin', seedMode: 'scatter', seedCount: 20, gradient: 'linear', gradientTo: 'spots', gradientAngle: 0 });
      expect(sig(turned)).not.toBe(sig(grad));
    });

    test('Anisotropy aligns the growth along its angle', () => {
      // Shift-3 autocorrelation of V along x minus along y: positive when features run horizontally.
      const elongation = (an, ang) => {
        const cfg = algo().normalize({ ...V.ALGO_DEFAULTS.reactionDiffusion, pattern: 'coral', container: 'margin', seedCount: 25, resolution: 80 });
        const s = algo().buildSetup(cfg, BOUNDS);
        const v = algo().runGrayScott({
          gw: s.gw, gh: s.gh, mask: s.mask, seeds: s.seeds, rngSeed: 1, feed: cfg.feed, kill: cfg.kill, iterations: 3000, aniso: an, anisoAngle: ang,
        });
        let m = 0; let n = 0;
        for (let i = 0; i < v.length; i++) if (s.mask[i]) { m += v[i]; n++; }
        m /= n;
        const corr = (sx, sy) => {
          let num = 0; let den = 0;
          for (let y = 2; y < s.gh - 5; y++) for (let x = 2; x < s.gw - 5; x++) {
            const i = y * s.gw + x; const j = (y + sy) * s.gw + x + sx;
            if (!s.mask[i] || !s.mask[j]) continue;
            num += (v[i] - m) * (v[j] - m); den += (v[i] - m) ** 2;
          }
          return num / den;
        };
        return corr(3, 0) - corr(0, 3);
      };
      expect(elongation(0.6, 0) - elongation(0.6, 90)).toBeGreaterThan(0.3);
      const base = { container: 'margin', seedCount: 20 };
      expect(sig(gen({ ...base, anisotropy: 0.5 }))).not.toBe(sig(gen(base)));
      expect(sig(gen({ ...base, anisotropy: 0.5, anisoAngle: 60 }))).not.toBe(sig(gen({ ...base, anisotropy: 0.5 })));
    });

    test('Contour Levels stacks nested contours; Level Spread sets their gap', () => {
      const one = gen();
      const three = gen({ contourLevels: 3 });
      expect(three.length).toBeGreaterThan(one.length * 1.8);
      const wide = gen({ contourLevels: 3, levelSpread: 0.2 });
      expect(sig(wide)).not.toBe(sig(three));
    });

    test('Line seeds draw a horizontal band; Grid seeds draw a lattice of blobs', () => {
      const line = gen({ seedMode: 'line', seedCount: 1, iterations: 0, container: 'margin' });
      const xs = []; const ys = [];
      line.forEach((p) => p.forEach((q) => { xs.push(q.x); ys.push(q.y); }));
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(4 * (Math.max(...ys) - Math.min(...ys)));
      const grid = gen({ seedMode: 'grid', seedCount: 9, seedSize: 2, iterations: 0, container: 'margin' });
      expect(grid.length).toBeGreaterThanOrEqual(6);
    });

    test('Hexagon and Ring containers mask the growth', () => {
      const hex = gen({ container: 'hexagon', seedMode: 'scatter', seedCount: 20, iterations: 2000 });
      const R = 170 * 0.9 / 2;
      expect(hex.length).toBeGreaterThan(0);
      hex.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeLessThan(R + 2)));
      const ring = gen({ container: 'ring', seedMode: 'scatter', seedCount: 20, iterations: 2000 });
      expect(ring.length).toBeGreaterThan(0);
      ring.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeGreaterThan(R * 0.45 - 2)));
    });
  });
}
