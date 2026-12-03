/**
 * w2-gen-c: Marbling (gesture replay, area-preserving drop) and Radial Rays (spokes, budget).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('gen-c algorithms', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (type, ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS[type]), ...ov, seed: 7 };
    return V.Algorithms[type].generate(p, new V.SeededRNG(7), new V.SimpleNoise(7), BOUNDS);
  };
  const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [q.x.toFixed(4), q.y.toFixed(4)])));

  describe('marbling', () => {
    test('registered with defaults and gestures', () => {
      expect(V.Algorithms.marbling).toBeTruthy();
      expect(Array.isArray(V.ALGO_DEFAULTS.marbling.gestures)).toBe(true);
    });

    test('deterministic', () => {
      expect(sig(gen('marbling'))).toBe(sig(gen('marbling')));
    });

    test('every ring is one closed polyline', () => {
      const paths = gen('marbling');
      expect(paths.length).toBeGreaterThan(10);
      paths.forEach((p) => {
        expect(p.length).toBeGreaterThan(3);
        expect(p[0].x).toBe(p[p.length - 1].x);
        expect(p[0].y).toBe(p[p.length - 1].y);
        expect(p.meta.closed).toBe(true);
      });
    });

    test('a drop pushing ink outward preserves the area of an existing ring', () => {
      const M = V.MarblingMath;
      const base = { type: 'drop', x: 0, y: 0, radius: 20, rings: 1 };
      const first = M.replay({ gestures: [base], segment: 0.6 }, BOUNDS);
      const a0 = M.ringArea(first.rings[0].pts);
      // A ring that does not enclose the new drop keeps its area (area-preserving map)...
      const outside = M.replay({ gestures: [base, { type: 'drop', x: 45, y: 5, radius: 12, rings: 1 }], segment: 0.6 }, BOUNDS);
      expect(Math.abs(M.ringArea(outside.rings[0].pts) - a0) / a0).toBeLessThan(0.01);
      // ...and one that encloses it gains exactly the drop's disc.
      const inside = M.replay({ gestures: [base, { type: 'drop', x: 5, y: 3, radius: 8, rings: 1 }], segment: 0.6 }, BOUNDS);
      const gain = M.ringArea(inside.rings[0].pts) - a0;
      expect(Math.abs(gain - Math.PI * 64) / (Math.PI * 64)).toBeLessThan(0.02);
    });

    test('swirl and comb keep ring area within tolerance', () => {
      const M = V.MarblingMath;
      const drop = { type: 'drop', x: 0, y: 0, radius: 25, rings: 1 };
      const a0 = M.ringArea(M.replay({ gestures: [drop], segment: 0.6 }, BOUNDS).rings[0].pts);
      ['swirl', 'comb'].forEach((type) => {
        const g = { type, ...V.GEN_C_CONFIG.marbling.gestures[type].defaults };
        const a1 = M.ringArea(M.replay({ gestures: [drop, g], segment: 0.6 }, BOUNDS).rings[0].pts);
        expect(Math.abs(a1 - a0) / a0).toBeLessThan(0.03);
      });
    });

    test('undo last gesture equals replaying the shorter list exactly', () => {
      const M = V.MarblingMath;
      const list = clone(V.ALGO_DEFAULTS.marbling.gestures);
      const undone = M.undoLast(list);
      expect(undone.length).toBe(list.length - 1);
      const viaUndo = sig(gen('marbling', { gestures: undone }));
      const viaPrefix = sig(gen('marbling', { gestures: list.slice(0, -1) }));
      expect(viaUndo).toBe(viaPrefix);
      expect(viaUndo).not.toBe(sig(gen('marbling', { gestures: list })));
    });

    test('replay is order dependent and reorder helper swaps entries', () => {
      const M = V.MarblingMath;
      const list = clone(V.ALGO_DEFAULTS.marbling.gestures);
      const moved = M.moveGesture(list, 3, 1);
      expect(moved[4].type).toBe(list[3].type);
      expect(sig(gen('marbling', { gestures: moved }))).not.toBe(sig(gen('marbling', { gestures: list })));
      expect(M.removeAt(list, 0).length).toBe(list.length - 1);
      expect(M.addGesture(list, 'rake').length).toBe(list.length + 1);
    });

    test('point budget resamples and reports a notice naming Resample Step', () => {
      const many = Array.from({ length: 40 }, (_, i) => ({ type: 'drop', x: i, y: -i, radius: 100, rings: 14 }));
      const notice = V.Algorithms.marbling.noticeForParams({ gestures: many, segment: 0.3 });
      expect(notice && notice.message).toMatch(/Resample Step/);
    });

    test('a heavy comb after many drops stays under the point cap with a truthful notice', () => {
      const cap = V.GEN_C_CONFIG.marbling.maxPoints;
      const drops = Array.from({ length: 6 }, (_, i) => ({ type: 'drop', x: i * 8 - 20, y: i * 5 - 12, radius: 40, rings: 14 }));
      const comb = { type: 'comb', x: 0, y: 0, angle: 90, alpha: 200, spacing: 2, tines: 24 };
      const params = { gestures: [...drops, comb, { ...comb, angle: 0 }], segment: 0.3 };
      const t0 = Date.now();
      const out = V.MarblingMath.replay(params, BOUNDS);
      const total = out.rings.reduce((s, r) => s + r.pts.length, 0);
      expect(total).toBeLessThanOrEqual(cap);
      expect(out.notice.message).toContain(String(total));
      expect(Date.now() - t0).toBeLessThan(4000);
    });

    test('the panel notice is the one generate computed (document bounds), not a fresh replay', () => {
      const many = Array.from({ length: 40 }, (_, i) => ({ type: 'drop', x: i, y: -i, radius: 100, rings: 14 }));
      const params = { gestures: many, segment: 0.3 };
      const paths = V.Algorithms.marbling.generate(params, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
      expect(V.Algorithms.marbling.noticeForParams(params)).toBe(paths.notice);
    });

    test('marbling is a heavy algorithm', () => {
      expect(V.HEAVY_ALGORITHMS).toContain('marbling');
    });
  });

  describe('radialRays', () => {
    test('registered, deterministic, hairline straight spokes', () => {
      expect(V.Algorithms.radialRays).toBeTruthy();
      expect(sig(gen('radialRays'))).toBe(sig(gen('radialRays')));
      const paths = gen('radialRays', { noises: [], haloRings: 0, waveAmp: 0, ringCount: 3, spokeCount: 20, spokeStep: 0 });
      expect(paths.length).toBe(60);
      paths.forEach((p) => { expect(p.length).toBe(2); expect(p.meta.straight).toBe(true); });
    });

    test('rays stay outside the hole and instances multiply the count', () => {
      const one = gen('radialRays', { noises: [], ringCount: 2, spokeCount: 30, instances: 1, holeRadius: 30 });
      const three = gen('radialRays', { noises: [], ringCount: 2, spokeCount: 30, instances: 3, holeRadius: 30 });
      expect(three.length).toBe(one.length * 3);
      one.forEach((p) => {
        const d = Math.hypot(p[0].x - 160, p[0].y - 110);
        expect(d).toBeGreaterThanOrEqual(29.9);
      });
    });

    test('tilt squashes the burst; arch limits the sweep; dashes split rays', () => {
      const flat = gen('radialRays', { noises: [], ringCount: 1, spokeCount: 36, tilt: 60 });
      const ys = flat.flatMap((p) => p.map((q) => q.y - 110));
      const xs = flat.flatMap((p) => p.map((q) => q.x - 160));
      expect(Math.max(...ys.map(Math.abs))).toBeLessThan(Math.max(...xs.map(Math.abs)) * 0.75);
      const full = gen('radialRays', { noises: [], ringCount: 1, spokeCount: 36 });
      const arch = gen('radialRays', { noises: [], ringCount: 1, spokeCount: 36, archMode: true, archSweep: 180 });
      expect(arch.length).toBeLessThan(full.length);
      const dashed = gen('radialRays', { noises: [], ringCount: 1, spokeCount: 36, dashCount: 3 });
      expect(dashed.length).toBe(full.length * 3);
    });

    test('noise rack ragged outer edge changes lengths; wavy rays are sampled', () => {
      const calm = gen('radialRays', { noises: [], ringCount: 2, noiseRings: 2 });
      const ragged = gen('radialRays', { noiseRings: 2 });
      expect(sig(calm)).not.toBe(sig(ragged));
      const wavy = gen('radialRays', { noises: [], waveAmp: 4 });
      expect(wavy[0].length).toBeGreaterThan(3);
    });

    test('budget thins instead of returning empty and names a control', () => {
      const p = { ...clone(V.ALGO_DEFAULTS.radialRays), spokeCount: 360, ringCount: 24, instances: 8, dashCount: 4 };
      const paths = V.Algorithms.radialRays.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.length).toBeLessThanOrEqual(V.RadialRaysMath.MAX_PATHS * 1.2);
      expect(paths.notice.message).toMatch(/Lower Spokes/);
    });

    test('wavy rays are held to the point budget and still name Spokes', () => {
      const heavy = { ringCount: 18, spokeCount: 247, spokeStep: 3, dashCount: 2, waveAmp: 34, haloRings: 1, instances: 7, noises: [] };
      const paths = gen('radialRays', heavy);
      const points = paths.reduce((n, p) => n + p.length, 0);
      expect(V.RadialRaysMath.estimatePoints({ ...V.ALGO_DEFAULTS.radialRays, ...heavy })).toBeGreaterThan(V.RadialRaysMath.MAX_POINTS);
      expect(points).toBeLessThanOrEqual(V.RadialRaysMath.MAX_POINTS * 1.3);
      expect(paths.notice.control).toBe('spokeCount');
    });
  });
});
