const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

describe('Pen Paint tool: commit pipeline, dialog, radial menu, shortcuts', () => {
  let runtime;
  let window;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  const brush = (x, y, radius = 10) => ({ samples: [{ x, y }, { x: x + 1, y }], radius });

  const setup = () => {
    const app = new window.Vectura.App();
    window.app = app;
    window.Vectura.UI.PenPaintTool.start();
    window.Vectura.UI.PenPaintTool.setAutoExpand(false);
    app.engine.layers.length = 0;
    const pens = window.Vectura.SETTINGS.pens;
    return { app, engine: app.engine, pens, tool: window.Vectura.UI.PenPaintTool };
  };

  const penOf = (layer, path, pens) => window.Vectura.PenValidate.resolveEffectivePenId(
    path.meta, layer.penId, new Set(pens.map((p) => p.id)),
  );

  const line = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y1 }];

  test('a shape layer line crossed by the brush splits with the brush pen on the middle piece', async () => {
    const { app, engine, pens, tool } = setup();
    const id = engine.addShapeLayer('Art', [line(0, 50, 100, 50)]);
    const layer = engine.getLayerById(id);
    const base = layer.penId;
    const res = await tool.apply({ ...brush(50, 50, 10), penId: pens[1].id });
    expect(res.changedLayerIds).toEqual([id]);
    const after = engine.getLayerById(id);
    expect(after.sourcePaths.length).toBe(3);
    const ids = after.sourcePaths.map((p) => penOf(after, p, pens));
    expect(ids.filter((x) => x === pens[1].id).length).toBe(1);
    expect(ids.filter((x) => x === base).length).toBe(2);
    const mid = after.sourcePaths.find((p) => penOf(after, p, pens) === pens[1].id);
    const xs = mid.map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(45);
    expect(Math.max(...xs)).toBeGreaterThan(50);
    // generated geometry carries the per-path pen
    expect(after.paths.some((p) => p.meta && p.meta.penId === pens[1].id)).toBe(true);
    app.undo();
  });

  test('locked layers, children of locked groups and hidden layers stay untouched', async () => {
    const { app, engine, pens, tool } = setup();
    const lockedId = engine.addShapeLayer('Locked', [line(0, 50, 100, 50)]);
    const hiddenId = engine.addShapeLayer('Hidden', [line(0, 50, 100, 50)]);
    const childId = engine.addShapeLayer('Child', [line(0, 50, 100, 50)]);
    const openId = engine.addShapeLayer('Open', [line(0, 50, 100, 50)]);
    const { Layer } = window.Vectura;
    const group = new Layer('grp-locked', 'group', 'G');
    group.isGroup = true;
    engine.layers.push(group);
    engine.getLayerById(childId).parentId = group.id;
    app.ui.layerLockedIds.add(lockedId);
    app.ui.layerLockedIds.add(group.id);
    engine.getLayerById(hiddenId).visible = false;
    const res = await tool.apply({ ...brush(50, 50, 10), penId: pens[2].id });
    expect(res.changedLayerIds).toEqual([openId]);
    [lockedId, hiddenId, childId].forEach((lid) => {
      expect(engine.getLayerById(lid).sourcePaths.length).toBe(1);
    });
    app.ui.layerLockedIds.clear();
  });

  test('algorithm layer: dialog appears; Skip leaves it, Expand & paint converts and paints', async () => {
    const { app, engine, pens, tool } = setup();
    const id = engine.addLayer('flowfield');
    const layer = engine.getLayerById(id);
    expect(layer.type).toBe('flowfield');
    expect(layer.paths.length).toBeGreaterThan(0);
    const prof = engine.currentProfile;
    const stroke = { ...brush(prof.width / 2, prof.height / 2, 40), penId: pens[1].id };

    // Cancel path.
    const p1 = tool.apply(stroke);
    await tick(10);
    // A dismissed dialog can linger during its close animation: always take the newest button.
    const press = (label) => Array.from(window.document.querySelectorAll('.vectura-dialog-footer button'))
      .filter((b) => b.textContent === label).pop().click();
    expect(window.document.body.textContent).toContain('Expand to lines?');
    press('Skip');
    const r1 = await p1;
    expect(r1.skippedLayerIds).toEqual([id]);
    expect(r1.changedLayerIds).toEqual([]);
    expect(engine.getLayerById(id).type).toBe('flowfield');

    // Confirm path.
    const histBefore = app.history.length;
    const p2 = tool.apply(stroke);
    await tick(10);
    press('Expand & paint');
    const r2 = await p2;
    expect(r2.expandedLayerIds).toEqual([id]);
    expect(r2.changedLayerIds).toEqual([id]);
    const expanded = engine.getLayerById(id);
    expect(expanded.type).toBe('shape');
    expect(expanded.paths.some((p) => p.meta && p.meta.penId === pens[1].id)).toBe(true);
    // Expansion + paint = one undo step.
    expect(app.history.length).toBe(histBefore + 1);
    app.undo();
    expect(engine.getLayerById(id).type).toBe('flowfield');
  });

  test('auto-expand toggle skips the dialog', async () => {
    const { engine, pens, tool } = setup();
    const id = engine.addLayer('flowfield');
    tool.setAutoExpand(true);
    const dialogsBefore = window.document.querySelectorAll('.vectura-dialog-footer').length;
    const prof = engine.currentProfile;
    const res = await tool.apply({ ...brush(prof.width / 2, prof.height / 2, 40), penId: pens[1].id });
    expect(window.document.querySelectorAll('.vectura-dialog-footer').length).toBe(dialogsBefore);
    expect(res.expandedLayerIds).toEqual([id]);
    expect(engine.getLayerById(id).type).toBe('shape');
    tool.setAutoExpand(false);
  });

  test('one undo restores every painted layer', async () => {
    const { app, engine, pens, tool } = setup();
    const a = engine.addShapeLayer('A', [line(0, 50, 100, 50)]);
    const b = engine.addShapeLayer('B', [line(40, 0, 40, 100)]);
    app.pushHistory();
    const before = app.history.length;
    const res = await tool.apply({ ...brush(40, 50, 8), penId: pens[1].id });
    expect(res.changedLayerIds.sort()).toEqual([a, b].sort());
    expect(app.history.length).toBe(before + 1);
    app.undo();
    expect(engine.getLayerById(a).sourcePaths.length).toBe(1);
    expect(engine.getLayerById(b).sourcePaths.length).toBe(1);
  });

  test('a stroke that touches nothing leaves history unchanged', async () => {
    const { app, engine, pens, tool } = setup();
    engine.addShapeLayer('A', [line(0, 50, 100, 50)]);
    const before = app.history.length;
    const res = await tool.apply({ ...brush(50, 500, 10), penId: pens[1].id });
    expect(res.changedLayerIds).toEqual([]);
    expect(app.history.length).toBe(before);
  });

  test('painting a primitive oval drops the parametric shape on split pieces', async () => {
    const { engine, pens, tool, app } = setup();
    const k = 0.5522847498;
    const rx = 100; const ry = 60;
    const anchors = [
      { x: rx, y: 0, in: { x: rx, y: ry * k }, out: { x: rx, y: -ry * k } },
      { x: 0, y: -ry, in: { x: rx * k, y: -ry }, out: { x: -rx * k, y: -ry } },
      { x: -rx, y: 0, in: { x: -rx, y: -ry * k }, out: { x: -rx, y: ry * k } },
      { x: 0, y: ry, in: { x: -rx * k, y: ry }, out: { x: rx * k, y: ry } },
    ];
    const poly = window.Vectura.GeometryUtils.buildPolylineFromAnchors(anchors, true);
    poly.meta = {
      kind: 'shape', closed: true,
      anchors: anchors.map((a) => ({ x: a.x, y: a.y, in: { ...a.in }, out: { ...a.out } })),
      shape: { type: 'oval', cx: 0, cy: 0, rx, ry, rotation: 0 },
    };
    const { Layer } = window.Vectura;
    const layer = new Layer('oval-1', 'shape', 'Oval');
    layer.sourcePaths = [poly];
    layer.params.curves = true;
    engine.layers.push(layer);
    engine.generate(layer.id);
    const res = await tool.apply({ ...brush(rx, 0, 15), penId: pens[1].id });
    expect(res.changedLayerIds).toEqual(['oval-1']);
    const after = engine.getLayerById('oval-1');
    expect(after.sourcePaths.length).toBeGreaterThan(0);
    after.sourcePaths.forEach((p) => {
      if (penOf(after, p, pens) === pens[1].id) expect(p.meta && p.meta.shape).toBeUndefined();
    });
    // The unpainted remainder must not regenerate the full outline.
    const painted = after.sourcePaths.filter((p) => penOf(after, p, pens) === pens[1].id);
    expect(painted.length).toBe(1);
    expect(after.paths.length).toBeGreaterThan(0);
    app.undo();
  });

  test('B activates the tool and digits pick pens while it is active', () => {
    const { app, pens, tool } = setup();
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    expect(app.renderer.activeTool).toBe('pen-paint');
    expect(tool.isActive()).toBe(true);
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(tool.getPenId()).toBe(pens[2].id);
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: '2', bubbles: true }));
    expect(tool.getPenId()).toBe(pens[1].id);
    // Digits do nothing outside the tool.
    app.ui.setActiveTool('select');
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(tool.getPenId()).toBe(pens[1].id);
  });

  test('holding W opens the radial menu in any tool; release over a slice picks that pen', () => {
    const { app, pens, tool } = setup();
    app.ui.setActiveTool('select');
    tool.setPenId(pens[0].id);
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    const menu = window.document.querySelector('.radial-menu');
    expect(menu).not.toBeNull();
    // Key repeat must not reopen it.
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'w', repeat: true, bubbles: true }));
    expect(window.document.querySelectorAll('.radial-menu').length).toBe(1);
    const cx = Number(menu.dataset.cx);
    const cy = Number(menu.dataset.cy);
    // Slice 1 of 3 sits 120 degrees clockwise from up.
    const a = (120 * Math.PI) / 180;
    tool._state.radial.handle.updatePointer(cx + 80 * Math.sin(a), cy - 80 * Math.cos(a));
    window.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'w', bubbles: true }));
    expect(window.document.querySelector('.radial-menu')).toBeNull();
    expect(tool.getPenId()).toBe(pens[1].id);
    // Layers were not changed by the menu.
    expect(app.renderer.activeTool).toBe('select');
  });

  test('releasing W over the centre cancels and keeps the pen', () => {
    const { app, pens, tool } = setup();
    tool.setPenId(pens[2].id);
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    expect(window.document.querySelector('.radial-menu')).not.toBeNull();
    window.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'w', bubbles: true }));
    expect(window.document.querySelector('.radial-menu')).toBeNull();
    expect(tool.getPenId()).toBe(pens[2].id);
    expect(app).toBeTruthy();
  });

  test('bracket keys resize the brush within limits', () => {
    const { app, tool } = setup();
    app.ui.setActiveTool('pen-paint');
    tool.setBrushSize(24);
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: ']', bubbles: true }));
    expect(tool.getBrushSize()).toBeCloseTo(30, 5);
    tool.setBrushSize(100000);
    expect(tool.getBrushSize()).toBe(400);
    tool.setBrushSize(0.1);
    expect(tool.getBrushSize()).toBe(2);
    tool.setBrushSize(24);
  });

  describe('review fix-ups', () => {
    const press = (label) => Array.from(window.document.querySelectorAll('.vectura-dialog-footer button'))
      .filter((b) => b.textContent === label).pop().click();

    test('a straight polyline on a curves-off shape layer keeps its corner (no smoothing)', async () => {
      const { app, engine, pens, tool } = setup();
      const id = engine.addShapeLayer('Poly', [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }]]);
      const layer = engine.getLayerById(id);
      expect(Boolean(layer.params.curves)).toBe(false);
      const res = await tool.apply({ samples: [{ x: 5, y: 0 }, { x: 5.5, y: 0 }], radius: 1, penId: pens[1].id });
      expect(res.changedLayerIds).toEqual([id]);
      const after = engine.getLayerById(id);
      expect(after.sourcePaths.reduce((n, p) => n + p.length, 0)).toBeLessThan(12);
      const over = await tool.apply({ samples: [{ x: 10, y: 0 }, { x: 10.2, y: 0 }], radius: 1.5, penId: pens[2].id });
      expect(over.changedLayerIds).toEqual([id]);
      app.undo(); app.undo();
    });

    test('a shape layer with live effects joins the Expand prompt and bakes the effect stack', async () => {
      const { app, engine, pens, tool } = setup();
      const id = engine.addShapeLayer('Fx', [line(0, 50, 100, 50), line(0, 20, 100, 20)]);
      const layer = engine.getLayerById(id);
      const fx = window.Vectura.Effects.create('ripple');
      fx.params = { ...fx.params, amplitude: 2 };
      layer.effects.push(fx);
      engine.regenerateEffects([id]);
      const histBefore = app.history.length;
      const p1 = tool.apply({ ...brush(50, 50, 10), penId: pens[1].id });
      await tick(10);
      expect(window.document.body.textContent).toContain('Expand to lines?');
      press('Skip');
      const r1 = await p1;
      expect(r1.skippedLayerIds).toEqual([id]);
      expect(r1.changedLayerIds).toEqual([]);
      expect(engine.getLayerById(id).effects.length).toBe(1);
      const p2 = tool.apply({ ...brush(50, 50, 10), penId: pens[1].id });
      await tick(10);
      press('Expand & paint');
      const r2 = await p2;
      expect(r2.expandedLayerIds).toEqual([id]);
      expect(r2.changedLayerIds).toEqual([id]);
      const after = engine.getLayerById(id);
      expect(after.effects.length).toBe(0);
      expect(after.paths.some((p) => p.meta && p.meta.penId === pens[1].id)).toBe(true);
      expect(app.history.length).toBe(histBefore + 1);
      app.undo();
      expect(engine.getLayerById(id).effects.length).toBe(1);
    });

    test('children of a mirror modifier are skipped with a toast; masked layers still paint', async () => {
      const { engine, pens, tool } = setup();
      const modId = engine.addModifierLayer('mirror');
      const childId = engine.addShapeLayer('Mirrored', [line(0, 50, 100, 50)]);
      engine.getLayerById(childId).parentId = modId;
      engine.computeAllDisplayGeometry();
      const openId = engine.addShapeLayer('Open', [line(0, 50, 100, 50)]);
      const T = window.Vectura.UI.overlays.Toast;
      const seen = [];
      const origShow = T.show;
      T.show = (o) => { seen.push(o && o.message); };
      try {
        const res = await tool.apply({ ...brush(50, 50, 10), penId: pens[1].id });
        expect(res.changedLayerIds).toEqual([openId]);
        expect(engine.getLayerById(childId).sourcePaths.length).toBe(1);
        expect(seen).toContain('Skipped 1 mirrored layer');
      } finally { T.show = origShow; }
    });

    test('expand confirmed but nothing painted: reverted, toast says nothing to paint, not "expanded"', async () => {
      const { app, engine, pens, tool } = setup();
      const id = engine.addLayer('flowfield');
      tool.setAutoExpand(true);
      const engineLayer = engine.getLayerById(id);
      // Force the probe to say yes while the real paint finds nothing: a brush far outside the art.
      const T = window.Vectura.UI.overlays.Toast;
      const seen = [];
      const origShow = T.show;
      T.show = (o) => { seen.push(o && o.message); };
      const origWould = window.Vectura.PenPaint.wouldPaint;
      window.Vectura.PenPaint.wouldPaint = () => true;
      try {
        const hist = app.history.length;
        const res = await tool.apply({ ...brush(-5000, -5000, 5), penId: pens[1].id });
        expect(res.expandedLayerIds).toEqual([]);
        expect(engine.getLayerById(id).type).toBe('flowfield');
        expect(app.history.length).toBe(hist);
        expect(seen).toContain('Nothing to paint under the brush');
        expect(seen.some((m) => /Expanded/.test(m || ''))).toBe(false);
      } finally {
        window.Vectura.PenPaint.wouldPaint = origWould;
        T.show = origShow;
        tool.setAutoExpand(false);
      }
      expect(engineLayer).toBeTruthy();
    });

    test('a second finger during a stroke cancels it and starts a pinch (touch)', () => {
      // jsdom has no PointerEvent: install the shim BEFORE the renderer binds its pointer listeners.
      window.PointerEvent = class extends window.MouseEvent {
        constructor(t, o = {}) {
          super(t, o);
          this.pointerId = o.pointerId ?? 1;
          this.pointerType = o.pointerType ?? 'mouse';
          this.isPrimary = o.isPrimary ?? true;
        }
      };
      const { app, tool } = setup();
      app.ui.setActiveTool('pen-paint');
      const r = app.renderer;
      const canvas = r.canvas;
      const pe = (type, id, x, y, extra = {}) => new window.PointerEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
        pointerId: id, pointerType: 'touch', ...extra,
      });
      const s0 = r.scale;
      canvas.dispatchEvent(pe('pointerdown', 31, 200, 200));
      expect(tool._state.drag).toBeTruthy();
      expect(r.touchArbiter.pointers.size).toBe(1);
      window.dispatchEvent(pe('pointermove', 31, 210, 200));
      canvas.dispatchEvent(pe('pointerdown', 32, 260, 200, { timeStamp: 900 }));
      expect(tool._state.drag).toBeNull();
      expect(r.touchGesture).toBeTruthy();
      window.dispatchEvent(pe('pointermove', 31, 150, 200));
      window.dispatchEvent(pe('pointermove', 32, 330, 200));
      expect(r.scale).not.toBeCloseTo(s0, 3);
      window.dispatchEvent(pe('pointerup', 32, 330, 200));
      window.dispatchEvent(pe('pointerup', 31, 150, 200));
      expect(r.touchArbiter.pointers.size).toBe(0);
      expect(r.touchArbiter.gestureActive).toBe(false);
      // A single finger afterwards paints again and releases its arbiter entry on lift.
      canvas.dispatchEvent(pe('pointerdown', 33, 200, 200));
      expect(tool._state.drag).toBeTruthy();
      window.dispatchEvent(pe('pointerup', 33, 200, 200));
      expect(r.touchArbiter.pointers.size).toBe(0);
    });
  });
});
