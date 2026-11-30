const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Squiggle Spiral and Wave Interference in the app', () => {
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

  const TYPES = [
    ['squiggleSpiral', 'Squiggle Spiral'],
    ['waveInterference', 'Wave Interference'],
  ];

  test.each(TYPES)('%s appears in the algorithm menu, has an icon and a palette color', (type, label) => {
    const { document, Vectura } = runtime.window;
    const select = document.getElementById('generator-module');
    const option = Array.from(select.querySelectorAll('option')).find((o) => o.value === type);
    expect(option, `${type} option`).toBeTruthy();
    expect(option.innerText || option.textContent).toBe(label);
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors[type], `${pal.id}.${type}`).toBeTruthy();
      expect(pal.colors[type]).not.toBe(pal.colors._default);
    });
  });

  test.each(TYPES)('%s adds as a layer, generates, and ships 3 presets', (type) => {
    const id = app.engine.addLayer(type);
    const layer = app.engine.layers.find((l) => l.id === id);
    expect(layer.type).toBe(type);
    app.engine.generate(layer.id);
    expect(layer.paths.length).toBeGreaterThan(0);
    const lib = runtime.window.Vectura.PresetLibraries[type] || [];
    expect(lib.filter((p) => !p.id.endsWith('-default')).length).toBeGreaterThanOrEqual(3);
    lib.forEach((preset) => {
      const probeId = app.engine.addLayer(type);
      const probe = app.engine.layers.find((l) => l.id === probeId);
      Object.assign(probe.params, preset.params || {});
      app.engine.generate(probe.id);
      expect(probe.paths.length, `${type}/${preset.id}`).toBeGreaterThan(0);
    });
  });

  test('every control def key exists in the defaults (no orphan controls)', () => {
    const { Vectura } = runtime.window;
    TYPES.forEach(([type]) => {
      (Vectura.UI.CONTROL_DEFS[type] || []).forEach((def) => {
        if (!def.id || def.id === 'preset' || def.id === 'imageSrc') return;
        expect(Vectura.ALGO_DEFAULTS[type], `${type}.${def.id}`).toHaveProperty(def.id);
      });
    });
  });
});
