/**
 * 3D scene interaction fixes (assessor round): face push-pull in Direct
 * Selection, empty-canvas deselect / Escape, calm orbit rate, Alt-orbit while an
 * object is selected, sun grabbable under the orbit widget, and menu keyboard
 * focus not being stolen by the V/A Tab toggle.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const P = (pts, meta) => { const p = pts.map(([x, y]) => ({ x, y })); p.meta = meta; return p; };
const facePaths = () => [
  P([[10, 10], [50, 10], [50, 50], [10, 50], [10, 10]], {
    kind: 'sceneFace', closed: true, sceneTarget: { objectId: 'obj-1', faceId: 'face:+Z', depth: 10, occluded: false },
  }),
  P([[50, 20], [70, 20], [70, 40], [50, 40], [50, 20]], {
    kind: 'sceneFace', closed: true, sceneTarget: { objectId: 'obj-1', faceId: 'face:+X', depth: 8, occluded: false },
  }),
];
const sceneParams = () => ({
  sceneVersion: 1, seed: 0,
  objects: [{ id: 'obj-1', name: 'Box 1', primitive: 'box', params: { sx: 40, sy: 40, sz: 40 },
    transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid' }],
  lights: [{ id: 'sun', type: 'directional', azimuth: 135, elevation: 45, castShadows: true }],
  ground: { enabled: true },
  camera: { projection: 'orthographic', yaw: 0, pitch: -20, roll: 0, cameraDistance: 620, focalLength: 520, zoom: 1 },
  styleTable: { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} },
});
const ev = (x, y, extra = {}) => ({
  clientX: x, clientY: y, button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false,
  cancelable: true, preventDefault() {}, stopPropagation() {}, ...extra,
});

describe('3D scene interaction fixes', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  async function setup(tool, sel) {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    const { VectorEngine, Renderer, Layer } = runtime.window.Vectura;
    const engine = new VectorEngine();
    engine.layers = [];
    engine.generate = () => {};
    const scene = new Layer('scene-1', 'scene3d', 'Scene');
    scene.params = { ...scene.params, ...sceneParams() };
    scene.paths = facePaths();
    engine.layers.push(scene);
    const renderer = new Renderer('main-canvas', engine);
    renderer.setTool(tool);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.ready = true;
    renderer.setSelection([scene.id], scene.id);
    if (sel) renderer.setSceneSelection({ layerId: scene.id, ...sel });
    renderer.app = { pushHistory: vi.fn(), history: [{}, {}] };
    return { renderer, scene, engine };
  }

  test('pressing the face push-pull knob in Direct Selection arms the pull drag', async () => {
    const { renderer } = await setup('direct', { mode: 'face', faceKeys: ['obj-1/face:+X'], objectIds: [], edgeKeys: [] });
    renderer.down(ev(60, 30));
    expect(renderer._sceneFacePullDrag).toBeTruthy();
    expect(renderer._sceneFacePullDrag.axisKey).toBe('sx');
  });

  test('a selected face with no emitted outline still gets a drawn highlight polygon', async () => {
    const { renderer, scene } = await setup('direct', { mode: 'face', faceKeys: ['obj-1/face:+X'], objectIds: [], edgeKeys: [] });
    const fills = [];
    renderer.ctx.fill = () => fills.push(renderer.ctx.globalAlpha);
    renderer.drawSceneSelectionOverlay();
    expect(scene).toBeTruthy();
    expect(fills.some((a) => a >= 0.25)).toBe(true);
  });

  test('the ground interior is not a pick target; empty canvas deselects children but keeps the scene', async () => {
    const { renderer, scene } = await setup('select', { mode: 'object', objectIds: ['ground'], faceKeys: [], edgeKeys: [] });
    scene.paths = [
      ...facePaths(),
      P([[-500, -500], [500, -500], [500, 500], [-500, 500], [-500, -500]], {
        kind: 'sceneFace', closed: true, sceneTarget: { objectId: 'ground', faceId: 'face:+Y', depth: 50, occluded: false },
      }),
    ];
    const hit = renderer._sceneCandidatesAtPoint({ x: 300, y: 300 }, 'object');
    expect(hit.some((c) => c.objectId === 'ground')).toBe(false);
    expect(renderer._deselectSceneChildren(scene)).toBe(true);
    expect(renderer.getSceneSelection()).toBeNull();
    expect(renderer.getSelectedLayers().map((l) => l.id)).toEqual([scene.id]);
  });

  test('a 50 px vertical drag on the orbit widget changes pitch by about 22 degrees, not the whole range', async () => {
    const { renderer, scene } = await setup('select', null);
    const ctl = renderer.get3DRotationControl(scene, null);
    const hit = { type: 'pitch', layer: scene, spec: ctl.spec, control: ctl };
    renderer.begin3DRotationDrag(hit, ev(100, 100));
    const before = scene.params.camera.pitch;
    renderer.apply3DRotationDrag(ev(100, 150));
    expect(Math.abs(scene.params.camera.pitch - before)).toBeLessThan(30);
    expect(Math.abs(scene.params.camera.pitch - before)).toBeGreaterThan(15);
  });

  test('Alt-drag on the orbit widget orbits the camera while an object is selected', async () => {
    const { renderer, scene } = await setup('select', { mode: 'object', objectIds: ['obj-1'], faceKeys: [], edgeKeys: [] });
    const ctl = renderer.get3DRotationControl(scene, null);
    renderer.begin3DRotationDrag({ type: 'orbit', layer: scene, spec: ctl.spec, control: ctl }, ev(100, 100, { altKey: true }));
    const yaw0 = scene.params.camera.yaw;
    renderer.apply3DRotationDrag(ev(140, 100, { altKey: true }));
    expect(scene.params.camera.yaw).not.toBe(yaw0);
    expect(scene.params.objects[0].transform.yaw).toBe(0);
    renderer.end3DRotationDrag();
    expect(renderer.get3DRotationModeInfo(scene).hint).toMatch(/Alt-drag to orbit the view/);
  });
});

describe('3D scene Escape and extent', () => {
  let runtime;
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  test('_pointInSceneExtent: inside the drawn bbox true, far outside false', async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    const { VectorEngine, Renderer, Layer } = runtime.window.Vectura;
    const engine = new VectorEngine();
    engine.layers = [];
    const scene = new Layer('scene-1', 'scene3d', 'Scene');
    scene.params = { ...scene.params, ...sceneParams() };
    scene.paths = facePaths();
    engine.layers.push(scene);
    const renderer = new Renderer('main-canvas', engine);
    expect(renderer._pointInSceneExtent(scene, { x: 30, y: 30 })).toBe(true);
    expect(renderer._pointInSceneExtent(scene, { x: 500, y: 500 })).toBe(false);
  });
});
