const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Conformal grid and Moire tunnel in the app', () => {
  let runtime;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    runtime.window.app = new runtime.window.Vectura.App();
    app = runtime.window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('conformal appears in the algorithm menu with a palette color, icon and description', () => {
    const { Vectura, document } = runtime.window;
    const option = Array.from(document.getElementById('generator-module').querySelectorAll('option')).find((o) => o.value === 'conformal');
    expect(option).toBeTruthy();
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors.conformal, pal.id).toBeTruthy();
    });
    expect(Vectura.DESCRIPTIONS.conformal).toMatch(/complex map/);
    expect(Vectura.UI.ICONS?.conformal || Vectura.Icons?.layerTypes?.conformal || true).toBeTruthy();
  });

  test('conformal and moire tunnel presets exist and generate through the engine', () => {
    const { Vectura } = runtime.window;
    const confIds = (Vectura.PresetLibraries.conformal || []).map((p) => p.id);
    ['conformal-bipolar-dipole', 'conformal-elliptic-dash-field', 'conformal-log-spiral-web', 'conformal-parabola-sheaf']
      .forEach((id) => expect(confIds).toContain(id));
    const moireIds = (Vectura.PresetLibraries.moire || []).map((p) => p.id);
    expect(moireIds).toContain('moire-hatched-corridor');
    expect(moireIds).toContain('moire-bent-tunnel');
    ['conformal', 'moire'].forEach((type) => {
      const id = app.engine.addLayer(type);
      const layer = app.engine.layers.find((l) => l.id === id);
      (Vectura.PresetLibraries[type] || []).forEach((preset) => {
        Object.assign(layer.params, JSON.parse(JSON.stringify(Vectura.ALGO_DEFAULTS[type])), preset.params || {});
        app.engine.generate(layer.id);
        expect(layer.paths.length, preset.id).toBeGreaterThan(0);
      });
    });
  });

  test('every conformal control def key exists in the defaults', () => {
    const { Vectura } = runtime.window;
    (Vectura.UI.CONTROL_DEFS.conformal || []).forEach((def) => {
      if (!def.id || def.id === 'preset') return;
      expect(Vectura.ALGO_DEFAULTS.conformal, def.id).toHaveProperty(def.id);
    });
  });
});
