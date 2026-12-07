const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Layer Effects 4B: bespoke editors for Ripple, Jitter, Twist, Taper, Clip; falloff handles for every mode.

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const TYPES = ['ripple', 'jitter', 'twist', 'taper', 'clip'];

describe('basic effect editors (4B)', () => {
  let runtime;
  let app;
  let engine;
  let doc;
  let cmds;
  let EO;
  let layerId;
  const hist = () => app.history.length;
  const fx = () => engine.getLayerById(layerId).effects;
  const body = () => doc.querySelector('#left-section-effects .fx-editor');

  const addFx = async (type) => {
    cmds.run('add', { type });
    const e = fx()[fx().length - 1];
    cmds.select(layerId, e.id);
    app.ui.buildControls();
    doc.getElementById('fx-tab-effects').click();
    await wait();
    return e;
  };

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = runtime;
    doc = window.document;
    window.app = new window.Vectura.App();
    await wait();
    app = window.app;
    engine = app.engine;
    cmds = app.ui.effects;
    EO = window.Vectura.EffectOverlays;
    layerId = engine.addLayer('harmonograph');
    engine.activeLayerId = layerId;
    app.renderer.setSelection([layerId], layerId);
    app.ui.buildControls();
    app.history = [];
    app.redoStack = [];
    app.pushHistory();
  });
  afterEach(() => { cmds.dispose && cmds.dispose(); runtime?.cleanup?.(); runtime = null; });

  test.each(TYPES)('%s has a bespoke editor and every schema key is reachable', async (type) => {
    const { Vectura } = runtime.window;
    expect(Vectura.UI.EffectEditors.has(type)).toBe(true);
    await addFx(type);
    const def = Vectura.Effects.get(type);
    const b = body();
    def.schema.forEach((c) => {
      expect(b.querySelector(`.fx-type-controls .fx-ctl[data-fx-keys~="${c.key}"]`)).toBeTruthy();
    });
  });

  test('guide builders live on def.guides (not in the overlay module)', () => {
    const { Vectura } = runtime.window;
    ['ripple', 'twist', 'taper', 'clip'].forEach((t) => expect(typeof Vectura.Effects.get(t).guides).toBe('function'));
    const ctx = engine.getEffectContext(layerId);
    const twist = Vectura.Effects.get('twist').guides({ angle: 30 }, ctx);
    expect(twist.some((g) => g.kind === 'point' && g.label === 'center')).toBe(true);
    expect(twist.some((g) => (g.handles || []).some((h) => h.id === 'angle'))).toBe(true);
  });

  test('Jitter: the seed row sits in the type controls (not duplicated), the dice is one undo step', async () => {
    const e = await addFx('jitter');
    const b = body();
    expect(b.querySelector('.fx-type-controls [data-fx-seed]')).toBeTruthy();
    expect(b.querySelectorAll('[data-fx-seed]').length).toBe(1);
    const h0 = hist();
    const dice = b.querySelector('[data-act="seed-random"]');
    dice.click();
    const seed = fx().find((x) => x.id === e.id).seed;
    expect(hist()).toBe(h0 + 1);
    app.undo();
    expect(fx().find((x) => x.id === e.id).seed).toBe(0);
    expect(typeof seed).toBe('number');
  });

  test('Taper: the axis picture toggle is one undo step', async () => {
    const e = await addFx('taper');
    const h0 = hist();
    body().querySelector('[data-set="axis"][data-val="horizontal"]').click();
    expect(fx().find((x) => x.id === e.id).params.axis).toBe('horizontal');
    expect(hist()).toBe(h0 + 1);
    app.undo();
    expect(fx().find((x) => x.id === e.id).params.axis).toBe('vertical');
  });

  test('info triggers open a plain-language note', async () => {
    await addFx('ripple');
    const trig = body().querySelector('.fx-info');
    expect(trig).toBeTruthy();
    const note = body().querySelector(`[data-fx-info-note="${trig.dataset.fxInfo}"]`);
    expect(note.hidden).toBe(true);
    trig.click();
    expect(note.hidden).toBe(false);
    expect(trig.getAttribute('aria-expanded')).toBe('true');
  });

  describe('falloff canvas handles, one undo step per drag', () => {
    const docOf = (frame, p) => frame.toDoc(p);
    const setup = async (falloff) => {
      const e = await addFx('ripple');
      engine.getLayerById(layerId).effects.find((x) => x.id === e.id).envelope.falloffs.push({ id: 'fo_t', enabled: true, invert: false, amount: 100, threshold: 40, feather: 0, ...falloff });
      app.pushHistory();
      return e;
    };
    const dragTo = (handleId, from, to) => {
      // Canvas guides and handles show with the Effects tab up (F1, P3-5).
      app.ui.showEffectsTab('effects');
      const frame = engine.getEffectFrame(layerId);
      const renderer = app.renderer;
      const a = docOf(frame, from(frame.ctx));
      const handle = EO.hitTest(renderer, a, 'mouse');
      expect(handle && handle.id).toBe(handleId);
      const h0 = hist();
      EO.drag(renderer, handle, a, 'start');
      const b = docOf(frame, to(frame.ctx));
      EO.drag(renderer, null, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'move');
      EO.drag(renderer, null, b, 'move');
      EO.drag(renderer, null, b, 'end');
      expect(hist()).toBe(h0 + 1);
    };
    const bbox = (ctx) => { const b = ctx.bbox; return { minX: b.minX, minY: b.minY, w: b.w, h: b.h, cx: b.minX + b.w / 2, cy: b.minY + b.h / 2, maxX: b.minX + b.w, maxY: b.minY + b.h }; };
    const falloff = (e) => fx().find((x) => x.id === e.id).envelope.falloffs[0];

    test('edges: threshold handle', async () => {
      const e = await setup({ mode: 'edges', side: 'left' });
      dragTo('fo_t:start', (c) => { const b = bbox(c); return { x: b.minX + b.w * 0.4, y: b.cy }; }, (c) => { const b = bbox(c); return { x: b.minX + b.w * 0.25, y: b.cy }; });
      expect(falloff(e).threshold).toBe(25);
      app.undo();
      expect(falloff(e).threshold).toBe(40);
    });

    test('edges: feather handle appears once feather > 0 and drags the feather', async () => {
      const e = await setup({ mode: 'edges', side: 'left', feather: 20 });
      dragTo('fo_t:fstart', (c) => { const b = bbox(c); return { x: b.minX + b.w * 0.6, y: b.cy }; }, (c) => { const b = bbox(c); return { x: b.minX + b.w * 0.7, y: b.cy }; });
      expect(falloff(e).feather).toBe(30);
      app.undo();
      expect(falloff(e).feather).toBe(20);
    });

    test('vertical: threshold handle', async () => {
      const e = await setup({ mode: 'vertical', side: 'top' });
      dragTo('fo_t:start', (c) => { const b = bbox(c); return { x: b.cx, y: b.minY + b.h * 0.4 }; }, (c) => { const b = bbox(c); return { x: b.cx, y: b.minY + b.h * 0.2 }; });
      expect(falloff(e).threshold).toBe(20);
    });

    test('band: edge handle and feather handle', async () => {
      const e = await setup({ mode: 'band', axis: 'x', threshold: 30, feather: 20 });
      dragTo('fo_t:hi', (c) => { const b = bbox(c); return { x: b.cx + (b.w / 2) * 0.3, y: b.cy }; }, (c) => { const b = bbox(c); return { x: b.cx + (b.w / 2) * 0.5, y: b.cy }; });
      expect(falloff(e).threshold).toBe(50);
      dragTo('fo_t:fhi', (c) => { const b = bbox(c); return { x: b.cx + (b.w / 2) * 0.7, y: b.cy }; }, (c) => { const b = bbox(c); return { x: b.cx + (b.w / 2) * 0.8, y: b.cy }; });
      expect(falloff(e).feather).toBe(30);
    });

    test('noise: the cell-size handle edits scale with fractional precision', async () => {
      const e = await setup({ mode: 'noise', scale: 0.05, threshold: 50 });
      const f0 = () => falloff(e).scale;
      expect(f0()).toBe(0.05);
      dragTo('fo_t:scale', (c) => { const b = bbox(c); return { x: b.minX + 20, y: b.minY + 20 }; }, (c) => { const b = bbox(c); return { x: b.minX + 25, y: b.minY + 25 }; });
      expect(falloff(e).scale).toBeCloseTo(0.04, 4);
      app.undo();
      expect(f0()).toBe(0.05);
    });
  });
});
