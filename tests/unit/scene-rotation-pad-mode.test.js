/**
 * The on-canvas rotation pad orbits the camera with nothing selected and
 * rotates the selected object otherwise; it must name the mode and draw it.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const P = (pts, meta) => { const p = pts.map(([x, y]) => ({ x, y })); p.meta = meta; return p; };

describe('3D rotation pad mode label', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  async function setup() {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    const { VectorEngine, Renderer, Layer } = runtime.window.Vectura;
    const engine = new VectorEngine();
    engine.layers = [];
    engine.generate = () => {};
    const scene = new Layer('scene-1', 'scene3d', 'Scene');
    scene.params = { ...scene.params, objects: [
      { id: 'obj-1', name: 'Box', primitive: 'box', params: { sx: 40, sy: 40, sz: 40 }, transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 } },
    ], camera: { yaw: 0, pitch: 0, roll: 0 } };
    scene.paths = [P([[80, 80], [160, 80], [160, 160], [80, 160], [80, 80]], {
      kind: 'sceneFace', closed: true, sceneTarget: { objectId: 'obj-1', faceId: 'face:+Z', depth: 10, occluded: false } })];
    engine.layers.push(scene);
    const renderer = new Renderer('main-canvas', engine);
    renderer.scale = 1;
    renderer.setSelection([scene.id], scene.id);
    return { renderer, scene };
  }

  test('nothing selected: Orbit view', async () => {
    const { renderer, scene } = await setup();
    expect(renderer.get3DRotationModeInfo(scene)).toEqual({ target: 'camera', label: 'Orbit view' });
  });

  test('object selected: Rotate object, and the label is drawn', async () => {
    const { renderer, scene } = await setup();
    renderer.setSceneSelection?.({ layerId: scene.id, mode: 'object', objectIds: ['obj-1'] });
    if (!renderer.sceneSelection) renderer.sceneSelection = { layerId: scene.id, mode: 'object', objectIds: ['obj-1'] };
    expect(renderer.get3DRotationModeInfo(scene)).toEqual({ target: 'object', label: 'Rotate object', hint: 'Alt-drag to orbit the view' });
    const drawn = [];
    const ctx = renderer.ctx;
    const orig = ctx.fillText ? ctx.fillText.bind(ctx) : null;
    ctx.fillText = (t) => { drawn.push(t); if (orig) try { orig(t, 0, 0); } catch (e) { /* stub canvas */ } };
    renderer.draw3DRotationControl(scene, null);
    expect(drawn).toContain('Rotate object');
  });
});
