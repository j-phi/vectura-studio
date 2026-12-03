const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));
const pts = (paths) => (paths || []).map((p) => p.map((pt) => [Math.round(pt.x * 1e6) / 1e6, Math.round(pt.y * 1e6) / 1e6]));

describe('falloff rotation through the engine and the canvas handle', () => {
  let runtime; let app; let engine; let cmds; let EO; let layerId;
  const hist = () => app.history.length;
  const fx = () => engine.getLayerById(layerId).effects;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = runtime;
    window.app = new window.Vectura.App();
    await waitForUi();
    app = window.app;
    engine = app.engine;
    cmds = app.ui.effects;
    EO = window.Vectura.EffectOverlays;
    const grid = [];
    for (let y = 40; y <= 160; y += 10) grid.push([{ x: 40, y }, { x: 160, y }]);
    layerId = engine.addShapeLayer('Lines', grid);
    engine.activeLayerId = layerId;
    app.renderer.setSelection([layerId], layerId);
    app.history = [];
    app.redoStack = [];
    app.pushHistory();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const addRipple = (falloff) => {
    cmds.run('add', { type: 'ripple' });
    const e = fx()[fx().length - 1];
    e.params = { ...e.params, amplitude: 4 };
    e.envelope.falloffs = falloff ? [falloff] : [];
    cmds.select(layerId, e.id);
    engine.regenerateEffects([layerId]);
    return e;
  };
  const band = (extra) => ({ id: 'fo_rot', mode: 'band', enabled: true, axis: 'x', amount: 100, threshold: 40, feather: 10, invert: false, ...extra });

  test('engine: rotation changes the drawn output; 0 / absent is byte-identical to today', () => {
    const e = addRipple(band());
    const plain = pts(engine.getLayerById(layerId).paths);
    e.envelope.falloffs[0].rotation = 0;
    engine.regenerateEffects([layerId]);
    expect(pts(engine.getLayerById(layerId).paths)).toEqual(plain);
    e.envelope.falloffs[0].rotation = 45;
    engine.regenerateEffects([layerId]);
    const rotated = pts(engine.getLayerById(layerId).paths);
    expect(rotated).not.toEqual(plain);
    e.envelope.falloffs[0].rotation = 90; // axis x rotated 90 = axis y
    engine.regenerateEffects([layerId]);
    const r90 = pts(engine.getLayerById(layerId).paths);
    e.envelope.falloffs[0] = band({ axis: 'y' });
    engine.regenerateEffects([layerId]);
    expect(pts(engine.getLayerById(layerId).paths)).toEqual(r90);
  });

  test('serialization keeps the key; a file without it loads as 0', () => {
    addRipple(band({ rotation: 33 }));
    const V = runtime.window.Vectura;
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    expect(state.layers.find((l) => l.id === layerId).effects[0].envelope.falloffs[0].rotation).toBe(33);
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    expect(fresh.layers.find((l) => l.name === 'Lines').effects[0].envelope.falloffs[0].rotation).toBe(33);
    delete state.layers.find((l) => l.id === layerId).effects[0].envelope.falloffs[0].rotation;
    const old = new V.VectorEngine();
    old.importState(state);
    const f = old.layers.find((l) => l.name === 'Lines').effects[0].envelope.falloffs[0];
    expect(V.Falloff.rotationOf(f)).toBe(0);
  });

  test('canvas: rotate handle uses the Mirror rotate icon, drags to set rotation in one undo step', () => {
    addRipple(band({ rotation: 0 }));
    const renderer = app.renderer;
    const frame = engine.getEffectFrame(layerId);
    const ctx = frame.ctx;
    const guides = EO.collect(renderer);
    const handles = guides.flatMap((g) => g.handles || []);
    const rot = handles.find((h) => h.id === 'fo_rot:rot');
    const rot2 = handles.find((h) => h.id === 'fo_rot:rot2');
    expect(rot && rot.icon).toBe('rotate');
    expect(rot2 && rot2.icon).toBe('rotate');

    // Mirror's line rotate handle carries the same icon
    cmds.run('add', { type: 'mirror' });
    const m = fx()[fx().length - 1];
    cmds.select(layerId, m.id);
    const mh = EO.collect(renderer).flatMap((g) => g.handles || []).filter((h) => /:angle2?$/.test(h.id));
    expect(mh.length).toBeGreaterThan(0);
    mh.forEach((h) => expect(h.icon).toBe('rotate'));
    cmds.select(layerId, fx()[0].id);
    app.pushHistory();

    const cx = ctx.bbox.minX + ctx.bbox.w / 2;
    const cy = ctx.bbox.minY + ctx.bbox.h / 2;
    const at = frame.toDoc(rot.at);
    // touch hit radius: a finger-width off still hits, mouse does not
    const near = { x: at.x + 18 / (renderer.scale || 1), y: at.y };
    expect(EO.hitTest(renderer, near, 'touch') && EO.hitTest(renderer, near, 'touch').id).toBe('fo_rot:rot');
    expect(EO.hitTest(renderer, near, 'mouse')).toBeNull();

    const h0 = hist();
    const handle = EO.hitTest(renderer, at, 'mouse');
    expect(handle.id).toBe('fo_rot:rot');
    expect(EO.drag(renderer, handle, at, 'start')).toBe(true);
    const to = (deg) => frame.toDoc({ x: cx + 60 * Math.cos((deg * Math.PI) / 180), y: cy + 60 * Math.sin((deg * Math.PI) / 180) });
    EO.drag(renderer, null, to(20), 'move');
    EO.drag(renderer, null, to(45), 'move');
    EO.drag(renderer, null, to(45), 'end');
    const f = fx()[0].envelope.falloffs[0];
    expect(f.rotation).toBeCloseTo(45, 1);
    expect(hist()).toBe(h0 + 1);
    app.undo();
    expect(fx()[0].envelope.falloffs[0].rotation || 0).toBe(0);
  });

  test('canvas: the guide lines turn with the rotation and drags of the threshold handle still work', () => {
    addRipple(band({ rotation: 90 }));
    const frame = engine.getEffectFrame(layerId);
    const guides = EO.collect(app.renderer);
    const edges = guides.filter((g) => g.kind === 'line' && g.handles && g.handles.some((h) => /:(lo|hi)$/.test(h.id)));
    expect(edges.length).toBe(2);
    // axis x rotated 90: the band edges are horizontal (same y at both ends)
    edges.forEach((g) => expect(g.a.y).toBeCloseTo(g.b.y, 6));
    const hi = edges.flatMap((g) => g.handles).find((h) => h.id === 'fo_rot:hi');
    const before = fx()[0].envelope.falloffs[0].threshold;
    const p0 = frame.toDoc(hi.at);
    const handle = EO.hitTest(app.renderer, p0, 'mouse');
    expect(handle.id).toBe('fo_rot:hi');
    EO.drag(app.renderer, handle, p0, 'start');
    const c = frame.ctx.bbox;
    const target = frame.toDoc({ x: hi.at.x, y: c.minY + c.h / 2 + (hi.at.y - (c.minY + c.h / 2)) * 0.5 });
    EO.drag(app.renderer, null, target, 'move');
    EO.drag(app.renderer, null, target, 'end');
    expect(fx()[0].envelope.falloffs[0].threshold).toBeLessThan(before);
  });
});
