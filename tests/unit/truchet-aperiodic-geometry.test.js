/**
 * Truchet tiles and Aperiodic tiles: determinism, tile counts and ratios, edge dedupe, joined tracks,
 * smooth arcs, and path budgets that name the control to move.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
const PHI = (1 + Math.sqrt(5)) / 2;

describe('truchet + aperiodic algorithms', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (type, ov = {}, seed = 4242) => {
    const p = { ...clone(V.ALGO_DEFAULTS[type]), ...ov, seed };
    return V.Algorithms[type].generate(p, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
  };
  const inPage = (paths, tol = 0.01) => paths.every((path) => path.every((pt) => (
    pt.x >= BOUNDS.m - tol && pt.x <= BOUNDS.width - BOUNDS.m + tol && pt.y >= BOUNDS.m - tol && pt.y <= BOUNDS.height - BOUNDS.m + tol)));

  describe('truchet', () => {
    test('is registered with defaults and a description', () => {
      expect(V.Algorithms.truchet).toBeTruthy();
      expect(V.ALGO_DEFAULTS.truchet.label).toBe('Truchet Tiles');
      expect(V.DESCRIPTIONS.truchet).toBeTruthy();
    });

    test('Tile Drop, Track Drop and Min Track Length thin a coarse lattice but never blank it (Randomize run 4)', () => {
      const eng = new V.VectorEngine();
      const id = eng.addLayer('truchet');
      const layer = eng.layers.find((l) => l.id === id);
      Object.assign(layer.params, {
        tileSet: 'hex', tileSize: 45.5, placement: 'stripes', arcLines: 2, lineGap: 9.5, tubeMode: true, tubeWidth: 25,
        crossGap: 13, weaveMix: 51, splitDepth: 3, splitChance: 67, fieldScale: 185, fieldAngle: 59, fieldWarp: 50,
        fieldBias: -31, fieldMix: 38, seed: 19796, curves: true, arcStyle: 'arc', clipShape: 'page', clipSize: 97,
        tileDrop: 24, trackDrop: 16, minTrackLength: 13,
      });
      eng.generate(id);
      expect(layer.paths.length).toBeGreaterThan(0);
      // Extreme drops keep at least one tile and one track.
      Object.assign(layer.params, { tileDrop: 95, trackDrop: 95, minTrackLength: 1000, tubeMode: false });
      eng.generate(id);
      expect(layer.paths.length).toBeGreaterThan(0);
    });

    test('same seed gives the same paths; another seed changes a random field', () => {
      const a = pathSignature(gen('truchet'));
      expect(pathSignature(gen('truchet'))).toBe(a);
      expect(pathSignature(gen('truchet', {}, 7))).not.toBe(a);
    });

    test('smith arcs are joined into far fewer, longer tracks than strands', () => {
      const paths = gen('truchet', { tileSet: 'smith' });
      expect(paths.stats.strands).toBe(paths.stats.tiles * 2);
      expect(paths.length).toBeLessThan(paths.stats.strands / 4);
      expect(inPage(paths)).toBe(true);
    });

    test('nested arcs draw N lines per arc (triple tracks by default)', () => {
      const one = gen('truchet', { tileSet: 'nested', arcLines: 1 });
      const three = gen('truchet', { tileSet: 'nested', arcLines: 3 });
      expect(three.stats.strands).toBe(one.stats.strands * 3);
    });

    test('arcs are smooth: consecutive samples never turn more than 20 degrees', () => {
      gen('truchet', { tileSet: 'smith' }).forEach((path) => {
        for (let i = 2; i < path.length; i++) {
          const ax = path[i - 1].x - path[i - 2].x;
          const ay = path[i - 1].y - path[i - 2].y;
          const bx = path[i].x - path[i - 1].x;
          const by = path[i].y - path[i - 1].y;
          const la = Math.hypot(ax, ay);
          const lb = Math.hypot(bx, by);
          if (la < 1e-9 || lb < 1e-9) continue;
          const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
          expect(Math.acos(cos) * 180 / Math.PI).toBeLessThan(20);
        }
      });
    });

    test.each(['diagonal', 'woven', 'hex', 'triangle'])('%s tile set generates in-page geometry', (tileSet) => {
      const paths = gen('truchet', { tileSet });
      expect(paths.length).toBeGreaterThan(20);
      // woven ribbons are tubes, so their outline reaches half a tube width past the tile grid
      expect(inPage(paths, tileSet === 'woven' ? 2 : 0.01)).toBe(true);
    });

    test('tubes never get wider than the smallest split tile allows', () => {
      const ov = { tileSet: 'smith', tileSize: 60, splitDepth: 4, splitChance: 100 };
      const line = gen('truchet', { ...ov, tubeMode: false });
      const tube = gen('truchet', { ...ov, tubeMode: true });
      const centers = [];
      line.forEach((path) => path.forEach((pt) => centers.push(pt)));
      const samples = [];
      tube.forEach((path) => path.forEach((pt, i) => { if (i % 7 === 0) samples.push(pt); }));
      const sub = 60 / 16;
      let worst = 0;
      samples.slice(0, 300).forEach((pt) => {
        let best = Infinity;
        centers.forEach((c) => { best = Math.min(best, Math.hypot(pt.x - c.x, pt.y - c.y)); });
        worst = Math.max(worst, best);
      });
      expect(worst).toBeLessThanOrEqual(sub / 2 + 0.2);
    });

    test('hex tiles with several lines per arc never mix in single-strand weave tiles', () => {
      const paths = gen('truchet', { tileSet: 'hex', arcLines: 3, weaveMix: 100 });
      const single = gen('truchet', { tileSet: 'hex', arcLines: 1, weaveMix: 0 });
      expect(paths.stats.strands).toBe(single.stats.strands * 3);
      expect(paths.notice.control).toBe('weaveMix');
    });

    test('tube mode outlines every track as a closed ribbon with both sides', () => {
      const line = gen('truchet', { tileSet: 'smith', tubeMode: false });
      const tube = gen('truchet', { tileSet: 'smith', tubeMode: true });
      expect(tube.length).toBeGreaterThan(line.length);
      tube.forEach((path) => {
        expect(path.meta.kind).toBe('tube');
        expect(path[0]).toEqual(path[path.length - 1]);
      });
    });

    test('woven ribbons leave over-under gaps: more strands than the 2 straight runs per tile', () => {
      const paths = gen('truchet', { tileSet: 'woven', crossGap: 8 });
      expect(paths.stats.strands).toBeGreaterThan(paths.stats.tiles * 2);
    });

    test('placement fields change the layout; noise placement follows the Noise Rack', () => {
      const random = pathSignature(gen('truchet'));
      const stripes = pathSignature(gen('truchet', { placement: 'stripes', fieldMix: 0 }));
      const radial = pathSignature(gen('truchet', { placement: 'radial', fieldMix: 0 }));
      const wave = pathSignature(gen('truchet', { placement: 'wave', fieldMix: 0 }));
      const noiseA = pathSignature(gen('truchet', { placement: 'noise' }));
      const noisesB = clone(V.ALGO_DEFAULTS.truchet.noises);
      noisesB[0].zoom = 0.05;
      const noiseB = pathSignature(gen('truchet', { placement: 'noise', noises: noisesB }));
      expect(new Set([random, stripes, radial, wave, noiseA, noiseB]).size).toBe(6);
      expect(pathSignature(gen('truchet', { placement: 'noise' }))).toBe(noiseA);
    });

    test('quadtree splitting multiplies tiles: depth 1 at 100% quadruples the grid', () => {
      const flat = gen('truchet', { tileSize: 20 });
      const split = gen('truchet', { tileSize: 20, splitDepth: 1, splitChance: 100 });
      expect(split.stats.tiles).toBe(flat.stats.tiles * 4);
      const mixed = gen('truchet', { tileSize: 20, splitDepth: 2, splitChance: 40 });
      expect(mixed.stats.tiles).toBeGreaterThan(flat.stats.tiles);
    });

    test('tile budget thins the field and names Tile Size, never an empty result', () => {
      const paths = gen('truchet', { tileSize: 3 });
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.stats.tiles).toBeLessThanOrEqual(V.TruchetMath.MAX_TILES);
      expect(paths.notice.control).toBe('tileSize');
      expect(paths.notice.message).toMatch(/Tile Size/);
    });

    test('quadtree budget names Split Chance', () => {
      const paths = gen('truchet', { tileSize: 5, splitDepth: 4, splitChance: 100 });
      expect(paths.stats.tiles).toBeLessThanOrEqual(V.TruchetMath.MAX_TILES);
      expect(paths.notice.control).toBe('splitChance');
      expect(paths.notice.message).toMatch(/Split Chance/);
    });
  });

  describe('aperiodic', () => {
    // Undirected unit segments of every straight outline path.
    const segments = (paths) => {
      const out = [];
      const q = (n) => Math.round(n * 200);
      paths.forEach((path) => {
        for (let i = 1; i < path.length; i++) {
          const a = `${q(path[i - 1].x)},${q(path[i - 1].y)}`;
          const b = `${q(path[i].x)},${q(path[i].y)}`;
          out.push(a < b ? `${a}|${b}` : `${b}|${a}`);
        }
      });
      return out;
    };

    test('is registered with defaults and a description', () => {
      expect(V.Algorithms.aperiodic).toBeTruthy();
      expect(V.ALGO_DEFAULTS.aperiodic.label).toBe('Aperiodic Tiles');
      expect(V.DESCRIPTIONS.aperiodic).toBeTruthy();
    });

    test.each(['penroseP3', 'penroseP2', 'ammannBeenker'])('%s is deterministic and stays in the page', (tiling) => {
      const a = gen('aperiodic', { tiling });
      expect(pathSignature(gen('aperiodic', { tiling }))).toBe(pathSignature(a));
      expect(a.length).toBeGreaterThan(50);
      expect(inPage(a)).toBe(true);
    });

    test.each(['penroseP3', 'penroseP2', 'ammannBeenker'])('%s outline plots every shared edge exactly once', (tiling) => {
      const paths = gen('aperiodic', { tiling, drawOutline: true, drawArcs: false, drawInset: false });
      const segs = segments(paths);
      expect(new Set(segs).size).toBe(segs.length);
      // far fewer chains than edges: edges are joined into strokes
      expect(paths.length).toBeLessThan(paths.stats.edges);
    });

    test('Penrose P3 has thick:thin rhombs in the golden ratio', () => {
      const { kinds } = gen('aperiodic', { tiling: 'penroseP3', tileScale: 8 }).stats;
      expect(kinds.thick / kinds.thin).toBeGreaterThan(PHI * 0.92);
      expect(kinds.thick / kinds.thin).toBeLessThan(PHI * 1.08);
    });

    test('Penrose P2 has kites:darts in the golden ratio and pairs nearly all halves', () => {
      const stats = gen('aperiodic', { tiling: 'penroseP2', tileScale: 12 }).stats;
      expect(stats.kinds.kite / stats.kinds.dart).toBeGreaterThan(PHI * 0.92);
      expect(stats.kinds.kite / stats.kinds.dart).toBeLessThan(PHI * 1.08);
      expect(stats.halves).toBeLessThan(stats.tiles * 0.05);
    });

    test('Ammann-Beenker has rhombs:squares near sqrt(2)', () => {
      const { kinds } = gen('aperiodic', { tiling: 'ammannBeenker', tileScale: 8 }).stats;
      expect(kinds.rhomb / kinds.square).toBeGreaterThan(Math.SQRT2 * 0.9);
      expect(kinds.rhomb / kinds.square).toBeLessThan(Math.SQRT2 * 1.1);
    });

    test('generations grow the patch and rotation turns it', () => {
      const small = gen('aperiodic', { generations: 3 });
      const full = gen('aperiodic', { generations: 7 });
      expect(small.stats.tiles).toBeLessThan(full.stats.tiles);
      expect(pathSignature(gen('aperiodic', { rotation: 18 }))).not.toBe(pathSignature(gen('aperiodic')));
    });

    test('arc decoration joins midpoint arcs into continuous smooth tracks', () => {
      ['penroseP3', 'penroseP2', 'ammannBeenker'].forEach((tiling) => {
        const paths = gen('aperiodic', { tiling, drawOutline: false, drawArcs: true });
        expect(paths.length).toBeLessThan(paths.stats.arcs / 3);
        paths.forEach((path) => {
          for (let i = 2; i < path.length; i++) {
            const ax = path[i - 1].x - path[i - 2].x;
            const ay = path[i - 1].y - path[i - 2].y;
            const bx = path[i].x - path[i - 1].x;
            const by = path[i].y - path[i - 1].y;
            const la = Math.hypot(ax, ay);
            const lb = Math.hypot(bx, by);
            if (la < 1e-9 || lb < 1e-9) continue;
            expect(Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) * 180 / Math.PI).toBeLessThan(35);
          }
        });
      });
    });

    test('inset outlines add one closed ring per whole tile', () => {
      const paths = gen('aperiodic', { drawOutline: false, drawInset: true, insetAmount: 40 });
      const rings = paths.filter((p) => p.meta.kind === 'inset');
      expect(rings.length).toBeGreaterThan(paths.stats.tiles * 0.8);
      // tiles inside the page keep a closed ring; tiles on the edge are clipped open
      expect(rings.filter((r) => r.meta.closed).length).toBeGreaterThan(paths.stats.tiles * 0.6);
    });

    test('tile budget raises the scale and names Tile Scale; short patches name Generations', () => {
      const dense = gen('aperiodic', { tileScale: 2 });
      expect(dense.length).toBeGreaterThan(0);
      expect(dense.notice.control).toBe('tileScale');
      expect(dense.notice.message).toMatch(/Tile Scale/);
      const short = gen('aperiodic', { generations: 2, tileScale: 14 });
      expect(short.notice.control).toBe('generations');
      expect(short.notice.message).toMatch(/Generations/);
    });

    test('with Outline, Arcs and Inset all off the outline is drawn and drawOutline is named', () => {
      const paths = gen('aperiodic', { drawOutline: false, drawArcs: false, drawInset: false });
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.notice.control).toBe('drawOutline');
    });
  });
});
