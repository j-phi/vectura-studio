/**
 * Engine-side bounds: absurd values from a saved file / preset / paste must
 * load fast and draw a sane object, and in-range values must be untouched.
 * Asserts on mesh size and counts, never wall time.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D.Scene engine bounds', () => {
  let runtime; let S;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    S = runtime.window.Vectura.Scene3D.Scene;
  });
  afterAll(() => runtime.cleanup());

  const sphere = (params) => ({ id: 's', primitive: 'sphere', params });
  const extent = (mesh) => Math.max(...mesh.vertices.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))));

  it('detail 1000 builds the same mesh as the 100 cap, and the UI max (48) is untouched', () => {
    const huge = S.buildPrimitiveMesh(sphere({ radius: 20, detail: 1000 }), 1);
    // Cap is 100: a converted topoform carries its own detail (slider 10..100, default 72).
    const cap = S.buildPrimitiveMesh(sphere({ radius: 20, detail: 100 }), 1);
    expect(huge.vertices.length).toBe(cap.vertices.length);
    const ui = S.buildPrimitiveMesh(sphere({ radius: 20, detail: 48 }), 1);
    expect(ui.vertices.length).toBeLessThan(cap.vertices.length);
    expect(S.buildPrimitiveMesh(sphere({ radius: 20, detail: -5 }), 1).vertices.length)
      .toBe(S.buildPrimitiveMesh(sphere({ radius: 20, detail: 4 }), 1).vertices.length);
  });

  it('sizes are clamped at the point of consumption, in-range sizes are exact', () => {
    expect(extent(S.buildPrimitiveMesh(sphere({ radius: 1e5, detail: 12 }), 1))).toBeLessThanOrEqual(1200 + 1e-6);
    const box = S.buildPrimitiveMesh({ id: 'b', primitive: 'box', params: { sx: 1e9, sy: 1e9, sz: 1e9 } }, 1);
    expect(extent(box)).toBeLessThanOrEqual(600 + 1e-6);
    expect(extent(S.buildPrimitiveMesh({ id: 'b', primitive: 'box', params: { sx: 200, sy: 200, sz: 200 } }, 1))).toBeCloseTo(100, 9);
    expect(extent(S.buildPrimitiveMesh(sphere({ radius: 150, detail: 12 }), 1))).toBeCloseTo(150, 6);
    const plane = S.buildPrimitiveMesh({ id: 'p', primitive: 'plane', params: { sx: 1e9, sz: 1e9 } }, 1);
    expect(extent(plane)).toBeLessThanOrEqual(600 + 1e-6);
  });

  it('transform scale is clamped; ordinary and mirrored scales are exact', () => {
    const at = (scale) => S.applyObjectTransform({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale });
    expect(Math.abs(at(1e6).x)).toBeLessThanOrEqual(50 + 1e-9);
    expect(at(5).x).toBeCloseTo(5, 12);
    expect(at(-2).x).toBeCloseTo(-2, 12);
    expect(at(0.1).x).toBeCloseTo(0.1, 12);
  });

  it('a perspective camera never collapses to a point (focal length floor)', () => {
    const o = S.buildProjOpts({ projection: 'perspective', focalLength: 1, cameraDistance: 620, zoom: 1 }, { width: 320, height: 220 });
    const ref = S.buildProjOpts({ projection: 'perspective', focalLength: 25, cameraDistance: 620, zoom: 1 }, { width: 320, height: 220 });
    expect(JSON.stringify(o)).toBe(JSON.stringify(ref));
    const dflt = S.buildProjOpts({ projection: 'perspective', focalLength: 520, cameraDistance: 620, zoom: 1 }, { width: 320, height: 220 });
    expect(JSON.stringify(dflt)).not.toBe(JSON.stringify(ref));
  });
});
