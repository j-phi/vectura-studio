/**
 * Margin-clipped export (F1 / F18 / F2 export side).
 *
 * A path split at the margin must emit only its own clipped geometry: no piece
 * may re-emit the parent's whole bezier (meta.anchors + forceCurves), so there
 * are no duplicate pieces, no vertex outside the margin and no multi-MB SVG.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;

describe('margin-clipped export', () => {
  let runtime; let window; let app;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    window = runtime.window;
    window.app = new window.Vectura.App();
    app = window.app;
  }, 90000);
  afterAll(() => runtime.cleanup());

  const setup = (type, params, effects, flags = {}) => {
    const { SETTINGS, Effects } = window.Vectura;
    app.applyState(JSON.parse(JSON.stringify(app.captureState())));
    Object.assign(SETTINGS, { optimizationExport: false, cropExports: true, removeHiddenGeometry: true, truncate: true, plotterOptimize: 0 }, flags);
    const engine = app.engine;
    engine.layers.length = 0;
    const id = engine.addLayer(type);
    const layer = engine.layers.find((l) => l.id === id);
    Object.assign(layer.params, params || {});
    layer.effects = (effects || []).map(([t, p]) => { const e = Effects.create(t); e.params = { ...e.params, ...p }; return e; });
    engine.generate(id);
    if (engine.flushPendingEffects) engine.flushPendingEffects();
    app.computeDisplayGeometry();
    return layer;
  };
  const build = () => app.ui.buildSvgDocument().svg;
  const ds = (svg) => (svg.match(/<path d="[^"]*"/g) || []).map((s) => s.slice(9, -1));
  // Every path vertex (M/L endpoint, C endpoint) must lie inside the margin rect.
  const outside = (svg, tol = 0.02) => {
    const m = window.Vectura.SETTINGS.margin;
    const prof = app.engine.currentProfile;
    let bad = 0;
    ds(svg).forEach((d) => {
      for (const cmd of d.match(/[MLC][^MLCZ]*/g) || []) {
        const n = cmd.slice(1).match(NUM).map(Number);
        const x = n[n.length - 2]; const y = n[n.length - 1];
        if (x < m - tol || x > prof.width - m + tol || y < m - tol || y > prof.height - m + tol) bad += 1;
      }
    });
    return bad;
  };

  test('Wavetable default: no duplicate pieces and nothing outside the margin (main regression)', () => {
    setup('wavetable');
    const svg = build();
    const d = ds(svg);
    expect(d.length).toBeGreaterThan(20);
    expect(d.length).toBe(new Set(d).size);
    expect(outside(svg)).toBe(0);
  }, 60000);

  test('Grid + Ripple: no duplicate pieces, nothing outside the margin', () => {
    setup('grid', {}, [['ripple', {}]]);
    const svg = build();
    const d = ds(svg);
    expect(d.length).toBe(new Set(d).size);
    expect(outside(svg)).toBe(0);
  }, 90000);

  test('Spirograph + Ripple + Noise displace: bounded size, no duplicates, inside the margin', () => {
    setup('spirograph', {}, [['ripple', {}], ['noise', {}]]);
    const svg = build();
    const d = ds(svg);
    expect(svg.length).toBeLessThan(1500000);
    expect(d.length).toBe(new Set(d).size);
    expect(outside(svg)).toBe(0);
  }, 180000);

  test('strong Ripple (6 mm @ 2 mm) on Spirograph exports without error and stays bounded', () => {
    setup('spirograph', {}, [['ripple', { amplitude: 6, wavelength: 2 }]]);
    let svg;
    expect(() => { svg = build(); }).not.toThrow();
    expect(svg.length).toBeLessThan(8000000);
    const d = ds(svg);
    expect(d.length).toBe(new Set(d).size);
    expect(outside(svg)).toBe(0);
  }, 240000);

  // The layer seed is random per new layer, so this used to fail on roughly 1 run in 100 (CI shard 6). Seeds 0 and 378
  // are two that did: the curve stays inside the margin while its control polyline pokes out past the bottom edge.
  test.each([0, 378, undefined])('a clipped piece keeps no parent anchors (wavetable seed %s)', (seed) => {
    setup('wavetable', seed === undefined ? {} : { seed });
    const snap = window.Vectura.ExportSvgBuilder.buildExportSnapshot(app.engine, { computeDisplayGeometry: () => app.computeDisplayGeometry() });
    const clipped = [];
    snap.groups.forEach((g) => g.items.forEach((it) => { if (it.path.meta && it.path.meta.exportClipped) clipped.push(it.path); }));
    expect(clipped.length).toBeGreaterThan(0);
    clipped.forEach((p) => {
      const a = p.meta.anchors;
      // either no anchors, or anchors that describe exactly this piece (endpoints match)
      if (a) {
        expect(Math.hypot(a[0].x - p[0].x, a[0].y - p[0].y)).toBeLessThan(1e-6);
        expect(Math.hypot(a[a.length - 1].x - p[p.length - 1].x, a[a.length - 1].y - p[p.length - 1].y)).toBeLessThan(1e-6);
      }
    });
  }, 60000);

  test('a curves layer margin-cropped exports its smooth curve, not the raw control polyline (F2 export)', () => {
    const layer = setup('harmonograph', { curves: true });
    const SETTINGS = window.Vectura.SETTINGS;
    const svg = build();
    const d = ds(svg);
    // the control polyline is straight chords ('L' only); the smooth export is native cubics
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((s) => s.includes('C'))).toBe(true);
    const chords = d.reduce((n, s) => n + (s.match(/L/g) || []).length, 0);
    const curves = d.reduce((n, s) => n + (s.match(/C/g) || []).length, 0);
    expect(curves).toBeGreaterThan(chords);
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(outside(svg)).toBe(0);
    expect(SETTINGS.margin).toBeGreaterThanOrEqual(0);
  }, 60000);
});
