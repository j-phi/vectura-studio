/** Culled (sphere + box) occluder lookup equals brute force; the scalar triangle test equals the vector reference. */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('shadow-receive culling is exact', () => {
  let runtime; let V; let SR; let records;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; SR = V.Scene3D.ShadowReceive;
    const render = S.makeRender(V);
    // Real world-space faces, via a scene with a flat ring (torus), a box and a sphere.
    const objects = [S.box('b', { transform: S.T(-30, 15, 0) }), S.sphere('s', { transform: S.T(20, 40, 5) }),
      { id: 't', name: 't', primitive: 'torus', params: { sx: 24, sy: 5, sz: 24, detail: 12 }, transform: S.T(0, 30, 25), visibility: 'solid' }];
    const P = V.Scene3D.Params; const p = JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.scene3d)); p.objects = objects;
    const np = P.normalizeParams(p);
    records = V.Scene3D.Scene.assembleScene(np, S.BOUNDS).objects;
    void render;
  });
  afterAll(() => runtime.cleanup());

  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  test('grouped (sphere + box cull) result equals the flat brute-force scan on random rays', () => {
    const set = SR.buildOccluderSet(records);
    const flat = { triangles: set.triangles };
    expect(set.objects.every((o) => o.box)).toBe(true);
    let hits = 0; let n = 0;
    for (let i = 0; i < 1500; i++) {
      const pt = { x: (rnd() - 0.5) * 140, y: rnd() * 60, z: (rnd() - 0.5) * 140 };
      const light = rnd() < 0.5
        ? { type: 'directional', azimuth: rnd() * 360, elevation: 15 + rnd() * 70 }
        : { type: 'point', position: { x: (rnd() - 0.5) * 300, y: 60 + rnd() * 200, z: (rnd() - 0.5) * 300 } };
      const a = SR.pointInShadow(pt, light, set, {});
      const b = SR.pointInShadow(pt, light, flat, {});
      expect(a).toBe(b);
      n += 1; if (a) hits += 1;
    }
    expect(hits).toBeGreaterThan(30);           // anti-vacuity: the set does occlude
    expect(hits).toBeLessThan(n - 30);          // ... and does not occlude everything
  });

  test('scalar triangle intersection equals the vector-helper reference', () => {
    const v = (x, y, z) => ({ x, y, z });
    const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
    const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
    const ref = (o, d, a, b, c) => {
      const e1 = sub(b, a); const e2 = sub(c, a); const pv = cross(d, e2); const det = dot(e1, pv);
      if (Math.abs(det) < 1e-9) return null;
      const inv = 1 / det; const tv = sub(o, a); const u = dot(tv, pv) * inv;
      if (u < -1e-7 || u > 1 + 1e-7) return null;
      const qv = cross(tv, e1); const w = dot(d, qv) * inv;
      if (w < -1e-7 || u + w > 1 + 1e-7) return null;
      const t = dot(e2, qv) * inv; return Number.isFinite(t) ? t : null;
    };
    const R = () => v((rnd() - 0.5) * 20, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20);
    let found = 0;
    for (let i = 0; i < 3000; i++) {
      const a = R(); const b = R(); const c = R(); const o = R();
      const dd = R(); const l = Math.hypot(dd.x, dd.y, dd.z) || 1; const d = v(dd.x / l, dd.y / l, dd.z / l);
      const x = SR.rayTriangleIntersect(o, d, a, b, c); const y = ref(o, d, a, b, c);
      if (x === null || y === null) expect(x).toBe(y); else { expect(x).toBeCloseTo(y, 9); found += 1; }
    }
    expect(found).toBeGreaterThan(50);
  });
});
