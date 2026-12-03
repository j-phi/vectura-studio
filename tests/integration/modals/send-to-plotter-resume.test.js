/*
 * w4-output-a: Send to Plotter resume card (path and mm along, back-up distance), dry run and plot log.
 * Simulated transport only. No port is ever opened.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Send to Plotter: resume with back-up, dry run, plot log', () => {
  let runtime; let window; let document; let app; let STP;

  const waitFor = async (fn, ms = 20000, step = 20) => {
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
  const log = () => window.Vectura.PlotLog.createLog(window.localStorage);

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.localStorage.clear();
    app = new window.Vectura.App();
    window.app = app;
    STP = window.Vectura.UI.Modals.SendToPlotter;
    STP.simOptions = { bannerDelayMs: 10, speed: 3 };
    const id = app.engine.addLayer('lissajous');
    Object.assign(app.engine.layers.find((l) => l.id === id).params, { resolution: 60, damping: 0.1 });
    app.engine.generate(id);
    app.render?.();
  });

  afterAll(async () => {
    try { await STP.disconnectSession(); } catch (e) { /* ignore */ }
    STP.getPanel()?.close();
    runtime?.cleanup?.();
    runtime = null;
  });

  test('a stopped plot says where it stopped, resumes with a back-up, and every run lands in the log', async () => {
    click('#btn-send-to-plotter');
    click('#stp-connect-sim');
    await waitFor(() => STP.getSession().controller?.state === 'idle');
    const c = STP.getSession().controller;
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    // The origin sits away from machine zero, as it does on a real plotter. At machine zero the micron-sized offset left
    // by a stop can trip the soft limit on the final move home (a known gap, see docs/punchlist-w4/output-a.md).
    await c.jog(30, 20);
    await waitFor(() => c.state === 'idle');
    await c.setOrigin();
    click('[data-tab="plot"]');
    await waitFor(() => { const s = document.getElementById('stp-start'); return s && !s.disabled; });
    click('#stp-start');
    await waitFor(() => c.state === 'running' && STP.getSession().transport.getTrace().length > 3);
    click('#stp-stop-big');
    await waitFor(() => c.state === 'idle');
    await waitFor(() => document.getElementById('stp-resume-at'));
    expect(document.getElementById('stp-resume-at').textContent).toMatch(/^Stopped at path \d+ of \d+, [\d.]+ mm along\.$/);
    expect(document.getElementById('stp-resume-backup').value).toBe('5');

    let entries = log().list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ outcome: 'stopped' });
    expect(entries[0].pathCount).toBeGreaterThan(0);
    expect(entries[0].hasSnapshot).toBe(true);

    STP.getSession().transport.speed = 4000;
    click('#stp-resume-btn');
    await waitFor(() => document.getElementById('stp-done'), 100000);
    entries = log().list();
    expect(entries).toHaveLength(2);
    expect(entries[0].outcome).toBe('complete');
    expect(entries[0].note).toMatch(/^Resumed at path \d+ of \d+, [\d.]+ mm along\.$/);
    expect(document.querySelectorAll('.stp-log-item').length).toBe(2);
  }, 160000);

  test('a log note is saved, and Open reloads the artwork as plotted', async () => {
    const det = document.getElementById('stp-plot-log');
    det.open = true;
    const first = document.querySelector('.stp-log-item .stp-log-note');
    first.value = 'second try, new pen';
    first.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(log().list()[0].note).toBe('second try, new pen');
    const ui = app.ui;
    const seen = [];
    const orig = ui.loadVecturaPayload;
    ui.loadVecturaPayload = (payload, o) => { seen.push({ payload, o }); return true; };
    app.confirmDiscardChanges = async () => true;
    document.querySelector('.stp-log-item .stp-log-open').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await waitFor(() => seen.length === 1);
    ui.loadVecturaPayload = orig;
    expect(seen[0].payload.type).toBe('vectura');
    expect(seen[0].payload.state.engine).toBeTruthy();
  });

  test('Dry run traces the outline pen-up, goes home and is not logged', async () => {
    const c = STP.getSession().controller;
    const before = log().list().length;
    const t = STP.getSession().transport;
    t.speed = 4000;
    t.clearTrace();
    STP.getSession().lastResult = null;
    await waitFor(() => { const b = document.getElementById('stp-dry-run'); return b && !b.disabled; });
    await waitFor(() => STP.getPanel().jobReady()); // Open above queued a rebuild
    click('#stp-dry-run');
    await waitFor(() => (STP.getSession().run && STP.getSession().run.kind === 'dry-run') || document.getElementById('stp-plot-error'));
    expect(document.getElementById('stp-plot-error') && document.getElementById('stp-plot-error').textContent).toBeFalsy();
    await waitFor(() => STP.getSession().lastResult && STP.getSession().lastResult.aborted === false && c.state === 'idle', 90000);
    const lines = STP.getSession().run.gcode.lines;
    // the outline is traced with the pen up (the simulator trace holds pen-down drawing only), then the carriage goes home
    expect(t.getTrace()).toHaveLength(0);
    expect(lines.filter((l) => /^G1 X[\d.]+ Y[\d.]+/.test(l)).length).toBeGreaterThanOrEqual(5);
    expect(lines[lines.length - 1]).toMatch(/^G1 X0 Y0/);
    await waitFor(() => c.status && c.status.wpos && Math.hypot(c.status.wpos.x, c.status.wpos.y) < 0.05);
    expect(log().list().length).toBe(before);
  }, 120000);
});
