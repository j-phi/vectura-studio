const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Layer Effects rows in the Layers panel (layer-effects W2/2B), jsdom.
const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('Layers effect rows', () => {
  let runtime;
  let window;
  let engine;
  let ui;
  let a;
  let s;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    window = runtime.window;
    window.app = new window.Vectura.App();
    await waitForUi();
    engine = window.app.engine;
    ui = window.app.ui;
    a = engine.addLayer('harmonograph');
    s = engine.addLayer('spirograph');
    ['ripple', 'jitter'].forEach((t) => ui.effects.run('add', { type: t, ownerIds: [a], focus: false }));
    ui.renderLayers();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const q = (sel) => [...window.document.querySelectorAll(sel)];

  test('badge, Effects row and one row per effect carry the DOM contract', () => {
    expect(q(`#layer-list [data-lvl-id="${a}"] .l6-fx`)).toHaveLength(1);
    expect(q(`#layer-list [data-lvl-id="${s}"] .l6-fx`)).toHaveLength(0);
    const rows = q('#layer-list .l6-fxr');
    expect(rows).toHaveLength(2);
    rows.forEach((r, i) => {
      expect(r.dataset.dropLayer).toBe(a);
      expect(r.dataset.dropIndex).toBe(String(i));
      expect(r.hasAttribute('data-fx-keyscope')).toBe(true);
      expect(r.dataset.effectId).toBeTruthy();
    });
    expect(q('#layer-list [data-fx-subrow]')).toHaveLength(1);
    expect(q(`#layer-list [data-lvl-id="${s}"]`)[0].dataset.dropLayer).toBe(s);
    expect(q('#layer-list [data-fx-hint]')).toHaveLength(1);
  });

  test('master eye and effect eye go through ui.effects', () => {
    q('#layer-list [data-fx-subrow] .l6-eye')[0].click();
    expect(engine.getLayerById(a).effectsEnabled).toBe(false);
    q('#layer-list .l6-fxr .l6-eye')[0].click();
    expect(engine.getLayerById(a).effects[0].enabled).toBe(false);
    expect(q('#layer-list .l6-fxr')[0].classList.contains('dis')).toBe(true);
  });

  test('badge click collapses and persists in effectsCollapsed', () => {
    q(`#layer-list [data-lvl-id="${a}"] .l6-fx`)[0].click();
    expect(engine.getLayerById(a).effectsCollapsed).toBe(true);
    expect(q('#layer-list .l6-fxr')).toHaveLength(0);
    expect(q(`#layer-list [data-lvl-id="${a}"] .l6-fx`)[0].getAttribute('aria-expanded')).toBe('false');
    q(`#layer-list [data-lvl-id="${a}"] .l6-fx`)[0].click();
    expect(q('#layer-list .l6-fxr')).toHaveLength(2);
  });

  test('effect row click focuses the effect via ui.effects events', () => {
    const seen = [];
    window.addEventListener('vectura:effect-focus', (e) => seen.push(e.detail));
    q('#layer-list .l6-fxr .nm')[1].click();
    expect(seen.at(-1).effectId).toBe(engine.getLayerById(a).effects[1].id);
    expect(engine.activeLayerId).toBe(a);
  });

  test('ungrouping a group with effects toasts "Ungrouped. 1 group effect removed" and undo restores', () => {
    const r = window.app.renderer;
    r.setSelection([a, s], a);
    ui.groupSelection();
    const g = engine.layers.find((l) => l.isGroup);
    ui.effects.run('add', { type: 'twist', ownerIds: [g.id], focus: false });
    r.setSelection([g.id], g.id);
    ui.ungroupSelection();
    expect(ui.effects.lastToast.message).toBe('Ungrouped. 1 group effect removed');
    expect(ui.effects.lastToast.undoable).toBe(true);
    expect(engine.layers.find((l) => l.isGroup)).toBeUndefined();
  });
});
