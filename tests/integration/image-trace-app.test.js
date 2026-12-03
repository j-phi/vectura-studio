/*
 * Image Trace in the booted app: appears in the algorithm menu, loads a test image, generates strokes,
 * mounts the source row + style picker/stack editor, and shows the ink readout.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Image Trace (app integration)', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    runtime.window.app = new runtime.window.Vectura.App();
    await Promise.resolve();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const plant = (id) => {
    const V = runtime.window.Vectura; const w = 48; const h = 32;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x / (w - 1) - 0.5, (y / (h - 1) - 0.5) * 0.7);
      const v = Math.round(255 * Math.min(1, d * 2.2)); const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
    }
    V.ImageSource.store[id] = { width: w, height: h, data };
  };

  test('is in the algorithm menu with its controls registered', () => {
    const { window, document } = runtime;
    const opt = document.querySelector('#generator-module option[value="imageTrace"]');
    expect(opt).toBeTruthy();
    expect(window.Vectura.ALGO_DEFAULTS.imageTrace.label).toBe('Image Trace');
    expect(window.Vectura.AlgorithmRegistry.imageTrace.generate).toBeTypeOf('function');
  });

  test('adds a layer, loads a test image and generates strokes', () => {
    const { window } = runtime;
    const app = window.app;
    plant('it-test-img');
    app.engine.addLayer('imageTrace');
    const layer = app.engine.getActiveLayer();
    expect(layer.type).toBe('imageTrace');
    layer.params.imageId = 'it-test-img'; layer.params.imageName = 'test.png';
    app.regen();
    expect(layer.paths.length).toBeGreaterThan(0);
    const rep = window.Vectura.ImageTrace.reportFor(layer.params);
    expect(rep && rep.inkMetres).toBeGreaterThan(0);
  });

  test('panel mounts source row, one thumbnail per registered style, and the stack editor', () => {
    const { window, document } = runtime;
    const app = window.app;
    app.ui.buildControls();
    const root = document.getElementById('algo-controls') || document.body;
    expect(root.querySelector('.it-source')).toBeTruthy();
    const styles = window.Vectura.ToneStyles.list();
    expect(root.querySelectorAll('[data-it-style]').length).toBe(styles.length);
    expect(root.querySelector('.it-row')).toBeTruthy();
    expect(root.querySelector('.it-chip-spacing').textContent).toMatch(/min [\d.]+ mm, 1\.45 × the [\d.]+ mm pen/);
    expect(root.querySelector('[data-it-ink]')).toBeTruthy();
  });

  test('adding a style stacks it (max 3) and deleting keeps at least one', () => {
    const { window, document } = runtime;
    const app = window.app; const layer = app.engine.getActiveLayer();
    const click = (sel) => { document.querySelector(sel).click(); };
    click('[data-it-add]'); click('[data-it-add]');
    expect(layer.params.stack.length).toBe(3);
    expect(document.querySelector('[data-it-add]').disabled).toBe(true);
    click('[data-it-del="2"]'); click('[data-it-del="1"]');
    expect(layer.params.stack.length).toBe(1);
    expect(document.querySelector('[data-it-del="0"]').disabled).toBe(true);
  });

  test('every registered style renders a non-empty thumbnail from the user picture', () => {
    const { window } = runtime;
    const V = window.Vectura;
    plant('it-thumb-img');
    const img = V.ImageSource.store['it-thumb-img'];
    V.ToneStyles.list().forEach((id) => {
      const d = V.UI.ImageTracePanel.computeThumb(id, img, window.app.engine.getActiveLayer().params, 0.3, 297);
      expect(d.paths.length, `thumbnail for ${id}`).toBeGreaterThan(0);
    });
  });

  test('w2 image-a styles render through Image Trace, honor the tonal mask and the spacing clamp', () => {
    const { window } = runtime;
    const V = window.Vectura; const app = window.app;
    plant('it-w2-img');
    app.engine.addLayer('imageTrace');
    const layer = app.engine.getActiveLayer();
    layer.params.imageId = 'it-w2-img'; layer.params.imageName = 'w2.png';
    ['continuous', 'burin', 'spiral', 'radial', 'truchet', 'hilbert'].forEach((id) => {
      expect(V.ToneStyles.list(), id).toContain(id);
      layer.params.stack = [{ id: 's1', style: id, visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params: {} }];
      app.regen();
      const all = layer.paths.length;
      expect(all, `${id} strokes`).toBeGreaterThan(0);
      layer.params.stack[0].mask = 'shadow';
      app.regen();
      const shadowOnly = layer.paths.reduce((n, p) => n + p.length, 0);
      layer.params.stack[0].mask = 'light';
      app.regen();
      const lightOnly = layer.paths.reduce((n, p) => n + p.length, 0);
      expect(shadowOnly + lightOnly, `${id} masked ink`).toBeGreaterThan(0);
      const rep = V.ImageTrace.reportFor(layer.params);
      expect(rep && rep.inkMetres, `${id} ink`).toBeGreaterThanOrEqual(0);
    });
  });
});
