// w3-gen-d: Isometric Voxel Field (isoVoxel) generator.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };

describe('isoVoxel generator', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const of = (paths, kind) => paths.filter((p) => p.meta && p.meta.kind === kind);
  const angle = (p) => {
    const a = (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
    return ((a % 180) + 180) % 180;
  };
  const near = (a, b) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b)) < 0.6;

  test('is registered with a notice hook and the heavy list', () => {
    expect(V.AlgorithmRegistry.isoVoxel).toBeTruthy();
    expect(typeof V.AlgorithmRegistry.isoVoxel.noticeForParams).toBe('function');
    expect(V.ALGO_DEFAULTS.isoVoxel.mode).toBe('noise');
    expect(V.HEAVY_ALGORITHMS).toContain('isoVoxel');
  });

  test('default output is deterministic, finite and inside the page margin', () => {
    const a = run();
    const b = run();
    expect(a.length).toBeGreaterThan(100);
    expect(a.length).toBe(b.length);
    expect(a[10][0].x).toBe(b[10][0].x);
    a.forEach((path) => path.forEach((pt) => {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
      expect(pt.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(pt.x).toBeLessThanOrEqual(190 + 1e-6);
      expect(pt.y).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(pt.y).toBeLessThanOrEqual(130 + 1e-6);
    }));
  });

  test('a full one-level slab shows mostly top faces', () => {
    const paths = run({ fill: 1, maxHeight: 1, castShadow: false, outline: false, topFill: 3, leftFill: 3, rightFill: 3, shadeFaces: false });
    const hatch = of(paths, 'hatch');
    expect(hatch.length).toBeGreaterThan(50);
    // Hatch runs now merge across coplanar faces, so compare hatched length (not segment count).
    const lengthOf = (list) => list.reduce((sum, p) => sum + Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), 0);
    const top = lengthOf(hatch.filter((p) => p.meta.face === 'top'));
    expect(top / lengthOf(hatch)).toBeGreaterThan(0.6);
  });

  test('painter order: the cast shadow never shows inside a block silhouette', () => {
    // A steep radial falloff on a tiny grid gives one small block.
    const paths = run({ mode: 'radial', gridSize: 4, maxHeight: 24, radialFalloff: 4, radialNoise: 0, sizePct: 40, offsetX: -40, erosion: 0 });
    const body = paths.filter((p) => p.meta.kind !== 'shadow');
    // Ground shadow only: the shadow overlay on the block faces themselves is legitimate.
    const shadow = of(paths, 'shadow').filter((p) => p.meta.on === 'ground');
    expect(shadow.length).toBeGreaterThan(5);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    body.forEach((p) => p.forEach((q) => {
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);
    }));
    // The central strip of the block bounding box is always inside the block hexagon.
    const cx = (minX + maxX) / 2;
    const inner = (maxX - minX) * 0.3;
    const top = minY + (maxY - minY) * 0.3;
    const bottom = maxY - (maxY - minY) * 0.3;
    shadow.forEach((p) => p.forEach((q) => {
      const inside = Math.abs(q.x - cx) < inner && q.y > top && q.y < bottom;
      expect(inside, `shadow point ${q.x.toFixed(2)},${q.y.toFixed(2)}`).toBe(false);
    }));
  });

  test('per-face mode uses each class angle; shared mode uses one angle', () => {
    const per = run({ hatchMode: 'perFace', topAngle: 10, leftAngle: 100, rightAngle: 35, shadeFaces: false, topFill: 2, leftFill: 2, rightFill: 2, outline: false, castShadow: false });
    const want = { top: 10, left: 100, right: 35 };
    const faces = new Set();
    of(per, 'hatch').forEach((p) => {
      faces.add(p.meta.face);
      expect(near(angle(p), want[p.meta.face]), p.meta.face).toBe(true);
    });
    expect(faces.size).toBe(3);
    const sh = run({ hatchMode: 'shared', sharedAngle: 60, shadeFaces: true });
    of(sh, 'hatch').concat(of(sh, 'shadow')).forEach((p) => expect(near(angle(p), 60)).toBe(true));
  });

  test('shared mode: hatch lines sit on one global lattice, shadow lines on the same lattice shifted half a spacing', () => {
    const spacing = 1.4;
    const ang = (50 * Math.PI) / 180;
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const sh = run({ hatchMode: 'shared', sharedAngle: 50, hatchSpacing: spacing });
    expect(of(sh, 'hatch').length).toBeGreaterThan(100);
    expect(of(sh, 'shadow').length).toBeGreaterThan(50);
    of(sh, 'hatch').forEach((p) => {
      const k = (p[0].x * nx + p[0].y * ny) / spacing;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-4);
    });
    of(sh, 'shadow').forEach((p) => {
      const k = (p[0].x * nx + p[0].y * ny) / spacing - 0.5;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-4);
    });
  });

  test('tone levels thin the shared line set (full > medium > light)', () => {
    const count = (level) => of(run({ hatchMode: 'shared', topFill: level, leftFill: level, rightFill: level, shadeFaces: false, castShadow: false, outline: false }), 'hatch').length;
    expect(count(3)).toBeGreaterThan(count(2));
    expect(count(2)).toBeGreaterThan(count(1));
    expect(count(0)).toBe(0);
  });

  test('erosion removes blocks and band shift moves them; defaults stay off', () => {
    const base = run({ outline: false, castShadow: false });
    const eroded = run({ erosion: 0.5, outline: false, castShadow: false });
    const shifted = run({ bandShift: 2, bandHeight: 2, outline: false, castShadow: false });
    expect(eroded.length).not.toBe(base.length);
    expect(shifted.length).not.toBe(base.length);
    expect(V.ALGO_DEFAULTS.isoVoxel.erosion).toBe(0);
    expect(V.ALGO_DEFAULTS.isoVoxel.bandShift).toBe(0);
  });

  test('radial and nested rules draw something and doorways change the room', () => {
    expect(run({ mode: 'radial' }).length).toBeGreaterThan(50);
    const closed = run({ mode: 'nested', gridSize: 15, doorway: false });
    const open = run({ mode: 'nested', gridSize: 15, doorway: true });
    expect(closed.length).toBeGreaterThan(50);
    expect(open.length).not.toBe(closed.length);
  });

  test('an empty field returns a notice that names the Fill slider', () => {
    const paths = run({ mode: 'radial', gridSize: 4, maxHeight: 1, radialFalloff: 4, radialNoise: 0 });
    expect(paths.length).toBe(0);
    expect(paths.notice.control).toBe('fill');
    expect(paths.notice.message).toMatch(/Fill/);
  });

  test('heavy settings stay under the path budget and name the slider to move', () => {
    const paths = run({ gridSize: 28, maxHeight: 24, fill: 1, hatchSpacing: 0.3, leftFill: 3, rightFill: 3, topFill: 3 });
    expect(paths.length).toBeLessThan(40000);
    expect(paths.notice).toBeTruthy();
    expect(['hatchSpacing', 'gridSize']).toContain(paths.notice.control);
    expect(paths.notice.message).toMatch(/Hatch Spacing|Grid Size/);
  });

  test('pens: face classes and shadow take their own pen when several pens exist', () => {
    const saved = V.SETTINGS.pens;
    V.SETTINGS.pens = [{ id: 'pa' }, { id: 'pb' }, { id: 'pc' }, { id: 'pd' }];
    try {
      const paths = run({ topPen: 1, leftPen: 2, rightPen: 3, shadowPen: 4, outlinePen: 1, shadeFaces: false });
      const penOf = (kind, face) => new Set(paths.filter((p) => p.meta.kind === kind && (!face || p.meta.face === face)).map((p) => p.meta.penId));
      expect([...penOf('hatch', 'top')]).toEqual(['pa']);
      expect([...penOf('hatch', 'left')]).toEqual(['pb']);
      expect([...penOf('hatch', 'right')]).toEqual(['pc']);
      expect([...penOf('shadow')]).toEqual(['pd']);
    } finally {
      V.SETTINGS.pens = saved;
    }
  });
});
