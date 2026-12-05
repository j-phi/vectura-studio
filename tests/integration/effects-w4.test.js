const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const NEW_TYPES = ['kaleidoscope', 'sculpt'];

describe('Wave 4 effects: Kaleidoscope and Sculpt', () => {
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
  const art = () => [Array.from({ length: 41 }, (_, i) => ({ x: 80 + i * 1.2, y: 80 + Math.sin(i / 4) * 14 }))];

  test.each(NEW_TYPES)('%s is in the Add effect menu', (type) => {
    const items = V.UI.EffectMenus.addItems(app.ui, { flat: true });
    expect(items.some((i) => i.key === `fx-add:${type}`)).toBe(true);
  });

  test('Kaleidoscope adds from the command layer and fills the wedges', () => {
    const id = engine.addShapeLayer('W4 K', art());
    select(id);
    const res = cmds.run('add', { ownerIds: [id], type: 'kaleidoscope' });
    expect(res && res.ok).not.toBe(false);
    const layer = engine.getLayerById(id);
    expect(layer.effects.map((e) => e.type)).toContain('kaleidoscope');
    expect(layer.paths.length).toBeGreaterThanOrEqual(1);
  });

  test('Sculpt strokes added to the effect reach the layer geometry and undo restores it', () => {
    const id = engine.addShapeLayer('W4 S', art());
    select(id);
    const sig = () => JSON.stringify(engine.getLayerById(id).paths.map((p) => p.map((q) => [Math.round(q.x * 100), Math.round(q.y * 100)])));
    cmds.run('add', { ownerIds: [id], type: 'sculpt' });
    const fx = engine.getLayerById(id).effects.slice(-1)[0];
    const before = sig(); // the registry may drop collinear points, so compare against the empty-stroke pass
    const stroke = { tool: 'swirl', radius: 40, strength: 100, pts: [[0, 0], [5, 3]] };
    cmds.editParams(id, fx.id, (p) => { p.strokes = V.Sculpt.addStroke(p.strokes, stroke); }, { preview: false });
    expect(sig()).not.toBe(before);
    cmds.editParams(id, fx.id, (p) => { p.strokes = V.Sculpt.undoStroke(p.strokes); }, { preview: false });
    expect(sig()).toBe(before);
  });

  test('Sculpt gesture mode paints one stroke per drag and Esc leaves the mode', () => {
    const id = engine.addShapeLayer('W4 G', art());
    select(id);
    cmds.run('add', { ownerIds: [id], type: 'sculpt' });
    const fx = engine.getLayerById(id).effects.slice(-1)[0];
    cmds.select(id, fx.id);
    const SM = V.SculptMode;
    SM.start(id, fx.id, app.renderer);
    expect(SM.active).toBe(true);
    const t = V.EffectOverlays.resolveTarget(app.renderer);
    expect(t).toBeTruthy();
    const w = t.frame.toDoc({ x: t.ctx.anchor.x, y: t.ctx.anchor.y });
    expect(SM.down(app.renderer, w, {})).toBe(true);
    V.EffectOverlays.drag(app.renderer, null, { x: w.x + 4, y: w.y + 1 }, 'move');
    V.EffectOverlays.drag(app.renderer, null, { x: w.x + 9, y: w.y + 3 }, 'move');
    V.EffectOverlays.drag(app.renderer, null, { x: w.x + 12, y: w.y + 4 }, 'end');
    const strokes = engine.getLayerById(id).effects.slice(-1)[0].params.strokes;
    expect(strokes).toHaveLength(1);
    expect(strokes[0].pts.length).toBeGreaterThanOrEqual(3);
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(SM.active).toBe(false);
  });

  test('serialization round-trips both effects, strokes included', () => {
    const id = engine.addShapeLayer('W4 rt', art());
    const layer = engine.getLayerById(id);
    const sc = E.create('sculpt');
    sc.params.strokes = [{ tool: 'push', radius: 20, strength: 80, dir: 1, pts: [[0, 0], [4, 1]] }];
    layer.effects = [E.create('kaleidoscope'), sc];
    engine.regenerateEffects([id]);
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === id);
    expect(back.effects).toEqual(layer.effects);
  });

  test.each(NEW_TYPES)('%s has a bespoke editor and every schema key is reachable', async (type) => {
    expect(V.UI.EffectEditors.has(type)).toBe(true);
    const id = engine.addShapeLayer('W4 ed', art());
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
    if (type === 'sculpt') {
      expect(body.querySelector('[data-act="sculpt-mode"]')).toBeTruthy();
      expect(body.querySelector('[data-act="sculpt-undo"]')).toBeTruthy();
    }
  });
});
