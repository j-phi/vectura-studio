/**
 * Scene 3D gizmo handles must TRACK THE CURSOR as drawn, under any camera.
 *
 * Contract measured here: grab a handle, drag N screen px along the drawn arrow,
 * and the object/light origin — projected through the real scene camera — has
 * moved N px along that arrow (+/- 1 px), in orthographic AND perspective, at
 * every yaw/pitch (incl. 89 and -60). An axis that is nearly edge-on to the
 * view direction is hidden and not pickable instead of going dead.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const CAMERAS = [];
['orthographic', 'perspective'].forEach((projection) => {
  [[-30, 20], [0, 0], [0, 60], [0, 89], [45, -60], [150, 35]].forEach(([yaw, pitch]) => {
    CAMERAS.push({ projection, yaw, pitch, roll: 0, zoom: 1, cameraDistance: 620, focalLength: 520 });
  });
});
const label = (c) => `${c.projection} yaw ${c.yaw} pitch ${c.pitch}`;

describe('scene gizmo handles track the cursor along the drawn axis', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const build = () => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneTree();
    const kids = engine.getLayerDescendants(gid);
    const child = kids.find((l) => l.type === 'object3d');
    const lightChild = kids.find((l) => l.type === 'sceneLight3d');
    const group = engine.getLayerById(gid);
    const realGenerate = engine.generate.bind(engine);
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.selectedLayerIds = new Set([gid]);
    renderer.selectedLayerId = gid;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.updateCursor = () => {};
    renderer.showDragTooltip = () => {};
    renderer.hideDragTooltip = () => {};
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    const setCamera = (cam) => {
      group.params.camera = { ...group.params.camera, ...cam };
      engine.generate = realGenerate;
      realGenerate(gid);
      engine.generate = () => {};
    };
    return { engine, renderer, group, child, lightChild, setCamera };
  };

  const foreshortening = (renderer, cam, key) => {
    const r = renderer._rotateCam({ x: +(key === 'x'), y: +(key === 'y'), z: +(key === 'z') }, cam);
    return Math.hypot(r.x, r.y);
  };

  test.each(CAMERAS.map((c) => [label(c), c]))('object move: N px drag = N px along arrow — %s', (_n, cam) => {
    const { renderer, group, child, setCamera } = build();
    setCamera(cam);
    const t = child.params.transform;
    t.x = 10; t.y = 25; t.z = -15;
    const N = 40;
    for (const key of ['x', 'y', 'z']) {
      const giz = renderer.getSceneObjectGizmo(group);
      const ax = giz.axes.find((a) => a.key === key);
      if (foreshortening(renderer, cam, key) < 0.15) {
        expect(ax.hidden).toBe(true);
        // not pickable anywhere along its (collapsed) shaft or tip
        const hit = renderer.hitSceneObjectGizmo(ax.tip.x, ax.tip.y, group);
        expect(hit && hit.type === 'move' ? hit.axis : null).not.toBe(key);
        continue;
      }
      expect(ax.hidden).toBeFalsy();
      const start = { x: t.x, y: t.y, z: t.z };
      const p0 = renderer._sceneProjectWorld(group, start);
      const g = { x: giz.center.x + ax.dir.x * giz.R * 0.5, y: giz.center.y + ax.dir.y * giz.R * 0.5 };
      expect(renderer.beginSceneObjectGizmoDrag({ type: 'move', axis: key }, { clientX: g.x, clientY: g.y })).toBe(true);
      renderer._applySceneObjectGizmoDrag({ clientX: g.x + ax.dir.x * N, clientY: g.y + ax.dir.y * N });
      const p1 = renderer._sceneProjectWorld(group, { x: t.x, y: t.y, z: t.z });
      const along = (p1.x - p0.x) * ax.dir.x + (p1.y - p0.y) * ax.dir.y;
      const across = Math.abs(-(p1.x - p0.x) * ax.dir.y + (p1.y - p0.y) * ax.dir.x);
      expect(Math.abs(along - N), `${key} along=${along}`).toBeLessThan(1);
      expect(across, `${key} across`).toBeLessThan(1);
      renderer._cancelSceneObjectGizmoDrag();
      Object.assign(t, start);
    }
  });

  test.each(CAMERAS.map((c) => [label(c), c]))('point light move: N px drag = N px along arrow — %s', (_n, cam) => {
    const { renderer, group, lightChild, setCamera } = build();
    lightChild.params.type = 'point';
    lightChild.params.position = { x: 30, y: 60, z: 20 };
    setCamera(cam);
    renderer.setSelection([lightChild.id], lightChild.id);
    renderer._sceneLightLayer(); // arms the light child (what every pointer event does first)
    const N = 40;
    for (const key of ['x', 'y', 'z']) {
      const giz = renderer.getSceneLightGizmo(group);
      const ax = giz.axes.find((a) => a.key === key);
      if (foreshortening(renderer, cam, key) < 0.15) {
        expect(ax.hidden).toBe(true);
        continue;
      }
      const start = { ...lightChild.params.position };
      const p0 = renderer._sceneProjectWorld(group, start);
      const g = { x: giz.center.x + ax.dir.x * giz.R * 0.5, y: giz.center.y + ax.dir.y * giz.R * 0.5 };
      expect(renderer.beginSceneLightGizmoDrag({ type: 'move', axis: key }, { clientX: g.x, clientY: g.y })).toBe(true);
      renderer._applySceneLightGizmoDrag({ clientX: g.x + ax.dir.x * N, clientY: g.y + ax.dir.y * N });
      const p1 = renderer._sceneProjectWorld(group, lightChild.params.position);
      const along = (p1.x - p0.x) * ax.dir.x + (p1.y - p0.y) * ax.dir.y;
      expect(Math.abs(along - N), `${key} along=${along}`).toBeLessThan(1);
      renderer._cancelSceneLightGizmoDrag();
      lightChild.params.position = start;
    }
  });
});
