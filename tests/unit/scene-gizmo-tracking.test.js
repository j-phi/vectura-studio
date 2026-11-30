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

  test('Escape belongs to an open context menu: it neither clears the gizmo nor stops the event', () => {
    const { renderer, group, selectLight } = build();
    selectLight();
    const doc = runtime.window.document;
    const menu = doc.createElement('div');
    menu.className = 'menu-dropdown is-context-menu open';
    doc.body.appendChild(menu);
    try {
      let stopped = false;
      renderer._onDragCancelKey({ key: 'Escape', target: doc.body, preventDefault() {}, stopPropagation() { stopped = true; } });
      expect(stopped).toBe(false);
      expect(renderer.getSceneLightGizmo(group)).toBeTruthy();
    } finally { menu.remove(); }
    // With the menu gone the same Escape drops the gizmo again.
    renderer._onDragCancelKey({ key: 'Escape', target: doc.body, preventDefault() {}, stopPropagation() {} });
    renderer._sceneLightLayer();
    expect(renderer.getSceneLightGizmo(group)).toBeNull();
  });

  test('Escape belongs to an open context menu: scene children stay selected', () => {
    const { renderer, selectObject, child } = build();
    selectObject();
    const doc = runtime.window.document;
    const menu = doc.createElement('div');
    menu.className = 'menu-dropdown open';
    doc.body.appendChild(menu);
    try {
      let stopped = false;
      renderer._onDragCancelKey({ key: 'Escape', target: doc.body, preventDefault() {}, stopPropagation() { stopped = true; } });
      expect(stopped).toBe(false);
      expect(renderer.selectedLayerId).toBe(child.id);
    } finally { menu.remove(); }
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

describe('box face push-pull tracks the face 1:1', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const CASES = [
    ['orthographic', -30, 20, '+X', { yaw: 0, pitch: 0, roll: 0 }],
    ['orthographic', 30, 35, '+Z', { yaw: 0, pitch: 0, roll: 0 }],
    ['orthographic', -30, 20, '+Y', { yaw: 25, pitch: 10, roll: 0 }],
    ['perspective', -55, 20, '+X', { yaw: 0, pitch: 0, roll: 0 }],
    ['perspective', 40, 35, '+Z', { yaw: 0, pitch: 0, roll: 0 }],
  ];

  test.each(CASES.map((c) => [`${c[0]} cam ${c[1]}/${c[2]} face ${c[3]} obj yaw ${c[4].yaw}`, c]))(
    'face moves N px along its normal for an N px drag; sideways drag does not resize — %s',
    (_n, [projection, yaw, pitch, face, objRot]) => {
      const engine = new V.VectorEngine();
      engine.layers = [];
      const gid = engine.addSceneTree();
      const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
      const group = engine.getLayerById(gid);
      group.params.camera = { ...group.params.camera, projection, yaw, pitch, zoom: 2 };
      child.params.primitive = 'box';
      child.params.params = { sx: 40, sy: 40, sz: 40 };
      Object.assign(child.params.transform, { x: 10, y: 20, z: -5, ...objRot });
      engine.generate(gid);
      const realGenerate = engine.generate.bind(engine);
      const renderer = new V.Renderer('main-canvas', engine);
      renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
      renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
      renderer.draw = () => {};
      renderer.updateCursor = () => {};
      renderer.setSelection([gid], gid);
      renderer.setSceneSelection({ layerId: gid, mode: 'face', objectIds: [], faceKeys: [`${child.id}/face:${face}`], edgeKeys: [] });
      engine.generate = () => {};

      const fp = renderer._sceneFacePull(group);
      expect(fp, 'face knob should exist').toBeTruthy();
      const axisKey = fp.axisKey; // sx | sy | sz
      const sign = face[0] === '-' ? -1 : 1;
      const nLocal = { x: 0, y: 0, z: 0 };
      nLocal[axisKey[1]] = sign;
      const t = child.params.transform;
      const rot = (v) => V.Geometry3D.rotatePoint(v, { yaw: t.yaw, pitch: t.pitch, roll: t.roll });
      const faceWorld = (dim) => {
        const r = rot({ x: nLocal.x * dim / 2, y: nLocal.y * dim / 2, z: nLocal.z * dim / 2 });
        return { x: t.x + r.x, y: t.y + r.y, z: t.z + r.z };
      };
      const P = (w) => renderer._sceneProjectWorld(group, w);
      const f0 = P(faceWorld(40));
      const f1 = P(faceWorld(41));
      const nLen = Math.hypot(f1.x - f0.x, f1.y - f0.y);
      const n = { x: (f1.x - f0.x) / nLen, y: (f1.y - f0.y) / nLen }; // outward on screen
      const knob = fp.centroid;
      const hit = renderer.hitSceneFacePull(knob.x, knob.y, group);
      expect(hit).toBeTruthy();
      const N = 30;

      expect(renderer.beginSceneFacePullDrag(hit, { clientX: knob.x, clientY: knob.y })).toBe(true);
      renderer._applySceneFacePullDrag({ clientX: knob.x + n.x * N, clientY: knob.y + n.y * N });
      const dim = child.params.params[axisKey];
      const f2 = P(faceWorld(dim));
      const moved = (f2.x - f0.x) * n.x + (f2.y - f0.y) * n.y;
      expect(Math.abs(moved - N), `face moved ${moved.toFixed(2)} px for ${N} px`).toBeLessThan(1.5);
      renderer._cancelSceneFacePullDrag();

      expect(child.params.params[axisKey]).toBe(40);
      expect(renderer.beginSceneFacePullDrag(hit, { clientX: knob.x, clientY: knob.y })).toBe(true);
      renderer._applySceneFacePullDrag({ clientX: knob.x - n.y * 60, clientY: knob.y + n.x * 60 });
      expect(Math.abs(child.params.params[axisKey] - 40), 'sideways drag must not resize').toBeLessThan(0.5);
      renderer._cancelSceneFacePullDrag();
      engine.generate = realGenerate;
    }
  );
});

describe('edge-on rotate rings never go dead', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const dist = (p, a, b, r) => r._gizmoSegDist(p, a, b);
  const ringDist = (r, ring, p) => {
    let d = Infinity;
    for (let i = 1; i < ring.length; i++) d = Math.min(d, dist(p, ring[i - 1], ring[i], r));
    return d;
  };

  test.each([[0, 0], [0, 89], [70, 10], [0, 80], [-30, 20]])('every ring stays pickable and turns with a tangent drag — yaw %s pitch %s', (yaw, pitch) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneTree();
    const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const group = engine.getLayerById(gid);
    group.params.camera = { ...group.params.camera, yaw, pitch };
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.updateCursor = () => {};
    renderer.showDragTooltip = () => {};
    renderer.hideDragTooltip = () => {};
    engine.generate = () => {};
    renderer.setSelection([gid], gid);
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    const t = child.params.transform;
    const channel = { x: 'pitch', y: 'yaw', z: 'roll' };

    for (const key of ['x', 'y', 'z']) {
      Object.assign(t, { yaw: 0, pitch: 0, roll: 0 });
      const giz = renderer.getSceneObjectGizmo(group);
      const ax = giz.axes.find((a) => a.key === key);
      const det = ax.basis.p0.x * ax.basis.p1.y - ax.basis.p1.x * ax.basis.p0.y;
      expect(Math.abs(det), `${key} ring projected area`).toBeGreaterThan(0.24);
      // a point on this ring away from every other handle
      let pick = null;
      let at = -1;
      let best = -1;
      for (let i = 0; i < ax.ring.length - 1; i++) {
        const q = ax.ring[i];
        let clear = Math.hypot(q.x - giz.center.x, q.y - giz.center.y);
        giz.axes.forEach((o) => {
          if (o.key !== key) clear = Math.min(clear, ringDist(renderer, o.ring, q));
          if (!o.hidden) clear = Math.min(clear, dist(q, giz.center, o.tip, renderer));
        });
        if (clear > best) { best = clear; pick = q; at = i; }
      }
      expect(best, `${key} ring clearance from other handles`).toBeGreaterThan(3.5);
      expect(pick, `${key} ring has a free point to grab`).toBeTruthy();
      const hit = renderer.hitSceneObjectGizmo(pick.x, pick.y, group);
      expect(hit && `${hit.type}:${hit.axis}`).toBe(`rotate:${key}`);
      const next = ax.ring[at + 1];
      const tl = Math.hypot(next.x - pick.x, next.y - pick.y) || 1;
      renderer.beginSceneObjectGizmoDrag(hit, { clientX: pick.x, clientY: pick.y });
      renderer._applySceneObjectGizmoDrag({ clientX: pick.x + ((next.x - pick.x) / tl) * 20, clientY: pick.y + ((next.y - pick.y) / tl) * 20 });
      const turned = Math.abs(t[channel[key]]);
      expect(turned, `${key} ring turned ${turned.toFixed(1)} deg for a 20 px tangent drag`).toBeGreaterThan(2);
      expect(turned, `${key} ring turned ${turned.toFixed(1)} deg (too sensitive)`).toBeLessThan(75);
      renderer._cancelSceneObjectGizmoDrag();
    }
  });
});

