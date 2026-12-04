const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['followpath', 'duplicator'];

describe('Wave 3 effects B: Follow path, Duplicator', () => {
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
  const wave = (n = 41, x0 = 70) => [Array.from({ length: n }, (_, i) => ({ x: x0 + i * 1.5, y: 90 + Math.sin(i / 5) * 12 }))];

  test.each(NEW_TYPES)('%s is in the Add effect menu', (type) => {
    const items = V.UI.EffectMenus.addItems(app.ui, { flat: true });
    expect(items.some((i) => i.key === `fx-add:${type}`)).toBe(true);
  });

  test.each(NEW_TYPES)('%s adds from the command layer and changes the geometry', (type) => {
    const id = engine.addShapeLayer('W3B', wave());
    select(id);
    const before = engine.getLayerById(id).paths.length;
    const res = cmds.run('add', { ownerIds: [id], type });
    expect(res && res.ok).not.toBe(false);
    const layer = engine.getLayerById(id);
    expect(layer.effects.map((e) => e.type)).toContain(type);
    if (type === 'duplicator') expect(layer.paths.length).toBe(before * 6);
    else expect(layer.paths.length).toBe(before * 8);
  });

  test('Duplicator pen step reaches the layer geometry', () => {
    const saved = V.SETTINGS.pens;
    const id = engine.addShapeLayer('W3B pens', wave());
    const pens = V.SETTINGS.pens;
    expect(pens.length).toBeGreaterThan(1);
    const layer = engine.getLayerById(id);
    layer.effects = [{ ...E.create('duplicator'), params: { ...E.create('duplicator').params, count: 2, penStep: 1 } }];
    engine.regenerateEffects([id]);
    const ids = engine.getLayerById(id).paths.map((p) => p.meta && p.meta.penId);
    expect(ids[0]).toBeUndefined();
    expect(ids[1]).toBeTruthy();
    expect(ids[1]).not.toBe(layer.penId);
    V.SETTINGS.pens = saved;
  });

  test('Follow path from a layer follows it, and regenerates when the guide layer changes', () => {
    const guideId = engine.addShapeLayer('Guide', [Array.from({ length: 21 }, (_, i) => ({ x: 40, y: 20 + i * 8 }))]);
    const artId = engine.addShapeLayer('Art', [[{ x: 100, y: 100 }, { x: 110, y: 100 }]]);
    const art = engine.getLayerById(artId);
    art.effects = [{ ...E.create('followpath'), params: { ...E.create('followpath').params, guide: 'layer', guideLayerId: guideId, count: 3, scaleStart: 100, scaleEnd: 100 } }];
    engine.regenerateEffects([artId]);
    const xs = () => engine.getLayerById(artId).paths.map((p) => p.reduce((s, pt) => s + pt.x, 0) / p.length);
    expect(engine.getLayerById(artId).paths).toHaveLength(3);
    const first = xs();
    first.forEach((x) => expect(Math.abs(x - first[0])).toBeLessThan(2));
    // Move the guide layer: the follower moves with it without being touched.
    const guide = engine.getLayerById(guideId);
    guide.params.posX = 60;
    engine.generate(guideId);
    const second = xs();
    expect(second[0] - first[0]).toBeGreaterThan(30);
  });

  test('Follow path with no guide chosen leaves the art alone and says why', () => {
    const id = engine.addShapeLayer('Art2', wave());
    const layer = engine.getLayerById(id);
    const fx = { ...E.create('followpath'), params: { ...E.create('followpath').params, guide: 'layer', guideLayerId: '' } };
    layer.effects = [fx];
    engine.regenerateEffects([id]);
    expect(engine.getLayerById(id).paths).toHaveLength(1);
    expect(E.notice(fx.id)).toMatch(/guide/i);
  });

  test('serialization round-trips both effects', () => {
    const id = engine.addShapeLayer('W3B rt', wave());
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
    const id = engine.addShapeLayer('W3B ed', wave());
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

  test('Follow path shows the guide-layer picker only when Guide is Layer, listing other layers', async () => {
    const other = engine.addShapeLayer('Other path', wave());
    const id = engine.addShapeLayer('W3B pick', wave());
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'followpath' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const wrap = () => doc.querySelector('#left-section-effects .fx-guide-layer');
    expect(wrap().hidden).toBe(true);
    cmds.editParams(id, e.id, (p) => { p.guide = 'layer'; }, { preview: false });
    await wait();
    expect(wrap().hidden).toBe(false);
    const values = Array.from(wrap().querySelectorAll('option')).map((o) => o.value);
    expect(values).toContain(other);
    expect(values).not.toContain(id);
  });
  test('Follow path guide-layer picker survives a click and commits the chosen layer', async () => {
    const other = engine.addShapeLayer('Pick me', wave());
    const id = engine.addShapeLayer('W3B choose', wave());
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'followpath' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.editParams(id, e.id, (p) => { p.guide = 'layer'; }, { preview: false });
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const pick = () => doc.querySelector('#left-section-effects .fx-guide-select');
    const sel = pick();
    expect(sel).toBeTruthy();
    // A mouse click opens the native dropdown: the picker must not be rebuilt under it.
    sel.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true }));
    sel.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    await wait(40);
    expect(pick()).toBe(sel);
    // Choosing fires input then change on the same element; the choice reaches the params and the picker keeps it.
    sel.value = other;
    sel.dispatchEvent(new win.Event('input', { bubbles: true }));
    expect(pick()).toBe(sel);
    sel.dispatchEvent(new win.Event('change', { bubbles: true }));
    await wait();
    const fx = engine.getLayerById(id).effects.find((x) => x.id === e.id);
    expect(fx.params.guideLayerId).toBe(other);
    expect(pick().value).toBe(other);
  });
});
