/*
 * Layer clipboard (2C): copy/paste a subtree with new ids (effects included),
 * cut is one undo step, and the keyboard handler skips text fields and canvas text editing.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('Layer clipboard', () => {
  let runtime, window, document, app, CB;

  const boot = async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    ({ window, document } = runtime);
    app = window.app = new window.Vectura.App();
    await waitForUi();
    CB = window.Vectura.UI.LayerClipboard;
    CB._reset();
    app.engine.layers = [];
  };
  afterEach(() => { CB?._reset?.(); runtime?.cleanup?.(); runtime = null; });

  const select = (ids) => { app.renderer.setSelection(ids, ids[ids.length - 1]); app.engine.activeLayerId = ids[ids.length - 1]; };
  const key = (k, target, extra = {}) => {
    const ev = new window.KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...extra });
    (target || window).dispatchEvent(ev);
    return ev;
  };

  test('copy then paste a group subtree: new ids, effects cloned with new ids, pasted above the primary selection', async () => {
    await boot();
    const gid = app.engine.addGroupLayer();
    const child = app.engine.addLayer('wavetable');
    app.engine.getLayerById(child).parentId = gid;
    app.ui.effects.run('add', { type: 'ripple', ownerIds: [child] });
    const other = app.engine.addLayer('wavetable');
    select([gid]);
    expect(CB.copy(app.ui).ok).toBe(true);
    select([other]);
    const before = app.engine.layers.length;
    expect(CB.paste(app.ui).ok).toBe(true);
    expect(app.engine.layers.length).toBe(before + 2);
    const ids = new Set(app.engine.layers.map((l) => l.id));
    expect(ids.size).toBe(app.engine.layers.length);
    const newGroup = app.engine.layers.filter((l) => l.isGroup && l.id !== gid)[0];
    const newChild = app.engine.layers.find((l) => l.parentId === newGroup.id);
    expect(newChild).toBeTruthy();
    expect(newChild.effects.length).toBe(1);
    expect(newChild.effects[0].id).not.toBe(app.engine.getLayerById(child).effects[0].id);
    expect(newChild.effects[0].type).toBe('ripple');
    // placed directly after the primary selection
    expect(app.engine.layers.findIndex((l) => l.id === newGroup.id)).toBeGreaterThan(app.engine.layers.findIndex((l) => l.id === other));
    expect(app.renderer.selectedLayerIds.has(newGroup.id)).toBe(true);
  });

  test('nested selection copies only the ancestor', async () => {
    await boot();
    const gid = app.engine.addGroupLayer();
    const child = app.engine.addLayer('wavetable');
    app.engine.getLayerById(child).parentId = gid;
    select([gid, child]);
    expect(CB.topLevelSelection(app.ui)).toEqual([gid]);
  });

  test('cut removes the layers as one undo step and Undo restores them; paste returns them with new ids', async () => {
    await boot();
    const a = app.engine.addLayer('wavetable');
    const b = app.engine.addLayer('wavetable');
    app.pushHistory();
    select([a]);
    const hist = app.history.length;
    expect(CB.cut(app.ui).ok).toBe(true);
    expect(app.engine.getLayerById(a)).toBeFalsy();
    expect(app.history.length).toBe(hist + 1);
    app.undo();
    expect(app.engine.getLayerById(a)).toBeTruthy();
    expect(app.engine.getLayerById(b)).toBeTruthy();
    select([b]);
    const n = app.engine.layers.length;
    CB.paste(app.ui);
    expect(app.engine.layers.length).toBe(n + 1);
  });

  test('locked layers cannot be cut but can be copied', async () => {
    await boot();
    const a = app.engine.addLayer('wavetable');
    select([a]);
    app.ui.layerLockedIds.add(a);
    expect(CB.canCut(app.ui)).toBe(false);
    expect(CB.canCopy(app.ui)).toBe(true);
    expect(CB.cut(app.ui).ok).toBe(false);
    expect(app.engine.getLayerById(a)).toBeTruthy();
  });

  test('paste with an empty clipboard does nothing and does not consume the key', async () => {
    await boot();
    const a = app.engine.addLayer('wavetable');
    select([a]);
    const n = app.engine.layers.length;
    const ev = key('v');
    expect(ev.defaultPrevented).toBe(false);
    expect(app.engine.layers.length).toBe(n);
  });

  test('Cmd/Ctrl+C then V on the canvas copies and pastes; text fields and canvas text editing are skipped', async () => {
    await boot();
    const a = app.engine.addLayer('wavetable');
    select([a]);
    const n = app.engine.layers.length;
    expect(key('c').defaultPrevented).toBe(true);
    expect(CB.hasClipboard()).toBe(true);
    expect(key('v').defaultPrevented).toBe(true);
    expect(app.engine.layers.length).toBe(n + 1);
    // a text field never triggers the layer clipboard
    const input = document.createElement('input');
    document.body.appendChild(input);
    CB._reset();
    const c = key('c', input);
    expect(c.defaultPrevented).toBe(false);
    expect(CB.hasClipboard()).toBe(false);
    const x = key('x', input);
    expect(x.defaultPrevented).toBe(false);
    // canvas text editing
    select([a]);
    const realIsActive = app.textEdit.isActive;
    app.textEdit.isActive = () => true;
    const before = app.engine.layers.length;
    expect(key('x').defaultPrevented).toBe(false);
    expect(app.engine.layers.length).toBe(before);
    app.textEdit.isActive = realIsActive;
  });

  test('Shift+Alt+E applies the last effect; ignored in a text field', async () => {
    await boot();
    const a = app.engine.addLayer('wavetable');
    select([a]);
    app.ui.effects.run('add', { type: 'twist' });
    const count = () => app.engine.getLayerById(a).effects.length;
    expect(count()).toBe(1);
    const fire = (target) => (target || window).dispatchEvent(new window.KeyboardEvent('keydown', { key: '´', code: 'KeyE', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    fire();
    expect(count()).toBe(2);
    const input = document.createElement('input');
    document.body.appendChild(input);
    fire(input);
    expect(count()).toBe(2);
  });
});