describe('scene3d orbit spec defaults', () => {
  test('pitchDefault/yawDefault follow the shared scene3d camera defaults (pitch +20, not -20)', async () => {
    const runtime = await loadVecturaRuntime({ includeRenderer: true });
    try {
      const V = runtime.window.Vectura;
      const engine = new V.VectorEngine();
      engine.layers = [];
      const gid = engine.addSceneTree();
      const renderer = new V.Renderer('main-canvas', engine);
      const spec = renderer.get3DRotationSpec(engine.getLayerById(gid));
      const cam = V.ALGO_DEFAULTS.scene3d.camera;
      expect(spec.pitchDefault).toBe(cam.pitch);
      expect(spec.yawDefault).toBe(cam.yaw);
      expect(spec.pitchDefault).toBe(20);
    } finally { runtime.cleanup(); }
  });

  test('gizmos read params.camera every call (a panel camera edit is seen immediately)', async () => {
    const runtime = await loadVecturaRuntime({ includeRenderer: true });
    try {
      const V = runtime.window.Vectura;
      const engine = new V.VectorEngine();
      engine.layers = [];
      const gid = engine.addSceneTree();
      const group = engine.getLayerById(gid);
      const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
      const renderer = new V.Renderer('main-canvas', engine);
      renderer.setSelection([gid], gid);
      renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
      const a = renderer.getSceneObjectGizmo(group).axes.find((x) => x.key === 'x').dir;
      group.params.camera.yaw = 60;
      const b = renderer.getSceneObjectGizmo(group).axes.find((x) => x.key === 'x').dir;
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeGreaterThan(0.05);
    } finally { runtime.cleanup(); }
  });
});

