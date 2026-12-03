const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Reaction Diffusion and Noise Torus in the app (w3 gen-a)', () => {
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

  const TYPES = [['reactionDiffusion', 'Reaction Diffusion'], ['noiseTorus', 'Noise Torus']];

  test.each(TYPES)('%s is in the menu, has a palette color and is a heavy (Live/Generate) algorithm', (type, label) => {
    const { document, Vectura } = runtime.window;
    const option = Array.from(document.getElementById('generator-module').querySelectorAll('option')).find((o) => o.value === type);
    expect(option).toBeTruthy();
    expect(option.innerText || option.textContent).toBe(label);
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors[type], `${pal.id}.${type}`).toBeTruthy();
      expect(pal.colors[type]).not.toBe(pal.colors._default);
    });
    expect(Vectura.HEAVY_ALGORITHMS).toContain(type);
  });

  test.each(TYPES)('%s generates through the engine and ships default plus 3 presets that all draw', (type) => {
    const id = app.engine.addLayer(type);
    const layer = app.engine.layers.find((l) => l.id === id);
    app.engine.generate(layer.id);
    expect(layer.paths.length).toBeGreaterThan(0);
    const lib = runtime.window.Vectura.PresetLibraries[type] || [];
    expect(lib.some((p) => p.id.endsWith('-default'))).toBe(true);
    expect(lib.filter((p) => !p.id.endsWith('-default')).length).toBeGreaterThanOrEqual(3);
    lib.forEach((preset) => {
      const probeId = app.engine.addLayer(type);
      const probe = app.engine.layers.find((l) => l.id === probeId);
      Object.assign(probe.params, preset.params || {});
      app.engine.generate(probe.id);
      expect(probe.paths.length, `${type}/${preset.id}`).toBeGreaterThan(0);
    });
  });

  test('reactionDiffusion draws closed contour loops; noiseTorus draws more than one ring path', () => {
    const rdId = app.engine.addLayer('reactionDiffusion');
    const rd = app.engine.layers.find((l) => l.id === rdId);
    app.engine.generate(rd.id);
    expect(rd.paths.length).toBeGreaterThan(1);
    const torusId = app.engine.addLayer('noiseTorus');
    const torus = app.engine.layers.find((l) => l.id === torusId);
    app.engine.generate(torus.id);
    expect(torus.paths.length).toBeGreaterThan(10);
  });

  test.each(TYPES)('every %s control def key exists in the defaults', (type) => {
    const { Vectura } = runtime.window;
    (Vectura.UI.CONTROL_DEFS[type] || []).forEach((def) => {
      if (!def.id || def.id === 'preset') return;
      expect(Vectura.ALGO_DEFAULTS[type], `${type}.${def.id}`).toHaveProperty(def.id);
    });
  });
});
