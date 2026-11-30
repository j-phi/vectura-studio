const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Paint influence mode', () => {
  let runtime; let window; let document; let app; let P; let layer;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    window = runtime.window; document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
    P = window.Vectura.UI.InfluencePanel;
    app.engine.addLayer('flowfield');
    layer = app.engine.getActiveLayer();
    P.mount(app);
  });
  afterAll(() => { P.unmount(); runtime?.cleanup?.(); });

  const key = (k) => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const IM = () => window.Vectura.InfluenceMaps;

  test('mounts a panel and an overlay canvas that is idle until the mode starts', () => {
    expect(document.getElementById('influence-panel')).toBeTruthy();
    const overlay = document.getElementById('influence-overlay');
    expect(overlay.hidden).toBe(true);
    expect(P.isActive()).toBe(false);
  });

  test('Paint influence enters and Esc leaves the mode', () => {
    document.getElementById('influence-paint').click();
    expect(P.isActive()).toBe(true);
    expect(document.getElementById('influence-overlay').classList.contains('is-painting')).toBe(true);
    key('Escape');
    expect(P.isActive()).toBe(false);
    expect(document.getElementById('influence-overlay').classList.contains('is-painting')).toBe(false);
  });

  test('a brush stroke changes the map and is one undo step', () => {
    expect(IM().getField(layer)).toBeNull();
    const before = app.history.length;
    P.setChannel('density');
    P.setBrush({ mode: 'set', value: 1, strength: 1, radiusMm: 10 });
    P.enter();
    expect(P.strokeBegin({ x: 50, y: 50 })).toBe(true);
    P.strokeMove({ x: 70, y: 50 });
    P.strokeMove({ x: 90, y: 50 });
    P.strokeEnd();
    expect(app.history.length).toBe(before + 1);
    expect(IM().sample(layer, 'density', 70, 50)).toBeGreaterThan(0.9);
    app.undo();
    const restored = app.engine.getActiveLayer();
    expect(IM().sample(restored, 'density', 70, 50)).toBeNull();
    app.redo();
    expect(IM().sample(app.engine.getActiveLayer(), 'density', 70, 50)).toBeGreaterThan(0.9);
    P.leave();
  });

  test('the angle channel paints the stroke direction and Show map draws without errors', () => {
    const l = app.engine.getActiveLayer();
    P.setChannel('angle');
    P.setBrush({ mode: 'set', strength: 1, radiusMm: 10 });
    P.enter();
    P.strokeBegin({ x: 20, y: 120 });
    P.strokeMove({ x: 60, y: 120 });
    P.strokeEnd();
    expect(Math.abs(IM().sample(l, 'angle', 40, 120))).toBeLessThan(0.2);
    P.leave();
    P.setShowMap(true);
    expect(() => P.refresh()).not.toThrow();
    expect(document.getElementById('influence-overlay').hidden).toBe(false);
    P.setShowMap(false);
  });

  test('a layer that was never painted keeps no influenceMaps key', () => {
    app.engine.addLayer('flowfield');
    expect(app.engine.getActiveLayer().params.influenceMaps).toBeUndefined();
  });
  test('the panel shows only for layers that read influence maps', () => {
    const root = () => document.getElementById('influence-panel');
    P.refresh();
    expect(root().hidden).toBe(false);
    app.engine.addLayer('spiral');
    P.refresh();
    expect(root().hidden).toBe(true);
    app.engine.activeLayerId = layer.id;
    P.refresh();
    expect(root().hidden).toBe(false);
  });


  test('the panel never polls: no requestAnimationFrame in its source (idle tickers must park)', () => {
    const src = require('fs').readFileSync(require('path').resolve(__dirname, '../../src/ui/panels/influence-panel.js'), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/requestAnimationFrame/);
  });

  test('a render pass redraws the overlay without polling', () => {
    P.setShowMap(true);
    const before = document.getElementById('influence-overlay').hidden;
    expect(before).toBe(false);
    app.renderer.draw();
    expect(document.getElementById('influence-overlay').hidden).toBe(false);
    P.setShowMap(false);
    expect(document.getElementById('influence-overlay').hidden).toBe(true);
  });
});
