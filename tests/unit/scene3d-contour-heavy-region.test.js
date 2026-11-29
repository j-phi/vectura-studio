/**
 * Contour (region) fill on heavy input — boolean/CSG output and dense imported
 * meshes — must not hang or flood the console. Counts calls instead of timing
 * so it is immune to a congested CI box.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('contour fill on heavy regions', () => {
  let runtime; let V; let GU; let M; let FBreal;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura; GU = V.GeometryUtils; M = V.Scene3D.Mappers; FBreal = V.FillBoolean;
  });
  afterAll(() => runtime.cleanup());

  const circle = (n, r, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    return { x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r };
  });

  // A boolean stand-in whose union always fails the way polygon-clipping does.
  const failingBoolean = () => {
    let unions = 0; let pending = null;
    return {
      get unions() { return unions; },
      union: () => { unions += 1; pending = { op: 'union' }; return []; },
      difference: (a) => a,
      intersection: () => [],
      xor: () => [],
      consumeLastOpError: () => { const e = pending; pending = null; return e; },
    };
  };
  const mp = (ring) => [[ring.map((p) => [p.x, p.y]).concat([[ring[0].x, ring[0].y]])]];

  it('a heavy boundary gives up after two failed rungs; a small one still runs all five', () => {
    const heavy = failingBoolean();
    GU.insetMultiPolygon(mp(circle(400, 40)), 2, { boolean: heavy });
    const small = failingBoolean();
    GU.insetMultiPolygon(mp(circle(24, 40)), 2, { boolean: small });
    // Each rung makes one band union per ring.
    expect(heavy.unions).toBeLessThanOrEqual(2 * 2);
    expect(small.unions).toBeGreaterThanOrEqual(5);
  });

  it('a boolean failure does not replay the inset at every halved spacing', () => {
    const fb = failingBoolean();
    const real = V.FillBoolean;
    V.FillBoolean = { ...real, ...fb, consumeLastOpError: fb.consumeLastOpError };
    try {
      M.regionFill('contour', [circle(400, 40)], { spacing: 6 });
    } finally { V.FillBoolean = real; }
    // Without the bail: 7 attempts x up to 5 rungs. With it: one attempt, 2 rungs.
    expect(fb.unions).toBeLessThanOrEqual(4);
  });

  it('a micro-triangle (dense mesh face) is returned as its boundary without the boolean inset', () => {
    const spy = jest_like(GU, 'insetMultiPolygon');
    try {
      const tri = [{ x: 0, y: 0 }, { x: 0.4, y: 0 }, { x: 0.1, y: 0.3 }];
      const out = M.regionFill('contour', [tri], { spacing: 3 });
      expect(out.length).toBe(1);
      expect(out[0].length).toBe(4); // closed boundary only
      expect(spy.calls).toBe(0);
    } finally { spy.restore(); }
  });

  it('a roomy triangle still takes the boolean inset (ordinary output unchanged)', () => {
    const tri = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 30, y: 50 }];
    const out = M.regionFill('contour', [tri], { spacing: 3 });
    expect(out.length).toBeGreaterThan(3);
  });

  it('polygon-clipping failures warn once per window, not once per failure', () => {
    const pc = runtime.window.polygonClipping;
    const orig = pc.union;
    const warn = console.warn;
    const calls = [];
    console.warn = (...a) => calls.push(a);
    FBreal.resetOpWarnings();
    pc.union = () => { throw new Error('boom'); };
    try {
      for (let i = 0; i < 25; i++) FBreal.union([[[[0, 0], [1, 0], [1, 1], [0, 0]]]], [[[[0, 0], [2, 0], [2, 2], [0, 0]]]]);
    } finally { pc.union = orig; console.warn = warn; }
    expect(calls.length).toBe(1);
  });
});

function jest_like(obj, key) {
  const orig = obj[key];
  const s = { calls: 0, restore: () => { obj[key] = orig; } };
  obj[key] = (...a) => { s.calls += 1; return orig(...a); };
  return s;
}
