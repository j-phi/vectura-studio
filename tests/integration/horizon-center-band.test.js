// layer-effects 4C: Horizon's Noise Dampening gets the Center-band presentation. Key and math are
// unchanged: three generation signatures are pinned (computed on the pre-4C generator), and the control
// still writes centerNoiseDampening.
const crypto = require('crypto');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const BOUNDS = { width: 360, height: 240, m: 20, dW: 320, dH: 200, truncate: true };
// Coordinates are hashed rounded to 4 decimals (0.1 micrometre): V8's Math.sin/exp round the last ULP
// differently per Node major, so a hash of raw floats held on one major only. These pins are the
// same on Node 22 and 24 and equal what origin/main's generator produces.
const q4 = (n) => +n.toFixed(4);
const PINNED = {
  0: { paths: 1852, hash: '2c9471728fc0a92ac392e0fa4b4719ba730278c6dd3ec1310350fe62a394f5f6' },
  60: { paths: 1773, hash: '98399f7cf96b6cc71eb081bb738f2e1163637f6c6207e4e2af2082cde72b55bd' },
  100: { paths: 1750, hash: 'eedbdaf64c332dbec0acadae56722f0a96523200f9942876c2070ff808fd8c1b' },
};

describe('Horizon center-band presentation', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  test.each(Object.keys(PINNED))('centerNoiseDampening %s generates the pinned output', async (v) => {
    runtime = await loadVecturaRuntime();
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const paths = AlgorithmRegistry.horizon.generate({ centerNoiseDampening: Number(v), terrainNoiseEnabled: true, mountainAmplitude: 60, centerWidth: 40, centerSoftness: 30 }, new SeededRNG(7), new SimpleNoise(7), BOUNDS) || [];
    const hash = crypto.createHash('sha256').update(JSON.stringify(paths.map((q) => q.map((pt) => [q4(pt.x), q4(pt.y)])))).digest('hex');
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
