/*
 * w3-output-b: Send to Plotter with an EBB (AxiDraw) profile, driven end to end against the SIMULATED EBB board.
 * Proves the panel picks the EBB driver and simulator, labels the profile untested on hardware, and plots.
 * Does not prove anything about real hardware.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Send to Plotter with the EBB driver (simulated)', () => {
  let runtime; let window; let document; let app; let STP;

  const waitFor = async (fn, ms = 15000, step = 20) => {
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

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    STP = window.Vectura.UI.Modals.SendToPlotter;
    const id = app.engine.addLayer('harmonograph');
    // The default Harmonograph figure is a long line (about 22 m at 400 samples): the job sent about 3000 simulated
    // moves and each one refreshes the panel. Plot only the first fifth, near the old Lissajous workload of 800 moves.
    Object.assign(app.engine.layers.find((l) => l.id === id).params, { samples: 400, plotEnd: 20 });
    app.engine.generate(id);
    app.render?.();
    click('#btn-send-to-plotter');
  });
  afterAll(async () => {
    try { await STP.disconnectSession(); } catch (e) { /* ignore */ }
    STP.getPanel()?.close();
    runtime?.cleanup?.();
    runtime = null;
  });

  test('the EBB profile is listed, badged untested on hardware, and the plot runs on the simulated board', async () => {
    const panel = STP.getPanel();
    expect(window.Vectura.PLOTTER_DRIVERS.ebb).toBeTruthy();
    panel.saveSettings({ profileId: 'axidraw-a3' });
    panel.renderConnect();
    expect(panel.profile().driver).toBe('ebb');
    expect(document.getElementById('stp-selected-profile').textContent).toMatch(/Untested on hardware/);
    expect(document.getElementById('stp-ebb-untested').textContent).toMatch(/simulated plotter/);

    STP.simOptions = { speed: 20000 };
    await STP.connectSession('sim', panel.profile());
    const c = STP.getSession().controller;
    await waitFor(() => c.state === 'idle');
    expect(c.constructor.name).toBe('EbbController');
    expect(STP.getSession().transport.constructor.name).toBe('EbbSimulatorTransport');
    c.confirmMachineCorner();
    await c.setOrigin();
    await waitFor(() => panel.jobReady && panel.jobReady());
    const done = panel.startPlot();
    expect(done).toBeTruthy();
    await waitFor(() => c.state === 'idle' && STP.getSession().lastResult);
    expect(STP.getSession().lastResult.aborted).toBe(false);
    const sim = STP.getSession().transport;
    expect(sim.getPolylines().length).toBeGreaterThan(0);
    expect(sim.stats.rejected).toBe(0);
    expect(sim.penDown).toBe(false);
    await STP.disconnectSession();
  });

  test('a GRBL profile still gets the GRBL controller and simulator', async () => {
    const panel = STP.getPanel();
    panel.saveSettings({ profileId: 'uunatek-3-a3' });
    panel.renderConnect();
    expect(document.getElementById('stp-ebb-untested')).toBeNull();
    STP.simOptions = { bannerDelayMs: 10, speed: 4000 };
    await STP.connectSession('sim', panel.profile());
    const c = STP.getSession().controller;
    await waitFor(() => c.state === 'idle');
    expect(c.constructor.name).toBe('PlotterController');
    expect(STP.getSession().transport.constructor.name).toBe('SimulatorTransport');
  });
});
