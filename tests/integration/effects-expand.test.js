const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));
const sig = (paths) => (paths || []).map((p) => p.map((pt) => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(' ')).join('|');
const len = (paths) => (paths || []).reduce((s, p) => s + p.reduce((a, pt, i) => (i ? a + Math.hypot(pt.x - p[i - 1].x, pt.y - p[i - 1].y) : 0), 0), 0);

describe('EffectsExpand integration (spec 8 behavior 25)', () => {
  let runtime; let app; let engine; let cmds; let Ops;
  const final = (id) => engine.getRenderablePaths(engine.getLayerById(id));
  // Expand effects also splits a multi-line algorithm into child layers, so the owner becomes a group:
  // read the output as the union of its leaves, ordered by position so the signature is stable.
  const finalAll = (id) => {
    const owner = engine.getLayerById(id);
    if (!owner.isGroup) return final(id);
    return engine.getLayerDescendants(id).filter((l) => !l.isGroup).flatMap((l) => engine.getRenderablePaths(l) || []);
  };
  const sigSet = (paths) => (paths || []).map((p) => p.map((pt) => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(' ')).sort().join('|');

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = runtime;
    window.app = new window.Vectura.App();
    await waitForUi();
    app = window.app; engine = app.engine; cmds = app.ui.effects; Ops = window.Vectura.EffectsOps;
    app.history = []; app.redoStack = []; app.pushHistory();
  });
  afterEach(() => { cmds?.dispose?.(); runtime?.cleanup?.(); });

  const addFx = (id, type, subtype) => { Ops.addEffect(engine, [id], type, { subtype }); engine.generate(id); engine.computeAllDisplayGeometry(); };

  test('layer: becomes a shape with the same output, empty list, and undo restores', () => {
    const id = engine.addLayer('harmonograph');
    addFx(id, 'ripple');
    const before = sig(final(id));
    expect(before.length).toBeGreaterThan(10);
    const r = cmds.run('expand', { ownerIds: [id] });
    expect(r.ok).toBe(true);
    const l = engine.getLayerById(id);
    expect(l.type).toBe('shape');
    expect(l.effects).toEqual([]);
    expect(l.params.expandedFrom).toBe('harmonograph');
    expect(Array.isArray(l.sourcePaths) && l.sourcePaths.length).toBeGreaterThan(0);
    expect(sig(final(id))).toBe(before);
    expect(cmds.lastToast.message).toBe('Expanded effects into paths');
    app.undo();
    const u = engine.getLayerById(id);
    expect(u.type).toBe('harmonograph');
    expect(u.effects.length).toBe(1);
    expect(sig(final(id))).toBe(before);
  });

  test('layer keeps pen and name; a transform is baked and reset', () => {
    const id = engine.addLayer('harmonograph');
    const l = engine.getLayerById(id);
    l.name = 'Spiro'; l.penId = 'pen-2'; l.params.posX = 12; l.params.rotation = 30; l.params.scaleX = 1.3;
    addFx(id, 'jitter');
    const before = sig(final(id));
    cmds.run('expand', { ownerIds: [id] });
    const e = engine.getLayerById(id);
    expect([e.name, e.penId]).toEqual(['Spiro', 'pen-2']);
    expect([e.params.posX, e.params.rotation, e.params.scaleX]).toEqual([0, 0, 1]);
    expect(sig(final(id))).toBe(before);
  });

  test('group: each child bakes its final output including group effects; every list clears', () => {
    const a = engine.addLayer('harmonograph');
    const b = engine.addLayer('rings');
    const gId = engine.addGroupLayer();
    engine.getLayerById(a).parentId = gId;
    engine.getLayerById(b).parentId = gId;
    engine.computeAllDisplayGeometry();
    addFx(a, 'ripple');
    addFx(gId, 'twist');
    const before = [sig(final(a)), sig(final(b))];
    const rawBefore = final(b);
    const r = cmds.run('expand', { ownerIds: [gId] });
    expect(r.ok).toBe(true);
    expect(engine.getLayerById(gId).effects).toEqual([]);
    expect(engine.getLayerById(a).effects).toEqual([]);
    expect(engine.getLayerById(a).type).toBe('shape');
    // rings has many lines: it is split into child shape layers under its own group.
    expect(engine.getLayerById(b).isGroup).toBe(true);
    expect(engine.getLayerDescendants(b).filter((l) => !l.isGroup).every((l) => l.type === 'shape')).toBe(true);
    expect(sig(final(a))).toBe(before[0]);
    expect(sigSet(finalAll(b))).toBe(sigSet(rawBefore));
    app.undo();
    expect(engine.getLayerById(gId).effects.length).toBe(1);
    expect(engine.getLayerById(a).type).toBe('harmonograph');
  });

  test('mirror: expanding never adds pen lifts and keeps total length', () => {
    const id = engine.addLayer('harmonograph');
    addFx(id, 'mirror', 'line');
    const before = final(id);
    const beforeLen = len(before);
    cmds.run('expand', { ownerIds: [id] });
    const after = finalAll(id);
    expect(after.length).toBeLessThanOrEqual(before.length);
    expect(len(after)).toBeCloseTo(beforeLen, 3);
    expect(engine.getLayerById(id).effects).toEqual([]);
  });

  test('works while Hide all effects is on (bakes the effected geometry)', () => {
    const id = engine.addLayer('harmonograph');
    addFx(id, 'ripple');
    const effected = sig(final(id));
    cmds.run('hide-all', { on: true });
    expect(sig(final(id))).not.toBe(effected);
    cmds.run('expand', { ownerIds: [id] });
    cmds.run('hide-all', { on: false });
    expect(sig(final(id))).toBe(effected);
  });

  test('can(expand) is enabled with effects and disabled without', () => {
    const id = engine.addLayer('harmonograph');
    expect(cmds.can('expand', { ownerIds: [id] }).enabled).toBe(false);
    addFx(id, 'ripple');
    expect(cmds.can('expand', { ownerIds: [id] }).enabled).toBe(true);
  });
});
