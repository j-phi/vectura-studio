/**
 * Document Setup "3D drag preview quality" must reach Scene 3D drag frames.
 * The renderer used to force 'draft' for every live scene drag regardless of
 * the setting. Each quality must be visible to engine.generate({preview:true})
 * during the drag frame and restored afterward.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('scene drag honors preview3dQuality', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  async function frameQuality(setting) {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    const { VectorEngine, Renderer, Layer, SETTINGS } = runtime.window.Vectura;
    const engine = new VectorEngine();
    engine.layers = [];
    const seen = [];
    engine.generate = (id, opts) => { seen.push({ q: SETTINGS.preview3dQuality, preview: opts && opts.preview }); };
    const scene = new Layer('scene-1', 'scene3d', 'Scene');
    engine.layers.push(scene);
    const renderer = new Renderer('main-canvas', engine);
    renderer.draw = () => {};
    runtime.window.requestAnimationFrame = (fn) => { fn(); return 1; };
    globalThis.requestAnimationFrame = runtime.window.requestAnimationFrame;
    if (setting !== undefined) SETTINGS.preview3dQuality = setting;
    renderer._scheduleSceneDragRegen(scene.id);
    return { seen, after: SETTINGS.preview3dQuality };
  }

  test('a fresh session drags at draft (the default users already had)', async () => {
    const { seen } = await frameQuality(undefined);
    expect(seen).toEqual([{ q: 'draft', preview: true }]);
  });

  test.each(['draft', 'balanced', 'high'])('%s reaches the drag frame and is restored', async (q) => {
    const { seen, after } = await frameQuality(q);
    expect(seen).toEqual([{ q, preview: true }]);
    expect(after).toBe(q);
  });
});
