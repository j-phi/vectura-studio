const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * w2-lettering item 4: signature mode on the text layer.
 *   - pins the ink to a corner / margin band at natural size;
 *   - clears every other layer's lines behind it (padded box per text line) via the
 *     shared mask clipper, leaving layers the box misses untouched;
 *   - signature ink plots right after the other lines of its pen (export order).
 */
describe('Text layer: signature with knockout', () => {
  let runtime; let window; let app; let engine;
  const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    window = runtime.window;
    app = new window.Vectura.App();
    engine = app.engine;
  }, 60000);
  afterAll(() => runtime.cleanup());

  const bboxOf = (paths) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    paths.forEach((p) => p.forEach((pt) => { b.x0 = Math.min(b.x0, pt.x); b.x1 = Math.max(b.x1, pt.x); b.y0 = Math.min(b.y0, pt.y); b.y1 = Math.max(b.y1, pt.y); }));
    return b;
  };
  const layerById = (id) => engine.layers.find((l) => l.id === id);

  // A grid of long horizontal lines + one sheet-spanning diagonal, and a text layer on top.
  const setup = (sigParams = {}) => {
    engine.layers.length = 0;
    const lines = [];
    for (let y = 10; y < 280; y += 4) lines.push([{ x: 0, y }, { x: 400, y }]);
    const lineId = engine.addShapeLayer('Lines', lines);
    const sigId = engine.addLayer('text');
    const sig = layerById(sigId);
    Object.assign(sig.params, { text: 'Jay Phi', font: 'ss-sans', fontSize: 8, fitToFrame: false, signature: true, signatureCorner: 'br', signatureInset: 6, signatureKnockout: true, signaturePadding: 2 }, sigParams);
    engine.generate(lineId);
    engine.generate(sigId);
    app.computeDisplayGeometry();
    return { lineId, sigId };
  };
  const display = (id) => { const l = layerById(id); return l.displayMaskActive && l.displayPaths ? l.displayPaths : (l.effectivePaths || l.paths); };

  test('signature text is pinned to the chosen corner at natural size', () => {
    const { sigId } = setup();
    const { width, height, m } = engine.getBounds();
    const b = bboxOf(layerById(sigId).paths);
    expect(b.x1).toBeCloseTo(width - m - 6, 0);
    expect(b.y1).toBeLessThanOrEqual(height - m - 6 + 0.5);
    expect(b.y1).toBeGreaterThan(height - m - 6 - 3); // descender-free "Jay Phi" still reaches near the pin (y has a tail)
    const natural = b.y1 - b.y0;
    expect(natural).toBeGreaterThan(7); expect(natural).toBeLessThan(14); // cap 8mm + tails, not scaled to the frame
    ['tl', 'tc', 'tr', 'bl', 'bc'].forEach((c) => {
      const lid = setup({ signatureCorner: c }).sigId;
      const bb = bboxOf(layerById(lid).paths);
      if (c[1] === 'l') expect(bb.x0).toBeCloseTo(m + 6, 0);
      if (c[1] === 'c') expect((bb.x0 + bb.x1) / 2).toBeCloseTo(width / 2, 0);
      if (c[0] === 't') expect(bb.y0).toBeCloseTo(m + 6, 0);
    });
  });

  test('margin band zone centres the text in the margin band', () => {
    const { sigId } = setup({ signatureZone: 'margin', signatureCorner: 'bc' });
    const { height, m } = engine.getBounds();
    const b = bboxOf(layerById(sigId).paths);
    expect((b.y0 + b.y1) / 2).toBeCloseTo(height - m / 2, 0);
  });

  test('other layers lose every point inside the padded text box and keep the rest', () => {
    const { lineId, sigId } = setup();
    const sb = bboxOf(layerById(sigId).paths);
    const pad = 2;
    const out = display(lineId);
    expect(layerById(lineId).displayMaskActive).toBe(true);
    out.forEach((p) => p.forEach((pt) => {
      const inside = pt.x > sb.x0 - pad + 1e-6 && pt.x < sb.x1 + pad - 1e-6 && pt.y > sb.y0 - pad + 1e-6 && pt.y < sb.y1 + pad - 1e-6;
      expect(inside).toBe(false);
    }));
    // lines far from the signature are whole
    const whole = out.filter((p) => p.length === 2 && p[0].x === 0 && p[1].x === 400);
    expect(whole.length).toBeGreaterThan(40);
    // lines that cross the box were split into two pieces, one ending at the box edge
    const crossing = out.filter((p) => p[p.length - 1].x > 0 && Math.abs(p[0].y - p[p.length - 1].y) < 1e-6 && p[0].y > sb.y0 - pad && p[0].y < sb.y1 + pad);
    expect(crossing.length).toBeGreaterThan(0);
    const edges = crossing.map((p) => [p[0].x, p[p.length - 1].x]).flat();
    expect(edges.some((x) => Math.abs(x - (sb.x0 - pad)) < 0.05)).toBe(true);
    expect(edges.some((x) => Math.abs(x - (sb.x1 + pad)) < 0.05)).toBe(true);
  });

  test('padding widens the cleared box', () => {
    const cleared = (pad) => {
      const { lineId } = setup({ signaturePadding: pad });
      const kept = display(lineId).reduce((a, p) => a + Math.hypot(p[p.length - 1].x - p[0].x, p[p.length - 1].y - p[0].y), 0);
      return kept;
    };
    expect(cleared(6)).toBeLessThan(cleared(1));
  });

  test('knockout off leaves other layers untouched; the signature layer itself is never cut', () => {
    const { lineId, sigId } = setup({ signatureKnockout: false });
    expect(layerById(lineId).displayMaskActive).toBe(false);
    expect(display(lineId).every((p) => p.length === 2 && p[0].x === 0 && p[1].x === 400)).toBe(true);
    const on = setup();
    expect(layerById(on.sigId).displayMaskActive).toBe(false);
  });

  test('a layer the box misses is not touched', () => {
    const { sigId } = setup();
    const far = engine.addShapeLayer('Far', [[{ x: 5, y: 5 }, { x: 60, y: 5 }]]);
    engine.generate(far);
    app.computeDisplayGeometry();
    expect(layerById(far).displayMaskActive).toBe(false);
    expect(sigId).toBeTruthy();
  });

  test('hidden signature does not knock out', () => {
    const { lineId, sigId } = setup();
    layerById(sigId).visible = false;
    app.computeDisplayGeometry();
    expect(layerById(lineId).displayMaskActive).toBe(false);
  });

  test('date line is appended below the name (iso and long)', () => {
    const one = bboxOf(layerById(setup().sigId).paths);
    const iso = bboxOf(layerById(setup({ signatureDate: 'iso', signatureDateValue: '2026-12-02' }).sigId).paths);
    expect(iso.y1 - iso.y0).toBeGreaterThan((one.y1 - one.y0) * 1.5);
    const long = layerById(setup({ signatureDate: 'long', signatureDateValue: '2026-12-02' }).sigId);
    expect(long.paths.length).toBeGreaterThan(layerById(setup().sigId).paths.length);
    const bad = layerById(setup({ signatureDate: 'iso', signatureDateValue: 'nope' }).sigId);
    expect(bboxOf(bad.paths).y1 - bboxOf(bad.paths).y0).toBeCloseTo(one.y1 - one.y0, 6);
  });

  test('signature ink plots after the other lines of the same pen, even from a lower layer index', () => {
    const { lineId, sigId } = setup();
    // put the signature first in the array (plotted first by plain layer order)
    const sig = layerById(sigId); const lines = layerById(lineId);
    engine.layers.splice(0, engine.layers.length, sig, lines);
    sig.penId = lines.penId;
    app.computeDisplayGeometry();
    const { buildExportSnapshot, buildPlotPolylines } = window.Vectura.ExportSvgBuilder;
    const snap = buildExportSnapshot(engine, {});
    const group = snap.groups.find((g) => g.items.some((i) => i.layer.id === sigId));
    const ids = group.items.map((i) => i.layer.id);
    const firstSig = ids.indexOf(sigId);
    expect(firstSig).toBeGreaterThan(0);
    expect(ids.slice(firstSig).every((id) => id === sigId)).toBe(true);
    const poly = buildPlotPolylines(snap).find((g) => g.penId === group.key).polylines;
    expect(poly.length).toBe(group.items.length);
    // control: without signature mode the text stays first
    sig.params.signature = false; engine.generate(sigId); app.computeDisplayGeometry();
    const snap2 = buildExportSnapshot(engine, {});
    const g2 = snap2.groups.find((g) => g.items.some((i) => i.layer.id === sigId));
    expect(g2.items[0].layer.id).toBe(sigId);
  });
});
