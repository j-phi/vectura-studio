const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scale Tessellation and the wavetable envelope pack in the app', () => {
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

  test('scaleTess appears in the algorithm menu with a palette color, icon and description', () => {
    const { document, Vectura } = runtime.window;
    const option = Array.from(document.getElementById('generator-module').querySelectorAll('option')).find((o) => o.value === 'scaleTess');
    expect(option).toBeTruthy();
    expect(option.innerText || option.textContent).toBe('Scale Tessellation');
    Vectura.LAYER_PALETTES.filter((pal) => pal.colors).forEach((pal) => {
      expect(pal.colors.scaleTess, pal.id).toBeTruthy();
      expect(pal.colors.scaleTess).not.toBe(pal.colors._default);
    });
    expect(Vectura.DESCRIPTIONS.scaleTess).toMatch(/seigaiha/);
  });

  test('scaleTess presets generate, and the shipped preset ids exist', () => {
    const { Vectura } = runtime.window;
    const ids = (Vectura.PresetLibraries.scaleTess || []).map((p) => p.id);
    expect(ids).toContain('scaleTess-scale-tessellation-seigaiha');
    expect(ids).toContain('scaleTess-fan-tiling-hex-pinwheel');
    expect((Vectura.PresetLibraries.wavetable || []).map((p) => p.id)).toContain('wavetable-eroding-sea');
    const id = app.engine.addLayer('scaleTess');
    const layer = app.engine.layers.find((l) => l.id === id);
    (Vectura.PresetLibraries.scaleTess || []).forEach((preset) => {
      Object.assign(layer.params, JSON.parse(JSON.stringify(Vectura.ALGO_DEFAULTS.scaleTess)), preset.params || {});
      app.engine.generate(layer.id);
      expect(layer.paths.length, preset.id).toBeGreaterThan(0);
    });
  });

  test('the eroding-sea wavetable preset generates dashed, staircase rows', () => {
    const { Vectura } = runtime.window;
    const preset = Vectura.PresetLibraries.wavetable.find((p) => p.id === 'wavetable-eroding-sea');
    const id = app.engine.addLayer('wavetable');
    const layer = app.engine.layers.find((l) => l.id === id);
    Object.assign(layer.params, preset.params);
    app.engine.generate(layer.id);
    expect(layer.paths.length).toBeGreaterThan(60);
  });

  test('every control def key exists in the defaults (no orphan controls)', () => {
    const { Vectura } = runtime.window;
    ['scaleTess', 'wavetable'].forEach((type) => {
      (Vectura.UI.CONTROL_DEFS[type] || []).forEach((def) => {
        if (!def.id || def.id === 'preset') return;
        expect(Vectura.ALGO_DEFAULTS[type], `${type}.${def.id}`).toHaveProperty(def.id);
      });
    });
  });

  test('scaleTess keeps its Noise Rack list last', () => {
    const defs = runtime.window.Vectura.UI.CONTROL_DEFS.scaleTess;
    expect(defs[defs.length - 1].type).toBe('noiseList');
  });
});
