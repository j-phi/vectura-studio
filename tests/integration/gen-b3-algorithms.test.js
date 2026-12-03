const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Plants & L-Systems in the app (w3-gen-b)', () => {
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

  test('lsystem is in the menu, has a palette color and is a heavy (Live/Generate) algorithm', () => {
    const { document, Vectura } = runtime.window;
    const option = Array.from(document.getElementById('generator-module').querySelectorAll('option')).find((o) => o.value === 'lsystem');
    expect(option).toBeTruthy();
    expect(option.innerText || option.textContent).toBe('Plants & L-Systems');
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors.lsystem, `${pal.id}.lsystem`).toBeTruthy();
      expect(pal.colors.lsystem).not.toBe(pal.colors._default);
    });
    expect(Vectura.HEAVY_ALGORITHMS).toContain('lsystem');
  });

  test('generates through the engine and ships default plus presets that all draw', () => {
    const id = app.engine.addLayer('lsystem');
    const layer = app.engine.layers.find((l) => l.id === id);
    app.engine.generate(layer.id);
    expect(layer.paths.length).toBeGreaterThan(0);
    const lib = runtime.window.Vectura.PresetLibraries.lsystem || [];
    expect(lib.some((p) => p.id.endsWith('-default'))).toBe(true);
    expect(lib.filter((p) => !p.id.endsWith('-default')).length).toBeGreaterThanOrEqual(8);
    lib.forEach((preset) => {
      const probeId = app.engine.addLayer('lsystem');
      const probe = app.engine.layers.find((l) => l.id === probeId);
      Object.assign(probe.params, preset.params || {});
      app.engine.generate(probe.id);
      expect(probe.paths.length, `lsystem/${preset.id}`).toBeGreaterThan(0);
    });
  });

  test('every lsystem control def key exists in the defaults', () => {
    const { Vectura } = runtime.window;
    (Vectura.UI.CONTROL_DEFS.lsystem || []).forEach((def) => {
      if (!def.id || def.id === 'preset') return;
      expect(Vectura.ALGO_DEFAULTS.lsystem, `lsystem.${def.id}`).toHaveProperty(def.id);
    });
  });

  test('grammar change through the layer params redraws a different shape', () => {
    const id = app.engine.addLayer('lsystem');
    const layer = app.engine.layers.find((l) => l.id === id);
    app.engine.generate(layer.id);
    const treePaths = layer.paths.length;
    layer.params.grammar = 'dragon';
    layer.params.iterations = 8;
    app.engine.generate(layer.id);
    expect(layer.paths.length).not.toBe(treePaths);
    expect(layer.paths).toHaveLength(1);
  });
});
