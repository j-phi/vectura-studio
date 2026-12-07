// w5 U3: per-group spacing, cross-hatch and fill style for the isoVoxel face groups (top, left, right, shadow).
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };
// A 3x3 slab with a two-high tower: visible top, left and right faces plus a ground shadow.
const CELLS = [];
for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) CELLS.push([x, y, 0]);
CELLS.push([1, 1, 1], [1, 1, 2]);

describe('isoVoxel per-group fill (spacing, cross-hatch, fill style)', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}, scene = true) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    if (scene) p._occupancyOverride = { n: 3, maxH: 3, cells: CELLS };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const base = (paths, face) => paths.filter((q) => q.meta.kind === 'hatch' && (!face || q.meta.face === face));
  const shadow = (paths) => paths.filter((q) => q.meta.kind === 'shadow');

  // Smallest gap between the distinct parallel lines of a base hatch group (angle 0 -> y, angle 90 -> x).
  const gap = (list, axis) => {
    const vals = Array.from(new Set(list.filter((q) => !q.meta.cross).map((q) => Math.round(q[0][axis] * 1000) / 1000))).sort((a, b) => a - b);
    let best = Infinity;
    for (let i = 1; i < vals.length; i++) best = Math.min(best, vals[i] - vals[i - 1]);
    return best;
  };

  // Screen-space face rhombi of the scene: every face that holds a point, with its signed inner distance (mm).
  const faceHits = (paths, pt) => {
    const { S, ox, oy } = paths.projection;
    const proj = (x, y, z) => ({ x: ox + (x - y) * Math.cos(Math.PI / 6) * S, y: oy + ((x + y) * 0.5 - z) * S });
    const occ = new Set(CELLS.map((c) => c.join(',')));
    const has = (x, y, z) => occ.has([x, y, z].join(','));
    const innerDist = (poly) => {
      let s = Infinity;
      let sgn = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const c = poly[(i + 2) % poly.length];
        if (!sgn) sgn = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0 ? 1 : -1;
        s = Math.min(s, (((b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y)) * sgn);
      }
      return s;
    };
    const hits = [];
    CELLS.forEach(([x, y, z]) => {
      const sum = x + y + z;
      if (!has(x, y, z + 1)) hits.push({ cls: 'top', sum, s: innerDist([proj(x, y, z + 1), proj(x + 1, y, z + 1), proj(x + 1, y + 1, z + 1), proj(x, y + 1, z + 1)]) });
      if (!has(x, y + 1, z)) hits.push({ cls: 'left', sum, s: innerDist([proj(x, y + 1, z), proj(x + 1, y + 1, z), proj(x + 1, y + 1, z + 1), proj(x, y + 1, z + 1)]) });
      if (!has(x + 1, y, z)) hits.push({ cls: 'right', sum, s: innerDist([proj(x + 1, y, z), proj(x + 1, y + 1, z), proj(x + 1, y + 1, z + 1), proj(x + 1, y, z + 1)]) });
    });
    return hits;
  };
  // The point shows face class `cls` (within tol of its edge) and no nearer face covers it by more than tol.
  const shows = (paths, pt, cls, tol) => {
    const hits = faceHits(paths, pt);
    return hits.some((h) => h.cls === cls && h.s > -tol && !hits.some((o) => o.sum > h.sum && o.s > tol));
  };
  // The point lies on no face (open ground).
  const showsNone = (paths, pt, tol) => !faceHits(paths, pt).some((h) => h.s > tol);
  const centroid = (q) => ({ x: q.reduce((s, a) => s + a.x, 0) / q.length, y: q.reduce((s, a) => s + a.y, 0) / q.length });

  test('Per-Face Spacing gives each face group its own line gap', () => {
    const paths = run({ perFaceSpacing: true, topSpacing: 3, leftSpacing: 1, rightSpacing: 2, shadowSpacing: 1.4, topFill: 3, leftFill: 3, rightFill: 3, hatchSpacing: 5 });
    expect(gap(base(paths, 'top'), 'y')).toBeCloseTo(3, 1);
    expect(gap(base(paths, 'left'), 'x')).toBeCloseTo(1, 1);
    const off = run({ perFaceSpacing: false, topSpacing: 3, leftSpacing: 1, topFill: 3, leftFill: 3, hatchSpacing: 2 });
    expect(gap(base(off, 'top'), 'y')).toBeCloseTo(2, 1);
    expect(gap(base(off, 'left'), 'x')).toBeCloseTo(2, 1);
  });

  test('tone still multiplies the group spacing', () => {
    const paths = run({ perFaceSpacing: true, topSpacing: 2, topFill: 2 });
    expect(gap(base(paths, 'top'), 'y')).toBeCloseTo(4, 1);
  });

  test('the budget raises every group spacing by one factor and names a spacing control', () => {
    const paths = run({ perFaceSpacing: true, topSpacing: 0.3, leftSpacing: 0.3, rightSpacing: 0.3, shadowSpacing: 0.3, topFill: 3, leftFill: 3, rightFill: 3, sizePct: 200 }, false);
    expect(paths.length).toBeLessThanOrEqual(14000);
    expect(paths.notice && paths.notice.control).toMatch(/^(top|left|right|shadow)Spacing$/);
  });

  test('Cross-Hatch is per group', () => {
    const left = run({ leftCross: true });
    expect(base(left).filter((q) => q.meta.cross).every((q) => q.meta.face === 'left')).toBe(true);
    expect(base(left, 'left').some((q) => q.meta.cross)).toBe(true);
    expect(shadow(left).some((q) => q.meta.cross)).toBe(false);
    const sh = run({ shadowCross: true });
    expect(base(sh).some((q) => q.meta.cross)).toBe(false);
    expect(shadow(sh).some((q) => q.meta.cross)).toBe(true);
    const all = run({ crossHatch: 'all' });
    ['top', 'left', 'right'].forEach((f) => expect(base(all, f).some((q) => q.meta.cross), f).toBe(true));
    expect(shadow(all).some((q) => q.meta.cross)).toBe(true);
    const legacyShaded = run({ crossHatch: 'shaded' });
    expect(base(legacyShaded).some((q) => q.meta.cross)).toBe(false);
    expect(shadow(legacyShaded).some((q) => q.meta.cross)).toBe(true);
  });

  test('a library Fill Style on one face group stays inside its visible faces; other groups are unchanged', () => {
    const def = run();
    const wave = run({ topFillStyle: 'wave' });
    const top = wave.filter((q) => q.meta.kind === 'hatch' && q.meta.face === 'top');
    expect(top.length).toBeGreaterThan(3);
    expect(top.every((q) => q.meta.fillStyle === 'wave')).toBe(true);
    expect(top.some((q) => q.length > 2)).toBe(true); // not straight two-point lines
    top.forEach((q) => q.forEach((pt) => expect(shows(wave, pt, 'top', 0.1), `${pt.x},${pt.y}`).toBe(true)));
    ['left', 'right'].forEach((f) => expect(JSON.stringify(base(wave, f))).toBe(JSON.stringify(base(def, f))));
    expect(JSON.stringify(shadow(wave))).toBe(JSON.stringify(shadow(def)));
  });

  test('a library Fill Style on the shadow group covers only shadow areas', () => {
    const dots = run({ shadowFillStyle: 'dots' });
    const sh = shadow(dots);
    expect(sh.length).toBeGreaterThan(5);
    expect(sh.every((q) => q.meta.fillStyle === 'dots')).toBe(true);
    const ground = sh.filter((q) => q.meta.on === 'ground');
    expect(ground.length).toBeGreaterThan(0);
    ground.forEach((q) => expect(showsNone(dots, centroid(q), 0.05)).toBe(true));
    sh.filter((q) => q.meta.on !== 'ground').forEach((q) => expect(shows(dots, centroid(q), q.meta.on, 0.05), q.meta.on).toBe(true));
  });

  test('hatch is the default style and a library cross is a second pass at +90 degrees for line styles', () => {
    expect(JSON.stringify(run({ topFillStyle: 'hatch' }))).toBe(JSON.stringify(run()));
    const plain = run({ topFillStyle: 'wave' }).filter((q) => q.meta.face === 'top' && q.meta.kind === 'hatch');
    const crossed = run({ topFillStyle: 'wave', topCross: true }).filter((q) => q.meta.face === 'top' && q.meta.kind === 'hatch');
    expect(crossed.length).toBeGreaterThan(plain.length);
    expect(crossed.some((q) => q.meta.cross)).toBe(true);
  });
});
