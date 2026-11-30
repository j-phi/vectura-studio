/**
 * Integration test for the plot simulation panel (src/ui/panels/output-sim.js) reached from the Send to Plotter
 * panel. Boots the full runtime; nothing here connects a transport or opens a serial port.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Plot simulation panel', () => {
  let runtime; let window; let document; let app; let STP;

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
  const text = (sel) => document.querySelector(sel).textContent;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    STP = window.Vectura.UI.Modals.SendToPlotter;
    const lissId = app.engine.addLayer('lissajous');
    Object.assign(app.engine.layers.find((l) => l.id === lissId).params, { resolution: 60, damping: 0.1 });
    app.engine.generate(lissId);
    app.render?.();
    app.ui.refreshTopMenuItemStates?.();
    click('#btn-send-to-plotter');
    click('[data-tab="setup"]');
    await waitFor(() => document.getElementById('stp-sim-open'));
  });

  afterAll(() => {
    STP.getPanel()?.close();
    runtime?.cleanup?.();
    runtime = null;
  });

  test('Setup shows the acceleration-aware estimate, the exclusions note and a big Simulate button', () => {
    expect(text('#stp-stat-time')).toMatch(/^(\d+ s|\d+ min \d\d s|\d+ h \d\d min)$/);
    expect(text('#stp-stat-excluded')).toMatch(/pen changes/i);
    expect(text('#stp-stat-excluded')).toMatch(/homing/i);
    expect(text('#stp-sim-open')).toBe('Simulate plot');
  });

  test('the simulation opens over the panel body and keeps the emergency stop reachable', async () => {
    click('#stp-sim-open');
    const root = await waitFor(() => document.getElementById('ops-root'));
    expect(root.closest('.stp-main')).toBeTruthy();
    expect(document.querySelector('.stp-head')).toBeTruthy();
    expect(root.contains(document.querySelector('.stp-head'))).toBe(false);
    ['ops-play', 'ops-scrub', 'ops-track-actions', 'ops-track-pens', 'ops-lifts', 'ops-drawn', 'ops-travel'].forEach((id) => expect(document.getElementById(id), id).toBeTruthy());
    expect(Array.from(document.querySelectorAll('.ops-speed')).map((b) => b.textContent)).toEqual(['1x', '2x', '5x', '10x', '20x', '50x']);
    expect(text('#ops-note')).toMatch(/nothing is sent to the plotter/i);
  });

  test('simulated end time equals the estimate shown in Setup', () => {
    const sim = STP.getPanel().sim;
    const est = window.Vectura.PlotEstimate.formatDuration(sim.total);
    expect(text('#ops-note')).toContain(`Total time ${est}`);
    sim.seek(sim.total);
    const clock = window.Vectura.PlotEstimate.formatClock(sim.total);
    expect(text('#ops-time')).toBe(`${clock} / ${clock}`);
    const job = STP.getPanel().s.job;
    expect(sim.total).toBeCloseTo(window.Vectura.PlotEstimate.estimateJob(job, STP.getPanel().profile()).seconds, 9);
    expect(text('#ops-drawn')).toBe(text('#ops-drawn').split(' / ')[1] + ' / ' + text('#ops-drawn').split(' / ')[1]);
    expect(text('#ops-lifts')).toBe(`${sim.timeline.pathCount} / ${sim.timeline.pathCount}`);
  });

  test('the scrubber seeks; play advances; pause stops; speed buttons set the speed', () => {
    const sim = STP.getPanel().sim;
    const scrub = document.getElementById('ops-scrub');
    scrub.value = '5000';
    scrub.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(sim.getState().t).toBeCloseTo(sim.total / 2, 1);
    expect(text('#ops-time')).toMatch(/^\d+:\d\d \/ \d+:\d\d$/);
    const lifts = Number(text('#ops-lifts').split(' / ')[0]);
    expect(lifts).toBeGreaterThanOrEqual(0);
    expect(lifts).toBeLessThanOrEqual(sim.timeline.pathCount);

    click('#ops-speed-50');
    expect(document.getElementById('ops-speed-50').getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('ops-speed-1').getAttribute('aria-pressed')).toBe('false');
    click('#ops-play');
    expect(sim.getState().playing).toBe(true);
    expect(text('#ops-play')).toBe('Pause');
    const t1 = sim.getState().t;
    sim.advance(0.1); // 0.1 s of wall time at 50x
    expect(sim.getState().t).toBeCloseTo(Math.min(sim.total, t1 + 5), 6);
    click('#ops-play');
    expect(sim.getState().playing).toBe(false);
    expect(text('#ops-play')).toMatch(/^(Play|Replay)$/);
    click('#ops-restart');
    expect(sim.getState().t).toBe(0);
    expect(text('#ops-lifts')).toBe(`0 / ${sim.timeline.pathCount}`);
  });

  test('Escape closes the simulation, not the whole panel, and focus returns to Simulate', () => {
    const root = document.getElementById('ops-root');
    root.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.getElementById('ops-root')).toBeNull();
    expect(document.querySelector('.stp-dialog')).toBeTruthy();
    expect(STP.getPanel().sim).toBeNull();
  });

  test('a multi-path job counts pen lifts, draw and travel length as the clock moves', () => {
    const pt = (x, y) => ({ x, y });
    const mk = (paths) => ({ returnToOrigin: false, pens: [{ pen: { id: 'a', name: 'Red', color: '#c00' }, paths, settings: { drawFeed: 3000, travelFeed: 10000, zFeed: 5000, down: 3, up: 0 } }] });
    const job = mk([[pt(0, 0), pt(40, 0)], [pt(0, 20), pt(40, 20)], [pt(0, 40), pt(40, 40)]]);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const sim = window.Vectura.UI.OutputSim.open({ parent: host, job, profile: {} });
    const tl = sim.timeline;
    expect(sim.getState().lifts).toBe(0);
    sim.seek(tl.paths[1].t1 + 1e-6);
    expect(sim.getState().lifts).toBe(2);
    expect(sim.getState().drawn).toBeCloseTo(80, 6);
    expect(sim.getState().travel).toBeCloseTo(Math.hypot(40, 20), 6); // (40,0) -> (0,20); the first path starts at the origin
    sim.seek((tl.paths[0].tDraw0 + tl.paths[0].tDraw1) / 2);
    expect(sim.getState().drawn).toBeGreaterThan(0);
    expect(sim.getState().drawn).toBeLessThan(40);
    sim.destroy();
    expect(document.getElementById('ops-root')?.parentNode).not.toBe(host);
  });

  test('no serial transport is opened by the simulation', () => {
    expect(STP.getSession().controller).toBeNull();
  });

  test('the Document Overview shows the plotter estimate beside the simple one', async () => {
    expect(document.getElementById('stat-time-plotter')).toBeTruthy();
    app.updateStats?.();
    await waitFor(() => /\d/.test(document.getElementById('stat-time-plotter').textContent), 4000);
    expect(document.getElementById('stat-time-plotter').textContent).toMatch(/^(\d+ s|\d+ min \d\d s|\d+ h \d\d min)$/);
    expect(document.getElementById('stat-time').textContent).toMatch(/\d/); // the old estimate is still there
  });
});
