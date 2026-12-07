const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

/*
 * Layer Effects 4A: the Noise Type <select> became a TypePicker (illustrated, grouped, searchable cards)
 * everywhere the Noise Rack mounts. Picking must write exactly what the old select wrote.
 */
describe('Noise type picker (4A)', () => {
  let runtime; let window; let document; let app;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    await wait();
    app.engine.addLayer('wavetable');
    app.ui.renderLayers();
    app.ui.buildControls();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const noise = () => app.engine.getActiveLayer().params.noises[0];
  const rack = () => document.querySelector('#dynamic-controls .noise-list');
  const trigger = () => rack().querySelector('[data-noise-type-trigger]');
  const openPicker = () => { trigger().click(); return rack().querySelector('.fx-noise-picker'); };
  const card = (id) => rack().querySelector(`.vx-type-card[data-pick="${id}"]`);
  const key = (el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  it('groups cover every noise type exactly once and the sprite has a thumbnail per type', () => {
    const D = window.Vectura.UI.ControlDefsData;
    const seen = [];
    D.noiseTypeGroups(D.WAVE_NOISE_OPTIONS).forEach((g) => g.items.forEach((i) => seen.push(i.id)));
    expect(seen.sort()).toEqual(D.WAVE_NOISE_OPTIONS.map((o) => o.value).sort());
    expect(D.noiseTypeGroups(D.WAVE_NOISE_OPTIONS).map((g) => g.label)).toEqual(expect.arrayContaining(['Smooth', 'Fractal', 'Cellular', 'Pattern', 'Warp', 'Image']));
    // an unknown type is kept (Other), never dropped
    expect(D.noiseTypeGroups([{ value: 'mystery', label: 'Mystery' }]).flatMap((g) => g.items.map((i) => i.id))).toEqual(['mystery']);
    window.Vectura.UI.NoiseTypeThumbs.ensureSprite();
    D.WAVE_NOISE_OPTIONS.forEach((o) => expect(document.getElementById(`vx-nz-${o.value}`)).toBeTruthy());
    expect(document.querySelectorAll('#vx-noise-type-sprite').length).toBe(1); // cached, built once
  });

  it('the rack shows a picker trigger; the native select is hidden but still offers every type', () => {
    expect(trigger()).toBeTruthy();
    expect(trigger().textContent).toMatch(/Simplex/);
    const sel = rack().querySelector('select.fx-type-select');
    expect(sel.getAttribute('aria-hidden')).toBe('true');
    expect(sel.options.length).toBe(window.Vectura.UI.ControlDefsData.WAVE_NOISE_OPTIONS.length);
  });

  it('opening shows the grouped grid with the Current tag and the reset note; Cancel returns', () => {
    const host = openPicker();
    expect(host).toBeTruthy();
    expect(host.querySelectorAll('.vx-picker-group').length).toBeGreaterThanOrEqual(6);
    expect(host.querySelector('.vx-type-card.is-current').dataset.pick).toBe(noise().type);
    expect(host.querySelector('.vx-current-marker').textContent).toBe('CURRENT');
    expect(host.querySelector('.vx-picker-prompt').textContent).toMatch(/other settings are kept/i);
    expect(host.querySelector('[data-vx-picker-search]')).toBeTruthy();
    host.querySelector('[data-act="picker-cancel"]').click();
    expect(rack().querySelector('.fx-noise-picker')).toBeFalsy();
    expect(noise().type).toBe('simplex');
  });

  it('picking writes the same noise.type as the old select, with one history push', () => {
    // oracle: drive the hidden select (the old write path) on a twin layer
    const twinId = app.engine.addLayer('wavetable');
    app.engine.activeLayerId = twinId;
    app.ui.buildControls();
    const sel = rack().querySelector('select.fx-type-select');
    sel.value = 'ridged';
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
    const viaSelect = { type: noise().type, tileMode: noise().tileMode, amplitude: noise().amplitude };

    const firstId = app.engine.layers.find((l) => l.id !== twinId && l.type === 'wavetable').id;
    app.engine.activeLayerId = firstId;
    app.ui.buildControls();
    let pushes = 0;
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { pushes += 1; return orig(...a); };
    openPicker();
    card('ridged').click();
    app.pushHistory = orig;
    expect({ type: noise().type, tileMode: noise().tileMode, amplitude: noise().amplitude }).toEqual(viaSelect);
    expect(pushes).toBe(1);
    expect(trigger().textContent).toMatch(/Ridged/); // the rack rebuilt
  });

  it('picking Image keeps the old side effects (tile off, image default amplitude)', () => {
    openPicker();
    card('image').click();
    expect(noise().type).toBe('image');
    expect(noise().tileMode).toBe('off');
    expect(noise().amplitude).toBe(window.Vectura.UI.ControlDefsData.IMAGE_NOISE_DEFAULT_AMPLITUDE);
  });

  it('picking the current type changes nothing and pushes no history', () => {
    let pushes = 0;
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { pushes += 1; return orig(...a); };
    openPicker();
    card('simplex').click();
    app.pushHistory = orig;
    expect(pushes).toBe(0);
    expect(rack().querySelector('.fx-noise-picker')).toBeFalsy();
  });

  it('search filters by name, description and group; an empty result shows the message', () => {
    const host = openPicker();
    const input = host.querySelector('[data-vx-picker-search]');
    const shown = () => Array.from(host.querySelectorAll('.vx-type-card')).filter((c) => !c.hidden).map((c) => c.dataset.pick);
    input.value = 'voron'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(shown()).toContain('voronoi'); // crackle's description mentions Voronoi too
    expect(shown()).not.toContain('simplex');
    input.value = 'pattern'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(shown()).toEqual(expect.arrayContaining(['stripes', 'checker', 'zigzag']));
    expect(shown()).not.toContain('simplex');
    input.value = 'zzzzzz'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(shown()).toEqual([]);
    expect(host.querySelector('.vx-picker-empty').hidden).toBe(false);
  });

  it('keyboard: arrows move between cards, Escape cancels and refocuses the trigger', () => {
    const host = openPicker();
    const first = host.querySelector('.vx-type-card:not([hidden])');
    first.focus();
    key(first, 'ArrowRight');
    expect(document.activeElement).toBe(host.querySelectorAll('.vx-type-card')[1]);
    key(document.activeElement, 'ArrowLeft');
    expect(document.activeElement).toBe(first);
    key(first, 'Escape');
    expect(rack().querySelector('.fx-noise-picker')).toBeFalsy();
    expect(document.activeElement).toBe(trigger());
  });

  it('X-Shift and Y-Shift share one paired row; a commit writes the key with one history push', () => {
    const pair = Array.from(rack().querySelectorAll('.noise-control--pair')).find((p) => p.querySelector('input[data-noise-key="shiftX"]'));
    expect(pair).toBeTruthy();
    const y = pair.querySelector('input[data-noise-key="shiftY"]');
    expect(pair.querySelector('input[data-noise-key="shiftX"]')).toBeTruthy();
    expect(rack().querySelectorAll('input[data-noise-key="shiftY"]').length).toBe(1);
    let pushes = 0;
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { pushes += 1; return orig(...a); };
    y.value = '0.5';
    y.dispatchEvent(new window.Event('input', { bubbles: true }));
    y.dispatchEvent(new window.Event('change', { bubbles: true }));
    app.pushHistory = orig;
    expect(noise().shiftY).toBeCloseTo(0.5, 5);
    expect(pushes).toBe(1);
  });

  it('a disabled noise layer cannot open the picker', () => {
    noise().enabled = false;
    app.ui.buildControls();
    expect(trigger().disabled).toBe(true);
  });
});

describe('Noise displace rack: compact layer cards (4A)', () => {
  let runtime; let win; let doc; let app; let engine; let id;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
    id = engine.addLayer('harmonograph');
    engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
    app.ui.effects.run('add', { ownerIds: [id], type: 'noise' });
    await wait();
    doc.getElementById('fx-tab-effects').click();
    app.ui.effects.select(id, engine.getLayerById(id).effects[0].id);
    await wait();
  });
  afterEach(() => { app.ui.effects.dispose && app.ui.effects.dispose(); runtime.cleanup(); });
  const rack = () => doc.querySelector('#left-section-effects .fx-noise-rack');
  const cards = () => Array.from(rack().querySelectorAll('.noise-card'));

  it('the new layer opens, the others collapse; the head toggles; no control is lost', async () => {
    doc.querySelector('#left-section-effects .noise-add').click();
    await wait();
    expect(cards()).toHaveLength(2);
    expect(cards()[0].classList.contains('is-collapsed')).toBe(true);
    expect(cards()[1].classList.contains('is-collapsed')).toBe(false);
    expect(cards()[0].querySelector('.noise-card-summary').textContent).toMatch(/Simplex/);
    expect(cards()[0].querySelectorAll('input[data-noise-key]').length).toBe(cards()[1].querySelectorAll('input[data-noise-key]').length); // controls still built
    cards()[0].querySelector('.noise-card-head').click();
    expect(cards()[0].classList.contains('is-collapsed')).toBe(false);
    expect(cards()[1].classList.contains('is-collapsed')).toBe(true);
    expect(cards()[0].querySelector('.noise-card-head').getAttribute('aria-expanded')).toBe('true');
  });

  it('the effect rack picker writes effect.params.noises[i].type in one undo step', async () => {
    const effect = () => engine.getLayerById(id).effects[0];
    const before = app.history.length;
    cards()[0].querySelector('[data-noise-type-trigger]').click();
    rack().querySelector('.vx-type-card[data-pick="ridged"]').click();
    await wait();
    expect(effect().params.noises[0].type).toBe('ridged');
    expect(app.history.length - before).toBe(1);
    app.undo(); await wait();
    expect(effect().params.noises[0].type).toBe('simplex');
  });
});
