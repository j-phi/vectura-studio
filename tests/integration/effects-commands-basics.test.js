// EffectsCommands integration (add, gestures, dry-run, events, undo, move, delete, group, hide-all, expand, effect lock); split from effects-commands.test.js, shared setup in
// tests/helpers/effects-commands-fixture.js.
const { useEffectsCommandsFixture } = require('../helpers/effects-commands-fixture');

describe('EffectsCommands integration (basics)', () => {
  let runtime;
  let app;
  let cmds;
  let engine;
  let ids;
  const { events, hist, snap, eff, same } = useEffectsCommandsFixture((s) => {
    ({ runtime, app, cmds, engine, ids } = s);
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
