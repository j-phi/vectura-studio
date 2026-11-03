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

describe('scene gizmo selection state', () => {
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
    engine.generate(gid);
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.updateCursor = () => {};
    const group = engine.getLayerById(gid);
    const selectObject = () => {
      renderer.setSelection([child.id], child.id);
      renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    };
    const selectLight = () => {
      renderer.setSelection([lightChild.id], lightChild.id);
      renderer._sceneLightLayer(); // every pointer event resolves this first
    };
    return { engine, renderer, group, child, lightChild, gid, selectObject, selectLight };
  };

  test('selecting a light shows the light gizmo and no object gizmo', () => {
    const { renderer, group, selectLight } = build();
    selectLight();
    expect(renderer.getSceneLightGizmo(group)).toBeTruthy();
    expect(renderer.getSceneObjectGizmo(group)).toBeNull();
  });

  test('tree: light row then object row clears the light gizmo', () => {
    const { renderer, group, selectLight, selectObject } = build();
    selectLight();
    selectObject();
    renderer._sceneLightLayer();
    expect(renderer.getSceneLightGizmo(group)).toBeNull();
    expect(renderer.getSceneObjectGizmo(group)).toBeTruthy();
  });

  test('canvas: picking an object (scene selection only) clears the light gizmo', () => {
    const { renderer, group, gid, child, selectLight } = build();
    selectLight();
    renderer.setSelection([gid], gid); // canvas picks keep the group as the layer selection
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    renderer._sceneLightLayer();
    expect(renderer.getSceneLightGizmo(group)).toBeNull();
    expect(renderer.getSceneObjectGizmo(group)).toBeTruthy();
  });

  test('legacy panel light selection is cleared when an object is selected', () => {
    const { renderer, group, gid, child } = build();
    renderer.setSelection([gid], gid);
    renderer.setSelectedSceneLight(gid, group.params.lights?.[0]?.id || 'sun');
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    expect(group._selectedLightId || null).toBeNull();
    expect(renderer.getSceneLightGizmo(group)).toBeNull();
  });

  test('a stale light gizmo cannot steal a press from the object gizmo', () => {
    const { renderer, group, selectLight, selectObject } = build();
    selectLight();
    const lg = renderer.getSceneLightGizmo(group);
    const tip = lg.axes.find((a) => !a.hidden).tip;
    expect(renderer.hitSceneLightGizmo(tip.x, tip.y, group)).toBeTruthy();
    selectObject();
    renderer._sceneLightLayer();
    expect(renderer.hitSceneLightGizmo(tip.x, tip.y, group)).toBeNull();
  });

  test('Escape clears the light gizmo selection', () => {
    const { renderer, group, selectLight } = build();
    selectLight();
    expect(renderer.getSceneLightGizmo(group)).toBeTruthy();
    const ev = { key: 'Escape', preventDefault() {}, stopPropagation() {} };
    renderer._onDragCancelKey(ev);
    renderer._sceneLightLayer();
    expect(renderer.getSceneLightGizmo(group)).toBeNull();
    // re-selecting the light arms it again
    selectLight();
    expect(renderer.getSceneLightGizmo(group)).toBeTruthy();
  });
});

describe('scene object gizmo anchor', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const build = (cam = {}) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneTree();
    const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const group = engine.getLayerById(gid);
    group.params.camera = { ...group.params.camera, ...cam };
    engine.generate(gid);
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.setSelection([gid], gid);
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    return { engine, renderer, group, child };
  };

  test.each([['orthographic'], ['perspective']])('gizmo sits at the projected object origin, not the visible-path bbox — %s', (projection) => {
    const { renderer, group, child } = build({ projection });
    const t = child.params.transform;
    Object.assign(t, { x: 20, y: 10, z: -30 });
    // A partly hidden / clipped object has a visible-path bbox that is NOT its origin.
    renderer._sceneObjectPathCenter = () => ({ x: 7, y: 7 });
    const giz = renderer.getSceneObjectGizmo(group);
    const o = renderer._sceneProjectWorld(group, { x: 20, y: 10, z: -30 });
    expect(giz).toBeTruthy();
    expect(Math.hypot(giz.center.x - o.x, giz.center.y - o.y)).toBeLessThan(1e-6);
  });

  test('the gizmo exists (and is draggable) when the object is fully occluded', () => {
    const { renderer, group, child } = build();
    renderer.getInteractionPaths = () => []; // every path hidden by an occluder
    const giz = renderer.getSceneObjectGizmo(group);
    expect(giz).toBeTruthy();
    const ax = giz.axes.find((a) => !a.hidden);
    const hit = renderer.hitSceneObjectGizmo(ax.tip.x, ax.tip.y, group);
    expect(hit && hit.type).toBe('move');
    expect(child.params.transform).toBeTruthy();
  });
});

