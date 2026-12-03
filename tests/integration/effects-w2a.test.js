const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['shatter', 'split', 'warp', 'lens'];

describe('Wave 2 effects-a through the registry: Shatter, Split, Warp, Lens', () => {
  let runtime; let win; let V; let E; let app; let engine; let cmds;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    win = runtime.window;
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
  const sig = (layer) => JSON.stringify(layer.paths.map((p) => p.length));
  const grid = () => {
    const out = [];
    for (let i = 0; i <= 8; i += 1) { out.push([{ x: 60 + i * 10, y: 60 }, { x: 60 + i * 10, y: 140 }]); out.push([{ x: 60, y: 60 + i * 10 }, { x: 140, y: 60 + i * 10 }]); }
    return out;
  };

  test.each(NEW_TYPES)('%s is in the Add effect menu', (type) => {
    const items = V.UI.EffectMenus.addItems(app.ui, { flat: true });
    expect(items.some((i) => i.key === `fx-add:${type}`)).toBe(true);
  });

  test.each(NEW_TYPES)('%s adds from the command layer, changes the geometry, and bypass restores it', (type) => {
    const id = engine.addShapeLayer('W2A', grid());
    select(id);
    const layer = engine.getLayerById(id);
    const before = JSON.stringify(layer.paths);
    const res = cmds.run('add', { ownerIds: [id], type });
    expect(res && res.ok).not.toBe(false);
    expect(layer.effects.map((e) => e.type)).toContain(type);
    expect(JSON.stringify(layer.paths)).not.toBe(before);
    expect(layer.paths.length).toBeGreaterThan(0);
    layer.effects.forEach((e) => { e.enabled = false; });
    engine.regenerateEffects([id]);
    expect(JSON.stringify(layer.paths)).toBe(before);
  });

  test('Warp output is smooth: a long straight edge becomes many points that follow the arc', () => {
    const id = engine.addShapeLayer('W2A-warp', [[{ x: 50, y: 100 }, { x: 150, y: 100 }], [{ x: 50, y: 50 }, { x: 150, y: 150 }]]);
    const layer = engine.getLayerById(id);
    const eff = E.create('warp');
    eff.params.bend = 60;
    layer.effects = [eff];
    engine.regenerateEffects([id]);
    const longest = layer.paths.reduce((a, p) => (p.length > a.length ? p : a), []);
    expect(longest.length).toBeGreaterThan(6);
  });

  test('serialization round-trips every new effect', () => {
    const id = engine.addShapeLayer('W2A-ser', grid());
    const layer = engine.getLayerById(id);
    layer.effects = NEW_TYPES.map((t) => E.create(t));
    engine.regenerateEffects([id]);
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === id);
    expect(back.effects).toEqual(layer.effects);
    fresh.generate(back.id);
    expect(JSON.stringify(back.paths)).toBe(JSON.stringify(layer.paths));
  });

  test('editors mount with picture toggles in the category language; dial where a direction is set', async () => {
    const id = engine.addShapeLayer('W2A-ui', grid());
    select(id);
    NEW_TYPES.forEach((t) => cmds.run('add', { ownerIds: [id], type: t }));
    const layer = engine.getLayerById(id);
    const doc = win.document;
    for (const e of layer.effects) {
      cmds.select(id, e.id);
      const host = doc.createElement('div');
      doc.body.appendChild(host);
      V.UI.EffectEditor.mount(host, { ui: app.ui, ownerId: id, effectId: e.id });
      await wait(20);
      expect(host.querySelector('.vx-pic-row')).toBeTruthy();
      if (e.type === 'split' || e.type === 'lens') expect(host.querySelector('[data-dial], .dial, [class*="dial"]')).toBeTruthy();
      expect(host.querySelectorAll('.fx-ctl').length).toBeGreaterThan(2);
      host.remove();
    }
  });

  test('Shatter piece budget names the control to lower', () => {
    const id = engine.addShapeLayer('W2A-budget', grid());
    const layer = engine.getLayerById(id);
    const eff = E.create('shatter');
    layer.effects = [eff];
    const cfg = V.EFFECTS_CONFIG.cutBudget;
    const keep = cfg.maxPieces;
    cfg.maxPieces = 5;
    try {
      engine.regenerateEffects([id]);
      expect(E.CellCut.notice(eff.id)).toMatch(/Lower Pieces/);
    } finally { cfg.maxPieces = keep; }
  });
});
