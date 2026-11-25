// EffectsCommands integration (targets, locks, labels and paste/drop); split from effects-commands.test.js, shared setup in
// tests/helpers/effects-commands-fixture.js.
const { useEffectsCommandsFixture } = require('../helpers/effects-commands-fixture');

describe('EffectsCommands integration (targets)', () => {
  let runtime;
  let app;
  let cmds;
  let engine;
  let ids;
  const { events, hist, snap, eff, same } = useEffectsCommandsFixture((s) => {
    ({ runtime, app, cmds, engine, ids } = s);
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

});
