const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

// Until the engine (unit 1A) serializes layer.effects, carry them through
// exportState/importState here so undo round trips are observable. Skipped
// automatically once the engine round-trips effects itself.
const ensureEffectsPersist = (engine) => {
  const probe = engine.layers[0];
  probe.effects = [{ id: 'probe', type: 'ripple', enabled: true, locked: false, envelope: { strength: 100, falloffs: [] }, params: {} }];
  const carried = (engine.exportState().layers || []).some((l) => Array.isArray(l.effects) && l.effects.length);
  probe.effects = [];
  if (carried) return false;
  const exp = engine.exportState.bind(engine);
  const imp = engine.importState.bind(engine);
  engine.exportState = (...a) => {
    const s = exp(...a);
    (s.layers || []).forEach((l) => {
      const live = engine.layers.find((x) => x.id === l.id);
      if (live) { l.effects = JSON.parse(JSON.stringify(live.effects || [])); l.effectsEnabled = live.effectsEnabled !== false; }
    });
    return s;
  };
  engine.importState = (state, ...a) => {
    const r = imp(state, ...a);
    (state.layers || []).forEach((l) => {
      const live = engine.layers.find((x) => x.id === l.id);
      if (live) { live.effects = JSON.parse(JSON.stringify(l.effects || [])); live.effectsEnabled = l.effectsEnabled !== false; }
    });
    return r;
  };
  return true;
};

