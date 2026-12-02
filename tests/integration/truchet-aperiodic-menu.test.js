const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Truchet tiles and Aperiodic tiles appear in every algorithm menu, generate through the engine with
 * their factory preset, expose their controls (own controls first, Noise Rack stack last), and show the
 * budget hint when the tile count goes over.
 */
describe('truchet and aperiodic in the app', () => {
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

  const layerOf = (type) => {
    const id = app.engine.addLayer(type);
    return app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
  };

  test('both appear in the add-layer algorithm submenu with their labels', () => {
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    const byType = Object.fromEntries(items.map((i) => [i.dataset.algoType, i.textContent.trim()]));
    expect(byType.truchet).toMatch(/Truchet Tiles/);
    expect(byType.aperiodic).toMatch(/Aperiodic Tiles/);
  });

  test.each(['truchet', 'aperiodic'])('%s generates from a new layer, with presets and a description', (type) => {
    const layer = layerOf(type);
    expect(layer.type).toBe(type);
    expect(layer.paths.length).toBeGreaterThan(20);
    expect(window.Vectura.DESCRIPTIONS[type]).toBeTruthy();
    const presets = window.Vectura.PresetLibraries[type] || [];
    // default + named presets
    expect(presets.length).toBeGreaterThanOrEqual(4);
    app.ui.renderLayers();
    app.ui.buildControls();
    const labels = Array.from(document.querySelectorAll('#dynamic-controls .control-label')).map((el) => el.textContent.trim());
    expect(labels.length).toBeGreaterThan(4);
  });

  test('every shipped preset generates geometry', () => {
    ['truchet', 'aperiodic'].forEach((type) => {
      (window.Vectura.PresetLibraries[type] || []).forEach((preset) => {
        const layer = layerOf(type);
        Object.assign(layer.params, JSON.parse(JSON.stringify(preset.params || {})));
        app.engine.generate(layer.id);
        expect(layer.paths.length).toBeGreaterThan(5);
      });
    });
  });

  test('truchet controls come first and the noise stack is last', () => {
    const defs = app.ui.controls.truchet;
    const ids = defs.map((d) => d.id).filter(Boolean);
    ['tileSet', 'tileSize', 'arcLines', 'tubeMode', 'placement', 'splitDepth', 'splitChance'].forEach((id) => expect(ids).toContain(id));
    expect(defs[defs.length - 1].type).toBe('noiseList');
  });

  test('aperiodic controls: tiling, generations, scale, rotation and decorations', () => {
    const ids = app.ui.controls.aperiodic.map((d) => d.id).filter(Boolean);
    ['tiling', 'generations', 'tileScale', 'rotation', 'drawOutline', 'drawArcs', 'drawInset', 'insetAmount'].forEach((id) => expect(ids).toContain(id));
  });

  test('changing a truchet or aperiodic control regenerates different paths', () => {
    const t = layerOf('truchet');
    const before = t.paths.length;
    t.params.tileSet = 'triangle';
    app.engine.generate(t.id);
    expect(t.paths.length).not.toBe(before);
    const a = layerOf('aperiodic');
    const aBefore = a.paths.length;
    a.params.tiling = 'penroseP2';
    app.engine.generate(a.id);
    expect(a.paths.length).not.toBe(aBefore);
  });

  test('over-budget settings still draw, and the panel hint shows', () => {
    const t = layerOf('truchet');
    t.params.tileSize = 3;
    app.engine.generate(t.id);
    expect(t.paths.length).toBeGreaterThan(0);
    const hint = app.ui.controls.truchet.find((d) => d.type === 'sectionHint');
    expect(hint.showIf(t.params)).toBe(true);
    expect(hint.text).toMatch(/Tile Size/);
    const a = layerOf('aperiodic');
    a.params.tileScale = 3;
    const aHint = app.ui.controls.aperiodic.find((d) => d.type === 'sectionHint');
    expect(aHint.showIf(a.params)).toBe(true);
    expect(aHint.text).toMatch(/Tile Scale/);
  });
});
