const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['roughen', 'linefilter', 'imageoverlay'];

describe('Wave 2 effects B: Roughen, Line filter, Image overlay', () => {
  let runtime; let win; let V; let E; let app; let engine; let doc; let cmds;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    win = runtime.window;
    doc = win.document;
    if (typeof win.getThemeToken !== 'function') win.getThemeToken = (_t, fb) => fb ?? '';
    V = win.Vectura;
    E = V.Effects;
    win.app = new V.App();
    await wait();
    app = win.app;
    engine = app.engine;
    cmds = app.ui.effects;
  });
  afterAll(() => { cmds.dispose && cmds.dispose(); runtime?.cleanup?.(); runtime = null; });

  const select = (id) => { engine.activeLayerId = id; app.renderer.setSelection([id], id); app.ui.buildControls(); };

  test.each(NEW_TYPES)('%s is in the Add effect menu', (type) => {
    const items = V.UI.EffectMenus.addItems(app.ui, { flat: true });
    expect(items.some((i) => i.key === `fx-add:${type}`)).toBe(true);
  });

  test.each(NEW_TYPES)('%s adds from the command layer, shows in the Effects list and changes the geometry', async (type) => {
    const id = engine.addLayer('harmonograph');
    select(id);
    const before = JSON.stringify(engine.getLayerById(id).paths.map((p) => p.length));
    const beforeCount = engine.getLayerById(id).paths.length;
    const res = cmds.run('add', { ownerIds: [id], type });
    expect(res && res.ok).not.toBe(false);
    const layer = engine.getLayerById(id);
    expect(layer.effects.map((e) => e.type)).toContain(type);
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const rows = Array.from(doc.querySelectorAll('#left-section-effects .vx-row'));
    expect(rows.some((r) => /Roughen|Line filter|Image overlay/.test(r.textContent))).toBe(true);
    expect(layer.paths.length).toBeGreaterThan(0);
    if (type === 'linefilter') {
      // Defaults show everything; narrowing the window drops paths.
      const e = layer.effects.slice(-1)[0];
      cmds.editParams(id, e.id, (p) => { p.end = 50; }, { preview: false });
      await wait();
      expect(engine.getLayerById(id).paths.length).toBeLessThan(beforeCount || Infinity);
    } else {
      expect(JSON.stringify(layer.paths.map((p) => p.length))).not.toBe(before);
    }
  });

  test('bypassing the effect restores the original geometry', () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    const before = JSON.stringify(engine.getLayerById(id).paths);
    cmds.run('add', { ownerIds: [id], type: 'roughen' });
    const layer = engine.getLayerById(id);
    expect(JSON.stringify(layer.paths)).not.toBe(before);
    const e = layer.effects.slice(-1)[0];
    e.enabled = false;
    engine.regenerateEffects([id]);
    expect(JSON.stringify(engine.getLayerById(id).paths)).toBe(before);
  });

  test('serialization round-trips every new effect', () => {
    const id = engine.addShapeLayer('W2B', [Array.from({ length: 41 }, (_, i) => ({ x: 70 + i * 1.5, y: 90 + Math.sin(i / 5) * 12 }))]);
    const layer = engine.getLayerById(id);
    layer.effects = NEW_TYPES.map((t) => E.create(t));
    engine.regenerateEffects([id]);
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === id);
    expect(back.effects).toEqual(layer.effects);
  });

  test.each(NEW_TYPES)('%s has a bespoke editor and every schema key is reachable', async (type) => {
    expect(V.UI.EffectEditors.has(type)).toBe(true);
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const body = doc.querySelector('#left-section-effects .fx-editor');
    E.get(type).schema.forEach((c) => {
      expect(body.querySelector(`.fx-ctl[data-fx-keys~="${c.key}"]`)).toBeTruthy();
    });
    expect(body.style.getPropertyValue('--vx-type-color')).toMatch(/--fx-cat-(distort|shape)/);
  });

  test('Image overlay shows the built-in picture block and Choose/Clear controls', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'imageoverlay' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const pic = doc.querySelector('#left-section-effects .fx-overlay-pic');
    expect(pic).toBeTruthy();
    expect(pic.querySelector('[data-act="choose"]')).toBeTruthy();
    expect(pic.querySelector('[data-act="clear"]').disabled).toBe(true);
  });

  test('Roughen shows the Size unit beside the slider label and follows the unit toggle', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'roughen' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const unit = () => doc.querySelector('#left-section-effects [data-fx-keys="size"] .fx-unit');
    expect(unit()).toBeTruthy();
    expect(unit().textContent).toBe('mm');
    cmds.editParams(id, e.id, (p) => { p.sizeUnit = 'pct'; }, { preview: false });
    await wait();
    expect(unit().textContent).toBe('%');
  });
});
