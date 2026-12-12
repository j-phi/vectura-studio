// Isometric Voxel Field: Turn Field (90 degree steps about the vertical axis) and own spacing for library fill styles.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };
const N = 4;
// Asymmetric scene: a tall tower in one corner, a low wall along one edge, a lone block in the far corner.
const CELLS = [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3], [1, 0, 0], [2, 0, 0], [3, 3, 0], [1, 1, 0]];
const rot = (cells, steps) => {
  let cur = cells;
  for (let s = 0; s < steps; s++) cur = cur.map(([x, y, z]) => [N - 1 - y, x, z]);
  return cur;
};

describe('isoVoxel fieldTurn and library fill spacing', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}, cells = CELLS) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    p._occupancyOverride = { n: N, maxH: 4, cells };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const sig = (paths) => JSON.stringify(paths.map((q) => [q.meta.kind, q.meta.face || q.meta.on, q.map((pt) => [Math.round(pt.x * 1000), Math.round(pt.y * 1000)])]));
  const shadow = (paths) => paths.filter((q) => q.meta.kind === 'shadow');

  test('default fieldTurn is 0 and a missing key draws the same as 0', () => {
    expect(V.ALGO_DEFAULTS.isoVoxel.fieldTurn).toBe(0);
    const bare = clone(V.ALGO_DEFAULTS.isoVoxel);
    delete bare.fieldTurn;
    expect(sig(run({ fieldTurn: 0 }))).toBe(sig(run({ fieldTurn: undefined })));
    expect(sig(run({ fieldTurn: 0 }))).toBe(sig(run()));
  });

  test('turning the field k x 90 degrees equals the rotated occupancy at turn 0', () => {
    [1, 2, 3].forEach((k) => {
      expect(sig(run({ fieldTurn: 90 * k }))).toBe(sig(run({ fieldTurn: 0 }, rot(CELLS, k))));
    });
    expect(sig(run({ fieldTurn: 90 }))).not.toBe(sig(run({ fieldTurn: 0 })));
    expect(sig(run({ fieldTurn: 90 }))).not.toBe(sig(run({ fieldTurn: 180 })));
  });

  test('four quarter turns return the original; 360 and -90 wrap', () => {
    expect(sig(run({ fieldTurn: 360 }))).toBe(sig(run({ fieldTurn: 0 })));
    expect(sig(run({ fieldTurn: -90 }))).toBe(sig(run({ fieldTurn: 270 })));
    expect(JSON.stringify(rot(rot(rot(rot(CELLS, 1), 1), 1), 1))).toBe(JSON.stringify(CELLS));
  });

  test('the light stays a screen bearing: shadows keep their on-screen direction after a turn', () => {
    // A single tower: the shadow side on the page must not change when the field turns under the light.
    const tower = [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3]];
    const centre = (paths) => {
      const pts = shadow(paths).flat();
      return pts.reduce((a, q) => a + q.x, 0) / pts.length;
    };
    const t0 = run({ fieldTurn: 0 }, tower);
    const t90 = run({ fieldTurn: 90 }, tower);
    // Same light bearing: the shadow lies on the same side of the page centre (x = 100) for both.
    expect(Math.sign(centre(t0) - 100)).toBe(Math.sign(centre(t90) - 100));
    expect(shadow(t90).length).toBeGreaterThan(0);
  });

  test('a corner tower hides what lies behind it only when it is in front', () => {
    const cells = [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3], [1, 1, 0]];
    const faces = (paths, f) => paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === f).length;
    // Tower at the back (x + y smallest): the block in front of it keeps its top. Turned 180, the tower is in front.
    const back = run({ fieldTurn: 0 }, cells);
    const front = run({ fieldTurn: 180 }, cells);
    expect(faces(back, 'top')).not.toBe(faces(front, 'top'));
  });

  describe('own spacing for library fill styles', () => {
    const dots = (ov) => run({ shadowFillStyle: 'dots', ...ov });
    test('absent or null follows Hatch Spacing (no change for saved files)', () => {
      const base = dots({});
      expect(sig(dots({ shadowLibSpacing: null }))).toBe(sig(base));
      expect(sig(dots({ shadowLibSpacing: undefined }))).toBe(sig(base));
      expect(V.ALGO_DEFAULTS.isoVoxel.shadowLibSpacing).toBeNull();
      // Setting it to the hatch spacing value gives the same dots as following it.
      expect(sig(dots({ shadowLibSpacing: V.ALGO_DEFAULTS.isoVoxel.hatchSpacing }))).toBe(sig(base));
    });
    test('a set value changes the dot count, wider spacing gives fewer dots', () => {
      const tight = shadow(dots({ shadowLibSpacing: 0.8 })).length;
      const loose = shadow(dots({ shadowLibSpacing: 3 })).length;
      expect(tight).toBeGreaterThan(loose);
      expect(sig(dots({ shadowLibSpacing: 3 }))).not.toBe(sig(dots({})));
    });
    test('it changes only its own group and does not touch hatch styles', () => {
      const a = run({ shadowFillStyle: 'dots', topFillStyle: 'dots' });
      const b = run({ shadowFillStyle: 'dots', topFillStyle: 'dots', shadowLibSpacing: 3 });
      const top = (paths) => paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === 'top');
      expect(sig(top(b))).toBe(sig(top(a)));
      const h1 = run({});
      const h2 = run({ shadowLibSpacing: 3 });
      expect(sig(h2)).toBe(sig(h1));
    });
  });
});
