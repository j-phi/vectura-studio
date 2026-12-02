/*
 * Image Trace with the w2-image-d styles (Wandering Pen, Letter Mosaic, Worm Stipple): they appear in the picker,
 * generate strokes through the layer, and the Wandering Pen shows only "Ink amount" with the rest folded.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Image Trace w2-image-d styles (app integration)', () => {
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
    V.ImageSource.store['d-img'] = { width: w, height: h, data };
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test.each(['wander', 'letters', 'worm'])('%s is registered and the layer generates strokes with it', (id) => {
    const { window } = runtime;
    expect(window.Vectura.ToneStyles.list()).toContain(id);
    const app = window.app;
    app.engine.addLayer('imageTrace');
    const layer = app.engine.getActiveLayer();
    layer.params.imageId = 'd-img'; layer.params.imageName = 'd.png';
    layer.params.stack = [window.Vectura.ImageTrace.newEntry(id, { mask: 'all' })];
    app.regen();
    expect(layer.paths.length).toBeGreaterThan(0);
  });

  test('Wandering Pen shows Ink amount and folds the other controls', () => {
    const { window, document } = runtime;
    const app = window.app;
    app.engine.addLayer('imageTrace');
    const layer = app.engine.getActiveLayer();
    layer.params.imageId = 'd-img';
    layer.params.stack = [window.Vectura.ImageTrace.newEntry('wander', { mask: 'all' })];
    app.regen();
    app.ui.buildControls();
    const params = document.querySelector('[data-it-params]');
    expect(params.textContent).toMatch(/Ink amount/);
    const fold = params.querySelector('[data-it-fold]');
    expect(fold).toBeTruthy();
    expect(fold.open).toBeFalsy();
    expect(fold.textContent).toMatch(/Mode/);
    expect(fold.querySelector('select')).toBeTruthy();
    expect(params.querySelector(':scope > .it-slider')).toBeTruthy();
    expect(params.querySelector(':scope > .it-slider').textContent).toMatch(/Ink amount/);
  });
});
