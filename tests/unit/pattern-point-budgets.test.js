/**
 * Point budgets and seam removal for pattern fills. (deep audit F17, F19, F27)
 *
 * F17: a fine spiral in a small region (a halftone marker) emitted up to 50,000 points each.
 * F19: a random Scale or Tile Spacing asks for hundreds of thousands of tiny tiles, and seam
 *      removal was quadratic in the number of chains.
 * F27: "Remove seams at join" only does something for patterns whose geometry meets the tile edge.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('pattern point budgets', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });

  afterAll(() => {
    runtime.cleanup();
  });

  const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const total = (paths) => paths.reduce((n, p) => n + p.length, 0);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const run = (type, over) => {
    const p = { ...clone(V.ALGO_DEFAULTS[type]), seed: 4242, ...over };
    return V.Algorithms[type].generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), BOUNDS);
  };

  describe('F19 pattern tiles', () => {
    test('a tiny Scale stays inside the point budget', () => {
      const t0 = Date.now();
      const out = run('pattern', { patternId: 'hero_texture', scale: 0.1 });
      const pts = total(out);
      expect(pts).toBeGreaterThan(0);
      expect(pts).toBeLessThan(400000); // 3.5 million points before the budget
      expect(Date.now() - t0).toBeLessThan(15000);
    }, 30000);

    test('Tile Spacing near minus the tile size stays inside the budget', () => {
      const data = V.AlgorithmRegistry.patternGetGroups('hero_texture');
      const out = run('pattern', {
        patternId: 'hero_texture', scale: 1, tileSpacingX: -(data.vbW - 0.02), tileSpacingY: -(data.vbH - 0.02),
      });
      expect(total(out)).toBeLessThan(400000);
    }, 30000);

    test('an empty-tile pattern with a minuscule pitch does not enumerate millions of tiles', () => {
      const t0 = Date.now();
      run('pattern', { patternId: 'hero_anchors-away', scale: 0.1, tileSpacingX: -99.9, tileSpacingY: -99.9 });
      expect(Date.now() - t0).toBeLessThan(5000);
    }, 15000);

    test('normal scales are untouched by the budget', () => {
      // 6,862 paths at Scale 1 is the pre-budget result for this pattern.
      expect(run('pattern', { patternId: 'hero_texture', scale: 1 }).length).toBe(6862);
      expect(run('pattern', { patternId: 'hero_4-point-stars', scale: 1 }).length).toBe(150);
    });

    test('the paint-bucket tile fill obeys the same budget', () => {
      const region = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }];
      const out = V.AlgorithmRegistry._generatePatternFillPaths({
        fillType: 'patternTile', patternId: 'hero_texture', scale: 0.05, tileMethod: 'grid', removeSeams: false, region,
      });
      expect(total(out)).toBeLessThan(500000);
    }, 30000);
  });

  describe('F19 seam merge is linear and order-preserving', () => {
    // Reference: the original merge, which rescanned every endpoint after each merge.
    const referenceMerge = (inputPaths) => {
      const snap = (v) => Math.round(v * 20) / 20;
      const keyOf = (pt) => `${snap(pt.x)},${snap(pt.y)}`;
      const clonePath = (path) => { const n = path.map((pt) => ({ ...pt })); if (path.meta) n.meta = { ...path.meta }; return n; };
      const active = inputPaths.filter((p) => Array.isArray(p) && p.length >= 2).map(clonePath);
      const tangent = (path, e) => (e === 'start'
        ? { x: path[1].x - path[0].x, y: path[1].y - path[0].y }
        : { x: path[path.length - 2].x - path[path.length - 1].x, y: path[path.length - 2].y - path[path.length - 1].y });
      const norm = (v) => { const l = Math.hypot(v.x, v.y); return l < 1e-9 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l }; };
      const score = (a, b) => {
        const ta = norm(tangent(active[a.pathIndex], a.endpoint));
        const tb = norm(tangent(active[b.pathIndex], b.endpoint));
        return ta.x * tb.x + ta.y * tb.y;
      };
      const orient = (path, e, want) => (e === want ? path : path.slice().reverse());
      let merged = true;
      while (merged) {
        merged = false;
        const buckets = new Map();
        active.forEach((path, pathIndex) => {
          if (!path || path.length < 2) return;
          [{ endpoint: 'start', point: path[0] }, { endpoint: 'end', point: path[path.length - 1] }].forEach((en) => {
            const k = keyOf(en.point);
            if (!buckets.has(k)) buckets.set(k, []);
            buckets.get(k).push({ pathIndex, endpoint: en.endpoint });
          });
        });
        for (const entries of buckets.values()) {
          if (entries.length < 2) continue;
          let best = null;
          for (let i = 0; i < entries.length; i += 1) {
            for (let j = i + 1; j < entries.length; j += 1) {
              if (entries[i].pathIndex === entries[j].pathIndex) continue;
              const s = score(entries[i], entries[j]);
              if (!best || s < best.score) best = { left: entries[i], right: entries[j], score: s };
            }
          }
          if (!best) continue;
          const a = active[best.left.pathIndex];
          const b = active[best.right.pathIndex];
          const m = orient(a, best.left.endpoint, 'end').concat(orient(b, best.right.endpoint, 'start').slice(1));
          if (a.meta) m.meta = a.meta;
          active[best.left.pathIndex] = m;
          active[best.right.pathIndex] = null;
          merged = true;
          break;
        }
      }
      const normalize = (path) => {
        if (path.length < 4) return path;
        const seen = new Map();
        let best = null;
        path.forEach((pt, index) => {
          const k = keyOf(pt);
          if (!seen.has(k)) { seen.set(k, index); return; }
          const start = seen.get(k);
          if (index - start < 3) return;
          if (!best || index - start > best.end - best.start) best = { start, end: index };
        });
        if (!best) return path;
        const out = path.slice(best.start, best.end + 1);
        if (path.meta) out.meta = { ...path.meta };
        return out;
      };
      return active.filter((p) => Array.isArray(p) && p.length >= 2).map(normalize);
    };

    test('matches the original merge on random junction-heavy input', () => {
      let seed = 7;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
      for (let trial = 0; trial < 400; trial += 1) {
        const grid = 2 + Math.floor(rnd() * 5);
        const paths = [];
        const n = 1 + Math.floor(rnd() * 16);
        for (let i = 0; i < n; i += 1) {
          const len = 2 + Math.floor(rnd() * 4);
          const path = [];
          for (let k = 0; k < len; k += 1) path.push({ x: Math.floor(rnd() * grid), y: Math.floor(rnd() * grid) });
          if (rnd() < 0.5) path.meta = { id: i };
          paths.push(path);
        }
        const strip = (list) => JSON.stringify(list.map((p) => ({ pts: p.map((pt) => [pt.x, pt.y]), meta: p.meta || null })));
        expect(strip(V.AlgorithmRegistry._mergeTouchingChains(paths))).toBe(strip(referenceMerge(paths)));
      }
    });

    test('joins thousands of collinear chains quickly', () => {
      const chains = [];
      for (let i = 0; i < 6000; i += 1) chains.push([{ x: i, y: 0 }, { x: i + 1, y: 0 }]);
      const t0 = Date.now();
      const out = V.AlgorithmRegistry._mergeTouchingChains(chains);
      expect(out.length).toBe(1);
      expect(out[0].length).toBe(6001);
      expect(Date.now() - t0).toBeLessThan(3000);
    });

    test('a seam-heavy pattern at a small Scale finishes promptly', () => {
      const t0 = Date.now();
      run('pattern', { patternId: 'hero_diagonal-lines', scale: 0.1 });
      expect(Date.now() - t0).toBeLessThan(15000);
    }, 30000);
  });

  describe('F17 spiral fills', () => {
    test('halftone Spiral Tightness 1 stays inside a point budget', () => {
      const out = run('halftone', { markerFill: 'spiral', fillSpiralTightness: 1 });
      expect(out.length).toBeGreaterThan(1000);
      expect(total(out)).toBeLessThan(500000); // 842,234 before the budget
    }, 30000);

    test('default spiral markers keep their exact point count', () => {
      const out = run('halftone', { markerFill: 'spiral' });
      expect(out.length).toBe(2017);
      expect(total(out)).toBe(179947);
    }, 30000);

    test('a large spiral fill region is unchanged below the cap', () => {
      const region = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
      const out = V.AlgorithmRegistry._generatePatternFillPaths({ fillType: 'spiral', density: 1, region, spiralTightness: 0 });
      expect(total(out)).toBeGreaterThan(500);
    });
  });

  describe('F27 Remove seams at join', () => {
    test('merges the seam chains of a pattern whose geometry meets the tile edge', () => {
      const on = run('pattern', { patternId: 'hero_diagonal-lines', removeSeams: true });
      const off = run('pattern', { patternId: 'hero_diagonal-lines', removeSeams: false });
      expect(off.length).toBe(3200);
      expect(on.length).toBeLessThan(off.length / 10);
    });

    test('does nothing for a pattern whose geometry stays inside the tile (the default pattern)', () => {
      const on = run('pattern', { patternId: 'hero_4-point-stars', removeSeams: true });
      const off = run('pattern', { patternId: 'hero_4-point-stars', removeSeams: false });
      expect(on.length).toBe(off.length);
    });

    test('does nothing with Tile Method Off (a single tile has no seams)', () => {
      const on = run('pattern', { patternId: 'hero_diagonal-lines', tileMethod: 'off', removeSeams: true });
      const off = run('pattern', { patternId: 'hero_diagonal-lines', tileMethod: 'off', removeSeams: false });
      expect(on.length).toBe(off.length);
    });
  });
});
