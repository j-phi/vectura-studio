/**
 * Integration test for the Device output wizard (src/ui/modals/device-output.js). Boots the full runtime.
 * Files only: the download is stubbed, nothing here connects a transport or opens a serial port.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Device output wizard', () => {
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
  const gotoSettings = async (type, model) => {
    click(`[data-type="${type}"]`);
    click(`[data-model="${model}"]`);
    await waitFor(() => document.querySelector('#dvo-time'));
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
    window.Vectura.UI.Modals.DeviceOutput.getActive()?.close();
    await waitFor(() => !document.querySelector('.dvo-dialog'));
    saved.length = 0;
  });

  test('menu item opens step 1 with the six machine types, and says files only', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('.dvo-dialog'));
    expect([...document.querySelectorAll('[data-type]')].map((n) => n.getAttribute('data-type')).sort()).toEqual(['axidraw', 'grbl', 'hpgl', 'nextdraw', 'servo', 'uunatek']);
    expect(document.querySelector('.dvo-files-only').textContent).toMatch(/Nothing is sent/);
  });

  test('three steps: type, model (with a verify note), settings; advanced is collapsed', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="uunatek"]'));
    click('[data-type="uunatek"]');
    const cards = [...document.querySelectorAll('[data-model]')];
    expect(cards.length).toBeGreaterThanOrEqual(4);
    cards.forEach((c) => expect(c.textContent).toMatch(/Verify first/));
    click('[data-model="uunatek-3-a3"]');
    await waitFor(() => document.querySelector('#dvo-time'));
    expect(document.querySelector('.dvo-verify').textContent).toMatch(/What to verify/);
    expect(document.querySelector('#dvo-advanced').hasAttribute('open')).toBe(false);
    expect(document.querySelector('#dvo-checks').textContent).toMatch(/Safety checks passed/);
    expect(document.querySelector('#dvo-time').textContent).toMatch(/\d/);
    expect(document.querySelector('#dvo-inks tbody tr')).toBeTruthy();
    expect(document.querySelector('#dvo-names').textContent).toMatch(/\.nc/);
  });

  test('Export file saves a G-code file through the shared download helper', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="grbl"]'));
    await gotoSettings('grbl', 'grbl-a3');
    const btn = document.querySelector('#dvo-export');
    expect(btn.disabled).toBe(false);
    click('#dvo-export');
    expect(saved.length).toBe(1);
    expect(saved[0].name).toMatch(/\.nc$/);
    const text = await new Promise((res) => { const fr = new window.FileReader(); fr.onload = () => res(fr.result); fr.readAsText(saved[0].blob); });
    expect(text).toMatch(/^G21$/m);
    expect(text).toMatch(/nothing was sent to a machine/);
    expect(document.querySelector('#dvo-exported')).toBeTruthy();
  });

  test('a wrong-direction Z setting disables export and shows message plus fix', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="uunatek"]'));
    await gotoSettings('uunatek', 'uunatek-3-a3');
    document.querySelector('#dvo-advanced').setAttribute('open', '');
    change('#dvo-f-penUp', 3.5);
    change('#dvo-f-penDown', 0);
    await waitFor(() => document.querySelector('#dvo-export')?.disabled === true);
    expect(document.querySelector('[data-check="z-direction"]').textContent).toMatch(/wrong side[\s\S]*Fix:/);
    expect(document.querySelector('#dvo-blocked')).toBeTruthy();
    click('#dvo-export');
    expect(saved.length).toBe(0);
  });

  test('AxiDraw writes an SVG and a Python script (two files)', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="axidraw"]'));
    await gotoSettings('axidraw', 'axidraw-a3');
    expect(document.querySelector('#dvo-export').textContent).toMatch(/2 files/);
    click('#dvo-export');
    expect(saved.map((s) => s.name.split('.').pop()).sort()).toEqual(['py', 'svg']);
  });

  test('w3-output-b: HP-GL writes one .plt file, hides units, origin and Z pen heights, and says untested', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="hpgl"]'));
    expect(document.querySelector('[data-type="hpgl"]').textContent).toMatch(/HP-GL file/);
    click('[data-type="hpgl"]');
    expect(document.querySelector('[data-model="hpgl-a3"]').textContent).toMatch(/not yet tested on hardware/);
    click('[data-model="hpgl-a3"]');
    await waitFor(() => document.querySelector('#dvo-time'));
    expect(document.querySelector('[data-key="units"]')).toBeNull();
    expect(document.querySelector('[data-key="origin"]')).toBeNull();
    expect(document.querySelector('#dvo-f-penUp')).toBeNull();
    expect(document.querySelector('#dvo-f-speedCmS')).toBeTruthy();
    expect(document.querySelector('#dvo-names').textContent).toMatch(/\.plt/);
    change('#dvo-f-speedCmS', 20);
    await new Promise((r) => setTimeout(r, 400));
    click('#dvo-export');
    expect(saved.length).toBe(1);
    expect(saved[0].name).toMatch(/\.plt$/);
    const text = await new Promise((res) => { const fr = new window.FileReader(); fr.onload = () => res(fr.result); fr.readAsText(saved[0].blob); });
    expect(text).toMatch(/^IN;\nVS20;\nSP1;/);
    expect(text).toMatch(/PD-?\d+,-?\d+/);
  });

  test('bridging shows a before / after table', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="uunatek"]'));
    await gotoSettings('uunatek', 'uunatek-3-a3');
    change('#dvo-f-bridgeGap', 5);
    await waitFor(() => document.querySelector('#dvo-bridge'));
    expect(document.querySelectorAll('#dvo-bridge tbody tr').length).toBe(3);
  });

  test('review fixes: no M1 choice for GRBL, pen heights follow the units, feed field is capped', async () => {
    click('#btn-device-output');
    await waitFor(() => document.querySelector('[data-type="uunatek"]'));
    await gotoSettings('uunatek', 'uunatek-3-a3');
    expect(document.querySelector('#dvo-f-pause')).toBeNull();
    expect(document.querySelector('#dvo-f-penUp').parentNode.textContent).toMatch(/Z, mm/);
    expect(Number(document.querySelector('#dvo-f-travelFeed').getAttribute('max'))).toBe(15000);
    click('.dvo-seg-btn[data-key="units"][data-value="in"]');
    expect(document.querySelector('#dvo-f-penUp').parentNode.textContent).toMatch(/Z, inches/);
    expect(Number(document.querySelector('#dvo-f-penDown').value)).toBeCloseTo(3.5 / 25.4, 3);
    change('#dvo-f-penUp', 0.1);
    await waitFor(() => !document.querySelector('.dvo-status')?.textContent);
    await new Promise((r) => setTimeout(r, 300));
    const text = window.Vectura.UI.Modals.DeviceOutput.getActive().result.files[0].text;
    expect(text).toMatch(/Z0\.1 F/);
  });
});
