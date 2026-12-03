/**
 * w4-creative batch b: creative-depth params for curveShape, stitch.
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- curveShape ----
{
  /**
   * w4-creative: Curve Shape creative-depth controls (kinds, echo, ring array, outline modulation,
   * composition). Each new control opens a distinct look; the factory star stays byte-identical
   * (tests/unit/creative-params-default-guard.test.js).
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;
  const R = (BOUNDS.height - BOUNDS.m * 2) * 0.5 * 0.7;

  describe('w4-creative: curveShape', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.curveShape)), ...ov, seed: 1 };
      return V.Algorithms.curveShape.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const dist = (q, x = CX, y = CY) => Math.hypot(q.x - x, q.y - y);
    const radii = (path) => path.map((q) => dist(q));
    const bbox = (paths) => {
      const pts = paths.flat();
      const xs = pts.map((q) => q.x); const ys = pts.map((q) => q.y);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), x0: Math.min(...xs), x1: Math.max(...xs) };
    };
    const centroid = (path) => {
      const pts = path.slice(0, -1);
      return { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length };
    };

    test('every new key has an ALGO_DEFAULTS value', () => {
      const d = V.ALGO_DEFAULTS.curveShape;
      ['cornerRound', 'sfM', 'sfN1', 'sfN2', 'sfN3', 'toothDepth', 'echoCount', 'echoEndSize', 'echoTwist',
        'echoDriftX', 'echoDriftY', 'echoMorph', 'spiralPath', 'ringCount', 'ringRadius', 'ringOrient',
        'rippleAmp', 'rippleFreq', 'wobble', 'wobbleScale', 'variationSeed', 'copyJitter', 'aspect', 'skew']
        .forEach((k) => expect(d[k]).not.toBeUndefined());
    });

    test('polygon kind: n straight sides, every vertex on the outer radius', () => {
      const [path] = gen({ kind: 'polygon', points: 6 });
      expect(path.meta.straight).toBe(true);
      expect(path.meta.closed).toBe(true);
      expect(path).toHaveLength(7);
      radii(path).forEach((d) => expect(d).toBeCloseTo(R, 6));
    });

    test('corner roundness pulls star tips inside the outer radius and drops the straight flag', () => {
      const [sharp] = gen({ kind: 'star' });
      const [round] = gen({ kind: 'star', cornerRound: 0.6 });
      expect(round.meta.straight).toBeUndefined();
      expect(round.meta.closed).toBe(true);
      expect(round.length).toBeGreaterThan(sharp.length);
      expect(Math.max(...radii(round))).toBeLessThan(R * 0.95);
    });

    test('superformula kind: closed, max radius normalized to Size, m sets the lobe count', () => {
      const lobes = (path) => {
        const r = radii(path.slice(0, -1));
        let peaks = 0;
        for (let i = 0; i < r.length; i++) {
          const a = r[(i - 1 + r.length) % r.length]; const b = r[(i + 1) % r.length];
          if (r[i] > a && r[i] >= b && r[i] > R * 0.8) peaks += 1;
        }
        return peaks;
      };
      const [p5] = gen({ kind: 'superformula', sfM: 5, sfN1: 0.5, sfN2: 0.5, sfN3: 0.5 });
      const [p8] = gen({ kind: 'superformula', sfM: 8, sfN1: 0.5, sfN2: 0.5, sfN3: 0.5 });
      expect(p5.meta.closed).toBe(true);
      expect(Math.max(...radii(p5))).toBeCloseTo(R, 3);
      expect(lobes(p5)).toBe(5);
      expect(lobes(p8)).toBe(8);
      // n1, n2, n3 each reshape it.
      const base = gen({ kind: 'superformula' });
      expect(gen({ kind: 'superformula', sfN1: 3 })).not.toEqual(base);
      expect(gen({ kind: 'superformula', sfN2: 3 })).not.toEqual(base);
      expect(gen({ kind: 'superformula', sfN3: 3 })).not.toEqual(base);
    });

    test('gear kind: teeth on the outer radius, roots at 1 - Tooth Depth', () => {
      const [g] = gen({ kind: 'gear', points: 12, toothDepth: 0.25 });
      expect(g.meta.straight).toBe(true);
      const r = radii(g);
      expect(Math.max(...r)).toBeCloseTo(R, 6);
      expect(Math.min(...r)).toBeCloseTo(R * 0.75, 6);
      expect(g.length).toBe(12 * 4 + 1);
      const [deep] = gen({ kind: 'gear', points: 12, toothDepth: 0.5 });
      expect(Math.min(...radii(deep))).toBeCloseTo(R * 0.5, 6);
    });

    test('echo: N concentric copies shrinking to End Size', () => {
      const paths = gen({ echoCount: 5, echoEndSize: 20 });
      expect(paths).toHaveLength(5);
      expect(Math.max(...radii(paths[0]))).toBeCloseTo(R, 6);
      expect(Math.max(...radii(paths[4]))).toBeCloseTo(R * 0.2, 6);
      expect(gen({ echoCount: 5, echoEndSize: 60 })).not.toEqual(paths);
    });

    test('echo twist rotates each copy further', () => {
      const paths = gen({ echoCount: 4, echoEndSize: 100, echoTwist: 10 });
      const tipAngle = (path) => Math.atan2(path[0].x - CX, -(path[0].y - CY)) * 180 / Math.PI;
      expect(tipAngle(paths[0])).toBeCloseTo(0, 6);
      expect(tipAngle(paths[3])).toBeCloseTo(30, 6);
    });

    test('echo drift X/Y moves the last copy by the drift in mm', () => {
      const paths = gen({ echoCount: 3, echoEndSize: 100, echoDriftX: 30, echoDriftY: -20 });
      const c0 = centroid(paths[0]); const c2 = centroid(paths[2]);
      expect(c2.x - c0.x).toBeCloseTo(30, 6);
      expect(c2.y - c0.y).toBeCloseTo(-20, 6);
    });

    test('echo morph moves the star inner radius from first copy to last', () => {
      const paths = gen({ echoCount: 3, echoEndSize: 100, echoMorph: 100 });
      const innerR = (path) => dist(path[1]);
      expect(innerR(paths[0])).toBeCloseTo(R * 0.4, 6);
      expect(innerR(paths[2])).toBeCloseTo(R * 0.8, 6);
    });

    test('spiral path: one continuous open line through all echoes', () => {
      const paths = gen({ echoCount: 6, echoEndSize: 10, spiralPath: true });
      expect(paths).toHaveLength(1);
      const [line] = paths;
      expect(line.meta.closed).toBe(false);
      expect(dist(line[0])).toBeCloseTo(R, 3);
      expect(dist(line[line.length - 1])).toBeCloseTo(R * 0.1, 3);
      // no big jumps: it is one smooth line, not loops joined by long chords
      for (let i = 1; i < line.length; i++) expect(dist(line[i], line[i - 1].x, line[i - 1].y)).toBeLessThan(R * 0.25);
    });

    test('ring array: copies sit on a circle of Ring Radius around the centre', () => {
      const paths = gen({ ringCount: 6, ringRadius: 100, size: 20 });
      expect(paths).toHaveLength(6);
      const r20 = (BOUNDS.height - BOUNDS.m * 2) * 0.5 * 0.2;
      paths.forEach((p) => {
        // copy centre = midpoint of its bbox x / centroid of its tips (star is symmetric)
        const c = centroid(p);
        expect(dist(c)).toBeCloseTo(r20, 3);
      });
      expect(gen({ ringCount: 6, ringRadius: 200, size: 20 })).not.toEqual(paths);
    });

    test('ring orient turns each copy to face out from the centre', () => {
      const facing = gen({ ringCount: 4, ringRadius: 150, size: 20, ringOrient: true });
      const fixed = gen({ ringCount: 4, ringRadius: 150, size: 20, ringOrient: false });
      // right-hand copy (index 1): facing => tip points right (+x); fixed => tip points up
      const c = centroid(facing[1]);
      expect(facing[1][0].x - c.x).toBeGreaterThan(0.5);
      const c2 = centroid(fixed[1]);
      expect(fixed[1][0].y).toBeLessThan(c2.y);
    });

    test('ripple modulates the outline radius by +/- amplitude with Frequency bumps', () => {
      const [plain] = gen({ kind: 'polygon', points: 24 });
      const [rip] = gen({ kind: 'polygon', points: 24, rippleAmp: 20, rippleFreq: 8 });
      expect(rip.meta.straight).toBeUndefined();
      const r = radii(rip);
      expect(Math.max(...r)).toBeGreaterThan(R * 1.15);
      expect(Math.min(...r)).toBeLessThan(R * 0.85);
      expect(gen({ kind: 'polygon', points: 24, rippleAmp: 20, rippleFreq: 3 })).not.toEqual([rip]);
      expect(plain.length).toBe(25);
    });

    test('wobble: seeded, deterministic, changes with Variation seed and Scale', () => {
      const a = gen({ wobble: 20 });
      expect(gen({ wobble: 20 })).toEqual(a);
      expect(gen({ wobble: 20, variationSeed: 7 })).not.toEqual(a);
      expect(gen({ wobble: 20, wobbleScale: 9 })).not.toEqual(a);
      const r = radii(a[0]);
      expect(Math.max(...r)).toBeLessThan(R * 1.25);
      // each echo wobbles differently
      const echoes = gen({ wobble: 20, echoCount: 2, echoEndSize: 100 });
      expect(echoes[0]).not.toEqual(echoes[1]);
    });

    test('copy jitter varies each copy of a ring by seed', () => {
      const base = gen({ ringCount: 8, size: 15 });
      const jit = gen({ ringCount: 8, size: 15, copyJitter: 60 });
      expect(jit).toHaveLength(8);
      expect(jit).not.toEqual(base);
      expect(gen({ ringCount: 8, size: 15, copyJitter: 60, variationSeed: 3 })).not.toEqual(jit);
    });

    test('aspect squashes the width; skew shears it', () => {
      const w100 = bbox(gen({ kind: 'polygon', points: 4 })).w;
      const w50 = bbox(gen({ kind: 'polygon', points: 4, aspect: 50 })).w;
      expect(w50).toBeCloseTo(w100 / 2, 3);
      const sk = gen({ kind: 'polygon', points: 4, skew: 30 });
      expect(sk).not.toEqual(gen({ kind: 'polygon', points: 4 }));
      expect(bbox(sk).h).toBeCloseTo(bbox(gen({ kind: 'polygon', points: 4 })).h, 6);
    });

    test('factory star is untouched: one closed straight 11-vertex path', () => {
      const paths = gen();
      expect(paths).toHaveLength(1);
      expect(paths[0]).toHaveLength(11);
      expect(paths[0].meta).toEqual({ algorithm: 'curveShape', kind: 'star', straight: true, closed: true });
    });

    test('controls: new controls are registered and kind select offers the new kinds', () => {
      const defs = V.CONTROL_DEFS ? V.CONTROL_DEFS.curveShape : (V.UI && V.UI.CONTROL_DEFS || {}).curveShape;
      if (!defs) return; // control registry not loaded in this runtime
      const ids = defs.map((d) => d.id).filter(Boolean);
      ['cornerRound', 'echoCount', 'ringCount', 'rippleAmp', 'wobble', 'aspect'].forEach((k) => expect(ids).toContain(k));
      const kind = defs.find((d) => d.id === 'kind');
      expect(kind.options.map((o) => o.value)).toEqual(expect.arrayContaining(['polygon', 'superformula', 'gear']));
    });
  });
}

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
