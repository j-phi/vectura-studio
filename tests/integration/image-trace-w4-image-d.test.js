/*
 * w4-image-d: Superformula Marks and Flow "Petal rings" work through the Image Trace layer and panel.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Image Trace w4-image-d (app integration)', () => {
  let runtime;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    runtime.window.app = new runtime.window.Vectura.App();
    await Promise.resolve();
    const V = runtime.window.Vectura; const w = 48; const h = 32;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x / (w - 1) - 0.5, (y / (h - 1) - 0.5) * 0.7);
      const v = Math.round(255 * Math.min(1, d * 2.2)); const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
    }
    V.ImageSource.store['w4d-img'] = { width: w, height: h, data };
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const setup = (id, params) => {
    const app = runtime.window.app;
    app.engine.addLayer('imageTrace');
    const layer = app.engine.getActiveLayer();
    layer.params.imageId = 'w4d-img';
    layer.params.stack = [runtime.window.Vectura.ImageTrace.newEntry(id, { mask: 'all', params })];
    app.regen();
    return layer;
  };

  test('superflower generates closed marks through the layer and shows its controls', () => {
    const layer = setup('superflower', {});
    expect(layer.paths.length).toBeGreaterThan(0);
    runtime.window.app.ui.buildControls();
    const text = runtime.document.querySelector('[data-it-params]').textContent;
    expect(text).toMatch(/Cell Size/);
  });

  test('flow petals mode generates lines and the menu offers Petal rings', () => {
    const layer = setup('flow', { flowMode: 'petals' });
    expect(layer.paths.length).toBeGreaterThan(0);
    runtime.window.app.ui.buildControls();
    const sel = runtime.document.querySelector('[data-it-params]');
    expect(sel.innerHTML).toMatch(/Petal rings/);
    expect(sel.textContent).toMatch(/Petal Count/);
  });
});
