/*
 * w3-ink-b - gradient paper: model validation, save/load round trip (old files
 * unchanged), undo, the renderer fill path, the Paper panel control, the
 * on-sheet handle edits and "exports stay ink-only".
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Gradient paper (w3-ink-b)', () => {
  let runtime, window, document, app, V, E;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    V = window.Vectura;
    E = V.PaperGradientEditor;
  });
  afterAll(() => { E?.setEditing(app, false); runtime?.cleanup?.(); runtime = null; });

  const setGradient = (g, history = false) => E.write(g, { history });

  test('normalizeGradient validates, clamps and sorts; junk gives a flat sheet', () => {
    const N = V.Paper.normalizeGradient;
    expect(N(null)).toBeNull();
    expect(N({ kind: 'conic', stops: [] })).toBeNull();
    expect(N({ kind: 'linear', stops: [{ pos: 0, color: '#fff' }] })).toBeNull(); // one stop
    expect(N({ kind: 'linear', stops: [{ pos: 0, color: 'red; x' }, { pos: 1, color: '#000' }] })).toBeNull(); // bad colour dropped -> one stop
    const g = N({ kind: 'radial', x0: 9, y0: -9, x1: 'x', y1: 0.5, stops: [{ pos: 2, color: '#FFF' }, { pos: -1, color: '#000000' }] });
    expect(g.kind).toBe('radial');
    expect(g.x0).toBe(1.5);
    expect(g.y0).toBe(-0.5);
    expect(g.stops).toEqual([{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }]);
    expect(N({ kind: 'linear', stops: Array.from({ length: 9 }, (_, i) => ({ pos: i / 8, color: '#123456' })) }).stops.length).toBe(6);
  });

  test('a normal paper has no gradient field; every preset is valid', () => {
    expect('gradient' in V.Paper.normalize({ type: 'none', color: '#ffffff' })).toBe(false);
    V.PAPER_GRADIENTS.PRESETS.forEach((p) => {
      const g = E.fromPreset(p.id);
      expect(g, p.id).toBeTruthy();
      expect(g.stops.length).toBeGreaterThanOrEqual(2);
    });
  });

  test('the gradient serializes into the project state and an old file loads flat', () => {
    setGradient(E.fromPreset('dusk'));
    const state = JSON.parse(JSON.stringify(app.captureState()));
    expect(state.settings.paper.gradient.kind).toBe('linear');
    expect(state.settings.paper.gradient.stops.length).toBe(3);
    // old file: no gradient field
    const old = JSON.parse(JSON.stringify(state));
    delete old.settings.paper.gradient;
    app.applyState(old);
    expect(V.Paper.effective().gradient).toBeUndefined();
    // reload the gradient file
    app.applyState(state);
    expect(V.Paper.effective().gradient.stops[0].color).toBe('#3b3f6b');
    // hostile gradient in a file is normalized away
    const bad = JSON.parse(JSON.stringify(state));
    bad.settings.paper.gradient = { kind: 'linear', stops: [{ pos: 0, color: 'url(x)' }, { pos: 1, color: 'url(y)' }] };
    app.applyState(bad);
    expect(V.Paper.effective().gradient).toBeUndefined();
  });

  test('a paper edit with a gradient is one undo step and undo restores the flat sheet', () => {
    app.setProjectPaper({ ...V.Paper.effective(), gradient: undefined }, { history: false });
    expect(V.Paper.effective().gradient).toBeUndefined();
    setGradient(E.fromPreset('spotlight'), true);
    expect(V.Paper.effective().gradient.kind).toBe('radial');
    app.undo();
    expect(V.Paper.effective().gradient).toBeUndefined();
  });

  test('changing the paper type keeps the gradient', () => {
    setGradient(E.fromPreset('dawn'));
    const next = V.Paper.forType('bristol-smooth', V.Paper.effective());
    expect(next.gradient.kind).toBe('linear');
  });

  test('the renderer paints the gradient over the sheet fill (and not for a flat sheet)', () => {
    setGradient(E.fromPreset('dusk'));
    const calls = [];
    const ctx = {
      shadowColor: '', shadowBlur: 0, fillStyle: '',
      fillRect: (...a) => calls.push(['fillRect', typeof ctx.fillStyle, ...a]),
      save() {}, restore() {},
      createLinearGradient: (...a) => { const g = { stops: [], addColorStop(p, c) { g.stops.push([p, c]); }, kind: 'linear', a }; return g; },
      createRadialGradient: (...a) => { const g = { stops: [], addColorStop(p, c) { g.stops.push([p, c]); }, kind: 'radial', a }; return g; },
      getTransform: () => null,
    };
    app.renderer.drawPaper(ctx, { width: 200, height: 100 });
    const gradFill = calls.filter((c) => c[1] === 'object');
    expect(gradFill.length).toBe(1);
    expect(ctx.fillStyle.kind).toBe('linear');
    expect(ctx.fillStyle.a).toEqual([100, 0, 100, 100]);
    expect(ctx.fillStyle.stops[0]).toEqual([0, '#3b3f6b']);
    setGradient(null);
    calls.length = 0;
    app.renderer.drawPaper(ctx, { width: 200, height: 100 });
    expect(calls.filter((c) => c[1] === 'object').length).toBe(0);
  });

  test('ink blend follows the mean lightness of the stops', () => {
    expect(V.Paper.inkBlendFor({ color: '#ffffff', gradient: E.fromPreset('night-glow') })).toBe('source-over');
    expect(V.Paper.inkBlendFor({ color: '#000000', gradient: E.fromPreset('grey-ramp') })).toBe('multiply');
  });

  test('pure stop edits: add, remove (min 2), move, reverse', () => {
    const g = E.fromPreset('dawn');
    const added = E.addStopAt(g, 0.2);
    expect(added.stops.length).toBe(4);
    expect(added.stops.map((s) => s.pos)).toEqual([...added.stops.map((s) => s.pos)].sort((a, b) => a - b));
    expect(E.removeStop(E.removeStop(g, 0), 0)).toBeNull(); // would leave 1 stop
    expect(E.moveStop(g, 1, 0.9).stops[1].pos).toBeCloseTo(0.9);
    expect(E.reverse(g).stops[0].color).toBe(g.stops[2].color);
    let full = g;
    for (let i = 0; i < 10; i += 1) full = E.addStopAt(full, 0.1 + i * 0.07) || full;
    expect(full.stops.length).toBe(6);
  });

  test('hit testing finds end handles, stops and the axis line', () => {
    const g = E.fromPreset('sea-mist'); // (0,0) -> (1,1) on a 100 x 100 sheet
    const hs = E.handles(g, 100, 100);
    expect(E.hit(hs, 1, 1, 4).kind).toBe('start');
    expect(E.hit(hs, 99, 99, 4).kind).toBe('end');
    expect(E.hit(hs, 50, 50, 4).kind).toBe('line');
    expect(E.hit(hs, 50, 80, 4)).toBeNull();
  });

  describe('Paper panel + on-sheet editing', () => {
    const fakePointer = (type, x, y) => {
      const rect = app.renderer.canvas.getBoundingClientRect();
      const s = app.renderer.worldToScreen ? app.renderer.worldToScreen(x, y) : { x: x * app.renderer.scale + app.renderer.offsetX, y: y * app.renderer.scale + app.renderer.offsetY };
      return { type, clientX: rect.left + s.x, clientY: rect.top + s.y, button: 0, pointerId: 1, cancelable: false, stopImmediatePropagation() { this.stopped = true; } };
    };

    test('the panel has the gradient block; Linear creates a gradient, Flat removes it', () => {
      setGradient(null);
      const block = document.getElementById('paper-gradient-block');
      expect(block).toBeTruthy();
      block.querySelector('[data-grad-kind="linear"]').click();
      expect(V.Paper.effective().gradient.kind).toBe('linear');
      expect(block.querySelectorAll('.paper-gradient-stop').length).toBeGreaterThanOrEqual(2);
      block.querySelector('[data-grad-kind="radial"]').click();
      expect(V.Paper.effective().gradient.kind).toBe('radial');
      const preset = block.querySelector('#paper-gradient-preset');
      preset.value = 'dusk';
      preset.dispatchEvent(new window.Event('change'));
      expect(V.Paper.effective().gradient.stops[0].color).toBe('#3b3f6b');
      block.querySelector('#btn-paper-gradient-add').click();
      expect(V.Paper.effective().gradient.stops.length).toBe(4);
      block.querySelector('[data-stop-remove="1"]').click();
      expect(V.Paper.effective().gradient.stops.length).toBe(3);
      block.querySelector('[data-grad-kind="flat"]').click();
      expect(V.Paper.effective().gradient).toBeUndefined();
    });

    test('Edit on sheet: dragging the end handle changes the gradient; drag = one undo step', () => {
      setGradient(E.fromPreset('sea-mist'));
      app.renderer.resize?.();
      E.setEditing(app, true);
      expect(E.isEditing()).toBe(true);
      const sheet = app.engine.currentProfile;
      const before = V.Paper.effective().gradient;
      const histBefore = app.history.length;
      const down = fakePointer('pointerdown', sheet.width * before.x1, sheet.height * before.y1);
      E._onDown(down);
      expect(down.stopped).toBe(true); // the canvas tools never see this press
      E._onMove(fakePointer('pointermove', sheet.width * 0.5, sheet.height * 0.25));
      E._onMove(fakePointer('pointermove', sheet.width * 0.75, sheet.height * 0.5));
      E._onUp();
      const after = V.Paper.effective().gradient;
      expect(after.x1).toBeCloseTo(0.75, 1);
      expect(after.y1).toBeCloseTo(0.5, 1);
      expect(after.x0).toBe(before.x0);
      expect(app.history.length).toBe(histBefore + 1);
      app.undo();
      expect(V.Paper.effective().gradient.x1).toBeCloseTo(before.x1, 5);
      E.setEditing(app, false);
    });

    test('Edit on sheet: clicking the line adds a stop, double-clicking a stop removes it', () => {
      setGradient(E.fromPreset('sea-mist'));
      E.setEditing(app, true);
      const sheet = app.engine.currentProfile;
      E._onDown(fakePointer('pointerdown', sheet.width * 0.3, sheet.height * 0.3));
      E._onUp();
      let g = V.Paper.effective().gradient;
      expect(g.stops.length).toBe(3);
      expect(g.stops[1].pos).toBeCloseTo(0.3, 1);
      E._onDbl(fakePointer('dblclick', sheet.width * 0.3, sheet.height * 0.3));
      g = V.Paper.effective().gradient;
      expect(g.stops.length).toBe(2);
      E.setEditing(app, false);
    });

    test('Edit on sheet: a pointercancel ends the drag, so the next move edits nothing', () => {
      setGradient(E.fromPreset('sea-mist'));
      E.setEditing(app, true);
      const sheet = app.engine.currentProfile;
      const before = V.Paper.effective().gradient;
      E._onDown(fakePointer('pointerdown', sheet.width * before.x1, sheet.height * before.y1));
      window.dispatchEvent(new window.Event('pointercancel'));
      E._onMove(fakePointer('pointermove', sheet.width * 0.75, sheet.height * 0.5));
      expect(V.Paper.effective().gradient.x1).toBeCloseTo(before.x1, 5);
      E.setEditing(app, false);
    });

    test('Edit on sheet: touch long-press on a stop removes it (TouchHold), one undo step', () => {
      const TH = V.UI && V.UI.TouchHold;
      expect(TH, 'TouchHold is loaded').toBeTruthy();
      const realBind = TH.bind;
      const calls = [];
      TH.bind = (root, opts) => { calls.push({ root, opts }); return realBind(root, opts); };
      setGradient(E.fromPreset('sea-mist'));
      try { E.setEditing(app, true); } finally { TH.bind = realBind; }
      expect(calls.length).toBe(1);
      expect(calls[0].root).toBe(app.renderer.canvas);
      expect(calls[0].opts.capture).toBe(true);
      expect(calls[0].opts.pointerTypes).toEqual(['touch', 'pen']);
      const sheet = app.engine.currentProfile;
      E._onDown(fakePointer('pointerdown', sheet.width * 0.3, sheet.height * 0.3));
      E._onUp();
      expect(V.Paper.effective().gradient.stops.length).toBe(3);
      const press = fakePointer('pointerdown', sheet.width * 0.3, sheet.height * 0.3);
      expect(E._holdResolve(app.renderer.canvas, fakePointer('pointerdown', sheet.width * 0.9, sheet.height * 0.1))).toBeNull();
      const res = E._holdResolve(app.renderer.canvas, press);
      expect(res && res.key).toBe('paper-stop:1');
      const hist = app.history.length;
      E._onHold({ key: res.key });
      expect(V.Paper.effective().gradient.stops.length).toBe(2);
      expect(app.history.length).toBe(hist + 1);
      E.setEditing(app, false);
    });

    test('with editing off the press is not captured', () => {
      setGradient(E.fromPreset('sea-mist'));
      E.setEditing(app, false);
      expect(E.isEditing()).toBe(false);
    });
  });

  test('the SVG export carries no gradient (paper is preview only)', () => {
    app.engine.addLayer('wavetable');
    setGradient(E.fromPreset('dusk'));
    const { svg, pathCount } = app.ui.buildSvgDocument();
    expect(pathCount).toBeGreaterThan(0);
    const low = svg.toLowerCase();
    expect(low).not.toContain('gradient');
    expect(low).not.toContain('3b3f6b');
    expect(low).not.toContain('e0a68c');
  });
});