describe('EffectsCommands integration', () => {
  let runtime;
  let app;
  let cmds;
  let engine;
  let ids;
  const events = [];
  const hist = () => app.history.length;
  const snap = () => JSON.stringify(engine.exportState());
  const eff = (id) => engine.getLayerById(id).effects || [];
  const same = (a, b) => {
    if (a === b) return;
    let i = 0;
    while (a[i] === b[i]) i += 1;
    throw new Error(`state differs at ${i}: ${a.slice(Math.max(0, i - 80), i + 120)}  !==  ${b.slice(Math.max(0, i - 80), i + 120)}`);
  };

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = runtime;
    window.app = new window.Vectura.App();
    await waitForUi();
    app = window.app;
    engine = app.engine;
    const a = engine.addLayer('wavetable');
    const b = engine.addLayer('rings');
    const c = engine.addLayer('lissajous');
    ids = { a, b, c };
    ensureEffectsPersist(engine);
    app.renderer.setSelection([a], a);
    engine.activeLayerId = a;
    // normalize once (importState adds ids to fresh layers' noise stacks) so exact-state comparisons are meaningful
    app.applyState(app.captureState());
    app.history = [];
    app.redoStack = [];
    app.pushHistory();
    cmds = app.ui.effects;
    events.length = 0;
    ['effects-changed', 'effect-focus', 'effects-hidden', 'effect-select'].forEach((n) => {
      runtime.window.addEventListener(`vectura:${n}`, (e) => events.push({ type: n, detail: e.detail }));
    });
  });

  afterEach(() => {
    cmds?.dispose?.();
    runtime?.cleanup?.();
    runtime = null;
  });

  test('ui.effects is installed and bound to the ui', () => {
    expect(cmds).toBeTruthy();
    expect(typeof cmds.run).toBe('function');
    expect(cmds.state.clipboard).toBeNull();
  });

  test('add: exactly one history entry, undo restores the exact exportState, redo reapplies', () => {
    const before = snap();
    const h = hist();
    const res = cmds.run('add', { type: 'ripple' });
    expect(res.ok).toBe(true);
    expect(hist()).toBe(h + 1);
    expect(eff(ids.a)).toHaveLength(1);
    const after = snap();
    app.undo();
    same(snap(), before);
    expect(eff(ids.a)).toHaveLength(0);
    app.redo();
    same(snap(), after);
  });

  test.each([
    ['duplicate', null, () => cmds.run('duplicate', { ownerId: ids.a, effectId: eff(ids.a)[0].id })],
    ['reorder', null, () => cmds.run('reorder', { ownerId: ids.a, effectId: eff(ids.a)[0].id, delta: 1 })],
    ['toggle', null, () => cmds.run('toggle', { ownerId: ids.a, effectId: eff(ids.a)[0].id })],
    ['toggle-lock', null, () => cmds.run('toggle-lock', { ownerId: ids.a, effectId: eff(ids.a)[0].id })],
    ['toggle-master', null, () => cmds.run('toggle-master', { ownerIds: [ids.a] })],
    ['reset', () => cmds.editParams(ids.a, eff(ids.a)[0].id, (p) => { p.amplitude = 1; }), () => cmds.run('reset', { ownerId: ids.a, effectId: eff(ids.a)[0].id })],
    ['remove', null, () => cmds.run('remove', { ownerId: ids.a, effectId: eff(ids.a)[0].id })],
    ['clear', null, () => cmds.run('clear', { ownerIds: [ids.a] })],
    ['change-type', null, () => cmds.run('change-type', { ownerId: ids.a, effectId: eff(ids.a)[0].id, type: 'jitter' })],
    ['move-all', null, () => cmds.run('move-all', { fromOwner: ids.a, toOwner: ids.b })],
    ['move', null, () => cmds.run('move', { fromOwner: ids.a, effectId: eff(ids.a)[0].id, toOwner: ids.b })],
    ['scale', null, () => cmds.run('scale', { ownerIds: [ids.a], percent: 150 })],
    ['paste', () => cmds.run('copy-list', { ownerId: ids.a }), () => cmds.run('paste', { ownerIds: [ids.b] })],
  ])('%s is one history entry and undo restores the exact state', (_n, setup, act) => {
    cmds.run('add', { type: 'ripple' });
    cmds.run('add', { type: 'jitter' });
    if (setup) setup();
    const before = snap();
    const h = hist();
    const res = act();
    expect(res.ok).not.toBe(false);
    expect(hist()).toBe(h + 1);
    expect(snap()).not.toBe(before);
    app.undo();
    same(snap(), before);
  });

  test('a gesture with 10 previews and a commit is one history entry', () => {
    cmds.run('add', { type: 'ripple' });
    const id = eff(ids.a)[0].id;
    const before = snap();
    const h = hist();
    for (let i = 1; i <= 10; i += 1) cmds.editParams(ids.a, id, (p) => { p.amplitude = i / 2; }, { preview: true, gestureKey: 'amp' });
    expect(hist()).toBe(h + 1);
    cmds.editParams(ids.a, id, (p) => { p.amplitude = 5; }, { preview: false, gestureKey: 'amp' });
    expect(hist()).toBe(h + 1);
    expect(eff(ids.a)[0].params.amplitude).toBe(5);
    app.undo();
    same(snap(), before);
    // a second gesture is a second entry
    cmds.editParams(ids.a, id, (p) => { p.amplitude = 2; }, { gestureKey: 'amp' });
    expect(hist()).toBe(h + 1);
  });

  test('a no-op edit creates no history entry', () => {
    cmds.run('add', { type: 'ripple' });
    const id = eff(ids.a)[0].id;
    const h = hist();
    const r = cmds.editParams(ids.a, id, (p) => { p.amplitude = p.amplitude; });
    expect(r.changed).toBe(false);
    expect(hist()).toBe(h);
  });

  test('a closure mutator (Mirror editor style) never mutates live state in the dry run and records one undo step', () => {
    cmds.run('add', { type: 'ripple' });
    const e = eff(ids.a)[0];
    const before = snap();
    const h = hist();
    // Mirrors mirror-editor: probe branch when params !== eff.params, real edit through the closure otherwise.
    const mutator = (params, effect) => {
      if (params !== effect.params) { params.__probe = 1; return undefined; }
      effect.params.amplitude = 5;
      return undefined;
    };
    const r = cmds.editParams(ids.a, e.id, mutator);
    expect(r.changed).not.toBe(false);
    expect(hist()).toBe(h + 1);
    expect(eff(ids.a)[0].params.amplitude).toBe(5);
    expect(eff(ids.a)[0].params.__probe).toBeUndefined();
    app.undo();
    same(snap(), before);
  });

  test('events fire with the right detail', () => {
    cmds.run('add', { type: 'ripple' });
    const changed = events.filter((e) => e.type === 'effects-changed');
    expect(changed.length).toBeGreaterThan(0);
    expect(changed[0].detail).toMatchObject({ ownerIds: [ids.a], reason: 'add' });
    expect(changed[0].detail.effectIds).toHaveLength(1);
    const focus = events.find((e) => e.type === 'effect-focus');
    expect(focus.detail).toMatchObject({ ownerId: ids.a, effectId: eff(ids.a)[0].id });
    expect(events.find((e) => e.type === 'effect-select')).toBeTruthy();
    cmds.run('hide-all', {});
    expect(events.find((e) => e.type === 'effects-hidden').detail).toEqual({ hidden: true });
    expect(cmds.state.hidden).toBe(true);
    cmds.run('hide-all', {});
    expect(cmds.state.hidden).toBe(false);
  });

  test('undo emits effects-changed with reason history and prunes selection', () => {
    cmds.run('add', { type: 'ripple' });
    expect(cmds.state.selected.get(ids.a)).toBe(eff(ids.a)[0].id);
    events.length = 0;
    app.undo();
    const h = events.filter((e) => e.type === 'effects-changed' && e.detail.reason === 'history');
    expect(h.length).toBe(1);
    expect(h[0].detail.ownerIds).toContain(ids.a);
    expect(cmds.state.selected.has(ids.a)).toBe(false);
  });

  test('multi-select add: each target, toast names the count; lastFx and apply-last', () => {
    app.renderer.setSelection([ids.a, ids.b], ids.b);
    const h = hist();
    const r = cmds.run('add', { type: 'noise' });
    expect(r.added).toHaveLength(2);
    expect(hist()).toBe(h + 1);
    expect(cmds.lastToast.message).toBe('Added Noise displace to 2 layers. To share one effect, group them and add it to the group.');
    expect(cmds.state.lastFx).toMatchObject({ type: 'noise', name: 'Noise displace' });
    cmds.run('apply-last', {});
    expect(eff(ids.a)).toHaveLength(2);
    expect(eff(ids.b)).toHaveLength(2);
    expect(cmds.can('apply-last').label).toBe('Apply “Noise displace”');
  });

  test('add mirror with 2+ targets wraps them in "Mirror group 1"; without wrapInMirrorGroup it falls back to one per target', () => {
    app.renderer.setSelection([ids.a, ids.b], ids.b);
    const Ops = runtime.window.Vectura.EffectsOps;
    const r = cmds.run('add', { type: 'mirror:radial' });
    expect(r.grouped).toBe(true);
    const group = engine.getLayerById(r.groupId);
    expect(group.name).toBe('Mirror group 1');
    expect(group.effects[0].params.mirrors[0].type).toBe('radial');
    expect(eff(ids.a)).toHaveLength(0);
    // The op is feature-detected: without it every target gets its own Mirror.
    app.undo();
    const wrap = Ops.wrapInMirrorGroup;
    delete Ops.wrapInMirrorGroup;
    app.renderer.setSelection([ids.a, ids.b], ids.b);
    cmds.run('add', { type: 'mirror:radial' });
    expect(eff(ids.a)[0].params.mirrors[0].type).toBe('radial');
    expect(eff(ids.b)).toHaveLength(1);
    Ops.wrapInMirrorGroup = wrap;
  });

  test('locked layers: skipped in multi-target, all-locked fails with the reason, group lock covers children', () => {
    app.ui.layerLockedIds.add(ids.b);
    app.renderer.setSelection([ids.a, ids.b], ids.a);
    const r = cmds.run('add', { type: 'jitter' });
    expect(r.added.map((x) => x.ownerId)).toEqual([ids.a]);
    expect(eff(ids.b)).toHaveLength(0);
    app.renderer.setSelection([ids.b], ids.b);
    const h = hist();
    const fail = cmds.run('add', { type: 'jitter' });
    expect(fail).toMatchObject({ ok: false, reason: 'Layer is locked' });
    expect(hist()).toBe(h);
    expect(cmds.can('add')).toMatchObject({ enabled: false, reason: 'Layer is locked' });
    expect(cmds.run('move-all', { fromOwner: ids.a, toOwner: ids.b })).toMatchObject({ ok: false, reason: 'Layer is locked' });
    expect(hist()).toBe(h);
  });

  test('no selection: add is disabled with "Select a layer or group"', () => {
    app.renderer.setSelection([], null);
    engine.activeLayerId = null;
    expect(cmds.can('add')).toMatchObject({ enabled: false, reason: 'Select a layer or group' });
    expect(cmds.can('hide-all').enabled).toBe(true);
    expect(cmds.run('add', { type: 'ripple' }).ok).toBe(false);
  });

  test('labels and reasons match the spec', () => {
    expect(cmds.can('paste')).toMatchObject({ enabled: false, reason: 'Nothing to paste', label: 'Paste effects' });
    expect(cmds.can('copy-list', { ownerId: ids.a })).toMatchObject({ enabled: false, reason: 'No effects to copy' });
    expect(cmds.can('apply-last')).toMatchObject({ enabled: false, reason: 'No effect applied yet' });
    expect(cmds.can('clear')).toMatchObject({ enabled: false, reason: 'No effects to clear' });
    cmds.run('add', { type: 'ripple' });
    cmds.run('add', { type: 'jitter' });
    const e0 = eff(ids.a)[0].id;
    expect(cmds.can('reorder', { ownerId: ids.a, effectId: e0, direction: 'up' })).toMatchObject({ enabled: false, label: 'Move up' });
    expect(cmds.can('reorder', { ownerId: ids.a, effectId: e0, direction: 'down' }).enabled).toBe(true);
    expect(cmds.can('reset', { ownerId: ids.a, effectId: e0 })).toMatchObject({ enabled: false, reason: 'Already at defaults' });
    expect(cmds.can('toggle', { ownerId: ids.a, effectId: e0 }).label).toBe('Disable effect');
    expect(cmds.can('toggle-master').label).toBe('Hide effects');
    cmds.run('copy-one', { ownerId: ids.a, effectId: e0 });
    expect(cmds.can('paste').label).toBe('Paste “Ripple”');
    cmds.run('copy-list', { ownerId: ids.a });
    expect(cmds.can('paste').label).toBe('Paste effects');
    app.renderer.setSelection([ids.a, ids.b], ids.a);
    expect(cmds.can('paste').label).toBe('Paste effects to 2 layers');
    expect(cmds.can('clear').label).toBe('Clear effects on 2 layers');
    expect(cmds.can('copy-list', { ownerId: ids.a }).label).toBe(`Copy effects from ${engine.getLayerById(ids.a).name}`);
    expect(cmds.can('expand').enabled).toBe(runtime.window.Vectura.EffectsExpand?.expandOwner ? true : false);
  });

  test('paste list over existing effects: replaced toast; paste single: named; copy instead / move instead on drops', () => {
    cmds.run('add', { type: 'ripple' });
    cmds.run('add', { type: 'jitter' });
    cmds.run('copy-list', { ownerId: ids.a });
    app.renderer.setSelection([ids.b], ids.b);
    cmds.run('paste', {});
    expect(cmds.lastToast.message).toBe(`Pasted 2 effects to ${engine.getLayerById(ids.b).name}`);
    cmds.run('paste', {});
    expect(cmds.lastToast.message).toBe(`Replaced 2 effects on ${engine.getLayerById(ids.b).name}`);
    expect(cmds.lastToast.undoable).toBe(true);
    app.applyState(app.captureState()); // settle lazily stamped noise ids so the comparison is exact
    app.history.pop(); app.pushHistory();
    const before = snap();
    const h = hist();
    const r = cmds.run('move-all', { fromOwner: ids.a, toOwner: ids.c });
    expect(r.ok).toBe(true);
    expect(hist()).toBe(h + 1);
    expect(cmds.lastToast.extra).toEqual(['Copy instead']);
    expect(cmds.lastToast.message).toBe(`Moved 2 effects to ${engine.getLayerById(ids.c).name}`);
    app.undo();
    same(snap(), before);
  });

  test('move onto self cancels without a history entry', () => {
    cmds.run('add', { type: 'ripple' });
    const id = eff(ids.a)[0].id;
    const h = hist();
    const r = cmds.run('move', { fromOwner: ids.a, effectId: id, toOwner: ids.a, toIndex: 0 });
    expect(r).toMatchObject({ ok: false, cancelled: true });
    expect(hist()).toBe(h);
    expect(cmds.run('move-all', { fromOwner: ids.a, toOwner: ids.a })).toMatchObject({ ok: false });
    expect(hist()).toBe(h);
  });

  test('delete shows an undoable toast; scale toast reports the factor', () => {
    cmds.run('add', { type: 'ripple' });
    cmds.run('remove', { ownerId: ids.a, effectId: eff(ids.a)[0].id });
    expect(cmds.lastToast).toMatchObject({ message: 'Deleted Ripple', undoable: true });
    cmds.run('add', { type: 'ripple' });
    cmds.run('scale', { ownerIds: [ids.a], percent: 200 });
    expect(cmds.lastToast.message).toMatch(/^Scaled effects to 200%/);
    expect(eff(ids.a)[0].params.wavelength).toBe(18);
  });

  test('move to parent group appends in order; clear toast pluralizes', () => {
    const g = engine.getLayerById(ids.a);
    const parent = { ...g, id: 'grp_test', name: 'Group 1', isGroup: true, type: 'group', effects: [], parentId: null };
    engine.layers.push(parent);
    g.parentId = 'grp_test';
    cmds.run('add', { type: 'ripple' });
    cmds.run('add', { type: 'jitter' });
    const r = cmds.run('move-to-parent', { ownerId: ids.a });
    expect(r).toMatchObject({ ok: true, parentId: 'grp_test', count: 2 });
    expect(cmds.lastToast.message).toBe('Moved effects to “Group 1”');
    expect(eff('grp_test').map((e) => e.type)).toEqual(['ripple', 'jitter']);
    cmds.run('clear', { ownerIds: ['grp_test'] });
    expect(cmds.lastToast.message).toBe('Cleared 2 effects');
  });

  test('hide-all uses engine.setEffectsHidden when present', () => {
    let seen = null;
    engine.setEffectsHidden = (on) => { seen = on; };
    cmds.run('hide-all', { on: true });
    expect(seen).toBe(true);
    expect(cmds.can('hide-all').checked).toBe(true);
    delete engine.setEffectsHidden;
  });

  test('expand is gated on EffectsExpand.expandOwner', () => {
    const V = runtime.window.Vectura;
    cmds.run('add', { type: 'ripple' });
    const had = V.EffectsExpand && V.EffectsExpand.expandOwner;
    V.EffectsExpand = V.EffectsExpand || {};
    delete V.EffectsExpand.expandOwner;
    expect(cmds.can('expand').enabled).toBe(false);
    const h = hist();
    expect(cmds.run('expand', {}).ok).toBe(false);
    expect(hist()).toBe(h);
    const called = [];
    V.EffectsExpand.expandOwner = (eng, id) => { called.push(id); eng.getLayerById(id).effects = []; return { ok: true }; };
    expect(cmds.can('expand').enabled).toBe(true);
    expect(cmds.run('expand', {}).ok).toBe(true);
    expect(called).toEqual([ids.a]);
    expect(hist()).toBe(h + 1);
    if (had) V.EffectsExpand.expandOwner = had; else delete V.EffectsExpand.expandOwner;
  });

  test('effect locked: remove/reset/edit blocked with no history entry', () => {
    cmds.run('add', { type: 'ripple' });
    const id = eff(ids.a)[0].id;
    cmds.run('toggle-lock', { ownerId: ids.a, effectId: id });
    const h = hist();
    expect(cmds.run('remove', { ownerId: ids.a, effectId: id })).toMatchObject({ ok: false, blocked: 'effect-locked' });
    expect(cmds.editParams(ids.a, id, (p) => { p.amplitude = 1; })).toMatchObject({ ok: false });
    expect(hist()).toBe(h);
    expect(cmds.can('remove', { ownerId: ids.a, effectId: id }).reason).toBe('Effect is locked');
  });
});
