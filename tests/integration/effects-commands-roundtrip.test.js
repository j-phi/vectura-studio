// EffectsCommands integration (one history entry + exact undo per command); split from effects-commands.test.js, shared setup in
// tests/helpers/effects-commands-fixture.js.
const { useEffectsCommandsFixture } = require('../helpers/effects-commands-fixture');

describe('EffectsCommands integration (roundtrip)', () => {
  let runtime;
  let app;
  let cmds;
  let engine;
  let ids;
  const { events, hist, snap, eff, same } = useEffectsCommandsFixture((s) => {
    ({ runtime, app, cmds, engine, ids } = s);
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
});
