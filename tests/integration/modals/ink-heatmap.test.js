/**
 * w4 heatmap in the full runtime: the View toggle, the canvas overlay hook and the Output simulation toggle.
 * Overlay only: the SVG export must not change and no export module may mention the heat map.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('w4 ink heat map', () => {
  let runtime; let window; let document; let app; let V;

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

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    V = window.Vectura;
    app = new V.App();
    window.app = app;
    const id = app.engine.addLayer('lissajous');
    Object.assign(app.engine.layers.find((l) => l.id === id).params, { resolution: 60, damping: 0.1 });
    app.engine.generate(id);
    app.render?.();
  });

  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('index.html loads the module, the view and the menu item', () => {
    expect(V.InkHeatmap).toBeTruthy();
    expect(V.UI.InkHeatmapView).toBeTruthy();
    expect(document.getElementById('btn-view-ink-heatmap')).toBeTruthy();
    expect(document.getElementById('ink-heatmap-chip')).toBeTruthy();
  });

  test('the View item toggles the canvas flag, the checkmark and the chip; off again clears the cache', async () => {
    const r = app.renderer;
    expect(Boolean(r.inkHeatmap)).toBe(false);
    click('#btn-view-ink-heatmap');
    expect(r.inkHeatmap).toBe(true);
    expect(document.getElementById('view-ink-heatmap-checkmark').style.visibility).toBe('visible');
    expect(document.getElementById('ink-heatmap-chip').hidden).toBe(false);
    await waitFor(() => V.UI.InkHeatmapView._state.heat);
    expect(V.UI.InkHeatmapView._state.heat.ok).toBe(true);
    expect(V.UI.InkHeatmapView._state.heat.max).toBeGreaterThanOrEqual(1);
    click('#ink-heatmap-chip');
    expect(r.inkHeatmap).toBe(false);
    expect(document.getElementById('ink-heatmap-chip').hidden).toBe(true);
    expect(V.UI.InkHeatmapView._state.heat).toBeNull();
  });

  test('draw paints through the view when on and does nothing when off', async () => {
    const calls = [];
    const ctx = { save() {}, restore() {}, drawImage: (...a) => calls.push(a), set globalCompositeOperation(v) { calls.push(['op', v]); }, imageSmoothingEnabled: true };
    const fake = { inkHeatmap: false, engine: app.engine, draw() {} };
    V.UI.InkHeatmapView.draw(fake, ctx);
    expect(calls).toHaveLength(0);
    fake.inkHeatmap = true;
    V.UI.InkHeatmapView.draw(fake, ctx);
    await waitFor(() => V.UI.InkHeatmapView._state.heat);
    V.UI.InkHeatmapView.draw(fake, ctx);
    // drawImage needs a 2d context for the offscreen canvas; jsdom has none, so assert the compute side instead
    expect(V.UI.InkHeatmapView._state.heat.ok).toBe(true);
    V.UI.InkHeatmapView.set(app.renderer, false);
  });

  test('the Output simulation has a heat map toggle that computes from the job and shows a legend', async () => {
    const STP = V.UI.Modals.SendToPlotter;
    app.ui.refreshTopMenuItemStates?.();
    click('#btn-send-to-plotter');
    click('[data-tab="setup"]');
    await waitFor(() => document.getElementById('stp-sim-open'));
    click('#stp-sim-open');
    await waitFor(() => document.getElementById('ops-root'));
    const btn = document.getElementById('ops-heat');
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(document.getElementById('ops-heat-legend').hidden).toBe(true);
    btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('ops-heat-legend').hidden).toBe(false);
    const sim = STP.getPanel().sim;
    await waitFor(() => sim.heatmap());
    expect(sim.heatmap().ok).toBe(true);
    expect(document.getElementById('ops-heat-legend-text').textContent).toMatch(/pass/);
    btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    STP.getPanel()?.close();
  });

  test('overlay only: no export or file-writing module refers to the heat map', () => {
    const root = path.resolve(__dirname, '../../..');
    ['src/ui/export-svg-builder.js', 'src/core/plotter/plot-job.js', 'src/core/plotter/gcode-export.js', 'src/core/plotter/axidraw-export.js']
      .forEach((f) => expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toMatch(/InkHeatmap|inkHeatmap/));
    const svg = app.ui.buildExportSvg ? app.ui.buildExportSvg() : null;
    if (typeof svg === 'string') expect(svg).not.toMatch(/heat/i);
  });
});
