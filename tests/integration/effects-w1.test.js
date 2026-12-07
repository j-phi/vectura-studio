const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['vortex', 'polarwrap', 'dashchop'];

describe('Wave 1 effects: Vortex, Polar wrap, Dash chop, Mirror N-fold', () => {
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
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => /Vortex|Polar wrap|Dash chop/.test(r.textContent))).toBe(true);
    expect(JSON.stringify(layer.paths.map((p) => p.length))).not.toBe(before);
    expect(layer.paths.length).toBeGreaterThan(0);
  });

  test('serialization round-trips every new effect and an N-fold mirror', () => {
    const id = engine.addShapeLayer('W1', [Array.from({ length: 41 }, (_, i) => ({ x: 70 + i * 1.5, y: 90 + Math.sin(i / 5) * 12 }))]);
    const layer = engine.getLayerById(id);
    const mirror = E.create('mirror', { subtype: 'radial' });
    mirror.params.mirrors[0].mode = 'nfold';
    mirror.params.mirrors[0].count = 7;
    mirror.params.mirrors[0].reflect = true;
    layer.effects = [E.create('vortex'), E.create('polarwrap'), mirror, E.create('dashchop')];
    engine.regenerateEffects([id]);
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === id);
    expect(back.effects).toEqual(layer.effects);
    fresh.generate(back.id);
    expect(JSON.stringify(back.paths)).toBe(JSON.stringify(layer.paths));
  });

  test('an old Mirror radial effect loads and applies as before', () => {
    const m = E.create('mirror', { subtype: 'radial' });
    expect(m.params.mirrors[0].mode).toBe('dihedral');
    const norm = E.normalize(JSON.parse(JSON.stringify(m)));
    expect(norm.params.mirrors[0].mode).toBe('dihedral');
    expect(norm.params.mirrors[0].reflect).toBeUndefined();
  });

  test('Mirror panel offers the N-fold mode and folds up to 36', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'mirror', subtype: 'radial' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const panel = doc.querySelector('#left-section-effects');
    const tile = panel.querySelector('[data-set="mode"][data-val="nfold"]');
    expect(tile).toBeTruthy();
    tile.click();
    await wait();
    const m = engine.getLayerById(id).effects.slice(-1)[0].params.mirrors[0];
    expect(m.mode).toBe('nfold');
    const count = panel.querySelector('input[type="range"][data-param="count"], [data-param="count"] input[type="range"], input[data-param="count"]');
    expect(count && Number(count.max)).toBe(36);
    expect(panel.querySelector('[data-set="reflect"][data-val="true"]')).toBeTruthy();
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
      expect(body.querySelector(`.fx-type-controls .fx-ctl[data-fx-keys~="${c.key}"]`)).toBeTruthy();
    });
    expect(body.style.getPropertyValue('--vx-type-color')).toMatch(/--fx-cat-(distort|shape)/);
  });

  test('dash chop pen weight sliders write the pens list and the budget notice shows', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'dashchop' });
    const e = engine.getLayerById(id).effects.slice(-1)[0];
    expect(e.params.pens.length).toBe(V.SETTINGS.pens.length);
    cmds.select(id, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    const rows = doc.querySelectorAll('#left-section-effects .fx-dash-pens .fx-swatch, #left-section-effects .fx-dash-pens .fx-pen-swatch');
    expect(rows.length).toBe(V.SETTINGS.pens.length);
    const cfg = V.EFFECTS_CONFIG.dashChop;
    const prev = cfg.maxDashes;
    cfg.maxDashes = 5;
    try {
      cmds.editParams(id, e.id, (p) => { p.minRun = 0.5; p.maxRun = 0.8; p.minGap = 0.5; p.maxGap = 0.8; }, { preview: false });
      await wait(400);
      expect(E.notice(e.id)).toMatch(/Min run/);
      const note = doc.querySelector('#left-section-effects [data-fx-dash-notice]');
      expect(note && note.hidden).toBe(false);
      expect(note.textContent).toMatch(/Min run/);
    } finally { cfg.maxDashes = prev; }
  });
});
