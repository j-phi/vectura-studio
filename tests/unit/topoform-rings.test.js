/**
 * Topoform Ring Lines render mode + mesh modifier wiring.
 * Ring Lines draws the iso-lines of the primitive's parametric grid (rows / columns), deformed by the
 * meshModifiers stack. For a torus: family 'u' = tube cross-section rings (2*detail of them),
 * family 'v' = loops around the big circle (detail of them). Box and STL meshes have no grid: contours.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const D = 8;
const base = {
  sourceMode: 'torus', renderMode: 'rings', primitiveDetail: D, primitiveScaleX: 60, primitiveScaleY: 60,
  primitiveScaleZ: 60, showOutline: false, contourVisibility: 'fullContour', hiddenLineMode: 'backface',
  yaw: -28, pitch: 34, roll: 0,
};
const displace = [{ id: 'd1', type: 'displace', amount: 6, scale: 0.05 }];

describe('Topoform Ring Lines', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); });
  afterAll(() => runtime.cleanup());

  const gen = (o = {}) => {
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    return AlgorithmRegistry.topoform.generate({ ...base, ...o }, new SeededRNG(0), new SimpleNoise(0), { width: 400, height: 400 });
  };
  const ringIds = (paths) => new Set(paths.filter((q) => q.meta && q.meta.ring).map((q) => `${q.meta.ringFamily}:${q.meta.ringIndex}`));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  test('family u gives 2*detail rings, v gives detail, both the sum', () => {
    expect(ringIds(gen({ ringFamily: 'u' })).size).toBe(2 * D);
    expect(ringIds(gen({ ringFamily: 'v' })).size).toBe(D);
    expect(ringIds(gen({ ringFamily: 'both' })).size).toBe(3 * D);
  });

  test('ringStride 2 halves the ring count', () => {
    expect(ringIds(gen({ ringFamily: 'u', ringStride: 2 })).size).toBe(D);
    expect(ringIds(gen({ ringFamily: 'v', ringStride: 2 })).size).toBe(D / 2);
  });

  test('default family is u and stride is 1', () => {
    expect(ringIds(gen()).size).toBe(2 * D);
  });

  test('hidden-line remove occludes the segments and drops hidden ones', () => {
    const paths = gen({ hiddenLineMode: 'remove', contourVisibility: 'visibleOnly', ringFamily: 'both' });
    const rings = paths.filter((q) => q.meta && q.meta.ring);
    expect(rings.length).toBeGreaterThan(0);
    expect(rings.every((q) => !(q.meta && q.meta.hiddenLine) && q.meta.depthA === undefined)).toBe(true);
  });

  test('displace keeps rings closed and moves their points', () => {
    // Looking along the torus axis, every top-face ring is fully visible (single closed run).
    const view = { yaw: 0, pitch: 90, ringFamily: 'v', contourVisibility: 'visibleOnly' };
    const plain = gen(view);
    const moved = gen({ ...view, meshModifiers: [{ id: 'd1', type: 'displace', amount: 1.5, scale: 0.05 }] });
    const closed = (paths) => paths.filter((q) => q.meta && q.meta.ring && q.length > 3 && dist(q[0], q[q.length - 1]) < 1e-6);
    expect(closed(plain).length).toBeGreaterThan(0);
    // A small displacement keeps the top rings fully visible, so every one stays a single closed run.
    expect(closed(moved).length).toBe(closed(plain).length);
    const a = closed(plain)[0];
    const b = closed(moved).find((q) => q.meta.ringIndex === a.meta.ringIndex);
    expect(b).toBeTruthy();
    expect(b.length).toBe(a.length);
    expect(a.some((pt, i) => dist(pt, b[i]) > 0.05)).toBe(true);
  });

  test('modifiers apply to bakeMesh and are seed deterministic', () => {
    const { AlgorithmRegistry } = runtime.window.Vectura;
    const plain = AlgorithmRegistry.topoform.bakeMesh({ ...base });
    const m1 = AlgorithmRegistry.topoform.bakeMesh({ ...base, meshModifiers: displace, seed: 3 });
    const m2 = AlgorithmRegistry.topoform.bakeMesh({ ...base, meshModifiers: displace, seed: 3 });
    const m3 = AlgorithmRegistry.topoform.bakeMesh({ ...base, meshModifiers: displace, seed: 4 });
    expect(m1.vertices).toEqual(m2.vertices);
    expect(m1.vertices).not.toEqual(plain.vertices);
    expect(m3.vertices).not.toEqual(m1.vertices);
    expect(m1.faces).toEqual(plain.faces);
  });

  test('cube has no grid and falls back to contours', () => {
    const paths = gen({ sourceMode: 'cube', lineCount: 6 });
    expect(ringIds(paths).size).toBe(0);
    expect(paths.some((q) => q.meta && q.meta.contour)).toBe(true);
  });

  test('grid metadata survives applyModifiers', () => {
    const { Scene3D } = runtime.window.Vectura;
    const mesh = Scene3D.Mesh.createTopoformMesh('torus', { sx: 60, sy: 60, sz: 60 }, 6);
    const out = Scene3D.Mesh.applyModifiers(mesh, displace, { seed: 1 });
    expect(out).not.toBe(mesh);
    expect(out.grid).toEqual({ rows: 6, cols: 12 });
    expect(out.gridRemap).toBe(mesh.gridRemap);
  });
});
