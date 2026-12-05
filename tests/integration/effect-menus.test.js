/*
 * Layer Effects menus (2C): item sets per target kind, enabled states and reasons,
 * plural labels, the nothing-selected state, "Apply last" recording rules, and the
 * Effect menubar wiring. Items are matched by data-cmd (the menu item key).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('Layer Effects menus', () => {
  let runtime, window, document, app, EM, LC, E;

  const boot = async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    ({ window, document } = runtime);
    app = window.app = new window.Vectura.App();
    await waitForUi();
    EM = window.Vectura.UI.EffectMenus;
    LC = window.Vectura.UI.Menus.LayerContext;
    E = app.ui.effects;
    app.engine.layers = [];
  };
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const addLayer = (name) => { const id = app.engine.addLayer('wavetable'); if (name) app.engine.getLayerById(id).name = name; return id; };
  const select = (ids) => { app.renderer.setSelection(ids, ids[ids.length - 1]); app.engine.activeLayerId = ids[ids.length - 1]; };
  const byCmd = (items, cmd) => {
    for (const it of items) {
      if (it.key === cmd) return it;
      if (it.submenu) { const f = byCmd(it.submenu, cmd); if (f) return f; }
    }
    return null;
  };
  const keys = (items) => items.filter((i) => i.key).map((i) => i.key);

  test('layer menu keeps existing commands and adds the effects block with the spec labels', async () => {
    await boot();
    const a = addLayer('Spirograph 1');
    select([a]);
    const items = LC._itemsFor(app.ui, app.engine.getLayerById(a));
    ['rename', 'duplicate', 'delete', 'cut', 'copy', 'paste', 'toggle-visibility', 'toggle-lock', 'group', 'expand-into-group',
      'fx-add-sub', 'fx-copy-list', 'fx-paste', 'fx-clear', 'fx-toggle-master', 'fx-expand'].forEach((k) => {
      expect(byCmd(items, k), k).toBeTruthy();
    });
    // Add effect submenu: Distort, Shape, Clip, Mirror with the spec item names
    const sub = byCmd(items, 'fx-add-sub').submenu.map((c) => c.category || c.label);
    // wave 3: effects-b adds Follow path (Distort) and Duplicator (Shape); effects-a adds Line style and Ribbon (Shape)
    // wave 4: effects adds Sculpt (Distort) and Kaleidoscope (Shape)
    expect(sub).toEqual(['Distort', 'Ripple', 'Noise displace', 'Jitter', 'Twist', 'Vortex', 'Polar wrap', 'Warp', 'Lens', 'Roughen', 'Image overlay', 'Follow path', 'Sculpt',
      'Shape', 'Taper', 'Dash chop', 'Shatter', 'Split', 'Line filter', 'Line style', 'Ribbon', 'Duplicator', 'Kaleidoscope', 'Clip', 'Circle',
      'Mirror', 'Line', 'Radial', 'Arc', 'Wallpaper']);
    expect(byCmd(items, 'group').disabled).toBe(true);
    expect(byCmd(items, 'group').reason).toBe('Select 2 or more layers to group');
    expect(byCmd(items, 'paste').reason).toBe('Nothing to paste');
    expect(byCmd(items, 'fx-copy-list').reason).toBe('No effects to copy');
    expect(byCmd(items, 'fx-clear').disabled).toBe(true);
  });

  test('multi-selection pluralizes labels and disables Rename with a reason', async () => {
    await boot();
    const a = addLayer('A'); const b = addLayer('B');
    select([a, b]);
    const items = LC._itemsFor(app.ui, app.engine.getLayerById(b));
    expect(byCmd(items, 'delete').label).toBe('Delete 2 layers');
    expect(byCmd(items, 'duplicate').label).toBe('Duplicate 2 layers');
    expect(byCmd(items, 'toggle-lock').label).toBe('Lock 2 layers');
    expect(byCmd(items, 'toggle-visibility').label).toBe('Hide 2 layers');
    expect(byCmd(items, 'rename').disabled).toBe(true);
    expect(byCmd(items, 'rename').reason).toBe('Select one layer');
    expect(byCmd(items, 'group').disabled).toBeFalsy();
    E.run('add', { type: 'ripple' });
    const items2 = LC._itemsFor(app.ui, app.engine.getLayerById(b));
    expect(byCmd(items2, 'fx-clear').label).toBe('Clear effects on 2 layers');
    expect(byCmd(items2, 'fx-copy-list').label).toBe('Copy effects from B');
  });

  test('locked layers: Rename, Duplicate and Cut are disabled with the locked reason; effects items too', async () => {
    await boot();
    const a = addLayer('A');
    select([a]);
    E.run('add', { type: 'ripple' });
    app.ui.layerLockedIds.add(a);
    const items = LC._itemsFor(app.ui, app.engine.getLayerById(a));
    ['rename', 'duplicate', 'cut', 'fx-add-sub', 'fx-clear'].forEach((k) => {
      expect(byCmd(items, k).disabled, k).toBe(true);
      expect(byCmd(items, k).reason, k).toBe('Layer is locked');
    });
    expect(byCmd(items, 'copy').disabled).toBeFalsy();
  });

  test('fx badge menu, effect row menu and card menu', async () => {
    await boot();
    const a = addLayer('A');
    select([a]);
    E.run('add', { type: 'ripple' });
    E.run('add', { type: 'jitter' });
    const [first, second] = app.engine.getLayerById(a).effects;
    const fx = LC._itemsForTarget(app.ui, { kind: 'fxBadge', ownerId: a });
    expect(keys(fx)).toEqual(['fx-options', 'fx-copy-list', 'fx-paste', 'fx-clear', 'fx-expand', 'fx-hide-all', 'fx-scale']);
    expect(byCmd(fx, 'fx-hide-all').checked).toBe(false);
    const row = LC._itemsForTarget(app.ui, { kind: 'effect', ownerId: a, effectId: first.id });
    expect(keys(row)).toEqual(['fx-options', 'fx-toggle', 'fx-duplicate', 'fx-copy-one', 'fx-paste', 'fx-move-up', 'fx-move-down', 'fx-reset', 'fx-delete']);
    expect(byCmd(row, 'fx-move-up').disabled).toBe(true);
    expect(byCmd(row, 'fx-move-up').reason).toBe('Already first');
    expect(byCmd(row, 'fx-move-down').disabled).toBeFalsy();
    expect(byCmd(row, 'fx-reset').reason).toBe('Already at defaults');
    const last = LC._itemsForTarget(app.ui, { kind: 'effect', ownerId: a, effectId: second.id });
    expect(byCmd(last, 'fx-move-down').reason).toBe('Already last');
    // card menu omits Effect options…
    const card = LC._itemsForTarget(app.ui, { kind: 'effectCard', ownerId: a, effectId: first.id });
    expect(byCmd(card, 'fx-options')).toBeNull();
    // single-effect clipboard relabels Paste
    E.run('copy-one', { ownerId: a, effectId: first.id });
    const row2 = LC._itemsForTarget(app.ui, { kind: 'effect', ownerId: a, effectId: first.id });
    expect(byCmd(row2, 'fx-paste').label).toBe('Paste “Ripple”');
    // with 2+ selected, Effect options… is disabled
    const b = addLayer('B');
    select([a, b]);
    const fx2 = LC._itemsForTarget(app.ui, { kind: 'fxBadge', ownerId: a });
    expect(byCmd(fx2, 'fx-options').reason).toBe('Select one layer');
  });

  test('group row: Add group effect, Expand effects (group and layers), Move effects to group on a child', async () => {
    await boot();
    const a = addLayer('A');
    const gid = app.engine.addGroupLayer();
    app.engine.getLayerById(a).parentId = gid;
    select([gid]);
    const g = LC._itemsFor(app.ui, app.engine.getLayerById(gid));
    expect(byCmd(g, 'fx-add-sub').label).toBe('Add group effect');
    expect(byCmd(g, 'ungroup')).toBeTruthy();
    expect(byCmd(g, 'isolate')).toBeTruthy();
    expect(byCmd(g, 'fx-expand').label).toBe('Expand effects (group and layers)');
    select([a]);
    E.run('add', { type: 'ripple' });
    const child = LC._itemsFor(app.ui, app.engine.getLayerById(a));
    expect(byCmd(child, 'fx-move-all-to-parent').label).toContain('Move effects to');
    // group row menu has no Group item of its own (spec 1.5d)
    expect(byCmd(g, 'group')).toBeNull();
  });

  test('no menu label holds a raw template; the badge menu omits Move without a parent', async () => {
    await boot();
    const a = addLayer('A');
    select([a]);
    E.run('add', { type: 'ripple' });
    const walk = (list, out = []) => { list.forEach((i) => { if (i.label) out.push(i.label); if (i.submenu) walk(i.submenu, out); }); return out; };
    ['fxBadge', 'fxSubrow', 'effect', 'effectCard'].forEach((kind) => {
      const first = app.engine.getLayerById(a).effects[0];
      const items = LC._itemsForTarget(app.ui, { kind, ownerId: a, effectId: first.id });
      walk(items).forEach((l) => expect(l).not.toContain('{'));
    });
    expect(byCmd(LC._itemsForTarget(app.ui, { kind: 'fxBadge', ownerId: a }), 'fx-move-all-to-parent')).toBeNull();
    expect(E.can('move-to-parent', { ownerId: a }).label).not.toContain('{');
  });

  test('empty space menu: Add Layer submenu without Mirror, Paste, Select all, rows and Hide all', async () => {
    await boot();
    const items = LC._itemsForTarget(app.ui, { kind: 'empty' });
    expect(keys(items)).toEqual(['add-layer-sub', 'paste', 'select-all', 'fx-expand-rows', 'fx-collapse-rows', 'fx-hide-all']);
    const add = items[0].submenu.map((i) => i.label);
    expect(add).toEqual(['Algorithm Layer', 'Morph Modifier Group', 'Empty Layer', 'Empty Group']);
    expect(add.join()).not.toMatch(/Mirror/);
    expect(byCmd(items, 'paste').reason).toBe('Nothing to paste');
  });

  test('nothing selected: only Hide all effects is enabled in the Effect menu', async () => {
    await boot();
    app.renderer.setSelection([], null);
    app.engine.activeLayerId = null;
    const items = EM.items({ ui: app.ui, surface: 'menubar' });
    const enabled = [];
    const walk = (list) => list.forEach((i) => { if (i.key && !i.disabled) enabled.push(i.key); if (i.submenu) walk(i.submenu); });
    walk(items);
    expect(enabled).toEqual(['fx-hide-all']);
    expect(byCmd(items, 'fx-apply-last').reason).toBe('No effect applied yet');
    const states = EM.menubarStates(app.ui);
    expect(states['btn-effect-distort'].reason).toBe('Select a layer or group');
  });

  test('Apply last effect records Add menu adds only, never paste, duplicate or drag', async () => {
    await boot();
    const a = addLayer('A');
    select([a]);
    expect(EM.menubarStates(app.ui)['btn-effect-apply-last'].enabled).toBe(false);
    E.run('add', { type: 'ripple' });
    const st = EM.menubarStates(app.ui)['btn-effect-apply-last'];
    expect(st.enabled).toBe(true);
    expect(st.label).toBe('Apply “Ripple”');
    const eff = app.engine.getLayerById(a).effects[0];
    E.run('copy-one', { ownerId: a, effectId: eff.id });
    E.run('paste', { ownerIds: [a] });
    E.run('duplicate', { ownerId: a, effectId: eff.id });
    expect(EM.menubarStates(app.ui)['btn-effect-apply-last'].label).toBe('Apply “Ripple”');
    E.run('add', { type: 'jitter' });
    expect(EM.menubarStates(app.ui)['btn-effect-apply-last'].label).toBe('Apply “Jitter”');
    const before = app.engine.getLayerById(a).effects.length;
    EM.run(app.ui, 'fx-apply-last', {});
    expect(app.engine.getLayerById(a).effects.length).toBe(before + 1);
  });

  test('Effect menubar: unhidden, ordered File, Edit, Object, Effect, View, Insert, Help; Edit gains Cut, Copy, Paste', async () => {
    await boot();
    app.ui.initTopMenuBar();
    app.ui.wireTopMenuCommands();
    const names = [...document.querySelectorAll('#top-menubar [data-top-menu-trigger]')]
      .filter((t) => !t.closest('[hidden]')).map((t) => t.textContent.trim());
    expect(names).toEqual(['File', 'Edit', 'Object', 'Effect', 'View', 'Insert', 'Help']);
    ['btn-menu-cut', 'btn-menu-copy', 'btn-menu-paste', 'btn-insert-morph-modifier'].forEach((id) => {
      expect(document.getElementById(id).hidden, id).toBe(false);
    });
    expect(document.getElementById('btn-menu-cut').querySelector('.top-menu-shortcut').dataset.shortcutMac).toBe('Cmd+X');
    expect(document.getElementById('btn-effect-apply-last').querySelector('.top-menu-shortcut').dataset.shortcutWin).toBe('Shift+Alt+E');
  });

  test('Mirror with 2+ targets shows the caption row only when wrapInMirrorGroup exists', async () => {
    await boot();
    const a = addLayer('A'); const b = addLayer('B');
    select([a, b]);
    const had = window.Vectura.EffectsOps.wrapInMirrorGroup;
    window.Vectura.EffectsOps.wrapInMirrorGroup = undefined;
    let mirror = EM.addItems(app.ui).find((c) => c.key === 'fx-cat:mirror');
    expect(mirror.submenu.some((i) => i.caption)).toBe(false);
    window.Vectura.EffectsOps.wrapInMirrorGroup = () => ({ groupId: 'x' });
    mirror = EM.addItems(app.ui).find((c) => c.key === 'fx-cat:mirror');
    expect(mirror.submenu[0].caption).toBe('Groups the 2 selected layers');
    window.Vectura.EffectsOps.wrapInMirrorGroup = had;
  });
});
