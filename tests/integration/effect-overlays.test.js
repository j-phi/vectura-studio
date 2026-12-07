const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('EffectOverlays (canvas guides and handles)', () => {
  let runtime;
  let app;
  let engine;
  let cmds;
  let EO;
  let layerId;
  const hist = () => app.history.length;
  const fx = () => engine.getLayerById(layerId).effects;
  const select = (effectId) => { cmds.select(layerId, effectId); };
  const docOf = (frame, p) => frame.toDoc(p);

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = runtime;
    window.app = new window.Vectura.App();
    await waitForUi();
    app = window.app;
    engine = app.engine;
    cmds = app.ui.effects;
    EO = window.Vectura.EffectOverlays;
    layerId = engine.addLayer('harmonograph');
    engine.activeLayerId = layerId;
    app.renderer.setSelection([layerId], layerId);
    app.history = [];
    app.redoStack = [];
    app.pushHistory();
  });

  afterEach(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const addFx = (type) => { cmds.run('add', { type }); const e = fx()[fx().length - 1]; select(e.id); return e; };

  test('frame round trip holds on a rotated and scaled layer (toDoc(toLocal(p)) ~ p)', () => {
    const l = engine.getLayerById(layerId);
    Object.assign(l.params, { rotation: 37, scaleX: 1.6, scaleY: 0.7, posX: 12, posY: -9 });
    engine.generate(layerId);
    const frame = engine.getEffectFrame(layerId);
    [{ x: 10, y: 20 }, { x: -33.5, y: 4 }, { x: 80, y: 61 }].forEach((p) => {
      const back = frame.toDoc(frame.toLocal(p));
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    });
  });

  test('guides: nothing without a selected effect; ripple ring, clip circle, twist and taper once selected', () => {
    cmds.run('add', { type: 'ripple' });
    cmds.state.selected.clear();
    expect(EO.collect(app.renderer)).toEqual([]);
    const r = addFx('ripple');
    const g = EO.collect(app.renderer);
    const ring = g.find((x) => x.kind === 'ring');
    expect(ring.r).toBeCloseTo(r.params.wavelength, 6);
    const ctx = engine.getEffectContext(layerId);
    expect(ring.c.x).toBeCloseTo(ctx.anchor.x, 6);
    const clip = addFx('clip');
    const cg = EO.collect(app.renderer).find((x) => x.kind === 'ring');
    expect(cg.r).toBeCloseTo((ctx.R * clip.params.radius) / 100, 6);
    addFx('twist');
    expect(EO.collect(app.renderer).some((x) => x.handles && x.handles.some((h) => h.id === 'angle'))).toBe(true);
    addFx('taper');
    expect(EO.collect(app.renderer).some((x) => x.kind === 'poly')).toBe(true);
  });

  test('hidden while a group effect is active, with Hide all, and for a disabled effect', () => {
    addFx('ripple');
    expect(EO.collect(app.renderer).length).toBeGreaterThan(0);
    engine.setEffectsHidden(true);
    expect(EO.collect(app.renderer)).toEqual([]);
    engine.setEffectsHidden(false);
    expect(EO.collect(app.renderer).length).toBeGreaterThan(0);
    const e = fx()[0];
    e.enabled = false;
    expect(EO.collect(app.renderer)).toEqual([]);
    e.enabled = true;
    // group with an active effect around the layer
    const groupId = engine.addGroup ? engine.addGroup([layerId]) : null;
    if (groupId) {
      const gid = typeof groupId === 'object' ? groupId.id : groupId;
      engine.activeLayerId = layerId;
      cmds.run('add', { type: 'twist', ownerIds: [gid] });
      expect(EO.collect(app.renderer)).toEqual([]);
    }
  });

  test('handle drag on a rotated, scaled, panned layer writes the param with one history entry', () => {
    const l = engine.getLayerById(layerId);
    Object.assign(l.params, { rotation: 30, scaleX: 1.4, scaleY: 0.8, posX: 5, posY: 3 });
    engine.generate(layerId);
    const clip = addFx('clip');
    const r0 = clip.params.radius;
    const renderer = app.renderer;
    renderer.scale = 2.5; renderer.offsetX = 40; renderer.offsetY = -20;
    const frame = engine.getEffectFrame(layerId);
    const ctx = frame.ctx;
    const h0 = hist();
    const start = docOf(frame, { x: ctx.anchor.x + (ctx.R * r0) / 100, y: ctx.anchor.y });
    const handle = EO.hitTest(renderer, start, 'mouse');
    expect(handle && handle.id).toBe('radius');
    // a point a hair off still hits at mouse tolerance, but far away does not
    expect(EO.hitTest(renderer, { x: start.x + 40, y: start.y + 40 }, 'mouse')).toBeNull();
    expect(EO.drag(renderer, handle, start, 'start')).toBe(true);
    const target = docOf(frame, { x: ctx.anchor.x + ctx.R * 0.4, y: ctx.anchor.y });
    EO.drag(renderer, null, { x: (start.x + target.x) / 2, y: (start.y + target.y) / 2 }, 'move');
    EO.drag(renderer, null, target, 'move');
    EO.drag(renderer, null, target, 'end');
    expect(fx().find((e) => e.id === clip.id).params.radius).toBeCloseTo(40, 0);
    expect(hist()).toBe(h0 + 1);
    app.undo();
    expect(fx().find((e) => e.id === clip.id).params.radius).toBe(r0);
  });

  test('a radial falloff handle edits the envelope in one undoable step', () => {
    const rip = addFx('ripple');
    const owner = engine.getLayerById(layerId);
    owner.effects.find((e) => e.id === rip.id).envelope.falloffs.push(
      { id: 'fo_t1', mode: 'radial', enabled: true, from: 20, to: 80, amount: 100, threshold: 50, feather: 0, invert: false },
    );
    app.pushHistory(); // make the falloff part of the undo baseline
    const renderer = app.renderer;
    const frame = engine.getEffectFrame(layerId);
    const ctx = frame.ctx;
    const h0 = hist();
    const at = docOf(frame, { x: ctx.anchor.x + ctx.R * 0.8, y: ctx.anchor.y });
    const handle = EO.hitTest(renderer, at, 'mouse');
    expect(handle.id).toBe('fo_t1:to');
    EO.drag(renderer, handle, at, 'start');
    EO.drag(renderer, null, docOf(frame, { x: ctx.anchor.x + ctx.R * 0.6, y: ctx.anchor.y }), 'move');
    EO.drag(renderer, null, docOf(frame, { x: ctx.anchor.x + ctx.R * 0.55, y: ctx.anchor.y }), 'move');
    EO.drag(renderer, null, docOf(frame, { x: ctx.anchor.x + ctx.R * 0.55, y: ctx.anchor.y }), 'end');
    const f = fx().find((e) => e.id === rip.id).envelope.falloffs[0];
    expect(f.to).toBe(55);
    expect(hist()).toBe(h0 + 1);
    app.undo();
    expect(fx().find((e) => e.id === rip.id).envelope.falloffs[0].to).toBe(80);
  });

  test('a locked effect shows guides but its handles do not drag', () => {
    const e = addFx('clip');
    fx().find((x) => x.id === e.id).locked = true;
    const frame = engine.getEffectFrame(layerId);
    const at = docOf(frame, { x: frame.ctx.anchor.x + (frame.ctx.R * e.params.radius) / 100, y: frame.ctx.anchor.y });
    const handle = EO.hitTest(app.renderer, at, 'mouse');
    expect(handle.locked).toBe(true);
    expect(EO.drag(app.renderer, handle, at, 'start')).toBe(false);
  });

  test('touch hit target is wider than the mouse one', () => {
    const e = addFx('clip');
    const frame = engine.getEffectFrame(layerId);
    const s = app.renderer.scale || 1;
    const at = docOf(frame, { x: frame.ctx.anchor.x + (frame.ctx.R * e.params.radius) / 100, y: frame.ctx.anchor.y });
    const off = { x: at.x + 16 / s, y: at.y };
    expect(EO.hitTest(app.renderer, off, 'mouse')).toBeNull();
    expect(EO.hitTest(app.renderer, off, 'touch')).not.toBeNull();
  });

  test('draw never throws and never touches layer paths', () => {
    addFx('twist');
    const before = JSON.stringify(engine.getLayerById(layerId).paths);
    expect(() => EO.draw(app.renderer, app.renderer.ctx)).not.toThrow();
    expect(JSON.stringify(engine.getLayerById(layerId).paths)).toBe(before);
  });

  test('chip follows vectura:effects-hidden and Show restores the effects', () => {
    addFx('ripple');
    cmds.run('hide-all', { on: true });
    const chip = runtime.document.getElementById('fx-hidden-chip');
    expect(chip).toBeTruthy();
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toContain('Effects hidden');
    chip.click();
    expect(engine.effectsHidden).toBe(false);
    expect(chip.hidden).toBe(true);
  });
});
