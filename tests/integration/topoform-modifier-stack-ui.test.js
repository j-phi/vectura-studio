const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

/*
 * Topoform "Modifiers" section: the Scene3D.Mesh modifier stack as a panel list (add / toggle / reorder / remove,
 * per-row params from the MODIFIER_TYPES schema), plus the shared Noise Rack for Noise Displace. Every edit writes a
 * fresh normalized array to layer.params.meshModifiers and regenerates.
 */
describe('Topoform modifier stack panel', () => {
  let runtime; let window; let document; let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const mount = () => {
    const id = app.engine.addLayer('topoform');
    app.engine.activeLayerId = id;
    app.renderer.setSelection?.([id], id);
    const layer = app.engine.getActiveLayer();
    Object.assign(layer.params, { sourceMode: 'torus', primitiveDetail: 10, renderMode: 'rings' });
    app.regen?.();
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };
  const live = () => app.engine.getActiveLayer();
  const stack = () => live().params.meshModifiers;
  const list = () => document.querySelector('#dynamic-controls .mm-list');
  const cards = () => [...list().querySelectorAll('.noise-card[data-modifier-id]')];
  const sig = () => {
    let h = 0;
    (live().paths || []).forEach((p) => { if (Array.isArray(p)) p.forEach((pt) => { h = (h * 31 + Math.round(pt.x * 100) * 7 + Math.round(pt.y * 100)) | 0; }); });
    return `${(live().paths || []).length}:${h}`;
  };
  const addType = (type) => {
    list().querySelector('.mm-add').click();
    list().querySelector(`.mm-add-type[data-mod-type="${type}"]`).click();
  };
  const cardOf = (type) => cards().find((c) => c.dataset.modType === type);
  const setSlider = (card, label, value) => {
    const row = [...card.querySelectorAll('.noise-control')].find((r) => r.querySelector('.control-label')?.textContent.trim() === label);
    const input = row.querySelector('input[type="range"]');
    input.value = String(value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  };

  test('the section renders with an empty stack and no noise rack', () => {
    mount();
    expect(list()).toBeTruthy();
    expect(cards().length).toBe(0);
    expect(stack()).toEqual([]);
    expect(document.querySelector('#dynamic-controls .noise-list:not(.mm-list):not(.fx-noise-list)')).toBeNull();
  });

  test('Twist shows Ring radius only in ring mode (schema showIf)', () => {
    mount();
    addType('twist');
    const labels = () => [...cardOf('twist').querySelectorAll('.noise-control .control-label')].map((n) => n.textContent.trim());
    expect(labels()).not.toContain('Ring radius (0 = auto)');
    const sel = cardOf('twist').querySelector('select[aria-label="Mode"]');
    sel.value = 'ring';
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(stack()[0].mode).toBe('ring');
    expect(labels()).toContain('Ring radius (0 = auto)');
    const sel2 = cardOf('twist').querySelector('select[aria-label="Mode"]');
    sel2.value = 'linear';
    sel2.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(labels()).not.toContain('Ring radius (0 = auto)');
  });

  test('adds every modifier type through the menu, normalized with fresh ids', () => {
    mount();
    const labels = [...(list().querySelector('.mm-add-menu')?.querySelectorAll('.mm-add-type') || [])].map((b) => b.textContent.trim());
    expect(labels).toEqual(['Noise Displace', 'Lobes', 'Twist', 'Bend', 'Taper', 'Transform']);
    ['displace', 'radialWave', 'twist', 'bend', 'taper', 'transform'].forEach(addType);
    expect(stack().map((m) => m.type)).toEqual(['displace', 'radialWave', 'twist', 'bend', 'taper', 'transform']);
    expect(new Set(stack().map((m) => m.id)).size).toBe(6);
    expect(stack().every((m) => m.enabled === true)).toBe(true);
    expect(cards().length).toBe(6);
  });

  test('a param edit writes a new array and changes the geometry; remove all restores the baseline', () => {
    mount();
    const baseline = sig();
    addType('twist');
    const before = stack();
    expect(sig()).not.toBe(baseline);
    setSlider(cardOf('twist'), 'Angle', 200);
    expect(stack()).not.toBe(before);
    expect(stack()[0].angle).toBe(200);
    cards()[0].querySelector('.noise-delete').click();
    expect(stack()).toEqual([]);
    expect(sig()).toBe(baseline);
  });

  test('toggle off restores the baseline; reorder swaps the stack order and the output', () => {
    mount();
    const baseline = sig();
    addType('twist');
    addType('bend');
    const both = sig();
    const toggle = (i) => { const t = cards()[i].querySelector('.sw-toggle input'); t.checked = !t.checked; t.dispatchEvent(new window.Event('change', { bubbles: true })); };
    toggle(0); toggle(1);
    expect(stack().map((m) => m.enabled)).toEqual([false, false]);
    expect(sig()).toBe(baseline);
    toggle(0); toggle(1);
    expect(sig()).toBe(both);
    cardOf('bend').querySelector('.mm-up').click();
    expect(stack().map((m) => m.type)).toEqual(['bend', 'twist']);
    expect(cards().map((c) => c.dataset.modType)).toEqual(['bend', 'twist']);
    expect(sig()).not.toBe(both);
    cardOf('bend').querySelector('.mm-down').click();
    expect(stack().map((m) => m.type)).toEqual(['twist', 'bend']);
    expect(sig()).toBe(both);
  });

  test('every edit pushes one undo step', () => {
    mount();
    let pushes = 0;
    const orig = app.pushHistory;
    app.pushHistory = (...a) => { pushes += 1; return orig?.apply(app, a); };
    addType('taper');
    expect(pushes).toBe(1);
    setSlider(cardOf('taper'), 'Amount', 0.7);
    expect(pushes).toBe(2);
    app.pushHistory = orig;
  });

  test('Noise Displace shows the shared Noise Rack; a row lands in params.noises and changes the output', () => {
    mount();
    addType('displace');
    const withDefault = sig();
    const rack = document.querySelector('#dynamic-controls .noise-list:not(.mm-list):not(.fx-noise-list)');
    expect(rack).toBeTruthy();
    rack.querySelector('.noise-add').click();
    expect((live().params.noises || []).length).toBe(1);
    expect(sig()).not.toBe(withDefault);
    // A disabled displace hides the rack again and the stack output returns to the baseline.
    const t = cards()[0].querySelector('.sw-toggle input');
    t.checked = false;
    t.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(document.querySelector('#dynamic-controls .noise-card:not([data-modifier-id])')).toBeNull();
  });

  test('a displace modifier with its own noises ignores the layer rack', () => {
    const layer = mount();
    const own = [{ id: 'n', type: 'simplex', amplitude: 1, zoom: 0.02, freq: 1, enabled: true, blend: 'add', octaves: 1, gain: 0.5, lacunarity: 2, seed: 1 }];
    layer.params.meshModifiers = [{ id: 'd', type: 'displace', enabled: true, amount: 4, scale: 0.05, seed: 0, noises: own }];
    app.regen?.();
    const a = sig();
    layer.params.noises = [{ ...own[0], zoom: 0.4, seed: 9 }];
    app.regen?.();
    expect(sig()).toBe(a);
  });
});
