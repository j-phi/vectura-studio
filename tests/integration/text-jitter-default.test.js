/*
 * w3-text-jitter — a new Text layer has NO character jitter.
 *
 * A default has four origins (CLAUDE.md "Where a default actually comes from"):
 * the algorithm's own fallback, ALGO_DEFAULTS.text, the factory preset
 * (`text-default`, synthesized — there is no user-presets/text/default.vectura),
 * and any UI cascade that writes layer.params (the Type tool's point/area
 * creators, the Text panel's scrub). This drives every one of them through the
 * real app: engine.addLayer, the Type tool creators, and the mounted Text panel.
 *
 * Jitter-like per-character params of the Text layer: `jitter` ("Character
 * Jitter" — per-point hand wobble). charRotation / baselineShift are uniform
 * (no randomness) and are asserted at 0 too so no new layer is spun or shifted.
 * Fill-pattern params (fillDotJitter, fillVoronoiJitter) jitter the FILL, not the
 * characters, and are out of scope.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { loadInter } = require('../helpers/text-fill-coverage');

const JITTER_PARAMS = ['jitter', 'charRotation', 'baselineShift'];

describe('Text layer: default character jitter is 0 (w3-text-jitter)', () => {
  let runtime; let window; let app; let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    window = runtime.window;
    V = window.Vectura;
    // The default face is Inter; headless has no fetch, so parse the vendored TTF.
    V.WEBFONT_GLYPHS = V.WEBFONT_GLYPHS || {};
    V.WEBFONT_GLYPHS.inter = loadInter();
    app = new V.App();
    await Promise.resolve();
  });
  afterAll(() => runtime.cleanup());

  const layerById = (id) => app.engine.layers.find((l) => l.id === id);
  const pathsKey = (paths) => JSON.stringify((paths || []).map((p) => p.map((pt) => [+pt.x.toFixed(4), +pt.y.toFixed(4)])));
  const expectNoJitter = (params) => {
    JITTER_PARAMS.forEach((k) => expect(Number(params[k] || 0), k).toBe(0));
  };

  test('every default origin is 0', () => {
    JITTER_PARAMS.forEach((k) => expect(Number(V.ALGO_DEFAULTS.text[k] || 0), `ALGO_DEFAULTS.text.${k}`).toBe(0));
    const factory = (V.PRESETS || []).find((p) => p.id === 'text-default' && p.preset_system === 'text');
    expect(factory).toBeTruthy();
    JITTER_PARAMS.forEach((k) => expect(Number((factory.params || {})[k] || 0), `text-default.${k}`).toBe(0));
  });

  test('engine.addLayer + the Add Layer flow give a jitter-free layer', () => {
    const id = app.engine.addLayer('text');
    app.engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
    expectNoJitter(layerById(id).params);
    // The mounted Text panel shows (and did not write) 0.
    const input = window.document.querySelector('.vtp-scrub[data-field="jitter"] input');
    expect(input).toBeTruthy();
    expect(Number(input.value)).toBe(0);
    expectNoJitter(layerById(id).params);
  });

  test('the Type tool point and area creators give a jitter-free layer', () => {
    const point = app._createPointTextLayerAt(120, 90);
    expectNoJitter(point.params);
    const area = app._createAreaTextLayerAt(40, 40, 160, 120);
    expectNoJitter(area.params);
  });

  test('glyph positions of a new layer equal the un-jittered layout (seed-independent)', () => {
    const id = app.engine.addLayer('text');
    const layer = layerById(id);
    Object.assign(layer.params, { text: 'oeaB8', fillEnabled: true, fillType: 'hatch' });
    app.engine.generate(id);
    const defaultKey = pathsKey(layer.displayPaths);
    expect(layer.displayPaths.length).toBeGreaterThan(0);
    // Un-jittered reference: jitter pinned to 0 on a different seed. With no
    // jitter the rng is never consulted, so the geometry must match exactly.
    const seed = layer.params.seed;
    Object.assign(layer.params, { jitter: 0, seed: seed + 977 });
    app.engine.generate(id);
    expect(pathsKey(layer.displayPaths)).toBe(defaultKey);
    // Sanity: jitter really moves the ink, so the equality above is meaningful.
    layer.params.jitter = 0.6;
    app.engine.generate(id);
    expect(pathsKey(layer.displayPaths)).not.toBe(defaultKey);
  });

  test('saved files and presets that set jitter keep their value', () => {
    const id = app.engine.addLayer('text');
    layerById(id).params.jitter = 0.6;
    const state = app.engine.exportState();
    app.engine.importState(JSON.parse(JSON.stringify(state)));
    expect(layerById(id).params.jitter).toBe(0.6);
    const sketch = (V.PRESETS || []).find((p) => p.id === 'text-sketch-note');
    expect(sketch && sketch.params.jitter).toBe(0.6);
  });
});
