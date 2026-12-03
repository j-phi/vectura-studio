const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** Separate lifts picked strokes into a plain path layer with the same pen, in place, and one undo restores it. */
describe('stroke separate', () => {
  let runtime;
  let window;
  let app;
  let SS;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    window = runtime.window;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
    SS = window.Vectura.StrokeSelect;
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const make = (extra = {}) => {
    app.engine.layers.length = 0;
    const id = app.engine.addShapeLayer('Art', [
      [{ x: 10, y: 10 }, { x: 60, y: 10 }],
      [{ x: 10, y: 30 }, { x: 60, y: 30 }],
      [{ x: 10, y: 50 }, { x: 60, y: 50 }],
    ]);
    const layer = app.engine.layers.find((l) => l.id === id);
    Object.assign(layer, extra);
    app.pushHistory();
    return layer;
  };

  test('lifted strokes become a new shape layer with the same pen, directly above the source', () => {
    const layer = make({ penId: 'pen-2', color: '#ff0000', strokeWidth: 0.7 });
    layer.params.posX = 5;
    const before = layer.sourcePaths.map((p) => p.map((q) => ({ ...q })));
    const sel = new Map([[layer.id, new Set([0, 2])]]);
    const res = SS.separate(app.engine, sel, {});
    expect(res.moved).toBe(2);
    expect(res.created).toHaveLength(1);
    const made = res.created[0];
    expect(made.type).toBe('shape');
    expect(made.penId).toBe('pen-2');
    expect(made.color).toBe('#ff0000');
    expect(made.strokeWidth).toBe(0.7);
    expect(made.params.posX).toBe(5);
    expect(made.sourcePaths).toHaveLength(2);
    expect(made.sourcePaths[1][0]).toEqual(before[2][0]);
    expect(layer.sourcePaths).toHaveLength(1);
    expect(layer.sourcePaths[0][0]).toEqual(before[1][0]);
    const order = app.engine.layers.map((l) => l.id);
    expect(order.indexOf(made.id)).toBe(order.indexOf(layer.id) + 1);
    expect(made.paths.length).toBe(2);
    expect(layer.paths.length).toBe(1);
  });

  test('selecting every stroke of a layer is refused so no empty layer is left behind', () => {
    const layer = make();
    const res = SS.separate(app.engine, new Map([[layer.id, new Set([0, 1, 2])]]), {});
    expect(res.created).toHaveLength(0);
    expect(res.skipped[0].reason).toBe('all');
    expect(layer.sourcePaths).toHaveLength(3);
  });

  test('a generated layer is never separable', () => {
    app.engine.layers.length = 0;
    const id = app.engine.addLayer('wavetable');
    const gen = app.engine.layers.find((l) => l.id === id);
    expect(SS.isSeparable(gen)).toBe(false);
    const res = SS.separate(app.engine, new Map([[id, new Set([0])]]), {});
    expect(res.created).toHaveLength(0);
    expect(res.skipped[0].reason).toBe('generated');
  });

  test('the tool separates in one undo step', () => {
    const tool = window.Vectura.UI.StrokeSelectTool;
    const layer = make();
    const n = app.engine.layers.length;
    tool.enter();
    tool.setSelection(new Map([[layer.id, new Set([1])]]));
    tool.separate();
    expect(app.engine.layers.length).toBe(n + 1);
    app.undo();
    expect(app.engine.layers.length).toBe(n);
    const back = app.engine.layers.find((l) => l.name === 'Art');
    expect(back.sourcePaths).toHaveLength(3);
    tool.exit();
  });
});