describe('scale handles are axis-projected and monotonic', () => {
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
    const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const group = engine.getLayerById(gid);
    const tips = [];
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.updateCursor = () => {};
    renderer.showDragTooltip = (text) => tips.push(text);
    renderer.hideDragTooltip = () => {};
    engine.generate = () => {};
    renderer.setSelection([gid], gid);
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    return { renderer, group, child, tips };
  };
  // Cursor position `along` px along the arrow and `across` px sideways of the scale box.
  const at = (giz, ax, along, across = 0) => ({
    clientX: ax.scaleBox.x + ax.dir.x * along - ax.dir.y * across,
    clientY: ax.scaleBox.y + ax.dir.y * along + ax.dir.x * across,
  });

  test('outward drag along the arrow scales linearly: ratio = (L + d) / L', () => {
    const { renderer, group, child } = build();
    const giz = renderer.getSceneObjectGizmo(group);
    const ax = giz.axes.find((a) => a.key === 'x');
    const L = giz.R * 1.16;
    renderer.beginSceneObjectGizmoDrag({ type: 'scale', axis: 'x' }, at(giz, ax, 0));
    for (const d of [20, 40, 80]) {
      renderer._applySceneObjectGizmoDrag(at(giz, ax, d));
      expect(child.params.transform.sx).toBeCloseTo(1 + d / L, 2);
    }
    expect(child.params.transform.sy).toBeCloseTo(1, 3);
    expect(child.params.transform.sz).toBeCloseTo(1, 3);
  });

  test('a sideways drag (perpendicular to the arrow) does not scale', () => {
    const { renderer, group, child } = build();
    const giz = renderer.getSceneObjectGizmo(group);
    const ax = giz.axes.find((a) => a.key === 'y');
    renderer.beginSceneObjectGizmoDrag({ type: 'scale', axis: 'y' }, at(giz, ax, 0));
    renderer._applySceneObjectGizmoDrag(at(giz, ax, 0, 80));
    expect(Math.abs(child.params.transform.sy - 1)).toBeLessThan(0.01);
  });

  test('monotonic: dragging inward, through the centre and out the far side never regrows', () => {
    const { renderer, group, child } = build();
    const giz = renderer.getSceneObjectGizmo(group);
    const ax = giz.axes.find((a) => a.key === 'x');
    const L = giz.R * 1.16;
    renderer.beginSceneObjectGizmoDrag({ type: 'scale', axis: 'x' }, at(giz, ax, 0));
    let prev = Infinity;
    for (let d = 40; d >= -2.5 * L; d -= 10) {
      renderer._applySceneObjectGizmoDrag(at(giz, ax, d));
      const v = child.params.transform.sx;
      expect(v, `d=${d}`).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
    expect(prev).toBeCloseTo(0.1, 3);
  });

  test('Alt uniform scale follows the same projected ratio', () => {
    const { renderer, group, child } = build();
    const giz = renderer.getSceneObjectGizmo(group);
    const ax = giz.axes.find((a) => a.key === 'z');
    const L = giz.R * 1.16;
    renderer.beginSceneObjectGizmoDrag({ type: 'scale', axis: 'z' }, { ...at(giz, ax, 0), altKey: true });
    renderer._applySceneObjectGizmoDrag({ ...at(giz, ax, 30), altKey: true });
    expect(child.params.transform.scale).toBeCloseTo(1 + 30 / L, 2);
    renderer._applySceneObjectGizmoDrag({ ...at(giz, ax, 0, 60), altKey: true });
    expect(Math.abs(child.params.transform.scale - 1)).toBeLessThan(0.01);
  });

  test('hitting the clamp is shown in the readout, not a silent stall', () => {
    const { renderer, group, tips } = build();
    const giz = renderer.getSceneObjectGizmo(group);
    const ax = giz.axes.find((a) => a.key === 'x');
    renderer.beginSceneObjectGizmoDrag({ type: 'scale', axis: 'x' }, at(giz, ax, 0));
    renderer._applySceneObjectGizmoDrag(at(giz, ax, -400));
    expect(tips[tips.length - 1]).toContain('min');
    renderer._applySceneObjectGizmoDrag(at(giz, ax, 4000));
    expect(tips[tips.length - 1]).toContain('max');
    renderer._applySceneObjectGizmoDrag(at(giz, ax, 30));
    expect(tips[tips.length - 1]).not.toContain('min');
    expect(tips[tips.length - 1]).not.toContain('max');
  });
});
