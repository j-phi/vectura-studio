/**
 * w4-creative batch b: creative-depth params for stitch (the curveShape block left with the generator).
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- stitch ----
{
  /**
   * w4-creative: Stitch (string art) creative-depth controls: step layers, seeded jitter and drop,
   * density falloff, bowed threads and an elliptical frame. Defaults draw exactly as before.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;
  const R = (BOUNDS.height - BOUNDS.m * 2) * 0.5 * 0.9;

  describe('w4-creative: stitch', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.stitch)), ...ov, seed: 1 };
      return V.Algorithms.stitch.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const threads = (paths) => paths.filter((p) => p.meta && (p.meta.kind === 'thread'));

    test('every new key has an ALGO_DEFAULTS value', () => {
      const d = V.ALGO_DEFAULTS.stitch;
      ['stepLayers', 'threadJitter', 'threadDrop', 'densityFalloff', 'stitchSeed', 'threadBow', 'guideAspect']
        .forEach((k) => expect(d[k]).not.toBeUndefined());
    });

    test('step layers add a pass per layer at Step + 1, Step + 2, ...', () => {
      const one = threads(gen({ points: 60, step: 3 }));
      const three = threads(gen({ points: 60, step: 3, stepLayers: 3 }));
      // step 3 drops 2 zero-length threads; step 4 drops 3 (i=0,20,40); step 5 drops 4 (i=0,15,30,45)
      expect(one.length).toBe(58);
      expect(three.length).toBe(58 + 57 + 56);
      expect(V.StitchMath.estimateThreads({ points: 60, stepLayers: 3 })).toBe(180);
    });

    test('thread jitter moves thread ends off the exact step pattern, seeded', () => {
      const base = threads(gen({ points: 90 }));
      const j = threads(gen({ points: 90, threadJitter: 50 }));
      expect(j).not.toEqual(base);
      expect(threads(gen({ points: 90, threadJitter: 50 }))).toEqual(j);
      expect(threads(gen({ points: 90, threadJitter: 50, stitchSeed: 9 }))).not.toEqual(j);
      // ends stay on the guide circle
      j.forEach((t) => t.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeCloseTo(R, 6)));
    });

    test('thread drop removes about that share of threads', () => {
      const all = threads(gen({ points: 400, step: 7 })).length;
      const kept = threads(gen({ points: 400, step: 7, threadDrop: 50 })).length;
      expect(kept).toBeGreaterThan(all * 0.4);
      expect(kept).toBeLessThan(all * 0.6);
    });

    test('density falloff thins threads toward the end of the guide (positive) or the start (negative)', () => {
      const paths = threads(gen({ points: 400, step: 7, densityFalloff: 90 }));
      const n = threads(gen({ points: 400, step: 7 })).length;
      expect(paths.length).toBeLessThan(n * 0.8);
      // count threads starting on the first half vs second half of the guide (angle 0..pi vs pi..2pi; y>CY first half)
      const firstHalf = paths.filter((t) => t[0].y > CY).length;
      const secondHalf = paths.length - firstHalf;
      expect(firstHalf).toBeGreaterThan(secondHalf * 1.5);
      const neg = threads(gen({ points: 400, step: 7, densityFalloff: -90 }));
      const negFirst = neg.filter((t) => t[0].y > CY).length;
      expect(neg.length - negFirst).toBeGreaterThan(negFirst * 1.5);
    });

    test('thread bow curves each thread sideways; ends unchanged', () => {
      const straight = threads(gen({ points: 40 }));
      const bowed = threads(gen({ points: 40, threadBow: 40 }));
      expect(bowed).toHaveLength(straight.length);
      bowed.forEach((t, i) => {
        expect(t.length).toBeGreaterThan(2);
        expect(t.meta.straight).toBeUndefined();
        expect(t[0]).toEqual(straight[i][0]);
        expect(t[t.length - 1]).toEqual(straight[i][1]);
      });
      const mid = bowed[5][Math.floor(bowed[5].length / 2)];
      const a = straight[5][0]; const b = straight[5][1];
      const chordMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      expect(Math.hypot(mid.x - chordMid.x, mid.y - chordMid.y)).toBeGreaterThan(1);
    });

    test('guide aspect stretches the frame into an ellipse', () => {
      const paths = threads(gen({ points: 120, guideAspect: 50 }));
      const xs = paths.flat().map((q) => q.x - CX);
      const ys = paths.flat().map((q) => q.y - CY);
      expect(Math.max(...xs)).toBeCloseTo(R * 0.5, 3);
      expect(Math.max(...ys)).toBeCloseTo(R, 1);
    });
  });
}
