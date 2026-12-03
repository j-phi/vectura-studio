/**
 * w4-creative batch d: creative-depth params for moire, wave-interference, radial-rays, marbling, conformal.
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- moire ----
{
  /**
   * w4-creative (batch d): Moire curtain creative controls.
   * Waveform, warp falloff, seeded line jitter, dashes, centre offset and circular clip.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: false };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;

  describe('w4-creative moire', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt && rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.moire)), noises: [], seed: 3, ...ov };
      return V.Algorithms.moire.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    // One horizontal field: line k sits at y = CY + k * spacing; the warp is the y deviation.
    const flat = { fieldCount: 1, angle: 0, angleStep: 0, phaseStep: 0, warpAmp: 5, warpFreq: 3, spacing: 6 };
    const deviations = (paths, line = 0, base = CY) => paths
      .filter((p) => p.meta.line === line)
      .flatMap((p) => p.map((q) => ({ x: q.x, w: q.y - base })));
    const len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);

    test('defaults: new keys exist and keep the sine warp', () => {
      const d = V.ALGO_DEFAULTS.moire;
      expect(d.warpWave).toBe('sine');
      expect(d.warpFalloff).toBe(0);
      expect(d.lineJitter).toBe(0);
      expect(d.dashLength).toBe(0);
      expect(d.centerX).toBe(0);
      expect(d.centerY).toBe(0);
      expect(d.clipShape).toBe('rect');
    });

    test('warpWave: square holds the full amplitude, triangle averages half of it', () => {
      const mean = (ws) => ws.reduce((s, q) => s + Math.abs(q.w), 0) / ws.length / 5;
      const sine = mean(deviations(gen({ ...flat })));
      const tri = mean(deviations(gen({ ...flat, warpWave: 'triangle' })));
      const sq = mean(deviations(gen({ ...flat, warpWave: 'square' })));
      const saw = deviations(gen({ ...flat, warpWave: 'saw' }));
      expect(sine).toBeCloseTo(2 / Math.PI, 1);
      expect(tri).toBeGreaterThan(0.45);
      expect(tri).toBeLessThan(0.55);
      expect(sq).toBeGreaterThan(0.95);
      expect(mean(saw)).toBeLessThan(0.56);
      expect(JSON.stringify(saw)).not.toBe(JSON.stringify(deviations(gen({ ...flat, warpWave: 'triangle' }))));
    });

    test('warpFalloff: positive keeps the warp at the centre and fades it at the edges', () => {
      const ws = deviations(gen({ ...flat, warpFalloff: 100 }));
      const maxIn = (lo, hi) => Math.max(...ws.filter((q) => Math.abs(q.x - CX) >= lo && Math.abs(q.x - CX) < hi).map((q) => Math.abs(q.w)));
      expect(maxIn(0, 25)).toBeGreaterThan(4);
      expect(maxIn(120, 200)).toBeLessThan(maxIn(0, 25) * 0.5);
      const neg = deviations(gen({ ...flat, warpFalloff: -100 }));
      const negIn = (lo, hi) => Math.max(...neg.filter((q) => Math.abs(q.x - CX) >= lo && Math.abs(q.x - CX) < hi).map((q) => Math.abs(q.w)));
      expect(negIn(0, 25)).toBeLessThan(negIn(120, 200) * 0.5);
    });

    test('lineJitter: seeded, uneven line spacing', () => {
      const base = (paths) => {
        const ys = [];
        for (let k = -6; k <= 6; k++) {
          const pts = paths.filter((p) => p.meta.line === k).flat();
          if (pts.length) ys.push(pts[0].y);
        }
        return ys;
      };
      const a = base(gen({ ...flat, warpAmp: 0, lineJitter: 80 }));
      const b = base(gen({ ...flat, warpAmp: 0, lineJitter: 80 }));
      expect(a).toEqual(b);
      const gaps = a.slice(1).map((y, i) => y - a[i]);
      const m = gaps.reduce((s, g) => s + g, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((s, g) => s + (g - m) ** 2, 0) / gaps.length);
      expect(sd).toBeGreaterThan(0.6);
      const plain = base(gen({ ...flat, warpAmp: 0 }));
      const pg = plain.slice(1).map((y, i) => y - plain[i]);
      pg.forEach((g) => expect(g).toBeCloseTo(6, 6));
    });

    test('dashLength + dashGap: lines become dashes no longer than the dash length', () => {
      const solid = gen({ ...flat });
      const dashed = gen({ ...flat, dashLength: 4, dashGap: 2 });
      expect(dashed.length).toBeGreaterThan(solid.length * 10);
      dashed.forEach((p) => expect(len(p)).toBeLessThanOrEqual(4 + 1e-6));
      const wider = gen({ ...flat, dashLength: 4, dashGap: 6 });
      expect(wider.length).toBeLessThan(dashed.length);
    });

    test('centerX / centerY: concentric rings move with the centre', () => {
      const rings = (ov) => gen({ lineType: 'circles', fieldCount: 1, warpAmp: 0, phaseStep: 0, ...ov })
        .filter((p) => p.meta.closed);
      const centroid = (p) => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length });
      const c = centroid(rings({ centerX: 30, centerY: -20 })[0]);
      expect(c.x).toBeCloseTo(CX + 30, 0);
      expect(c.y).toBeCloseTo(CY - 20, 0);
    });

    test('clipShape circle: every point inside the clip radius', () => {
      const paths = gen({ ...flat, clipShape: 'circle', clipRadius: 60 });
      expect(paths.length).toBeGreaterThan(10);
      paths.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeLessThanOrEqual(60 + 1e-6)));
      const bigger = gen({ ...flat, clipShape: 'circle', clipRadius: 90 });
      expect(Math.max(...bigger.flat().map((q) => Math.hypot(q.x - CX, q.y - CY)))).toBeGreaterThan(80);
    });
  });
}

// ---- wave-interference ----
{
  /**
   * w4-creative (batch d): Wave Interference creative controls.
   * Waveform, distance attenuation, source arrangement (ring, line, grid, random), arrangement rotation,
   * seeded placement jitter and a circular clip.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false };
  const CX = 20 + 170 / 2;
  const CY = 20 + 257 / 2;

  describe('w4-creative waveInterference', () => {
    let rt;
    let V;
    let WI;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
      WI = V.AlgorithmRegistry.waveInterference;
    });
    afterAll(() => rt && rt.cleanup());

    const params = (ov = {}) => ({ ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.waveInterference)), seed: 5, resolution: 90, ...ov });
    const gen = (ov = {}) => V.Algorithms.waveInterference.generate(params(ov), new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    const sources = (ov = {}) => WI.compute(params(ov), BOUNDS).sources;

    test('defaults: new keys exist and keep the old field', () => {
      const d = V.ALGO_DEFAULTS.waveInterference;
      expect(d.waveform).toBe('sine');
      expect(d.attenuation).toBe(0);
      expect(d.arrangement).toBe('manual');
      expect(d.arrangeRotation).toBe(0);
      expect(d.placementJitter).toBe(0);
      expect(d.clipShape).toBe('rect');
    });

    test('waveform: triangle is piecewise linear, square is flat-topped, geometry changes', () => {
      const W = WI.WAVEFORMS;
      expect(W.sine(0)).toBe(1);
      expect(W.triangle(0)).toBeCloseTo(1, 9);
      expect(W.triangle(Math.PI / 4)).toBeCloseTo(0.5, 9);
      expect(W.triangle(Math.PI / 2)).toBeCloseTo(0, 9);
      expect(W.square(0.5)).toBeGreaterThan(0.95);
      expect(W.square(Math.PI - 0.5)).toBeLessThan(-0.95);
      expect(W.saw(0)).toBeCloseTo(1, 9);
      expect(W.saw(Math.PI)).toBeCloseTo(0, 9);
      const sine = gen();
      ['triangle', 'square', 'saw'].forEach((w) => {
        expect(JSON.stringify(gen({ waveform: w }))).not.toBe(JSON.stringify(sine));
      });
    });

    test('attenuation: the field fades with distance from the source', () => {
      const ov = { sourceCount: 2, s1x: 50, s1y: 50, s2x: 50, s2y: 50, s2phase: 0, s1phase: 0, s1wavelength: 38, s2wavelength: 38 };
      const near = (o) => Math.abs(WI.sampleField(params(o), BOUNDS, CX, CY));
      const ray = Array.from({ length: 50 }, (_, k) => 120 + k);
      const far = (o) => Math.max(...ray.map((d) => Math.abs(WI.sampleField(params(o), BOUNDS, CX + 0.6 * d, CY + 0.8 * d))));
      expect(far(ov) / near(ov)).toBeGreaterThan(0.9);
      const att = { ...ov, attenuation: 80 };
      expect(far(att) / near(att)).toBeLessThan(0.5);
    });

    test('arrangement ring: sources equally spaced on a circle', () => {
      const s = sources({ sourceCount: 5, arrangement: 'ring', arrangeRadius: 60 });
      const r = 0.6 * Math.min(170, 257) / 2;
      s.forEach((q) => expect(Math.hypot(q.px - CX, q.py - CY)).toBeCloseTo(r, 6));
      const ang = s.map((q) => Math.atan2(q.py - CY, q.px - CX));
      for (let i = 1; i < ang.length; i++) {
        const d = ((ang[i] - ang[i - 1]) + Math.PI * 4) % (Math.PI * 2);
        expect(d).toBeCloseTo((Math.PI * 2) / 5, 6);
      }
    });

    test('arrangement line and grid', () => {
      const line = sources({ sourceCount: 4, arrangement: 'line', arrangeRadius: 80 });
      line.forEach((q) => expect(q.py).toBeCloseTo(CY, 6));
      expect(new Set(line.map((q) => q.px.toFixed(3))).size).toBe(4);
      const rot = sources({ sourceCount: 4, arrangement: 'line', arrangeRadius: 80, arrangeRotation: 90 });
      rot.forEach((q) => expect(q.px).toBeCloseTo(CX, 6));
      const grid = sources({ sourceCount: 4, arrangement: 'grid', arrangeRadius: 60 });
      expect(new Set(grid.map((q) => q.px.toFixed(3))).size).toBe(2);
      expect(new Set(grid.map((q) => q.py.toFixed(3))).size).toBe(2);
    });

    test('arrangement random: seeded and inside the drawable area', () => {
      const a = sources({ sourceCount: 6, arrangement: 'random' });
      expect(sources({ sourceCount: 6, arrangement: 'random' })).toEqual(a);
      expect(sources({ sourceCount: 6, arrangement: 'random', seed: 99 })).not.toEqual(a);
      a.forEach((q) => {
        expect(q.px).toBeGreaterThanOrEqual(20);
        expect(q.px).toBeLessThanOrEqual(190);
        expect(q.py).toBeGreaterThanOrEqual(20);
        expect(q.py).toBeLessThanOrEqual(277);
      });
    });

    test('arrangeRotation in manual mode turns the sources about the centre', () => {
      const a = sources();
      const b = sources({ arrangeRotation: 90 });
      a.forEach((q, i) => {
        expect(Math.hypot(b[i].px - CX, b[i].py - CY)).toBeCloseTo(Math.hypot(q.px - CX, q.py - CY), 6);
        expect(b[i].px - CX).toBeCloseTo(-(q.py - CY), 6);
      });
    });

    test('placementJitter: seeded nudge bounded by the jitter radius', () => {
      const a = sources();
      const b = sources({ placementJitter: 10 });
      expect(sources({ placementJitter: 10 })).toEqual(b);
      const lim = 0.1 * Math.min(170, 257);
      let moved = 0;
      a.forEach((q, i) => {
        const d = Math.hypot(b[i].px - q.px, b[i].py - q.py);
        expect(d).toBeLessThanOrEqual(lim + 1e-6);
        if (d > 0.5) moved += 1;
      });
      expect(moved).toBeGreaterThan(0);
    });

    test('clipShape circle: every contour point inside the clip radius', () => {
      const paths = gen({ clipShape: 'circle', clipRadius: 60 });
      expect(paths.length).toBeGreaterThan(5);
      paths.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeLessThanOrEqual(60 + 1e-6)));
    });
  });
}

// ---- radial-rays ----
{
  /**
   * w4-creative (batch d): Radial Rays creative controls.
   * Seeded length and angle jitter, ray dropout, wedge (spike) ray shape, and a lobed length envelope.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: false };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;

  describe('w4-creative radialRays', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt && rt.cleanup());

    const base = { ringCount: 1, spokeCount: 72, haloRings: 0, noises: [], tilt: 0, rayLength: 20, holeRadius: 20, stagger: 0 };
    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.radialRays)), seed: 4, ...base, ...ov };
      return V.Algorithms.radialRays.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS).filter((q) => q.meta.kind === 'ray');
    };
    const rLen = (p) => Math.hypot(p[p.length - 1].x - p[0].x, p[p.length - 1].y - p[0].y);
    const angleOf = (p) => Math.atan2(p[0].x - CX, -(p[0].y - CY));

    test('defaults: new keys exist and are off', () => {
      const d = V.ALGO_DEFAULTS.radialRays;
      expect(d.lengthJitter).toBe(0);
      expect(d.angleJitter).toBe(0);
      expect(d.rayDropout).toBe(0);
      expect(d.rayShape).toBe('line');
      expect(d.lobeCount).toBe(0);
    });

    test('lengthJitter: seeded ragged lengths, never longer than the nominal ray', () => {
      const plain = gen();
      plain.forEach((p) => expect(rLen(p)).toBeCloseTo(20, 6));
      const a = gen({ lengthJitter: 70 });
      expect(gen({ lengthJitter: 70 })).toEqual(a);
      const lens = a.map(rLen);
      lens.forEach((l) => expect(l).toBeLessThanOrEqual(20 + 1e-6));
      expect(Math.min(...lens)).toBeLessThan(10);
      expect(Math.max(...lens)).toBeGreaterThan(17);
    });

    test('angleJitter: rays leave the even angular grid', () => {
      const pitch = (Math.PI * 2) / 72;
      const offGrid = (paths) => paths.map((p) => {
        const a = angleOf(p) / pitch;
        return Math.abs(a - Math.round(a));
      });
      offGrid(gen()).forEach((d) => expect(d).toBeLessThan(1e-6));
      const off = offGrid(gen({ angleJitter: 80 }));
      expect(Math.max(...off)).toBeGreaterThan(0.2);
    });

    test('rayDropout: about that share of rays is removed (seeded)', () => {
      const n = gen({ spokeCount: 360, rayDropout: 50 }).length;
      expect(n).toBeGreaterThan(360 * 0.35);
      expect(n).toBeLessThan(360 * 0.65);
      expect(gen({ spokeCount: 360, rayDropout: 50 }).length).toBe(n);
    });

    test('rayShape wedge: closed triangles with the set base width', () => {
      const w = gen({ rayShape: 'wedge', wedgeWidth: 3 });
      expect(w.length).toBe(72);
      w.forEach((p) => {
        expect(p.length).toBe(4);
        expect(p[0]).toEqual(p[3]);
        expect(p.meta.closed).toBe(true);
        expect(Math.hypot(p[2].x - p[0].x, p[2].y - p[0].y)).toBeCloseTo(3, 6);
      });
      const wide = gen({ rayShape: 'wedge', wedgeWidth: 6 });
      expect(Math.hypot(wide[0][2].x - wide[0][0].x, wide[0][2].y - wide[0][0].y)).toBeCloseTo(6, 6);
    });

    test('lobeCount + lobeDepth: ray length follows a lobed envelope', () => {
      const lens = gen({ lobeCount: 5, lobeDepth: 50 }).map(rLen);
      expect(Math.max(...lens)).toBeCloseTo(20, 3);
      expect(Math.min(...lens)).toBeCloseTo(10, 0);
      const deeper = gen({ lobeCount: 5, lobeDepth: 80 }).map(rLen);
      expect(Math.min(...deeper)).toBeCloseTo(4, 0);
    });
  });
}

// ---- marbling ----
{
  /**
   * w4-creative (batch d): Marbling creative controls.
   * Ring spacing bias, seeded drop wobble (with lobe count), artwork rotation and scale, mirror symmetry
   * and a circular tray clip.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: false };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;

  describe('w4-creative marbling', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt && rt.cleanup());

    const drop = (x = 0, y = 0) => [{ type: 'drop', x, y, radius: 40, rings: 4 }];
    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.marbling)), seed: 2, gestures: drop(), ...ov };
      return V.Algorithms.marbling.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const radii = (p, cx = CX, cy = CY) => p.map((q) => Math.hypot(q.x - cx, q.y - cy));
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const centroid = (p) => ({ x: mean(p.map((q) => q.x)), y: mean(p.map((q) => q.y)) });

    test('defaults: new keys exist and are neutral', () => {
      const d = V.ALGO_DEFAULTS.marbling;
      expect(d.ringBias).toBe(1);
      expect(d.dropWobble).toBe(0);
      expect(d.artRotation).toBe(0);
      expect(d.artScale).toBe(100);
      expect(d.symmetry).toBe('none');
      expect(d.trayShape).toBe('none');
    });

    test('ringBias: rings crowd toward the rim (>1) or the centre (<1)', () => {
      const inner = (ov) => mean(radii(gen(ov).find((p) => p.meta.ring === 0)));
      expect(inner({})).toBeCloseTo(10, 1);
      expect(inner({ ringBias: 2 })).toBeCloseTo(2.5, 1);
      expect(inner({ ringBias: 0.5 })).toBeCloseTo(20, 1);
    });

    test('dropWobble + wobbleLobes: seeded lobed ink edge, rings do not cross', () => {
      const rings = gen({ dropWobble: 25, wobbleLobes: 5 });
      expect(gen({ dropWobble: 25, wobbleLobes: 5 })).toEqual(rings);
      const outer = radii(rings.find((p) => p.meta.ring === 3)).slice(0, -1);
      expect(Math.max(...outer) / Math.min(...outer)).toBeGreaterThan(1.4);
      // Count local maxima of the outer ring radius: one per lobe.
      let peaks = 0;
      for (let i = 0; i < outer.length; i++) {
        const a = outer[(i - 1 + outer.length) % outer.length];
        const c = outer[(i + 1) % outer.length];
        if (outer[i] > a && outer[i] >= c) peaks += 1;
      }
      expect(peaks).toBe(5);
      const three = radii(gen({ dropWobble: 25, wobbleLobes: 3 }).find((p) => p.meta.ring === 3)).slice(0, -1);
      let p3 = 0;
      for (let i = 0; i < three.length; i++) {
        if (three[i] > three[(i - 1 + three.length) % three.length] && three[i] >= three[(i + 1) % three.length]) p3 += 1;
      }
      expect(p3).toBe(3);
    });

    test('artRotation + artScale: the artwork turns and scales about the page centre', () => {
      const [ring] = gen({ gestures: drop(40, 0) }).filter((p) => p.meta.ring === 3);
      const c0 = centroid(ring);
      expect(c0.x).toBeCloseTo(CX + 40, 0);
      const [rot] = gen({ gestures: drop(40, 0), artRotation: 90 }).filter((p) => p.meta.ring === 3);
      const c1 = centroid(rot);
      expect(c1.x).toBeCloseTo(CX, 0);
      expect(c1.y).toBeCloseTo(CY + 40, 0);
      const [half] = gen({ artScale: 50 }).filter((p) => p.meta.ring === 3);
      expect(mean(radii(half))).toBeCloseTo(20, 0);
    });

    test('artOffsetX / artOffsetY: the artwork moves before symmetry copies are made', () => {
      expect(V.ALGO_DEFAULTS.marbling.artOffsetX).toBe(0);
      expect(V.ALGO_DEFAULTS.marbling.artOffsetY).toBe(0);
      const [moved] = gen({ artOffsetX: 50, artOffsetY: -15 }).filter((p) => p.meta.ring === 3);
      const c = centroid(moved);
      expect(c.x).toBeCloseTo(CX + 50, 0);
      expect(c.y).toBeCloseTo(CY - 15, 0);
      const pair = gen({ artOffsetX: 50, symmetry: 'x' }).filter((p) => p.meta.ring === 3).map(centroid);
      expect(pair.map((q) => Math.round(q.x - CX)).sort((a, b) => a - b)).toEqual([-50, 50]);
    });

    test('symmetry: mirrored copies about the page centre', () => {
      const one = gen({ gestures: drop(40, 20) });
      const x = gen({ gestures: drop(40, 20), symmetry: 'x' });
      expect(x.length).toBe(one.length * 2);
      const mirrored = x.filter((p) => p.meta.mirror);
      expect(mirrored.length).toBe(one.length);
      expect(centroid(mirrored[mirrored.length - 1]).x).toBeCloseTo(CX - 40, 0);
      const xy = gen({ gestures: drop(40, 20), symmetry: 'xy' });
      expect(xy.length).toBe(one.length * 4);
      const rot = gen({ gestures: drop(40, 20), symmetry: 'rot3' });
      expect(rot.length).toBe(one.length * 3);
    });

    test('trayShape circle: every point inside the tray', () => {
      const paths = gen({ gestures: drop(30, 0), trayShape: 'circle', trayRadius: 45 });
      expect(paths.length).toBeGreaterThan(0);
      paths.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - CX, q.y - CY)).toBeLessThanOrEqual(45 + 1e-6)));
      const clippedOpen = paths.filter((p) => !p.meta.closed);
      expect(clippedOpen.length).toBeGreaterThan(0);
    });
  });
}

// ---- conformal ----
{
  /**
   * w4-creative (batch d): Conformal Grid creative controls.
   * Two new maps (Joukowski airfoil, sine), airfoil camber and thickness, dashed / dotted grid lines,
   * seeded dash jitter and stretch-scaled dashes.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, truncate: false };
  const CX = BOUNDS.width / 2;
  const CY = BOUNDS.height / 2;

  describe('w4-creative conformal', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt && rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.conformal)), seed: 6, familyPens: false, ...ov };
      return V.Algorithms.conformal.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);
    const bbox = (paths) => {
      const pts = paths.flat();
      return {
        minY: Math.min(...pts.map((q) => q.y)), maxY: Math.max(...pts.map((q) => q.y)),
      };
    };

    test('defaults: new keys exist and keep solid lines', () => {
      const d = V.ALGO_DEFAULTS.conformal;
      expect(d.lineStyle).toBe('solid');
      expect(d.dashJitter).toBe(0);
      expect(d.dashScale).toBe('fixed');
      expect(d.airfoilCamber).toBe(0.1);
      expect(d.airfoilThickness).toBe(0.12);
    });

    test('joukowski: airfoil rings; zero camber is mirror symmetric, camber breaks it', () => {
      const ov = { mapType: 'joukowski', clip: 'page', scale: 30, vLines: 0 };
      const sym = bbox(gen({ ...ov, airfoilCamber: 0 }));
      expect(Math.abs((sym.minY + sym.maxY) / 2 - CY)).toBeLessThan(0.5);
      const cam = gen({ ...ov, airfoilCamber: 0.25 });
      expect(cam.length).toBeGreaterThan(5);
      cam.flat().forEach((q) => { expect(Number.isFinite(q.x)).toBe(true); expect(Number.isFinite(q.y)).toBe(true); });
      const b = bbox(cam);
      expect(Math.abs((b.minY + b.maxY) / 2 - CY)).toBeGreaterThan(1);
      // Thickness changes the innermost (airfoil) ring.
      const thin = gen({ ...ov, airfoilThickness: 0.05 }).find((p) => p.meta.family === 'u' && p.meta.line === 0);
      const fat = gen({ ...ov, airfoilThickness: 0.3 }).find((p) => p.meta.family === 'u' && p.meta.line === 0);
      const h = (p) => Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y));
      expect(h(fat)).toBeGreaterThan(h(thin) * 1.5);
    });

    test('sine map: constant-v lines are ellipses x^2/cosh^2 v + y^2/sinh^2 v = 1', () => {
      const paths = gen({ mapType: 'sine', clip: 'page', scale: 20, extent: 1.5, uLines: 4, vLines: 6, focusDensity: 0 });
      expect(paths.length).toBeGreaterThan(4);
      // Family 'u' holds u fixed and sweeps v; family 'v' holds v fixed and sweeps u.
      const vLine = paths.find((p) => p.meta.family === 'v' && p.length > 20);
      const pts = vLine.map((q) => ({ x: (q.x - CX) / 20, y: (q.y - CY) / 20 }));
      // Solve sinh^2 v from the first point, check the rest.
      const s0 = pts.find((q) => Math.abs(q.y) > 0.05);
      const f = (s2) => (s0.x * s0.x) / (1 + s2) + (s0.y * s0.y) / s2 - 1;
      let lo = 1e-6; let hi = 100;
      for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
      const s2 = (lo + hi) / 2;
      pts.forEach((q) => expect((q.x * q.x) / (1 + s2) + (q.y * q.y) / s2).toBeCloseTo(1, 2));
    });

    test('lineStyle dashed / dotted: grid lines broken into short pieces', () => {
      const solid = gen();
      const dashed = gen({ lineStyle: 'dashed', lineDashLength: 3 });
      expect(dashed.length).toBeGreaterThan(solid.length * 5);
      dashed.forEach((p) => expect(len(p)).toBeLessThanOrEqual(3 + 1e-6));
      const longer = gen({ lineStyle: 'dashed', lineDashLength: 8 });
      expect(longer.length).toBeLessThan(dashed.length);
      const dotted = gen({ lineStyle: 'dotted', lineDashLength: 3 });
      dotted.forEach((p) => expect(len(p)).toBeLessThanOrEqual(0.31));
    });

    test('dashJitter: seeded nudges keep the dash count', () => {
      const ov = { output: 'dashes', clip: 'page', vLines: 0 };
      const plain = gen(ov);
      const a = gen({ ...ov, dashJitter: 60 });
      expect(gen({ ...ov, dashJitter: 60 })).toEqual(a);
      expect(a.length).toBeGreaterThan(plain.length * 0.8);
      expect(JSON.stringify(a)).not.toBe(JSON.stringify(plain));
    });

    test('dashScale stretch: dash length follows the local grid stretch', () => {
      const ov = { output: 'dashes', clip: 'page', vLines: 0, mapType: 'logPolar' };
      const fixed = gen(ov).map(len);
      fixed.filter((l) => l > 0.5).forEach((l) => expect(l).toBeLessThanOrEqual(4 + 1e-6));
      const st = gen({ ...ov, dashScale: 'stretch' }).map(len).filter((l) => l > 0.05);
      expect(Math.max(...st) / Math.min(...st)).toBeGreaterThan(3);
    });
  });
}
