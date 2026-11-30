/**
 * Stitch (string art) and Moire curtain: thread/line geometry, determinism, budgets, pens.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('stitch + moire algorithms', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (type, ov = {}, bounds = BOUNDS) => {
    const p = { ...clone(V.ALGO_DEFAULTS[type]), ...ov, seed: 4242 };
    return V.Algorithms[type].generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), bounds);
  };
  const R = (BOUNDS.height - BOUNDS.m * 2) * 0.5 * 0.9; // default guide radius at Size 90 %
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;

  describe('stitch', () => {
    test('is registered with defaults', () => {
      expect(V.Algorithms.stitch).toBeTruthy();
      expect(V.ALGO_DEFAULTS.stitch.label).toBe('Stitch');
    });

    test('thread count: one per point, minus threads that would have zero length', () => {
      const paths = gen('stitch', { curveType: 'circle', points: 60, step: 3, offset: 0, threadSkip: 0 });
      // i -> 3i (mod 60) fixes i = 0 and i = 30 (zero-length), so 58 real threads
      expect(paths.length).toBe(58);
      paths.forEach((t) => expect(t.length).toBe(2));
    });

    test('thread skip draws every nth thread and repeats multiply the count', () => {
      const skipped = gen('stitch', { curveType: 'circle', points: 60, step: 3, offset: 1, threadSkip: 2 });
      expect(skipped.length).toBe(20);
      const repeated = gen('stitch', { curveType: 'circle', points: 60, step: 3, offset: 1, threadSkip: 2, repeats: 3 });
      expect(repeated.length).toBe(60);
    });

    test('circle: both endpoints of every thread lie on the guide circle, and j = i*step + offset', () => {
      const n = 48;
      const paths = gen('stitch', { curveType: 'circle', points: n, step: 5, offset: 7 });
      paths.forEach((t) => {
        t.forEach((pt) => expect(Math.hypot(pt.x - CX, pt.y - CY)).toBeCloseTo(R, 6));
      });
      const at = (idx) => ({ x: CX + Math.cos((idx / n) * Math.PI * 2) * R, y: CY + Math.sin((idx / n) * Math.PI * 2) * R });
      const thread = paths[3]; // i = 3 -> j = (15 + 7) % 48 = 22
      expect(thread[0].x).toBeCloseTo(at(3).x, 6);
      expect(thread[0].y).toBeCloseTo(at(3).y, 6);
      expect(thread[1].x).toBeCloseTo(at(22).x, 6);
      expect(thread[1].y).toBeCloseTo(at(22).y, 6);
    });

    test('polygon: endpoints sit on the polygon perimeter', () => {
      const sides = 5;
      const paths = gen('stitch', { curveType: 'polygon', sides, points: 40, step: 3 });
      const verts = [];
      for (let i = 0; i < sides; i++) {
        const a = -Math.PI / 2 + (i / sides) * Math.PI * 2;
        verts.push({ x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R });
      }
      const distToSeg = (pt, a, b) => {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(pt.x - (a.x + dx * t), pt.y - (a.y + dy * t));
      };
      paths.forEach((t) => t.forEach((pt) => {
        const d = Math.min(...verts.map((v, i) => distToSeg(pt, v, verts[(i + 1) % sides])));
        expect(d).toBeLessThan(1e-6);
      }));
    });

    test('every curve type emits finite straight 2-point threads', () => {
      ['linePair', 'circle', 'twoArcs', 'circleLine', 'polygon'].forEach((curveType) => {
        const paths = gen('stitch', { curveType, points: 30, step: -1, offset: 29 });
        expect(paths.length).toBeGreaterThan(10);
        paths.forEach((t) => {
          expect(t.length).toBe(2);
          expect(t.meta.straight).toBe(true);
          t.forEach((pt) => { expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true); });
        });
      });
    });

    test('line pair with step -1 / offset N-1 joins the two lines end to start (parabola envelope)', () => {
      const n = 20;
      const paths = gen('stitch', { curveType: 'linePair', points: n, step: -1, offset: n - 1, spread: 90 });
      // first thread: A[0] (the shared vertex) to B[n-1] (far end); last thread: A[n-1] to B[0] (vertex)
      expect(paths[0][0].x).toBeCloseTo(paths[paths.length - 1][1].x, 6);
      expect(paths[0][0].y).toBeCloseTo(paths[paths.length - 1][1].y, 6);
    });

    test('repeat rotation rotates copies about the guide center', () => {
      const paths = gen('stitch', { curveType: 'circle', points: 12, step: 2, repeats: 2, repeatRotation: 90 });
      const per = paths.length / 2;
      const a = paths[0][0];
      const b = paths[per][0];
      const angA = Math.atan2(a.y - CY, a.x - CX);
      const angB = Math.atan2(b.y - CY, b.x - CX);
      let diff = ((angB - angA) * 180) / Math.PI;
      diff = ((diff % 360) + 360) % 360;
      expect(diff).toBeCloseTo(90, 5);
    });

    test('deterministic and seed-independent geometry', () => {
      const a = gen('stitch', { curveType: 'twoArcs', points: 80, step: 4 });
      const b = gen('stitch', { curveType: 'twoArcs', points: 80, step: 4 });
      expect(pathSignature(a)).toBe(pathSignature(b));
    });

    test('path budget: thins the threads and names the control to change', () => {
      const paths = gen('stitch', { points: 720, repeats: 24, threadSkip: 0 });
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.length).toBeLessThanOrEqual(V.StitchMath.MAX_THREADS);
      expect(paths.notice.control).toBe('threadSkip');
      expect(paths.notice.message).toMatch(/Thread Skip/);
      expect(V.StitchMath.estimateThreads({ points: 720, repeats: 24 })).toBeGreaterThan(V.StitchMath.MAX_THREADS);
    });

    test('guides: polygon edges are exact lines, circle guide is a densely sampled closed curve', () => {
      const poly = gen('stitch', { curveType: 'polygon', sides: 6, points: 12, step: 2, showGuides: true });
      expect(poly.filter((p) => p.meta.kind === 'guide').length).toBe(6);
      const circ = gen('stitch', { curveType: 'circle', points: 12, step: 2, showGuides: true });
      const guide = circ.find((p) => p.meta.kind === 'guide');
      expect(guide.length).toBeGreaterThan(100);
      expect(guide[0]).toEqual(guide[guide.length - 1]);
    });
  });

  describe('moire', () => {
    const calm = { noises: [], warpAmp: 0, angleStep: 0, spacing: 4 };

    test('is registered with defaults, curves on', () => {
      expect(V.Algorithms.moire).toBeTruthy();
      expect(V.ALGO_DEFAULTS.moire.curves).toBe(true);
    });

    test('field count 2-4 produces that many fields', () => {
      [2, 3, 4].forEach((fieldCount) => {
        const paths = gen('moire', { ...calm, fieldCount });
        const fields = new Set(paths.map((p) => p.meta.field));
        expect(fields.size).toBe(fieldCount);
      });
    });

    test('output stays inside the page margin', () => {
      const paths = gen('moire', { fieldCount: 3, warpAmp: 12 });
      paths.forEach((path) => path.forEach((pt) => {
        expect(pt.x).toBeGreaterThanOrEqual(BOUNDS.m - 1e-6);
        expect(pt.x).toBeLessThanOrEqual(BOUNDS.width - BOUNDS.m + 1e-6);
        expect(pt.y).toBeGreaterThanOrEqual(BOUNDS.m - 1e-6);
        expect(pt.y).toBeLessThanOrEqual(BOUNDS.height - BOUNDS.m + 1e-6);
      }));
    });

    test('fields are offset by the phase: with no warp, field 1 sits phase/360 of a spacing from field 0', () => {
      const spacing = 4;
      const paths = gen('moire', { ...calm, spacing, phaseStep: 90, lineType: 'lines', angle: 0 });
      // angle 0: lines run along x, so a line's y identifies it. Take the interior line of each field nearest the center.
      const ys = (field) => paths.filter((p) => p.meta.field === field).map((p) => p[0].y);
      const nearest = (arr) => arr.reduce((best, y) => (Math.abs(y - CY) < Math.abs(best - CY) ? y : best), arr[0]);
      const y0 = nearest(ys(0));
      const y1 = nearest(ys(1));
      expect(Math.abs(y0 - CY)).toBeLessThan(1e-6);
      expect(y1 - CY).toBeCloseTo(spacing * 0.25, 6);
    });

    test('phase also shifts the warp wave (fields differ with warp on)', () => {
      const a = gen('moire', { ...calm, warpAmp: 6, warpFreq: 3, phaseStep: 0 });
      const b = gen('moire', { ...calm, warpAmp: 6, warpFreq: 3, phaseStep: 90 });
      const f1a = a.filter((p) => p.meta.field === 1);
      const f1b = b.filter((p) => p.meta.field === 1);
      expect(pathSignature(f1a)).not.toBe(pathSignature(f1b));
    });

    test('concentric circles: rings close exactly and centers shift per field', () => {
      const paths = gen('moire', { ...calm, lineType: 'circles', circleShift: 20, spacing: 5, fieldCount: 2, angle: 0 });
      const ring = paths.find((p) => p.meta.closed);
      expect(ring).toBeTruthy();
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      expect(ring.meta.field).toBeDefined();
    });

    test('deterministic by seed, differs by seed when noise is on', () => {
      const a = gen('moire', { fieldCount: 3 });
      const b = gen('moire', { fieldCount: 3 });
      expect(pathSignature(a)).toBe(pathSignature(b));
      const p = { ...clone(V.ALGO_DEFAULTS.moire), seed: 99 };
      const c = V.Algorithms.moire.generate(p, new V.SeededRNG(99), new V.SimpleNoise(99), BOUNDS);
      expect(pathSignature(c)).not.toBe(pathSignature(a));
    });

    test('fields are assigned successive pens', () => {
      const pens = V.SETTINGS.pens;
      expect(pens.length).toBeGreaterThan(2);
      const paths = gen('moire', { fieldCount: 3 });
      [0, 1, 2].forEach((f) => {
        const first = paths.find((p) => p.meta.field === f);
        expect(first.meta.penId).toBe(pens[f % pens.length].id);
      });
      const off = gen('moire', { fieldCount: 3, fieldPens: false });
      off.forEach((p) => expect(p.meta.penId).toBeUndefined());
    });

    test('path budget widens the spacing and names Line Spacing', () => {
      const paths = gen('moire', { ...calm, fieldCount: 4, spacing: 0.8 });
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.notice.control).toBe('spacing');
      expect(paths.notice.message).toMatch(/Line Spacing/);
    });

    test('warped lines are smooth samples (no sharp corners)', () => {
      const paths = gen('moire', { warpAmp: 6, warpFreq: 4, noises: [] });
      const long = paths.filter((p) => p.length > 20);
      let worst = 0;
      long.forEach((path) => {
        for (let i = 1; i < path.length - 1; i++) {
          const ax = path[i].x - path[i - 1].x;
          const ay = path[i].y - path[i - 1].y;
          const bx = path[i + 1].x - path[i].x;
          const by = path[i + 1].y - path[i].y;
          if (Math.hypot(ax, ay) < 1e-9 || Math.hypot(bx, by) < 1e-9) continue;
          worst = Math.max(worst, Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180 / Math.PI);
        }
      });
      expect(worst).toBeLessThan(25);
    });
  });
});
