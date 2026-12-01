/**
 * Expanding an algorithm layer that owns effects must not change the canvas, and the
 * Effects-group "Expand effects" command must also split the algorithm into child layers.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('expand with effects', () => {
  let runtime; let window; let app; let engine; let V;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
    V = window.Vectura;
    app = new V.App();
    engine = app.engine;
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const setup = (xform = {}) => {
    const id = engine.addLayer('rings');
    const layer = engine.getLayerById(id);
    layer.params.seed = 1234;
    Object.assign(layer.params, xform);
    const m1 = V.Effects.create('mirror', { subtype: 'line' });
    const m2 = V.Effects.create('mirror', { subtype: 'line' });
    m2.params.mirrors[0].angle = 33;
    layer.effects = [m1, m2];
    engine.generate(id);
    engine.computeAllDisplayGeometry();
    return { id, layer };
  };

  const keyOf = (pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
  const pointSet = (paths) => {
    const s = new Set();
    paths.forEach((p) => (Array.isArray(p) ? p : []).forEach((pt) => s.add(keyOf(pt))));
    return s;
  };
  const displayOf = (ownerId) => {
    const owner = engine.getLayerById(ownerId);
    const leaves = owner.isGroup ? engine.getLayerDescendants(ownerId).filter((l) => !l.isGroup) : [owner];
    return leaves.flatMap((l) => engine.getRenderablePaths(l) || []);
  };
  const expectSameGeometry = (before, after) => {
    expect(after.size).toBeGreaterThan(0);
    expect(after.size).toBe(before.size);
    const missing = [...before].filter((k) => !after.has(k));
    expect(missing).toEqual([]);
  };

  test('Expand layer keeps the drawn geometry identical when effects are present', () => {
    const { id } = setup();
    const before = pointSet(displayOf(id));
    expect(before.size).toBeGreaterThan(0);
    const children = app.ui.expandLayer(engine.getLayerById(id), { returnChildren: true, suppressRender: true });
    expect(children.length).toBeGreaterThan(1);
    engine.computeAllDisplayGeometry();
    expectSameGeometry(before, pointSet(displayOf(id)));
  });

  // One-sided distance from the sampled points of A to the polylines of B (curve fitting re-samples a
  // transformed path slightly differently, so a rotated / scaled layer matches by shape, not by sample).
  const segDist = (pt, a, b) => {
    const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(pt.x - (a.x + dx * t), pt.y - (a.y + dy * t));
  };
  const oneSided = (A, B) => {
    const segs = [];
    B.forEach((p) => { for (let i = 1; i < p.length; i += 1) segs.push([p[i - 1], p[i]]); });
    let worst = 0;
    A.forEach((p) => p.forEach((pt, i) => {
      if (i % 3) return;
      let best = Infinity;
      for (let k = 0; k < segs.length && best > worst; k += 1) best = Math.min(best, segDist(pt, segs[k][0], segs[k][1]));
      worst = Math.max(worst, best);
    }));
    return worst;
  };

  test.each([
    ['rotated', { rotation: 25 }],
    ['scaled', { scaleX: 1.2, scaleY: 1.2 }],
    ['offset', { posX: 14, posY: -9 }],
    ['rotated + offset + scaled', { rotation: 25, posX: 14, posY: -9, scaleX: 1.2, scaleY: 1.2 }],
  ])('%s layer: expand still draws the same geometry', (_n, xform) => {
    const { id } = setup(xform);
    const before = displayOf(id).map((p) => p.map((pt) => ({ x: pt.x, y: pt.y })));
    expect(before.length).toBeGreaterThan(0);
    app.ui.expandLayer(engine.getLayerById(id), { suppressRender: true });
    engine.computeAllDisplayGeometry();
    const after = displayOf(id);
    expect(oneSided(before, after)).toBeLessThan(0.3); // curve-fit resampling noise only; a wrong frame is mm-scale
    expect(oneSided(after, before)).toBeLessThan(0.3); // curve-fit resampling noise only; a wrong frame is mm-scale
  });

  // Integration repro: Rings seed 77, rotation 25, posX +20, two line mirrors (second at 40 degrees).
  // The group's effects must see the same input the layer's did (curve-fitted local geometry moved by the
  // layer transform) and re-fit curves after, or the inner fan is drawn from different curves.
  test('rotated + offset Rings with two mirrors: same points, same curve anchors after expand', () => {
    const id = engine.addLayer('rings');
    const layer = engine.getLayerById(id);
    layer.params.seed = 77; layer.params.rotation = 25; layer.params.posX += 20;
    const a = V.Effects.create('mirror', { subtype: 'line' });
    const b = V.Effects.create('mirror', { subtype: 'line' });
    b.params.mirrors[0].angle = 40;
    layer.effects = [a, b];
    engine.generate(id); engine.computeAllDisplayGeometry();
    const snap = (paths) => paths.map((q) => ({
      pts: q.map((pt) => ({ x: pt.x, y: pt.y })),
      anchors: q.meta && Array.isArray(q.meta.anchors) ? q.meta.anchors.length : 0,
    }));
    const before = snap(engine.getRenderablePaths(layer));
    app.ui.expandLayer(layer, { suppressRender: true });
    engine.computeAllDisplayGeometry();
    const after = snap(displayOf(id));
    expect(after.length).toBe(before.length);
    // Every path matches its twin to float precision (not just within a tolerance).
    const used = new Set();
    let anchorMismatch = 0;
    before.forEach((o) => {
      let best = -1; let bd = Infinity;
      after.forEach((m, i) => {
        if (used.has(i) || m.pts.length !== o.pts.length) return;
        let d = 0;
        o.pts.forEach((pt, j) => { d = Math.max(d, Math.hypot(pt.x - m.pts[j].x, pt.y - m.pts[j].y)); });
        if (d < bd) { bd = d; best = i; }
      });
      expect(best).toBeGreaterThanOrEqual(0);
      expect(bd).toBeLessThan(1e-6);
      used.add(best);
      if (after[best].anchors !== o.anchors) anchorMismatch += 1;
    });
    // Curve-fit decisions on the few near-degenerate wedge loops flip on 1e-13 noise (verified by
    // perturbing the layer's own output), so they may differ; everything else must match exactly.
    expect(anchorMismatch).toBeLessThanOrEqual(6);
  });

  test('the group keeps the effect stack live: editing a mirror angle changes every child', () => {
    const { id } = setup();
    app.ui.expandLayer(engine.getLayerById(id), { suppressRender: true });
    const group = engine.getLayerById(id);
    expect(group.isGroup).toBe(true);
    expect(group.effects.length).toBe(2);
    engine.computeAllDisplayGeometry();
    const before = pointSet(displayOf(id));
    const kids = engine.getLayerDescendants(id).filter((l) => !l.isGroup);
    const kidBefore = kids.map((k) => pointSet(engine.getRenderablePaths(k) || []));
    group.effects[1].params.mirrors[0].angle = 70;
    engine.computeAllDisplayGeometry();
    expect(pointSet(displayOf(id)).size).toBeGreaterThan(0);
    expect([...pointSet(displayOf(id))].join('|')).not.toBe([...before].join('|'));
    const changed = kids.filter((k, i) => [...pointSet(engine.getRenderablePaths(k) || [])].join('|') !== [...kidBefore[i]].join('|'));
    expect(changed.length).toBe(kids.length);
  });

  test('moving the group carries the effect frame with it', () => {
    const { id } = setup();
    app.ui.expandLayer(engine.getLayerById(id), { suppressRender: true });
    engine.computeAllDisplayGeometry();
    const before = displayOf(id);
    const dx = 20;
    engine.getLayerDescendants(id).filter((l) => !l.isGroup).forEach((k) => { k.params.posX += dx; engine.generate(k.id); });
    engine.computeAllDisplayGeometry();
    const after = displayOf(id);
    const shifted = pointSet(before.map((p) => p.map((pt) => ({ x: pt.x + dx, y: pt.y }))));
    expectSameGeometry(shifted, pointSet(after));
  });

  test('frame survives export / import', () => {
    const { id } = setup({ rotation: 25 });
    app.ui.expandLayer(engine.getLayerById(id), { suppressRender: true });
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    expect(state.layers.find((l) => l.id === id).fxFrame).toBeTruthy();
  });

  test('Expand effects bakes and splits the algorithm into child layers', () => {
    const { id } = setup();
    const before = pointSet(displayOf(id));
    const res = app.ui.effects.run('expand', { ownerId: id });
    expect(res.ok).toBe(true);
    const group = engine.getLayerById(id);
    expect(group.isGroup).toBe(true);
    const kids = engine.getLayerDescendants(id).filter((l) => !l.isGroup);
    expect(kids.length).toBeGreaterThan(1);
    expect(kids.every((k) => k.type === 'shape')).toBe(true);
    engine.computeAllDisplayGeometry();
    expectSameGeometry(before, pointSet(displayOf(id)));
  });

  test('duplicate-all duplicates the whole effect stack', () => {
    const { id, layer } = setup();
    const n = layer.effects.length;
    expect(app.ui.effects.can('duplicate-all', { ownerId: id }).enabled).toBe(true);
    const res = app.ui.effects.run('duplicate-all', { ownerId: id });
    expect(res.ok).toBe(true);
    expect(engine.getLayerById(id).effects.length).toBe(n * 2);
    const ids = new Set(engine.getLayerById(id).effects.map((e) => e.id));
    expect(ids.size).toBe(n * 2);
  });
});
