// w3-gen-d: Isometric Voxel Field in the running app.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Isometric Voxel Field in the app', () => {
  let runtime;
  let app;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    runtime.window.app = new runtime.window.Vectura.App();
    app = runtime.window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('isoVoxel is in the algorithm menu with a palette colour and description', () => {
    const { document, Vectura } = runtime.window;
    const option = Array.from(document.getElementById('generator-module').querySelectorAll('option')).find((o) => o.value === 'isoVoxel');
    expect(option).toBeTruthy();
    expect(option.innerText || option.textContent).toBe('Isometric Voxel Field');
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors.isoVoxel, pal.id).toBeTruthy();
      expect(pal.colors.isoVoxel).not.toBe(pal.colors._default);
    });
    expect(Vectura.DESCRIPTIONS.isoVoxel).toMatch(/isometric/i);
  });

  test('a new layer gets the default look and every shipped preset generates', () => {
    const { Vectura } = runtime.window;
    const ids = (Vectura.PresetLibraries.isoVoxel || []).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['isoVoxel-impossible-cube-field', 'isoVoxel-nested-room', 'isoVoxel-eroded-tower']));
    const id = app.engine.addLayer('isoVoxel');
    const layer = app.engine.layers.find((l) => l.id === id);
    app.engine.generate(layer.id);
    expect(layer.paths.length).toBeGreaterThan(100);
    (Vectura.PresetLibraries.isoVoxel || []).forEach((preset) => {
      Object.assign(layer.params, JSON.parse(JSON.stringify(Vectura.ALGO_DEFAULTS.isoVoxel)), preset.params || {});
      app.engine.generate(layer.id);
      expect(layer.paths.length, preset.id).toBeGreaterThan(100);
    });
  });

  test('a new engine layer has Floating Blocks off and the screen-bearing light default', () => {
    const id = app.engine.addLayer('isoVoxel');
    const layer = app.engine.layers.find((l) => l.id === id);
    expect(layer.params.floatingBlocks).toBe(false);
    expect(layer.params.lightAzimuth).toBe(270);
  });

  test('every control def key exists in the defaults and the Noise Rack list is last', () => {
    const { Vectura } = runtime.window;
    const defs = Vectura.UI.CONTROL_DEFS.isoVoxel;
    defs.forEach((def) => {
      if (!def.id || def.id === 'preset') return;
      expect(Vectura.ALGO_DEFAULTS.isoVoxel, def.id).toHaveProperty(def.id);
    });
    expect(defs[defs.length - 1].type).toBe('noiseList');
  });
});
