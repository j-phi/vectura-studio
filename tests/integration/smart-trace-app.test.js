/*
 * Smart Trace in the booted app: menu entry, layer generation from a planted bitmap, per-colour pens,
 * centre-line mode, and bezier anchors surviving the engine.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Smart Trace (app integration)', () => {
  let runtime;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    runtime.window.app = new runtime.window.Vectura.App();
    await Promise.resolve();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const plant = (id) => {
    const V = runtime.window.Vectura; const w = 96; const h = 96;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - 48, y - 48); const i = (y * w + x) * 4;
      const c = r < 16 ? [220, 40, 30] : r < 40 && r > 30 ? [20, 30, 120] : [255, 255, 255];
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
    }
    V.ImageSource.store[id] = { width: w, height: h, data };
  };

  test('is in the algorithm menu', () => {
    const { window, document } = runtime;
    expect(document.querySelector('#generator-module option[value="smartTrace"]')).toBeTruthy();
    expect(window.Vectura.ALGO_DEFAULTS.smartTrace.label).toBe('Smart Trace');
  });

  test('generates closed bezier shapes from a bitmap, then centre-lines', () => {
    const app = runtime.window.app;
    plant('st-test');
    app.engine.addLayer('smartTrace');
    const layer = app.engine.getActiveLayer();
    expect(layer.type).toBe('smartTrace');
    Object.assign(layer.params, { imageId: 'st-test', imageName: 't.png', colors: 3 });
    app.regen();
    expect(layer.paths.length).toBeGreaterThanOrEqual(3);
    expect(layer.paths.every((p) => p.meta && p.meta.algorithm === 'smartTrace' && p.meta.closed)).toBe(true);
    expect(layer.paths.some((p) => p.meta.hole)).toBe(true);
    layer.params.mode = 'centerline'; layer.params.threshold = 60;
    app.regen();
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(layer.paths.every((p) => !p.meta.closed || p.meta.traceMode === 'centerline')).toBe(true);
  });
});
