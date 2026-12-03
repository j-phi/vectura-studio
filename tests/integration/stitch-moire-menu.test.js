const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Stitch and Moire curtain appear in every algorithm menu, generate through the engine with their
 * factory preset, expose their controls, and keep the noise stack last (moire).
 */
describe('stitch and moire in the app', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true,
      includeUi: true,
      includeApp: true,
      includeMain: false,
      useIndexHtml: true,
    });
    window = runtime.window;
    document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  test('both appear in the add-layer algorithm submenu with their labels', () => {
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    const byType = Object.fromEntries(items.map((i) => [i.dataset.algoType, i.textContent.trim()]));
    expect(Object.keys(byType)).toContain('stitch');
    expect(Object.keys(byType)).toContain('moire');
    expect(byType.stitch).toMatch(/Stitch/);
    expect(byType.moire).toMatch(/Moire Curtain/);
  });

  test('both appear in the drawing-tool algorithm picker', async () => {
    const btn = document.querySelector('.tool-btn[data-tool="algo-draw"]');
    btn.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 450));
    const types = Array.from(document.getElementById('algo-draw-picker').querySelectorAll('.algo-pick-item')).map((i) => i.dataset.algoType);
    expect(types).toContain('stitch');
    expect(types).toContain('moire');
    document.getElementById('algo-draw-picker').classList.add('hidden');
  });

  test.each(['stitch', 'moire'])('%s generates geometry from a new layer, with presets and a description', (type) => {
    const id = app.engine.addLayer(type);
    const layer = app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
    expect(layer.type).toBe(type);
    expect(layer.paths.length).toBeGreaterThan(10);
    expect(window.Vectura.DESCRIPTIONS[type]).toBeTruthy();
    const presets = window.Vectura.PresetLibraries[type] || [];
    // default + 3 shipped presets
    expect(presets.length).toBeGreaterThanOrEqual(4);
    app.ui.renderLayers();
    app.ui.buildControls();
    const labels = Array.from(document.querySelectorAll('#dynamic-controls .control-label')).map((el) => el.textContent.trim());
    expect(labels.length).toBeGreaterThan(5);
  });

  test('stitch controls: curve type, points, step, offset, thread skip, repeats', () => {
    const ids = app.ui.controls.stitch.map((d) => d.id).filter(Boolean);
    ['curveType', 'points', 'step', 'offset', 'guideSize', 'guideRotation', 'threadSkip', 'repeats', 'repeatRotation'].forEach((id) => {
      expect(ids).toContain(id);
    });
  });

  test('moire controls: fields, spacing, angle, warp, phase, with the noise stack last', () => {
    const defs = app.ui.controls.moire;
    const ids = defs.map((d) => d.id).filter(Boolean);
    ['fieldCount', 'lineType', 'spacing', 'angle', 'angleStep', 'warpAmp', 'warpFreq', 'phaseStep'].forEach((id) => {
      expect(ids).toContain(id);
    });
    expect(defs[defs.length - 1].type).toBe('noiseList');
  });

  test('changing a stitch control regenerates different threads', () => {
    const id = app.engine.addLayer('stitch');
    const layer = app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
    const before = layer.paths.length;
    layer.params.points = 40;
    app.engine.generate(layer.id);
    expect(layer.paths.length).not.toBe(before);
  });

  test('moire shows its default noise layer in the shared Noise Rack (not an empty stack)', () => {
    const id = app.engine.addLayer('moire');
    const layer = app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
    expect(layer.params.noises.length).toBe(1);
    expect(app.ui.ensureWavetableNoises(layer).length).toBe(1);
    expect(app.ui.ensureWavetableNoises(layer)[0].enabled).toBe(true);
  });

  test('halftone Noise Rack starter row is ON so Noise Channel 1 is usable; Weave hosts no rack', () => {
    const id = app.engine.addLayer('halftone');
    const layer = app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
    const rows = app.ui.ensureWavetableNoises(layer);
    expect(rows.length).toBe(1);
    expect(rows[0].enabled).toBe(true);
    const wid = app.engine.addLayer('imageWeave');
    const weave = app.engine.layers.find((l) => l.id === wid) || app.engine.getActiveLayer();
    expect(app.ui.ensureWavetableNoises(weave)).toEqual([]);
  });
});
