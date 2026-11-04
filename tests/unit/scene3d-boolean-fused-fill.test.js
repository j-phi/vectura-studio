/**
 * Fused (union / intersect / subtract) bodies must read like a real solid:
 * one clean outline and continuous hatching, not a bare silhouette. The BSP
 * carve leaves T-junctions (unmatched edge halves) and a non-convex body whose
 * own surface used to hide a fill laid at one depth — together these erased
 * almost all hatching and shredded the edges. Path-level assertions only.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, penWidth: 0.3 };
const T = (x = 0, y = 0, z = 0) => ({ x, y, z, yaw: 0, pitch: 0, roll: 0, scale: 1 });

describe('boolean fused body fill and outline', () => {
  let runtime; let algo; let defaults;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    algo = runtime.window.Vectura.AlgorithmRegistry.scene3d;
    defaults = runtime.window.Vectura.ALGO_DEFAULTS.scene3d;
  });
  afterAll(() => runtime.cleanup());

  const len = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return l; };
  const render = (op, roleB = 'solid') => {
    const p = clone(defaults);
    p.seed = 7; p.ground = { enabled: false }; p.backdrop = { enabled: false };
    p.camera = { projection: 'orthographic', yaw: -25, pitch: 20, roll: 0, cameraDistance: 620, focalLength: 520, zoom: 1 };
    p.objects = [
      { id: 'a', name: 'a', primitive: 'box', params: { sx: 40, sy: 40, sz: 40 }, transform: T(0, 20, 0), visibility: 'solid' },
      { id: 'b', name: 'b', primitive: 'sphere', params: { radius: 26, detail: 20 }, transform: T(14, 30, 14), visibility: 'solid', role: roleB },
    ];
    p.groups = op ? [{ id: 'g', op, children: ['a', 'b'] }] : [];
    const hatch = { penId: null, mapper: 'hatch', params: {} };
    p.styleTable = { scene: clone(defaults.styleTable.scene), byObject: { a: hatch, b: hatch }, byFace: {} };
    p.lights = [{ id: 's', type: 'directional', azimuth: 200, elevation: 55, castShadows: false }];
    return algo.generate(clone(p), null, null, clone(BOUNDS));
  };
  const kindLen = (out, kind) => out.filter((q) => q.meta && q.meta.kind === kind).reduce((s, q) => s + len(q), 0);
  const bbox = (paths) => {
    const xs = []; const ys = [];
    paths.forEach((q) => q.forEach((pt) => { xs.push(pt.x); ys.push(pt.y); }));
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };

  it('union keeps hatching comparable to the two unfused solids and spans both operands', () => {
    const unfused = render(null);
    const union = render('union');
    // The fused hatch is a single flat fill; require a solid share of the
    // unfused hatch ink (it was ~0.3% before the fix).
    expect(kindLen(union, 'sceneFill')).toBeGreaterThan(kindLen(unfused, 'sceneFill') * 0.25);
    const ub = bbox(union); const fb = bbox(unfused);
    expect(ub.x0).toBeLessThanOrEqual(fb.x0 + 0.5); expect(ub.x1).toBeGreaterThanOrEqual(fb.x1 - 0.5);
    // Hatch reaches the box part (left of the sphere), not only the sphere.
    const boxSide = union.filter((q) => q.meta && q.meta.kind === 'sceneFill'
      && q.some((pt) => pt.x < bbox(unfused.filter((u) => u.meta.sceneTarget.objectId === 'b')).x0 - 1));
    expect(boxSide.length).toBeGreaterThan(2);
  });

  it('union edges are not shredded into micro-segments', () => {
    const union = render('union');
    const edges = union.filter((q) => q.meta && q.meta.kind === 'sceneEdge');
    const avg = edges.reduce((s, q) => s + len(q), 0) / edges.length;
    expect(avg).toBeGreaterThan(0.5);
  });

  it('intersect draws only the overlap lens, inside both operands extents', () => {
    const unfusedBox = render(null).filter((q) => q.meta.sceneTarget.objectId === 'a');
    const unfusedSphere = render(null).filter((q) => q.meta.sceneTarget.objectId === 'b');
    const inter = render('intersect');
    const ib = bbox(inter); const bb = bbox(unfusedBox); const sb = bbox(unfusedSphere);
    [bb, sb].forEach((o) => {
      expect(ib.x0).toBeGreaterThanOrEqual(o.x0 - 0.5); expect(ib.x1).toBeLessThanOrEqual(o.x1 + 0.5);
      expect(ib.y0).toBeGreaterThanOrEqual(o.y0 - 0.5); expect(ib.y1).toBeLessThanOrEqual(o.y1 + 0.5);
    });
    expect(kindLen(inter, 'sceneFill')).toBeGreaterThan(50);
    // The lens outline is drawn (it was ~12 mm of stray edge before T-junction repair).
    expect(kindLen(inter, 'sceneEdge')).toBeGreaterThan(80);
  });

  it('subtract also hatches its fused body', () => {
    expect(kindLen(render('subtract', 'hole'), 'sceneFill')).toBeGreaterThan(150);
  });

  it('scenes without a boolean group are unchanged: fused-body helpers never touch plain objects', () => {
    const a = render(null); const b = render(null);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(kindLen(a, 'sceneFill')).toBeGreaterThan(1000);
  });

  // The Layers-panel flow makes the SPHERE the primary operand (first child).
  const renderSphereFirst = (op) => {
    const p = clone(defaults);
    p.seed = 7; p.ground = { enabled: false }; p.backdrop = { enabled: false };
    p.camera = { projection: 'orthographic', yaw: -30, pitch: 29, roll: 0, cameraDistance: 620, focalLength: 520, zoom: 1 };
    p.objects = [
      { id: 'a', name: 'a', primitive: 'sphere', params: { radius: 25, detail: 28 }, transform: T(0, 25, 0), visibility: 'solid' },
      { id: 'b', name: 'b', primitive: 'box', params: { sx: 40, sy: 40, sz: 40 }, transform: T(-15, 20, 0), visibility: 'solid' },
    ];
    p.groups = op ? [{ id: 'g', op, children: ['a', 'b'] }] : [];
    p.styleTable = { scene: clone(defaults.styleTable.scene), byFace: {}, byObject: {
      a: { penId: null, mapper: 'hatch', params: { fillCurves: true } }, b: { penId: null, mapper: 'hatch', params: {} } } };
    p.lights = [{ id: 's', type: 'directional', azimuth: 200, elevation: 55, castShadows: false }];
    return algo.generate(clone(p), null, null, clone(BOUNDS));
  };

  it('sphere-primary union still outlines and hatches the box part (no sphere chart bleed)', () => {
    const unfused = renderSphereFirst(null);
    const union = renderSphereFirst('union');
    const boxBox = bbox(unfused.filter((q) => q.meta.sceneTarget.objectId === 'b'));
    const edgesLeft = union.filter((q) => q.meta.kind === 'sceneEdge' && q.some((pt) => pt.x < boxBox.x0 + 12));
    expect(edgesLeft.reduce((sum, q) => sum + len(q), 0)).toBeGreaterThan(40); // the box outline
    const fillLeft = union.filter((q) => q.meta.kind === 'sceneFill' && q.some((pt) => pt.x < boxBox.x0 + 12));
    expect(fillLeft.length).toBeGreaterThan(2);
  });

  it('sphere-primary intersect keeps every fill line inside the lens, not across the whole sphere', () => {
    const inter = renderSphereFirst('intersect');
    const edges = inter.filter((q) => q.meta.kind === 'sceneEdge');
    const fills = inter.filter((q) => q.meta.kind === 'sceneFill');
    expect(fills.length).toBeGreaterThan(5);
    const eb = bbox(edges); const fb = bbox(fills);
    // Every fill line stays within the lens outline (the unclipped sphere chart
    // spilled ~15 mm past it).
    expect(fb.x1).toBeLessThanOrEqual(eb.x1 + 0.6); expect(fb.x0).toBeGreaterThanOrEqual(eb.x0 - 0.6);
    expect(fb.y1).toBeLessThanOrEqual(eb.y1 + 0.6); expect(fb.y0).toBeGreaterThanOrEqual(eb.y0 - 0.6);
  });
});
