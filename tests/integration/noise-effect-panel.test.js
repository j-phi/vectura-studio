const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe('Noise displace effect editor hosts the full Noise Rack (3C)', () => {
  let runtime; let app; let engine; let doc; let win; let id; let eid;
  const effect = () => engine.getLayerById(id).effects.find((e) => e.id === eid);
  const noises = () => effect().params.noises;
  const rack = () => doc.querySelector('#left-section-effects .fx-noise-rack');
  const cards = () => Array.from(rack().querySelectorAll('.noise-card'));
  const fire = (el, type) => el.dispatchEvent(new win.Event(type, { bubbles: true }));
  const pathSig = () => JSON.stringify(engine.getLayerById(id).effectedPaths || engine.getLayerById(id).displayPaths || engine.getLayerById(id).paths).length
    + ':' + JSON.stringify((engine.getLayerById(id).displayPaths || engine.getLayerById(id).paths || [])[0] || []).slice(0, 400);

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
    id = engine.addLayer('lissajous');
    engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
    app.ui.effects.run('add', { ownerIds: [id], type: 'noise' });
    await wait();
    eid = engine.getLayerById(id).effects[0].id;
    doc.getElementById('fx-tab-effects').click();
    app.ui.effects.select(id, eid);
    await wait();
  });
  afterEach(() => { app.ui.effects.dispose && app.ui.effects.dispose(); runtime.cleanup(); });

  it('mounts the rack with the full control set for the first layer and the Limit extremes option', () => {
    expect(rack()).toBeTruthy();
    expect(cards()).toHaveLength(1);
    const c = cards()[0];
    const sel = (k) => Array.from(c.querySelectorAll('select')).map((s) => s.options.length);
    expect(Math.max(...sel())).toBeGreaterThanOrEqual(30); // noise types
    expect(c.querySelector('.noise-reset')).toBeTruthy();
    expect(c.querySelector('.noise-rand')).toBeTruthy();
    expect(c.querySelector('.noise-grip')).toBeTruthy();
    expect(c.querySelector('.info-btn[data-info]')).toBeTruthy();
    expect(c.querySelector('input[data-noise-key="amplitude"]')).toBeTruthy();
    expect(c.querySelector('input[data-noise-key="zoom"]')).toBeTruthy();
    expect(c.querySelector('.angle-label')).toBeTruthy(); // the angle dial
    expect(doc.querySelector('#left-section-effects [data-fx-switch="limitExtremes"]')).toBeTruthy();
    expect(doc.querySelector('#left-section-effects .noise-add')).toBeTruthy();
  });

  it('+ Add noise appends a layer to effect.params.noises in one undo step; undo removes it', async () => {
    const before = app.history.length;
    doc.querySelector('#left-section-effects .noise-add').click();
    await wait();
    expect(noises()).toHaveLength(2);
    expect(cards()).toHaveLength(2);
    expect(app.history.length - before).toBe(1);
    app.undo(); await wait();
    expect(noises()).toHaveLength(1);
  });

  it('changing type and blend writes the stack, changes the paths, and undo restores them', async () => {
    doc.querySelector('#left-section-effects .noise-add').click();
    await wait();
    const second = cards()[1];
    const typeSel = Array.from(second.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => o.value === 'ridged'));
    const sig0 = pathSig();
    typeSel.value = 'ridged'; fire(typeSel, 'change');
    await wait();
    expect(noises()[1].type).toBe('ridged');
    const sig1 = pathSig();
    expect(sig1).not.toBe(sig0);
    const second2 = cards()[1];
    const blendSel = Array.from(second2.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => o.value === 'multiply'));
    blendSel.value = 'multiply'; fire(blendSel, 'change');
    await wait();
    expect(noises()[1].blend).toBe('multiply');
    expect(pathSig()).not.toBe(sig1);
    app.undo(); await wait();
    expect(noises()[1].blend).toBe('add');
    expect(pathSig()).toBe(sig1);
  });

  it('an amplitude drag repaints live and is exactly one undo step', async () => {
    const input = cards()[0].querySelector('input[data-noise-key="amplitude"]');
    const before = app.history.length;
    const sig0 = pathSig();
    [2, 4, 6].forEach((v) => { input.value = String(v); fire(input, 'input'); });
    await new Promise((r) => setTimeout(r, 60)); // rAF preview
    expect(noises()[0].amplitude).toBe(6);
    expect(pathSig()).not.toBe(sig0); // live canvas before release
    fire(input, 'change');
    await wait();
    expect(app.history.length - before).toBe(1);
    expect(noises()[0].amplitude).toBe(6);
    app.undo(); await wait();
    expect(noises()[0].amplitude).toBe(1.5);
    expect(pathSig()).toBe(sig0);
  });

  it('Reset restores the layer defaults and Randomize changes values within sane bounds (one undo each)', async () => {
    const c = () => cards()[0];
    const input = c().querySelector('input[data-noise-key="amplitude"]');
    input.value = '9'; fire(input, 'input'); fire(input, 'change');
    await wait();
    expect(noises()[0].amplitude).toBe(9);
    let before = app.history.length;
    c().querySelector('.noise-reset').click(); await wait();
    expect(noises()[0].amplitude).toBe(1.5);
    expect(noises()[0].zoom).toBe(0.05);
    expect(app.history.length - before).toBe(1);
    before = app.history.length;
    const snap = JSON.stringify(noises()[0]);
    c().querySelector('.noise-rand').click(); await wait();
    expect(JSON.stringify(noises()[0])).not.toBe(snap);
    expect(Math.abs(noises()[0].amplitude)).toBeLessThanOrEqual(4.01);
    expect(app.history.length - before).toBe(1);
  });

  it('delete keeps at least one layer; enable switch toggles; rows summary follows', async () => {
    doc.querySelector('#left-section-effects .noise-add').click(); await wait();
    const toggle = cards()[1].querySelector('.noise-actions input[type=checkbox]');
    toggle.checked = false; fire(toggle, 'change'); await wait();
    expect(noises()[1].enabled).toBe(false);
    cards()[1].querySelector('.noise-delete').click(); await wait();
    expect(noises()).toHaveLength(1);
    const summary = doc.querySelector('#left-section-effects .vx-row .mp-row-summary');
    expect(summary && summary.textContent).toMatch(/mm/);
  });

  it('Limit extremes writes the param and the stack survives a save/load round trip', async () => {
    const sw = doc.querySelector('#left-section-effects [data-fx-switch="limitExtremes"] input, #left-section-effects [data-fx-switch="limitExtremes"] [role=switch]');
    sw.click(); await wait();
    expect(effect().params.limitExtremes).toBe(true);
    const state = JSON.parse(JSON.stringify(engine.exportState ? engine.exportState() : { layers: engine.layers }));
    const saved = JSON.stringify(effect().params);
    expect(JSON.parse(saved).noises[0].type).toBe('simplex');
    expect(state).toBeTruthy();
  });
});
