/**
 * w4-output-b integration: the Alignment Test Sheet panel and the per-pen plot speed controls in the ink popover.
 * Files only: the download is stubbed, nothing here opens a serial port.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('w4 output-b: alignment sheet and per-pen speeds', () => {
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
    saved = [];
    window.Vectura.Download = { saveBlob: (blob, name) => { saved.push({ blob, name }); return Promise.resolve('downloaded'); } };
  });
  afterAll(() => { runtime?.cleanup?.(); });

  test('the File menu item opens the panel with a preview of the nine marks', async () => {
    click('#btn-align-sheet');
    await waitFor(() => document.querySelector('.als-dialog'));
    expect(document.querySelector('#als-paper').textContent).toMatch(/Paper: \d/);
    const svg = document.querySelector('#als-preview svg');
    expect(svg).toBeTruthy();
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(18);
    window.Vectura.UI.Modals.AlignmentSheet.getActive().close();
    await waitFor(() => !document.querySelector('.als-dialog'));
  });

  test('Add to document creates three layers; turning the border off leaves two', async () => {
    const before = app.engine.layers.length;
    click('#btn-align-sheet');
    await waitFor(() => document.querySelector('#als-add'));
    change('#als-title', 'Bed check');
    click('#als-add');
    await waitFor(() => app.engine.layers.length === before + 3);
    expect(document.querySelector('#als-note').textContent).toMatch(/three layers/);
    const names = app.engine.layers.slice(before).map((l) => l.name);
    expect(names).toEqual(['Alignment marks', 'Alignment title', 'Alignment border']);
    change('#als-border', false);
    click('#als-add');
    await waitFor(() => app.engine.layers.length === before + 5);
    window.Vectura.UI.Modals.AlignmentSheet.getActive().close();
    await waitFor(() => !document.querySelector('.als-dialog'));
  });

  test('Download SVG saves a plain SVG 1.1 file', async () => {
    click('#btn-align-sheet');
    await waitFor(() => document.querySelector('#als-svg'));
    click('#als-svg');
    await waitFor(() => saved.length === 1);
    expect(saved[0].name).toBe('alignment-test-sheet.svg');
    const text = await new Promise((resolve) => { const fr = new window.FileReader(); fr.onload = () => resolve(String(fr.result)); fr.readAsText(saved[0].blob); });
    expect(text).toMatch(/SVG 1.1/);
    window.Vectura.UI.Modals.AlignmentSheet.getActive().close();
    await waitFor(() => !document.querySelector('.als-dialog'));
  });

  test('ink popover: speeds store on the pen, show mm/s, apply to all pens and reset', async () => {
    const pens = window.Vectura.SETTINGS.pens;
    expect(pens.length).toBeGreaterThan(1);
    const pen = pens[0];
    window.Vectura.UI.InkSettings.openInkSettings({ anchorEl: document.body, penId: pen.id, app });
    await waitFor(() => document.querySelector('.ink-speed'));
    expect(document.querySelector('.ink-speed-all').disabled).toBe(true);
    change('#ink-drawSpeedPct', 40);
    expect(pen.drawSpeedPct).toBe(40);
    const mms = document.querySelector('.ink-speed-mms[data-for="drawSpeedPct"]').textContent;
    const info = window.Vectura.PenSpeed.referenceInfo();
    expect(mms).toBe(`${Math.round(window.Vectura.PenSpeed.mmPerSec(Math.round(info.maxFeed * 0.4)) * 10) / 10} mm/s`.replace(/\.0 /, ' '));
    change('#ink-travelSpeedPct', 80);
    click('.ink-speed-all');
    pens.forEach((p) => expect(p).toMatchObject({ drawSpeedPct: 40, travelSpeedPct: 80 }));
    click('.ink-speed-reset');
    expect(pen.drawSpeedPct).toBeUndefined();
    expect(pen.travelSpeedPct).toBeUndefined();
    pens.forEach((p) => window.Vectura.PenSpeed.clear(p)); // Use on all pens touched every pen; start the next test clean
    window.Vectura.UI.InkSettings.close?.();
  });

  test('speeds survive capture and restore of the document state', () => {
    const pens = window.Vectura.SETTINGS.pens;
    pens[0].drawSpeedPct = 33;
    const state = JSON.parse(JSON.stringify(app.captureState()));
    expect(state.settings.pens[0].drawSpeedPct).toBe(33);
    expect(state.settings.pens[1].drawSpeedPct).toBeUndefined();
    delete pens[0].drawSpeedPct;
    app.applyState(state);
    expect(window.Vectura.SETTINGS.pens[0].drawSpeedPct).toBe(33);
    expect(window.Vectura.SETTINGS.pens[1].drawSpeedPct).toBeUndefined();
    delete window.Vectura.SETTINGS.pens[0].drawSpeedPct;
  });
});
