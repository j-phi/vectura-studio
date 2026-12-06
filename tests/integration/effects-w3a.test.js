const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['linestyle', 'ribbon'];

describe('Wave 3 effects A: Line style and Ribbon', () => {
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
    const res = cmds.run('add', { ownerIds: [id], type });
    expect(res && res.ok).not.toBe(false);
    const layer = engine.getLayerById(id);
    expect(layer.effects.map((e) => e.type)).toContain(type);
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const rows = Array.from(doc.querySelectorAll('#left-section-effects .vx-row'));
    expect(rows.some((r) => /Line style|Ribbon/.test(r.textContent))).toBe(true);
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(JSON.stringify(layer.paths.map((p) => p.length))).not.toBe(before);
  });

  test('serialization round-trips both effects', () => {
    const id = engine.addShapeLayer('W3A', [Array.from({ length: 41 }, (_, i) => ({ x: 70 + i * 1.5, y: 90 + Math.sin(i / 5) * 12 }))]);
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
  });

  test('Line style shows only the controls of the chosen style', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'linestyle' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const shown = (key) => { const el = doc.querySelector(`#left-section-effects .fx-ctl[data-fx-keys~="${key}"]`); return !!el && !el.hidden; };
    expect(shown('amplitude')).toBe(true);
    expect(shown('dash')).toBe(false);
    expect(shown('copies')).toBe(false);
    doc.querySelector('#left-section-effects [data-set="style"][data-val="dashed"]').click();
    await wait();
    expect(shown('dash')).toBe(true);
    expect(shown('amplitude')).toBe(false);
    expect(engine.getLayerById(id).effects.slice(-1)[0].params.style).toBe('dashed');
  });

  test('Ribbon with Lines fill turns each path into several parallel passes', () => {
    const id = engine.addShapeLayer('W3A ribbon', [Array.from({ length: 21 }, (_, i) => ({ x: 60 + i * 4, y: 100 }))]);
    select(id);
    expect(engine.getLayerById(id).paths.length).toBe(1);
    cmds.run('add', { ownerIds: [id], type: 'ribbon' });
    expect(engine.getLayerById(id).paths.length).toBe(5);
  });
});