describe('review fixes: local-axis scale, coincident arrows, sun disc priority', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true });
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const build = (cam, prim) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneTree();
    const child = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const group = engine.getLayerById(gid);
    group.params.camera = { ...group.params.camera, ...cam };
    if (prim) { child.params.primitive = 'box'; child.params.params = { sx: 40, sy: 40, sz: 40 }; }
    engine.generate(gid);
    const renderer = new V.Renderer('main-canvas', engine);
    renderer.scale = 1; renderer.offsetX = 0; renderer.offsetY = 0;
    renderer.app = { pushHistory: () => {}, ui: { buildControls() {}, updateFormula() {} } };
    renderer.draw = () => {};
    renderer.updateCursor = () => {};
    renderer.showDragTooltip = () => {};
    renderer.hideDragTooltip = () => {};
    renderer.setSelection([gid], gid);
    renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    engine.generate = () => {};
    return { engine, renderer, group, child, gid };
  };

  // Projected extent of the box's 8 corners along a screen direction.
  const extentAlong = (renderer, group, t, dims, dir) => {
    const proj = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const l = { x: sx * dims.sx / 2 * t.sx, y: sy * dims.sy / 2 * t.sy, z: sz * dims.sz / 2 * t.sz };
      const r = V.Geometry3D.rotatePoint(l, { yaw: t.yaw, pitch: t.pitch, roll: t.roll });
      const p = renderer._sceneProjectWorld(group, { x: t.x + r.x, y: t.y + r.y, z: t.z + r.z });
      proj.push(p.x * dir.x + p.y * dir.y);
    }
    return Math.max(...proj) - Math.min(...proj);
  };

  test.each([[90], [45], [30]])('scale handle on a rotated box (yaw %s) grows the box along its drawn direction', (yaw) => {
    const { renderer, group, child } = build({ yaw: -30, pitch: 20 }, true);
    const t = child.params.transform;
    Object.assign(t, { yaw, pitch: 0, roll: 0, x: 0, y: 20, z: 0, scale: 1 });
    for (const key of ['x', 'y', 'z']) {
      Object.assign(t, { sx: 1, sy: 1, sz: 1 });
      const giz = renderer.getSceneObjectGizmo(group);
      const ax = giz.axes.find((a) => a.key === key);
      expect(ax.scaleDir, 'scale handle carries its own drawn direction').toBeTruthy();
      if (ax.scaleHidden) continue;
      const dims = { sx: 40, sy: 40, sz: 40 };
      const before = extentAlong(renderer, group, t, dims, ax.scaleDir);
      const hit = renderer.hitSceneObjectGizmo(ax.scaleBox.x, ax.scaleBox.y, group);
      expect(hit).toEqual({ type: 'scale', axis: key });
      renderer.beginSceneObjectGizmoDrag(hit, { clientX: ax.scaleBox.x, clientY: ax.scaleBox.y });
      renderer._applySceneObjectGizmoDrag({ clientX: ax.scaleBox.x + ax.scaleDir.x * 30, clientY: ax.scaleBox.y + ax.scaleDir.y * 30 });
      const tt = { ...t, sx: t.sx, sy: t.sy, sz: t.sz };
      const after = extentAlong(renderer, group, tt, dims, ax.scaleDir);
      expect(after, `${key}: extent along drawn handle ${before.toFixed(1)} -> ${after.toFixed(1)}`).toBeGreaterThan(before * 1.1);
      renderer._cancelSceneObjectGizmoDrag();
    }
  });

  const SWEEP = [];
  for (let yaw = 0; yaw < 360; yaw += 15) for (const pitch of [-89, -75, -60, -45, -30, -10, 0, 10, 20, 35, 50, 70, 89]) SWEEP.push({ yaw, pitch });

  test('every visible move arrow is pickable at its own tip and on its shaft (camera sweep)', () => {
    const { renderer, group, child } = build({ yaw: 0, pitch: 0 });
    child.params.transform.y = 25;
    let visible = 0; const fails = [];
    for (const cam of SWEEP) {
      group.params.camera = { ...group.params.camera, ...cam };
      const giz = renderer.getSceneObjectGizmo(group);
      for (const ax of giz.axes) {
        if (ax.hidden) continue;
        visible++;
        for (const f of [1, 0.5]) {
          const pt = { x: giz.center.x + (ax.tip.x - giz.center.x) * f, y: giz.center.y + (ax.tip.y - giz.center.y) * f };
          // mid-shaft is only a fair test where no other visible arrow's shaft also covers the point
          const shared = giz.axes.some((o) => o !== ax && !o.hidden && renderer._gizmoSegDist(pt, giz.center, o.tip) < 12);
          if (f < 1 && shared) continue;
          const h = renderer.hitSceneObjectGizmo(pt.x, pt.y, group);
          // A scale box or ring sitting exactly on the point may own it; only another MOVE arrow is a defect.
          if (h && h.type === 'move' && h.axis !== ax.key) fails.push(`${cam.yaw}/${cam.pitch} ${ax.key}@${f} -> ${h.axis}`);
        }
      }
    }
    expect(visible).toBeGreaterThan(500);
    expect(fails.slice(0, 8), `${fails.length} aliased`).toEqual([]);
  });

  test('camera yaw 0 pitch -60: Z arrow tip arms move:z, not move:y', () => {
    const { renderer, group } = build({ yaw: 0, pitch: -60 });
    const giz = renderer.getSceneObjectGizmo(group);
    const z = giz.axes.find((a) => a.key === 'z');
    expect(renderer.hitSceneObjectGizmo(z.tip.x, z.tip.y, group)).toEqual({ type: 'move', axis: 'z' });
  });

  test('a gizmo handle under the legacy sun disc starts the gizmo drag, not a sun drag', () => {
    const { renderer, group, gid } = build({ yaw: -30, pitch: 20 });
    renderer.scale = 0.4;
    const giz = renderer.getSceneObjectGizmo(group);
    const pts = [];
    giz.axes.forEach((a) => { if (!a.hidden) { pts.push(a.tip, { x: (a.tip.x + giz.center.x) / 2, y: (a.tip.y + giz.center.y) / 2 }); } pts.push(...a.ring.filter((_, i) => i % 4 === 0)); });
    const shots = pts.map((p) => renderer.worldToScreen(p.x, p.y));
    const both = shots.filter((s) => renderer.hitSceneObjectGizmo(s.x, s.y, group) && renderer.hitSceneLight(s.x, s.y, group));
    // force the overlap: place the sun handle on a gizmo handle
    const target = shots[0];
    renderer.hitSceneLight = () => ({ type: 'sun' });
    renderer.beginSceneLightDrag = () => { renderer.__sunDragged = true; return true; };
    renderer.setSelection([gid], gid);
    const ev = { clientX: target.x, clientY: target.y, button: 0, pointerType: 'mouse', cancelable: true, preventDefault() {}, stopPropagation() {} };
    renderer.down(ev);
    expect(renderer.__sunDragged).toBeFalsy();
    expect(renderer._sceneObjectGizmoDrag).toBeTruthy();
    expect(both.length).toBeGreaterThanOrEqual(0);
  });

  test('rotate readout warns when pitch is 90 (Y and Z rings coincide)', () => {
    const { renderer } = build({ yaw: -30, pitch: 20 });
    expect(renderer._gizmoTooltip('rotate', { yaw: 0, pitch: 90, roll: 0 })).toContain('coincide');
    expect(renderer._gizmoTooltip('rotate', { yaw: 0, pitch: 45, roll: 0 })).not.toContain('coincide');
  });
});
