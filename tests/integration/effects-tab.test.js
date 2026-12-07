const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe('Effects tab (left pane)', () => {
  let runtime;
  let app;
  let engine;
  let doc;
  let win;
  const effects = () => engine.getActiveLayer().effects || [];
  const types = () => effects().map((e) => e.type);
  const rows = () => Array.from(doc.querySelectorAll('#left-section-effects .vx-row'));
  const select = (id) => {
    engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
  };

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window;
    doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app;
    engine = app.engine;
  });
  afterEach(() => { app.ui.effects.dispose && app.ui.effects.dispose(); runtime.cleanup(); });

  it('shows Algorithm | Effects (N) for an algorithm layer and keeps the Algorithm tab enabled', () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    const tabs = doc.getElementById('left-tabs');
    expect(tabs.hidden).toBe(false);
    expect(doc.getElementById('fx-tab-algorithm').getAttribute('aria-disabled')).toBe(null);
    expect(doc.getElementById('fx-tab-effects').textContent.trim()).toBe('Effects');
    app.ui.effects.run('add', { ownerIds: [id], type: 'ripple' });
    app.ui.effects.run('add', { ownerIds: [id], type: 'twist' });
    expect(doc.getElementById('fx-tab-effects').textContent.replace(/\s+/g, ' ').trim()).toBe('Effects (2)');
  });

  it('opens a group on Effects with the Algorithm tab disabled', () => {
    const a = engine.addLayer('harmonograph');
    const b = engine.addLayer('rings');
    app.renderer.setSelection([a, b], b);
    app.ui.groupSelection();
    const g = engine.getActiveLayer();
    expect(g.isGroup).toBe(true);
    app.ui.buildControls();
    expect(doc.getElementById('fx-tab-algorithm').getAttribute('aria-disabled')).toBe('true');
    expect(doc.getElementById('fx-tab-effects').getAttribute('aria-selected')).toBe('true');
    expect(doc.getElementById('left-section-effects').hidden).toBe(false);
  });

  it('opens a new text layer on its first (Text) tab with the Text field visible', () => {
    const id = engine.addLayer('text');
    select(id);
    expect(doc.getElementById('fx-tab-algorithm').textContent.trim()).toBe('Text');
    expect(doc.getElementById('fx-tab-algorithm').getAttribute('aria-selected')).toBe('true');
    expect(doc.getElementById('fx-tab-effects').getAttribute('aria-selected')).toBe('false');
    expect(doc.getElementById('left-section-effects').hidden).toBe(true);
    expect(doc.querySelector('textarea[data-text-content]')).toBeTruthy();
    expect(doc.querySelector('.left-panel-sections').style.display).not.toBe('none');
  });

  it('opens a shape layer on its first (Path) tab, and keeps an explicit switch to Effects for that layer', () => {
    const shape = new win.Vectura.Layer('first-tab-shape', 'shape', 'Path');
    engine.layers.push(shape);
    select(shape.id);
    expect(doc.getElementById('fx-tab-algorithm').textContent.trim()).toBe('Path');
    expect(doc.getElementById('fx-tab-algorithm').getAttribute('aria-selected')).toBe('true');
    expect(doc.getElementById('left-section-effects').hidden).toBe(true);
    doc.getElementById('fx-tab-effects').click();
    app.ui.buildControls();
    expect(doc.getElementById('fx-tab-effects').getAttribute('aria-selected')).toBe('true');
  });

  it('adds through the + Add effect menu and mounts the schema controls', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    doc.getElementById('fx-tab-effects').click();
    doc.querySelector('#left-section-effects .vx-stack-add').click();
    const item = Array.from(doc.querySelectorAll('.fx-add-item')).find((b) => b.textContent === 'Ripple');
    item.click();
    await wait();
    expect(types()).toEqual(['ripple']);
    expect(rows().length).toBe(1);
    const body = doc.querySelector('#left-section-effects .fx-editor');
    expect(body.textContent).toMatch(/Ripple/);
    expect(body.querySelectorAll('input[type=range]').length).toBeGreaterThanOrEqual(4); // amplitude, wavelength, phase, strength
    expect(body.querySelector('[data-set="direction"][data-val="radial"]')).toBeTruthy();
    expect(body.querySelector('[data-fx-envelope]')).toBeTruthy();
    expect(body.querySelector('.fx-seed-row')).toBe(null); // Ripple has no randomness
  });

  it('Change type within a category carries params; across categories resets in one undo step', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    app.ui.effects.run('add', { ownerIds: [id], type: 'ripple' });
    await wait();
    doc.getElementById('fx-tab-effects').click();
    const eid = effects()[0].id;
    const before = app.history.length;
    const res = app.ui.effects.run('change-type', { ownerId: id, effectId: eid, type: 'taper' });
    expect(res.ok).not.toBe(false);
    expect(types()).toEqual(['taper']);
    expect(app.history.length - before).toBe(1);
    expect(effects()[0].params.axis).toBeDefined();
  });

  it('a strength drag is one undo step and the type picker opens from Change type', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    app.ui.effects.run('add', { ownerIds: [id], type: 'ripple' });
    await wait();
    doc.getElementById('fx-tab-effects').click();
    const strength = doc.querySelector('.fx-envelope input[type=range]');
    const before = app.history.length;
    [90, 80, 60].forEach((v) => { strength.value = String(v); strength.dispatchEvent(new win.Event('input', { bubbles: true })); });
    strength.dispatchEvent(new win.Event('change', { bubbles: true }));
    await wait();
    expect(effects()[0].envelope.strength).toBe(60);
    expect(app.history.length - before).toBe(1);
    doc.querySelector('.fx-editor [data-act="change-type"]').click();
    expect(doc.querySelectorAll('.fx-editor .vx-type-card').length).toBeGreaterThan(3);
    expect(doc.querySelector('.fx-editor .vx-type-card.is-current').dataset.pick).toBe('ripple');
  });

  it('Alt+ArrowDown reorders and keeps focus; Backspace deletes; neither reaches the nudge', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    ['ripple', 'twist', 'jitter'].forEach((t) => app.ui.effects.run('add', { ownerIds: [id], type: t }));
    await wait();
    doc.getElementById('fx-tab-effects').click();
    const posX = engine.getActiveLayer().params.posX;
    let docKeys = 0;
    doc.addEventListener('keydown', () => { docKeys += 1; });
    const first = rows()[0];
    first.focus();
    first.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
    await wait();
    expect(types()).toEqual(['twist', 'ripple', 'jitter']);
    expect(doc.activeElement.dataset.fxType).toBe('ripple');
    expect(docKeys).toBe(0);
    doc.activeElement.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    await wait();
    expect(types()).toEqual(['twist', 'jitter']);
    expect(engine.getActiveLayer().params.posX).toBe(posX);
    expect(docKeys).toBe(0);
  });

  it('shows the master-off banner and Show restores the effects', async () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    app.ui.effects.run('add', { ownerIds: [id], type: 'ripple' });
    app.ui.effects.run('toggle-master', { ownerIds: [id], on: false });
    await wait();
    doc.getElementById('fx-tab-effects').click();
    const banner = doc.querySelector('[data-fx-banner="off"]');
    expect(banner.textContent.replace(/\s+/g, ' ').trim()).toBe('Effects on this layer are hidden · Show');
    banner.querySelector('button').click();
    expect(engine.getActiveLayer().effectsEnabled).toBe(true);
  });

  it('keeps effects when the algorithm type changes (they live on the layer, not in params)', () => {
    const id = engine.addLayer('harmonograph');
    select(id);
    app.ui.effects.run('add', { ownerIds: [id], type: 'ripple' });
    const layer = engine.getActiveLayer();
    layer.type = 'rings';
    layer.params = { ...layer.params };
    select(id);
    expect(engine.getActiveLayer().effects.length).toBe(1);
    expect(doc.getElementById('fx-tab-effects').textContent.replace(/\s+/g, ' ').trim()).toBe('Effects (1)');
  });
});
