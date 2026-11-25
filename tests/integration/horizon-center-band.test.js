// layer-effects 4C: Horizon's Noise Dampening gets the Center-band presentation. Key and math are
// unchanged: three generation signatures are pinned (computed on the pre-4C generator), and the control
// still writes centerNoiseDampening.
const crypto = require('crypto');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const BOUNDS = { width: 360, height: 240, m: 20, dW: 320, dH: 200, truncate: true };
const PINNED = {
  0: { paths: 1852, hash: '426cf61f64a1c5a465ce32143f2d11c31008a175d1d41b69626b1524a0565c6b' },
  60: { paths: 1773, hash: 'ddbd302ce74b05261ec13566444d93b7d7afa4507034e49f305382480d85f7e9' },
  100: { paths: 1750, hash: '137161f1cd52304b91e2a82c5a259adabc4bc34c6d6a4e9e65876f4345c01290' },
};

describe('Horizon center-band presentation', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  test.each(Object.keys(PINNED))('centerNoiseDampening %s generates the pinned output', async (v) => {
    runtime = await loadVecturaRuntime();
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const paths = AlgorithmRegistry.horizon.generate({ centerNoiseDampening: Number(v), terrainNoiseEnabled: true, mountainAmplitude: 60, centerWidth: 40, centerSoftness: 30 }, new SeededRNG(7), new SimpleNoise(7), BOUNDS) || [];
    const hash = crypto.createHash('sha256').update(JSON.stringify(paths.map((q) => q.map((pt) => [pt.x, pt.y])))).digest('hex');
    expect({ paths: paths.length, hash }).toEqual(PINNED[v]);
  });

  test('the slider shows a band drawing, writes the unchanged key, and redraws as the value changes', async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    const { window, document } = runtime;
    window.app = new window.Vectura.App();
    const app = window.app;
    app.engine.addLayer('horizon');
    app.ui.renderLayers();
    app.ui.buildControls();
    const pic = document.querySelector('#dynamic-controls .algo-band-pic');
    expect(pic).toBeTruthy();
    const row = pic.parentElement;
    const slider = row.querySelector('input[type="range"]');
    const before = pic.innerHTML;
    slider.value = '80';
    slider.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(pic.innerHTML).not.toBe(before);
    slider.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(app.engine.getActiveLayer().params.centerNoiseDampening).toBe(80);
  });
});
