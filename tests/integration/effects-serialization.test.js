const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const ring = (cx, cy, r, n = 60) =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((i / n) * Math.PI * 2), y: cy + r * Math.sin((i / n) * Math.PI * 2) }));

describe('Layer Effects serialization (format v3)', () => {
  let runtime; let window; let V; let E; let app; let engine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
    if (typeof window.getThemeToken !== 'function') window.getThemeToken = (_t, fb) => fb ?? '';
    V = window.Vectura;
    E = V.Effects;
    app = window.app = new V.App();
    engine = app.engine;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const addLayerWithEffects = () => {
    const id = engine.addShapeLayer('Fx layer', [ring(100, 100, 30)]);
    const layer = engine.layers.find((l) => l.id === id);
    const ripple = E.create('ripple');
    const noise = E.create('noise'); noise.seed = 5;
    const mirror = E.create('mirror', { subtype: 'arc' });
    layer.effects = [ripple, noise, mirror];
    layer.effectsCollapsed = true;
    engine.regenerateEffects([id]);
    return layer;
  };

  test('stamps the current formatVersion and round-trips effects deep-equal', () => {
    const layer = addLayerWithEffects();
    const state = engine.exportState();
    expect(V.VECTURA_FORMAT_VERSION).toBeGreaterThanOrEqual(5);
    expect(state.formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
    const saved = state.layers.find((l) => l.id === layer.id);
    expect(saved.effects).toHaveLength(3);
    expect(saved.effectsEnabled).toBe(true);
    expect(saved.effectsCollapsed).toBe(true);
    const fresh = new V.VectorEngine();
    fresh.importState(JSON.parse(JSON.stringify(state)));
    const back = fresh.layers.find((l) => l.id === layer.id);
    expect(back.effects).toEqual(layer.effects);
    expect(back.effectsCollapsed).toBe(true);
    fresh.generate(back.id);
    expect(back.paths.length).toBeGreaterThan(0);
    expect(JSON.stringify(back.paths)).toBe(JSON.stringify(layer.paths));
  });

  test('a v2 payload loads with effects = [] and is not re-migrated', () => {
    const layer = addLayerWithEffects();
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    state.formatVersion = 2;
    state.layers.forEach((l) => { delete l.effects; delete l.effectsEnabled; delete l.effectsCollapsed; });
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === layer.id);
    expect(back.effects).toEqual([]);
    expect(back.effectsEnabled).toBe(true);
    expect(back.effectsCollapsed).toBe(false);
  });

  test('import normalizes: clamps ranges and keeps unknown types as inert entries', () => {
    const layer = addLayerWithEffects();
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const saved = state.layers.find((l) => l.id === layer.id);
    saved.effects[0].params.amplitude = 500;
    saved.effects.push({ id: 'fx_future', type: 'plasma', enabled: true, params: { glow: 3 } });
    const fresh = new V.VectorEngine();
    fresh.importState(state);
    const back = fresh.layers.find((l) => l.id === layer.id);
    expect(back.effects[0].params.amplitude).toBe(6);
    const unknown = back.effects[back.effects.length - 1];
    expect(unknown).toMatchObject({ id: 'fx_future', type: 'plasma', unknown: true });
    fresh.generate(back.id); // an unknown type is skipped, not fatal
    expect(back.paths.length).toBeGreaterThan(0);
    // and it survives a second export
    expect(fresh.exportState().layers.find((l) => l.id === layer.id).effects.slice(-1)[0].type).toBe('plasma');
  });

  test('undo and redo restore effects', () => {
    const id = engine.addShapeLayer('Undo layer', [ring(100, 100, 30)]);
    const layer = () => engine.layers.find((l) => l.id === id);
    app.pushHistory(); // push-before-change: the state with no effects
    layer().effects = [E.create('twist')];
    engine.regenerateEffects([id]);
    app.pushHistory();
    layer().effects.push(E.create('ripple'));
    engine.regenerateEffects([id]);
    expect(layer().effects).toHaveLength(2);
    app.undo();
    expect(layer().effects.map((e) => e.type)).toEqual(['twist']);
    app.undo();
    expect(layer().effects).toEqual([]);
    app.redo();
    expect(layer().effects.map((e) => e.type)).toEqual(['twist']);
  });

  test('duplicateLayer clones effects with new ids', () => {
    const layer = addLayerWithEffects();
    const dup = engine.duplicateLayer(layer.id);
    expect(dup.effects).toHaveLength(layer.effects.length);
    dup.effects.forEach((e, i) => {
      expect(e.id).not.toBe(layer.effects[i].id);
      expect(e.type).toBe(layer.effects[i].type);
      expect(e.params).toEqual(layer.effects[i].params);
    });
    dup.effects[0].params.amplitude = 1;
    expect(layer.effects[0].params.amplitude).not.toBe(1);
  });

  test('effects survive an algorithm type switch (restoreLayerParams)', () => {
    const id = engine.addLayer('spiral');
    const layer = engine.layers.find((l) => l.id === id);
    layer.effects = [E.create('twist'), E.create('clip')];
    const ids = layer.effects.map((e) => e.id);
    app.ui.restoreLayerParams(layer, 'harmonograph');
    expect(layer.type).toBe('harmonograph');
    expect(layer.effects.map((e) => e.id)).toEqual(ids);
    engine.generate(id);
    expect(layer._fxStages.length).toBe(2);
  });

  test('group effects round-trip as well', () => {
    const gid = engine.addGroupLayer();
    const g = engine.layers.find((l) => l.id === gid);
    g.effects = [E.create('twist')];
    g.effectsEnabled = false;
    const fresh = new V.VectorEngine();
    fresh.importState(JSON.parse(JSON.stringify(engine.exportState())));
    const back = fresh.layers.find((l) => l.id === gid);
    expect(back.effects).toEqual(g.effects);
    expect(back.effectsEnabled).toBe(false);
  });
});
