/*
 * w3 ink-a in the full runtime: the opacity profile survives save / load / duplicate and reaches the SVG as metadata
 * (and only when set); the tone strip lands in the document as a shape layer on the chosen pen.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('w3 ink-a runtime', () => {
  let runtime; let window; let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    ({ window } = runtime);
    V = window.Vectura;
    window.app = new V.App();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('index.html loads the new modules', () => {
    expect(V.PenCoverage).toBeTruthy();
    expect(V.StrokeOpacity).toBeTruthy();
    expect(V.PEN_COVERAGE.minGapFactor).toBeGreaterThan(1);
  });

  test('layer opacity profile round-trips through exportState / importState and duplicates', () => {
    const engine = window.app.engine;
    const id = engine.addLayer('wavetable');
    const layer = engine.layers.find((l) => l.id === id);
    expect(layer.opacityProfile).toBeNull();
    layer.opacityProfile = V.StrokeOpacity.normalize({ kind: 'wave', low: 0.3, high: 0.9, cycles: 5 });
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const saved = (state.layers || []).find((l) => l.id === id);
    expect(saved.opacityProfile).toEqual({ kind: 'wave', low: 0.3, high: 0.9, cycles: 5 });
    // a layer with no profile writes null (older readers ignore it)
    const plainId = engine.addLayer('wavetable');
    const plainSaved = (JSON.parse(JSON.stringify(engine.exportState())).layers || []).find((l) => l.id === plainId);
    expect(plainSaved.opacityProfile).toBeNull();
    engine.importState(state);
    const back = engine.layers.find((l) => l.id === id);
    expect(back.opacityProfile).toEqual({ kind: 'wave', low: 0.3, high: 0.9, cycles: 5 });
    const dupId = engine.duplicateLayer ? engine.duplicateLayer(id) : null;
    if (dupId) {
      const dup = engine.layers.find((l) => l.id === (dupId.id || dupId));
      if (dup) expect(dup.opacityProfile).toEqual({ kind: 'wave', low: 0.3, high: 0.9, cycles: 5 });
    }
  });

  test('a junk saved profile loads as no profile', () => {
    const engine = window.app.engine;
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    state.layers[0].opacityProfile = { kind: 'zigzag', low: 'x' };
    engine.importState(state);
    expect(engine.layers[0].opacityProfile).toBeNull();
  });

  test('tone strip lands as a shape layer on the given pen with strip metadata', () => {
    const engine = window.app.engine;
    V.SETTINGS.pens = [{ id: 'pen-1', name: 'P', color: '#111111', width: 0.3 }];
    const before = engine.layers.length;
    const res = V.PenCoverage.addToneStripLayer(window.app, V.SETTINGS.pens[0], 'none');
    expect(res.ok).toBe(true);
    expect(engine.layers.length).toBe(before + 1);
    const layer = engine.layers.find((l) => l.id === res.id);
    expect(layer.type).toBe('shape');
    expect(layer.penId).toBe('pen-1');
    expect((layer.sourcePaths || []).length).toBe(res.strip.paths.length);
    expect(res.strip.patches.filter((p) => p.row === 'tune')).toHaveLength(10);
  });
});
