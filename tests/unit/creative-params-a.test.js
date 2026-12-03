/**
 * w4-creative batch a: creative-depth params for aperiodic, truchet.
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- aperiodic ----
{
  /**
   * w4-creative: Aperiodic Tiles creative-depth controls. Each new control opens a new look and its
   * default draws exactly what the generator drew before (see creative-params-default-guard).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
  const { pathSignature } = require('../helpers/path-signature');

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const CX = 160;
  const CY = 110;

  describe('creative aperiodic controls', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}, seed = 4242) => {
      const p = { ...clone(V.ALGO_DEFAULTS.aperiodic), ...ov, seed };
      return V.Algorithms.aperiodic.generate(p, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
    };
    const allPts = (paths) => paths.flatMap((path) => path);
    const byKind = (paths, kind) => paths.filter((path) => path.meta && path.meta.kind === kind);
    const segLengths = (paths, near) => {
      const out = [];
      paths.forEach((path) => {
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1];
          const b = path[i];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          if (near && Math.hypot(mx - CX, my - CY) > near) continue;
          out.push(Math.hypot(b.x - a.x, b.y - a.y));
        }
      });
      return out;
    };
    const mean = (xs) => xs.reduce((s, v) => s + v, 0) / (xs.length || 1);

    test('every new key is in ALGO_DEFAULTS with the value that keeps the old look', () => {
      const d = V.ALGO_DEFAULTS.aperiodic;
      expect(d).toMatchObject({
        offsetX: 0, offsetY: 0, clipShape: 'page', clipSize: 90, lens: 0, warp: 0, warpScale: 80,
        dropChance: 0, scatter: 0, showClasses: 'both', drawStrap: false, contactAngle: 60, strapWidth: 0,
        spokes: 'off', vertexDots: 0, dotScaling: 'uniform', hatchMode: 'off', hatchSpacing: 2, hatchAngle: 0,
        insetCount: 1, arcFamily: 'primary', arcLines: 1, arcGap: 8,
      });
      expect(pathSignature(gen(clone(d)))).toBe(pathSignature(gen()));
    });

    test('clipShape circle keeps every point inside the circle; clipSize sets its radius', () => {
      const small = gen({ clipShape: 'circle', clipSize: 50 });
      const big = gen({ clipShape: 'circle', clipSize: 80 });
      const r = (paths) => Math.max(...allPts(paths).map((pt) => Math.hypot(pt.x - CX, pt.y - CY)));
      expect(r(small)).toBeLessThanOrEqual(0.5 * 90 + 0.01);
      expect(r(small)).toBeGreaterThan(0.5 * 90 - 2);
      expect(r(big)).toBeGreaterThan(0.8 * 90 - 2);
      expect(small.stats.tiles).toBeLessThan(gen().stats.tiles);
    });

    test('clipShape star keeps every point inside a five-point star', () => {
      const paths = gen({ clipShape: 'star', clipSize: 90 });
      const clip = V.TrackJoin.makeClip('star', CX, CY, 90, 0);
      const outside = allPts(paths).filter((pt) => !V.TrackJoin.insideClip(clip, pt)
        && Math.hypot(pt.x - CX, pt.y - CY) > 1);
      // boundary points sit on the star edge; allow float slack by testing a slightly bigger star
      const loose = V.TrackJoin.makeClip('star', CX, CY, 90.05, 0);
      expect(outside.filter((pt) => !V.TrackJoin.insideClip(loose, pt)).length).toBe(0);
      expect(pathSignature(paths)).not.toBe(pathSignature(gen({ clipShape: 'hexagon', clipSize: 90 })));
    });

    test('offsetX / offsetY move the pattern centre (and the clip with it)', () => {
      const paths = gen({ clipShape: 'circle', clipSize: 40, offsetX: 20, offsetY: -20 });
      const pts = allPts(paths);
      const mx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
      const my = (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2;
      expect(mx).toBeCloseTo(CX + 0.2 * 280, 0);
      expect(my).toBeCloseTo(CY - 0.2 * 180, 0);
      expect(pathSignature(gen({ offsetX: 10 }))).not.toBe(pathSignature(gen()));
      expect(pathSignature(gen({ offsetY: 10 }))).not.toBe(pathSignature(gen()));
    });

    test('lens shrinks centre tiles (positive) or swells them (negative)', () => {
      const base = mean(segLengths(byKind(gen(), 'outline'), 25));
      const tunnel = mean(segLengths(byKind(gen({ lens: 80 }), 'outline'), 25));
      const bulge = mean(segLengths(byKind(gen({ lens: -80 }), 'outline'), 25));
      expect(tunnel).toBeLessThan(base * 0.8);
      expect(bulge).toBeGreaterThan(base * 1.2);
    });

    test('lens tiles still cover the page corners', () => {
      const paths = gen({ lens: 90 });
      const pts = allPts(paths);
      const nearCorner = (x, y) => pts.some((p) => Math.hypot(p.x - x, p.y - y) < 25);
      expect(nearCorner(20, 20) && nearCorner(300, 20) && nearCorner(20, 200) && nearCorner(300, 200)).toBe(true);
    });

    test('warp bends the tiling but keeps edges shared; warpScale changes the field', () => {
      const base = gen();
      const warped = gen({ warp: 40 });
      expect(warped.stats.edges).toBeGreaterThan(base.stats.edges * 0.9);
      expect(warped.stats.edges).toBeLessThan(base.stats.edges * 1.1);
      const lens = segLengths(byKind(warped, 'outline'));
      const sd = Math.sqrt(mean(lens.map((l) => (l - mean(lens)) ** 2)));
      expect(sd).toBeGreaterThan(0.08 * 14);
      expect(pathSignature(gen({ warp: 40, warpScale: 30 }))).not.toBe(pathSignature(warped));
    });

    test('dropChance removes a seeded share of tiles', () => {
      const base = gen().stats.tiles;
      const dropped = gen({ dropChance: 40 });
      expect(dropped.stats.tiles / base).toBeGreaterThan(0.48);
      expect(dropped.stats.tiles / base).toBeLessThan(0.72);
      expect(pathSignature(gen({ dropChance: 40 }))).toBe(pathSignature(dropped));
    });

    test('scatter turns each tile on its own, so edges are no longer shared', () => {
      const base = gen();
      const sc = gen({ scatter: 20 });
      expect(sc.stats.edges).toBeGreaterThan(base.stats.edges * 1.6);
    });

    test('showClasses keeps only one tile shape', () => {
      const large = gen({ showClasses: 'large' });
      expect(Object.keys(large.stats.kinds)).toEqual(['thick']);
      const small = gen({ tiling: 'penroseP2', tileScale: 22, showClasses: 'small' });
      expect(Object.keys(small.stats.kinds)).toEqual(['dart']);
    });

    test('drawStrap draws Hankin star straps joined across tiles; contactAngle and strapWidth reshape them', () => {
      const paths = gen({ drawOutline: false, drawStrap: true });
      const straps = byKind(paths, 'strap');
      expect(straps.length).toBeGreaterThan(20);
      expect(paths.stats.straps).toBeGreaterThan(straps.length * 2);
      expect(pathSignature(gen({ drawOutline: false, drawStrap: true, contactAngle: 40 }))).not.toBe(pathSignature(paths));
      const wide = gen({ drawOutline: false, drawStrap: true, strapWidth: 10 });
      expect(wide.stats.straps).toBe(paths.stats.straps * 2);
    });

    test('spokes draw the dual web from tile centres to edge midpoints or corners', () => {
      const edges = gen({ drawOutline: false, spokes: 'edges' });
      const corners = gen({ drawOutline: false, spokes: 'corners' });
      expect(byKind(edges, 'spoke').length).toBeGreaterThan(0);
      expect(byKind(corners, 'spoke').length).toBeGreaterThan(0);
      expect(pathSignature(edges)).not.toBe(pathSignature(corners));
    });

    test('vertexDots ring each vertex once; dotScaling by degree varies the radius', () => {
      const uni = byKind(gen({ vertexDots: 1 }), 'dot');
      expect(uni.length).toBeGreaterThan(100);
      const radius = (ring) => {
        const c = ring.reduce((s, p) => ({ x: s.x + p.x / ring.length, y: s.y + p.y / ring.length }), { x: 0, y: 0 });
        return Math.hypot(ring[0].x - c.x, ring[0].y - c.y);
      };
      const uniR = new Set(uni.filter((r) => r.meta.closed).map((r) => radius(r).toFixed(2)));
      expect(uniR.size).toBe(1);
      const deg = byKind(gen({ vertexDots: 1, dotScaling: 'degree' }), 'dot');
      const degR = new Set(deg.filter((r) => r.meta.closed).map((r) => radius(r).toFixed(2)));
      expect(degR.size).toBeGreaterThan(2);
    });

    test('hatchMode fills one tile class with lines; spacing and angle reshape it', () => {
      const large = byKind(gen({ hatchMode: 'large' }), 'hatch');
      const all = byKind(gen({ hatchMode: 'all' }), 'hatch');
      expect(large.length).toBeGreaterThan(50);
      expect(all.length).toBeGreaterThan(large.length);
      expect(byKind(gen({ hatchMode: 'large', hatchSpacing: 1 }), 'hatch').length).toBeGreaterThan(large.length * 1.5);
      expect(pathSignature(gen({ hatchMode: 'large', hatchAngle: 90 }))).not.toBe(pathSignature(gen({ hatchMode: 'large' })));
    });

    test('insetCount draws concentric echoes', () => {
      const one = gen({ drawInset: true });
      const three = gen({ drawInset: true, insetCount: 3 });
      expect(three.stats.insets).toBe(one.stats.insets * 3);
      expect(byKind(three, 'inset').length).toBeGreaterThan(byKind(one, 'inset').length * 2.5);
    });

    test('arcFamily, arcLines and arcGap change the track decoration', () => {
      const prim = gen({ drawArcs: true });
      const both = gen({ drawArcs: true, arcFamily: 'both' });
      const sec = gen({ drawArcs: true, arcFamily: 'secondary' });
      expect(both.stats.arcs).toBe(prim.stats.arcs * 2);
      expect(pathSignature(sec)).not.toBe(pathSignature(prim));
      const triple = gen({ drawArcs: true, arcLines: 3 });
      expect(triple.stats.arcs).toBe(prim.stats.arcs * 3);
      // nested tracks still join across tiles
      expect(byKind(triple, 'track').length).toBeLessThan(triple.stats.arcs / 3);
      expect(pathSignature(gen({ drawArcs: true, arcLines: 3, arcGap: 15 }))).not.toBe(pathSignature(triple));
    });

    test('the tile budget still holds with a strong lens and names Tile Scale', () => {
      const paths = gen({ tileScale: 3, generations: 9, lens: 90 });
      expect(paths.stats.tiles).toBeLessThan(V.AperiodicMath.MAX_TILES * 1.3);
      expect(paths.notice && paths.notice.control).toBe('tileScale');
      expect(V.AperiodicMath.estimateTiles({ tileScale: 14, lens: 90 }, 297, 210))
        .toBeGreaterThan(V.AperiodicMath.estimateTiles({ tileScale: 14 }, 297, 210));
      expect(V.AperiodicMath.estimateTiles({ tileScale: 14, clipShape: 'circle', clipSize: 50 }, 297, 210))
        .toBeLessThan(V.AperiodicMath.estimateTiles({ tileScale: 14 }, 297, 210) * 0.5);
    });
  });
}

// ---- truchet ----
{
  /**
   * w4-creative: Truchet Tiles creative-depth controls. Each new control opens a new look and its
   * default draws exactly what the generator drew before (see creative-params-default-guard).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
  const { pathSignature } = require('../helpers/path-signature');

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const CX = 160;
  const CY = 110;

  describe('creative truchet controls', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}, seed = 4242) => {
      const p = { ...clone(V.ALGO_DEFAULTS.truchet), ...ov, seed };
      return V.Algorithms.truchet.generate(p, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
    };
    const allPts = (paths) => paths.flatMap((path) => path);
    const len = (path) => path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);

    test('every new key is in ALGO_DEFAULTS with the value that keeps the old look', () => {
      const d = V.ALGO_DEFAULTS.truchet;
      expect(d).toMatchObject({ clipShape: 'page', clipSize: 90, tileDrop: 0, trackDrop: 0, minTrackLength: 0, arcStyle: 'arc' });
      expect(pathSignature(gen(clone(d)))).toBe(pathSignature(gen()));
    });

    test('clipShape circle keeps every point inside; clipSize sets the radius', () => {
      const small = gen({ clipShape: 'circle', clipSize: 50 });
      const big = gen({ clipShape: 'circle', clipSize: 90 });
      const r = (paths) => Math.max(...allPts(paths).map((pt) => Math.hypot(pt.x - CX, pt.y - CY)));
      expect(r(small)).toBeLessThanOrEqual(45 + 0.01);
      expect(r(big)).toBeGreaterThan(r(small) + 20);
      expect(pathSignature(gen({ clipShape: 'hexagon' }))).not.toBe(pathSignature(big));
    });

    test('clipShape works with tube mode: tubes end with caps at the clip edge', () => {
      const paths = gen({ tubeMode: true, clipShape: 'circle', clipSize: 60 });
      expect(paths.length).toBeGreaterThan(5);
      expect(paths.every((p) => p.meta.closed)).toBe(true);
      const r = Math.max(...allPts(paths).map((pt) => Math.hypot(pt.x - CX, pt.y - CY)));
      expect(r).toBeLessThan(54 + 12 * 0.18);
    });

    test('tileDrop leaves seeded holes but keeps the other tiles as they were', () => {
      const base = gen();
      const dropped = gen({ tileDrop: 50 });
      expect(dropped.stats.tiles / base.stats.tiles).toBeGreaterThan(0.4);
      expect(dropped.stats.tiles / base.stats.tiles).toBeLessThan(0.6);
      expect(pathSignature(gen({ tileDrop: 50 }))).toBe(pathSignature(dropped));
    });

    test('trackDrop removes a seeded share of whole tracks', () => {
      const base = gen();
      const thin = gen({ trackDrop: 50 });
      expect(thin.length / base.length).toBeGreaterThan(0.35);
      expect(thin.length / base.length).toBeLessThan(0.65);
    });

    test('minTrackLength keeps only long tracks', () => {
      const paths = gen({ minTrackLength: 60 });
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.length).toBeLessThan(gen().length);
      expect(paths.every((p) => len(p) >= 60 - 1e-6)).toBe(true);
    });

    test('arcStyle chamfer draws straight cuts and still joins tracks; circuit draws 45 degree bends', () => {
      const base = gen();
      const ch = gen({ arcStyle: 'chamfer' });
      expect(ch.stats.strands).toBe(base.stats.strands);
      expect(ch.length).toBeLessThan(ch.stats.strands / 4);
      const pts = allPts(ch).length;
      expect(pts).toBeLessThan(allPts(base).length / 3);
      const step = gen({ arcStyle: 'circuit' });
      expect(step.length).toBeLessThan(step.stats.strands / 4);
      // every interior turn of a circuit track is 0 or 45 degrees (square tiles)
      const turns = [];
      step.forEach((path) => {
        for (let i = 1; i < path.length - 1; i++) {
          const a = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
          const b = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
          let d = Math.abs(b - a) % Math.PI;
          turns.push(Math.min(d, Math.PI - d));
        }
      });
      expect(turns.some((d) => Math.abs(d - Math.PI / 4) < 1e-6)).toBe(true);
      expect(turns.every((d) => d < 1e-6 || Math.abs(d - Math.PI / 4) < 1e-6)).toBe(true);
      expect(pathSignature(gen({ tileSet: 'hex', arcStyle: 'circuit' }))).not.toBe(pathSignature(gen({ tileSet: 'hex' })));
    });
  });
}
