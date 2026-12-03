/**
 * w3-output-a integration: Plot Preparation panel and the drying controls in Device Output.
 * Files only: the download is stubbed, nothing here opens a serial port.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Plot preparation panel', () => {
  let runtime; let window; let document; let app; let saved;

  const waitFor = async (fn, ms = 10000, step = 20) => {
    const t0 = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error(`waitFor timed out: ${fn}`);
      await new Promise((r) => setTimeout(r, step));
    }
  };
  const click = (sel) => {
    const el = document.querySelector(sel);
    expect(el, sel).toBeTruthy();
    el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  };
  const change = (sel, value) => {
    const el = document.querySelector(sel);
    expect(el, sel).toBeTruthy();
    if (el.type === 'checkbox') el.checked = !!value; else el.value = String(value);
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    const id = app.engine.addLayer('lissajous');
    Object.assign(app.engine.layers.find((l) => l.id === id).params, { resolution: 60, damping: 0.1 });
    app.engine.generate(id);
    app.render?.();
    app.ui.refreshTopMenuItemStates?.();
    saved = [];
    window.Vectura.Download = { saveBlob: (blob, name) => { saved.push({ blob, name }); return Promise.resolve('downloaded'); } };
  });
  afterAll(() => { runtime?.cleanup?.(); });
  afterEach(async () => {
    window.Vectura.UI.Modals.PlotPrep.getActive()?.close();
    window.Vectura.UI.Modals.DeviceOutput.getActive()?.close();
    await waitFor(() => !document.querySelector('.dvo-dialog'));
    saved.length = 0;
  });

  test('the menu item opens the panel, which says files only', async () => {
    click('#btn-plot-prep');
    await waitFor(() => document.querySelector('.ppr-dialog'));
    expect(document.querySelector('.dvo-files-only').textContent).toMatch(/not changed/);
    await waitFor(() => document.querySelector('#ppr-table'));
    expect(document.querySelector('#ppr-summary').textContent).toMatch(/join/);
  });

  test('joins and duplicate removal show a before and after table', async () => {
    click('#btn-plot-prep');
    await waitFor(() => document.querySelector('#ppr-table'));
    const rows = [...document.querySelectorAll('#ppr-table tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
    expect(rows[0][0]).toMatch(/Paths/);
    expect(Number(rows[0][2])).toBeLessThanOrEqual(Number(rows[0][1]));
  });

  test('the layer list offers each layer as a protect checkbox', async () => {
    click('#btn-plot-prep');
    await waitFor(() => document.querySelector('#ppr-layers input'));
    const boxes = [...document.querySelectorAll('#ppr-layers input')];
    expect(boxes.length).toBeGreaterThan(0);
    change(`#${boxes[0].id}`, true);
    await waitFor(() => window.Vectura.UI.Modals.PlotPrep.getActive().opts.protectLayers.length === 1);
    await waitFor(() => /protected path/.test(document.querySelector('#ppr-summary').textContent) && !/ 0 protected/.test(document.querySelector('#ppr-summary').textContent));
  });

  test('export writes one plain SVG 1.1 file', async () => {
    click('#btn-plot-prep');
    await waitFor(() => document.querySelector('#ppr-export') && !document.querySelector('#ppr-export').disabled);
    click('#ppr-export');
    await waitFor(() => saved.length === 1);
    expect(saved[0].name).toMatch(/-prepared-svg11\.svg$/);
    const text = await new Promise((resolve) => { const r = new window.FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(saved[0].blob); });
    expect(text).toMatch(/version="1\.1"/);
    expect(text).toMatch(/<path d="M /);
    expect(text).not.toMatch(/<style|transform=|clip-path/);
  });

  test('Device Output advanced settings carry drying controls that add waits to the estimate', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="grbl"]'));
    click('[data-type="grbl"]'); click('[data-model="grbl-a3"]');
    await waitFor(() => document.querySelector('#dvo-time'));
    expect(document.querySelector('#dvo-drying')).toBeNull();
    change('#dvo-f-dryingOn', true);
    change('#dvo-f-dryingMaxWet', 1);
    change('#dvo-f-dryingSeconds', 120);
    await waitFor(() => document.querySelector('#dvo-drying'));
    expect(document.querySelector('#dvo-drying').textContent).toMatch(/Drying:/);
  });
});
