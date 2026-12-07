const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Noise relevance gate (punchlist w4). Cellular Mosaic reads its Noise Rack only when Size Field is Noise, so
 * in every other mode "Add noise" did nothing. The rule lives in src/config/noise-relevance.js:
 *   - rule false, no noise  -> no Noise section, no Add noise button;
 *   - rule true             -> the rack works as before;
 *   - rule false, has noise -> the noise is kept, the rack is replaced by a locked note.
 */
describe('Noise relevance gate — rack hides where the algorithm ignores noise', () => {
  let runtime, window, document, app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const host = () => document.getElementById('dynamic-controls');
  const rack = () => host().querySelector('.noise-list:not(.fx-noise-list)');
  const addBtn = () => host().querySelector('.noise-list:not(.fx-noise-list) .noise-add');
  const lockNote = () => host().querySelector('.noise-locked-note');
  const sectionTitles = () => Array.from(host().querySelectorAll('.control-section-title')).map((el) => el.textContent.trim());
  const layer = () => app.engine.getActiveLayer();

  const mount = (type, params = {}) => {
    const id = app.engine.addLayer(type);
    app.engine.activeLayerId = id;
    if (app.renderer.setSelection) app.renderer.setSelection([id], id);
    Object.assign(app.engine.getActiveLayer().params, params);
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };

  const selectFor = (label) => {
    const lbl = Array.from(host().querySelectorAll('.control-label')).find((el) => el.textContent.trim() === label);
    let n = lbl;
    while (n && !n.querySelector('select')) n = n.parentElement;
    return n && n.querySelector('select');
  };
  const pick = (label, value) => {
    const sel = selectFor(label);
    sel.value = value;
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  };

  test('config declares cellMosaic: only the Noise Size Field reads the rack', () => {
    const NR = window.Vectura.NoiseRelevance;
    expect(NR).toBeTruthy();
    ['radial', 'linear', 'uniform'].forEach((v) => {
      expect(NR.evaluate('cellMosaic', { sizeField: v }).applies).toBe(false);
    });
    expect(NR.evaluate('cellMosaic', { sizeField: 'noise' }).applies).toBe(true);
    // Undeclared types always apply.
    expect(NR.evaluate('flowfield', {})).toEqual({ known: false, applies: true, note: '' });
  });

  test('default Size Field: no Noise section and no Add noise button', () => {
    const l = mount('cellMosaic');
    expect(l.params.sizeField).not.toBe('noise');
    expect(rack()).toBeNull();
    expect(addBtn()).toBeNull();
    expect(lockNote()).toBeNull();
    expect(sectionTitles()).not.toContain('Noise');
  });

  test('Size Field = Noise shows the rack; add, switch away locks it, switch back restores it', () => {
    mount('cellMosaic');
    pick('Size Field', 'noise');
    expect(layer().params.sizeField).toBe('noise');
    expect(addBtn()).toBeTruthy();
    expect(sectionTitles()).toContain('Noise');

    addBtn().click();
    expect(layer().params.noises.length).toBe(1);
    const saved = JSON.stringify(layer().params.noises);

    pick('Size Field', 'radial');
    expect(rack()).toBeNull();
    expect(addBtn()).toBeNull();
    expect(lockNote()).toBeTruthy();
    expect(lockNote().textContent).toMatch(/Size Field is not Noise/);
    expect(lockNote().textContent).toMatch(/Set Size Field to Noise/);
    expect(JSON.stringify(layer().params.noises)).toBe(saved);

    pick('Size Field', 'noise');
    expect(lockNote()).toBeNull();
    expect(rack()).toBeTruthy();
    expect(rack().querySelectorAll('.noise-card').length).toBe(1);
    expect(JSON.stringify(layer().params.noises)).toBe(saved);
  });

  test('locked noise survives save/load and undo/redo', () => {
    mount('cellMosaic');
    pick('Size Field', 'noise');
    addBtn().click();
    const saved = JSON.stringify(layer().params.noises);
    const id = layer().id;
    pick('Size Field', 'linear');
    expect(lockNote()).toBeTruthy();

    // Undo the switch: back to Noise with the noise; redo: locked again, noise still there.
    app.undo();
    expect(app.engine.layers.find((l) => l.id === id).params.sizeField).toBe('noise');
    expect(JSON.stringify(app.engine.layers.find((l) => l.id === id).params.noises)).toBe(saved);
    app.redo();
    const redone = app.engine.layers.find((l) => l.id === id);
    expect(redone.params.sizeField).toBe('linear');
    expect(JSON.stringify(redone.params.noises)).toBe(saved);

    // Save/load round trip keeps the hidden noise.
    const state = JSON.parse(JSON.stringify(app.engine.exportState()));
    app.engine.importState(state);
    const loaded = app.engine.layers.find((l) => l.type === 'cellMosaic' && l.params.sizeField === 'linear'
      && JSON.stringify(l.params.noises) === saved);
    expect(loaded).toBeTruthy();
    app.engine.activeLayerId = loaded.id;
    if (app.renderer.setSelection) app.renderer.setSelection([loaded.id], loaded.id);
    app.ui.buildControls();
    expect(lockNote()).toBeTruthy();
    expect(addBtn()).toBeNull();
  });

  test('the other declared algorithms gate the same way', () => {
    const NR = window.Vectura.NoiseRelevance;
    expect(NR.declaredTypes().sort()).toEqual(['cellMosaic', 'halftone', 'moire', 'topoform', 'truchet']);
    expect(NR.evaluate('truchet', { placement: 'random' }).applies).toBe(false);
    expect(NR.evaluate('truchet', { placement: 'noise' }).applies).toBe(true);
    expect(NR.evaluate('moire', { moireMode: 'tunnel' }).applies).toBe(false);
    expect(NR.evaluate('moire', { moireMode: 'curtain' }).applies).toBe(true);
    expect(NR.evaluate('halftone', { glyphMode: false, glyphSizeSource: 'noise-1' }).applies).toBe(false);
    expect(NR.evaluate('halftone', { glyphMode: true, glyphSizeSource: 'tone', glyphAngleSource: 'fixed', glyphAspectSource: 'fixed' }).applies).toBe(false);
    expect(NR.evaluate('halftone', { glyphMode: true, glyphAngleSource: 'noise-2' }).applies).toBe(true);

    mount('truchet', { placement: 'random' });
    expect(addBtn()).toBeNull();
    mount('truchet', { placement: 'noise' });
    expect(addBtn()).toBeTruthy();
    mount('moire', { moireMode: 'tunnel', noises: [] });
    expect(addBtn()).toBeNull();

    // topoform: the rack feeds only an enabled Noise Displace modifier.
    const disp = (enabled) => [{ id: 'd1', type: 'displace', enabled }];
    expect(NR.evaluate('topoform', { meshModifiers: [] }).applies).toBe(false);
    expect(NR.evaluate('topoform', { meshModifiers: [{ id: 't', type: 'twist', enabled: true }] }).applies).toBe(false);
    expect(NR.evaluate('topoform', { meshModifiers: disp(false) }).applies).toBe(false);
    expect(NR.evaluate('topoform', { meshModifiers: disp(true) }).applies).toBe(true);
    mount('topoform', { meshModifiers: [] });
    expect(addBtn()).toBeNull();
    mount('topoform', { meshModifiers: disp(true) });
    expect(addBtn()).toBeTruthy();
  });

  test('ungated algorithms still show Add noise', () => {
    ['flowfield', 'wavetable', 'diffGrowth'].forEach((type) => {
      mount(type);
      expect(addBtn()).toBeTruthy();
    });
  });
});
