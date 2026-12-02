/*
 * Optical mix in the full runtime: an Image Trace layer with the Optical mix style puts each pen's strokes on
 * its role's pen; a palette switch (recolor) keeps the geometry object untouched; a pen-count change regenerates.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('optical mix through Image Trace', () => {
  let runtime; let window; let V; let engine; let ui; let layer;
  const penIds = () => new Set(layer.paths.map((p) => p.meta && p.meta.penId));

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    ({ window } = runtime);
    window.app = new window.Vectura.App();
    V = window.Vectura; engine = window.app.engine; ui = window.app.ui;
    V.SETTINGS.pens = [
      { id: 'pk', name: 'Key', color: '#000000', width: 0.3 },
      { id: 'ps', name: 'Shadow', color: '#222222', width: 0.3 },
      { id: 'pa', name: 'Accent', color: '#444444', width: 0.3 },
    ];
    V.SETTINGS.inkMix = { count: 3, setId: 'builtin-kraft' };
    layer = engine.getLayerById(engine.addLayer('imageTrace'));
    layer.params.stack = [{ id: 's1', style: 'opticalmix', visible: true, mask: 'all', penId: '', params: { spacingMm: 1.5, angleDeg: 20 } }];
    engine.generate(layer.id);
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('each pen role lands on its own document pen', () => {
    expect(layer.paths.length).toBeGreaterThan(20);
    expect([...penIds()].sort()).toEqual(['pa', 'pk', 'ps']);
    const roleToPen = {};
    layer.paths.forEach((p) => { roleToPen[p.meta.role] = p.meta.penId; });
    expect(roleToPen).toEqual({ key: 'pk', shadow: 'ps', accent: 'pa' });
  });

  test('a palette switch recolors pens without touching the geometry', () => {
    const before = layer.paths;
    const sig = before.length;
    ui._inkSetActions.applySet(V.InkLibrary.find('builtin-process'), 3, { recolor: true });
    expect(layer.paths).toBe(before);
    expect(layer.paths.length).toBe(sig);
    expect(V.SETTINGS.pens.map((p) => p.color)).toEqual(['#1a1a1a', '#0077b6', '#d6336c']);
  });

  test('changing the pen count regenerates with the new roles', () => {
    ui._inkSetActions.setCount(2);
    expect([...penIds()].sort()).toEqual(['pk', 'ps']);
    ui._inkSetActions.setCount(4);
    expect([...penIds()].length).toBe(4);
  });
});
