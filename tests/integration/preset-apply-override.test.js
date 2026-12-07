const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * fix-preset-switch: a localStorage entry stored under a built-in preset's id is an
 * override (Developer Mode "Overwrite existing", a folder pull, an edited copy). The
 * gallery lists, thumbnails and divergence-checks the override, so picking it must
 * apply the override too. The apply path used to look the id up in the bundled
 * library first: picking the preset applied the OLD bundled params and the trigger
 * fell straight back to "Custom" — the preset looked as if it did not apply.
 */
describe('Preset apply uses a localStorage override of a built-in id', () => {
  let runtime, window, document, app;

  afterEach(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const mount = async (type) => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.localStorage.clear();
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer(type);
    app.ui.renderLayers();
  };

  // Every algorithm whose library has a non-default preset with a numeric param to override.
  const CASES = [
    ['cellMosaic', 'cellmosaic-stained-glass', 'cells'],
    ['flowfield', 'flowfield-storm-cell', 'density'],
    ['diffGrowth', 'diffgrowth-brain-fold', null],
    ['harmonograph', 'harmonograph-clover', null],
  ];

  test.each(CASES)('%s: picking %s applies the override and the trigger names it', async (type, presetId, keyHint) => {
    await mount(type);
    const builtIn = window.Vectura.PresetLibraries[type].find((p) => p.id === presetId);
    expect(builtIn).toBeTruthy();
    const key = keyHint || Object.keys(builtIn.params).find((k) => Number.isFinite(builtIn.params[k]) && k !== 'seed');
    expect(key).toBeTruthy();
    const overridden = builtIn.params[key] + 7;
    window.localStorage.setItem(`vectura.user_presets.${type}`, JSON.stringify([
      { ...builtIn, params: { ...builtIn.params, [key]: overridden }, savedAt: 1 },
    ]));
    app.ui.buildControls();

    document.querySelector('.hg-preset-trigger').click();
    document.querySelector(`.hg-preset-option[data-preset-id="${presetId}"]`).click();

    const layer = app.engine.getActiveLayer();
    expect(layer.params.preset).toBe(presetId);
    expect(layer.params[key]).toBe(overridden);
    expect(document.querySelector('.hg-preset-trigger-label').textContent).toBe(builtIn.name);
  });
});
