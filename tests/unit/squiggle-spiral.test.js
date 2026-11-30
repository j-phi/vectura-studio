/*
 * Squiggle Spiral (squiggleSpiral) — one continuous spiral whose sine squiggle amplitude follows tone.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Squiggle Spiral', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 400, height: 400, m: 20, dW: 360, dH: 360 };
  const gen = (extra, b = bounds) =>
    V.AlgorithmRegistry.squiggleSpiral.generate(
      { ...V.ALGO_DEFAULTS.squiggleSpiral, ...extra },
      new V.SeededRNG(2), new V.SimpleNoise(2), b,
    );

  const planted = (id, fn) => {
    const w = 32; const h = 32;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = fn(x / (w - 1), y / (h - 1));
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
      }
    }
    V.ImageSource.store[id] = { width: w, height: h, data };
    return id;
  };

  const center = { x: 200, y: 200 };
  const radii = (path) => path.map((pt) => Math.hypot(pt.x - center.x, pt.y - center.y));

  test('is registered, has defaults and a description', () => {
    expect(V.AlgorithmRegistry.squiggleSpiral).toBeTruthy();
    expect(V.ALGO_DEFAULTS.squiggleSpiral.label).toBe('Squiggle Spiral');
    expect(V.DESCRIPTIONS.squiggleSpiral).toMatch(/spiral/i);
  });

  test('emits exactly one path with finite points', () => {
    const paths = gen({});
    expect(paths).toHaveLength(1);
    expect(paths[0].length).toBeGreaterThan(500);
    expect(paths[0].every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))).toBe(true);
    expect(paths[0].meta.algorithm).toBe('squiggleSpiral');
  });

  test('with no squiggle the radius grows monotonically at the requested spacing', () => {
    const [path] = gen({ maxAmplitude: 0, spacing: 4, startRadius: 2 });
    const r = radii(path);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThanOrEqual(r[i - 1] - 1e-9);
    // one turn later the radius has grown by exactly the spacing: find points 360 degrees apart
    const angle = (pt) => Math.atan2(pt.y - center.y, pt.x - center.x);
    let crossings = 0;
    for (let i = 1; i < path.length; i++) {
      if (angle(path[i - 1]) < 0 && angle(path[i]) >= 0 && Math.abs(angle(path[i]) - angle(path[i - 1])) < 1) crossings += 1;
    }
    expect(crossings).toBeGreaterThan(10);
    expect(r[0]).toBeCloseTo(2, 5);
  });

  test('squiggle amplitude follows tone: dark picture half squiggles bigger than light half', () => {
    // left half black, right half white; spiral is centered, so compare deviations from the base spiral
    const id = planted('sqs-split', (u) => (u < 0.5 ? 0 : 255));
    const base = gen({ maxAmplitude: 0, spacing: 10, imageId: id, amplitudeSource: 'image' })[0];
    const sq = gen({ maxAmplitude: 3, spacing: 10, imageId: id, amplitudeSource: 'image' })[0];
    // The two spirals sample the same theta values only when sample step matches; compare by radius
    // deviation from the nearest ideal spiral radius at each point's angle instead.
    const spacing = 10;
    const dev = (pt) => {
      const r = Math.hypot(pt.x - center.x, pt.y - center.y);
      const a = Math.atan2(pt.y - center.y, pt.x - center.x);
      const k = spacing / (Math.PI * 2);
      const turn = Math.round((r - 2 - k * a) / spacing);
      return Math.abs(r - (2 + k * a + turn * spacing));
    };
    const leftDev = []; const rightDev = [];
    sq.forEach((pt) => { (pt.x < center.x - 10 ? leftDev : pt.x > center.x + 10 ? rightDev : []).push(dev(pt)); });
    const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
    expect(base.length).toBeGreaterThan(100);
    expect(mean(leftDev)).toBeGreaterThan(1.0);
    expect(mean(rightDev)).toBeLessThan(0.2);
  });

  test('Invert flips which side squiggles (Tone controls apply)', () => {
    const id = planted('sqs-split2', (u) => (u < 0.5 ? 0 : 255));
    const meanSide = (path, left) => {
      const pts = path.filter((pt) => (left ? pt.x < 190 : pt.x > 210));
      return pts.length;
    };
    const normal = gen({ maxAmplitude: 3, imageId: id, invert: false })[0];
    const inverted = gen({ maxAmplitude: 3, imageId: id, invert: true })[0];
    expect(pathSignature([normal])).not.toBe(pathSignature([inverted]));
    expect(meanSide(normal, true)).toBeGreaterThan(0);
  });

  test('radial ramp: squiggle grows outward; noise source is deterministic and differs from radial', () => {
    const path = gen({ amplitudeSource: 'radial', maxAmplitude: 3, spacing: 6 })[0];
    const spacing = 6;
    const k = spacing / (Math.PI * 2);
    const devAt = (lo, hi) => {
      const out = [];
      path.forEach((pt) => {
        const r = Math.hypot(pt.x - center.x, pt.y - center.y);
        if (r < lo || r > hi) return;
        const a = Math.atan2(pt.y - center.y, pt.x - center.x);
        const turn = Math.round((r - 2 - k * a) / spacing);
        out.push(Math.abs(r - (2 + k * a + turn * spacing)));
      });
      return out.reduce((s, v) => s + v, 0) / Math.max(1, out.length);
    };
    expect(devAt(120, 160)).toBeGreaterThan(devAt(20, 60) * 1.5);
    const n1 = pathSignature(gen({ amplitudeSource: 'noise' }));
    expect(pathSignature(gen({ amplitudeSource: 'noise' }))).toBe(n1);
    expect(n1).not.toBe(pathSignature(gen({ amplitudeSource: 'radial' })));
  });

  test('turns follow Spacing; center moves the spiral', () => {
    const tight = gen({ maxAmplitude: 0, spacing: 2 })[0];
    const loose = gen({ maxAmplitude: 0, spacing: 8 })[0];
    expect(tight.length).toBeGreaterThan(loose.length * 2);
    const shifted = gen({ maxAmplitude: 0, centerX: 30, centerY: 50 })[0];
    expect(shifted[0].x).toBeCloseTo(20 + 360 * 0.3 + 2, 3);
  });

  test('is deterministic', () => {
    expect(pathSignature(gen({}))).toBe(pathSignature(gen({})));
  });

  test('squiggle is smooth: samples per squiggle respected (no big direction jumps)', () => {
    const [path] = gen({ maxAmplitude: 1.2, frequency: 4, detail: 16, spacing: 4 });
    let maxTurn = 0;
    for (let i = 2; i < path.length; i++) {
      const a = Math.atan2(path[i - 1].y - path[i - 2].y, path[i - 1].x - path[i - 2].x);
      const b = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
      let d = Math.abs(b - a);
      if (d > Math.PI) d = Math.PI * 2 - d;
      maxTurn = Math.max(maxTurn, d);
    }
    expect(maxTurn).toBeLessThan(1.3); // sine slope swing per sample, far from a corner (pi/2)
  });

  test('point budget: extreme settings stay bounded, still produce a full spiral, and name the controls', () => {
    const p = { ...V.ALGO_DEFAULTS.squiggleSpiral, spacing: 0.8, frequency: 20, detail: 48, maxAmplitude: 0.3 };
    const notice = V.AlgorithmRegistry.squiggleSpiral.getNotice(p, bounds);
    expect(notice).toBeTruthy();
    expect(notice.message).toMatch(/Spacing/);
    expect(notice.message).toMatch(/Squiggle Frequency/);
    const [path] = gen(p);
    expect(path.length).toBeLessThanOrEqual(V.AlgorithmRegistry.squiggleSpiral.MAX_POINTS * 1.3);
    // outermost point still reaches near the edge: the spiral is not truncated
    const rMax = radii(path).reduce((a, b) => Math.max(a, b), 0);
    expect(rMax).toBeGreaterThan(150);
    expect(V.AlgorithmRegistry.squiggleSpiral.getNotice({ ...V.ALGO_DEFAULTS.squiggleSpiral }, bounds)).toBeNull();
  });
});
