const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/*
 * 3D review (layers unit) — Add Layer chooser, Insert menu 3D entries, scene-tree
 * drag guards, same-kind range select, and Duplicate rules for scene children.
 */

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

const makeDragEventFactory = (window) => (type, clientY = 0) => {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  e.dataTransfer = {
    effectAllowed: 'move', dropEffect: 'move',
    setData() {}, getData() { return ''; }, clearData() {},
  };
  Object.defineProperty(e, 'clientY', { value: clientY });
  return e;
};

const boot = async () => {
  const runtime = await loadVecturaRuntime({
    includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true,
  });
  const { window } = runtime;
  window.app = new window.Vectura.App();
  await waitForUi();
  window.app.engine.layers = [];
  return { runtime, window, app: window.app, engine: window.app.engine };
};

const select = (app, id) => {
  app.renderer.setSelection([id], id);
  app.engine.setActiveLayerId(id);
  app.ui.renderLayers();
};

const dragTo = (window, document, srcId, tgtId, y = 90) => {
  const make = makeDragEventFactory(window);
  const src = document.querySelector(`[data-lvl-id="${srcId}"]`);
  const tgt = document.querySelector(`[data-lvl-id="${tgtId}"]`);
  tgt.getBoundingClientRect = () => ({ top: 0, left: 0, height: 100, width: 200, right: 200, bottom: 100 });
  src.dispatchEvent(make('dragstart'));
  tgt.dispatchEvent(make('dragover', y));
  tgt.dispatchEvent(make('drop', y));
  src.dispatchEvent(make('dragend'));
};

describe('layers panel — 3D scene UX', () => {
  let ctx;
  afterEach(() => { ctx?.runtime?.cleanup?.(); ctx = null; });

  test('Add Layer > Algorithm Layer click offers the chooser instead of inserting a layer', async () => {
    ctx = await boot();
    const { window, app, engine } = ctx;
    const { document } = window;
    const before = engine.layers.length;
    document.getElementById('btn-add-layer').click();
    const parent = document.querySelector('#layer-add-menu [data-add="algo-parent"]');
    parent.click();
    expect(engine.layers.length).toBe(before);
    const sub = document.getElementById('lvl-algo-submenu');
    expect(sub.style.display).toBe('block');
    expect(sub.querySelectorAll('.algo-group-div').length).toBeGreaterThan(1);
    // Picking a row from the chooser still adds exactly that layer.
    sub.querySelector('[data-algo-type="scene3d"]').click();
    expect(engine.layers.some((l) => l.type === 'scene3d')).toBe(true);
    void app;
  });

  test('Insert menu carries 3D Scene, Object, Light, Boolean group and Import 3D Model', async () => {
    ctx = await boot();
    const { window, app, engine } = ctx;
    const { document } = window;
    ['btn-insert-scene3d', 'btn-insert-3d-object', 'btn-insert-3d-light',
      'btn-insert-3d-boolean', 'btn-insert-import-3d'].forEach((id) => {
      expect(document.getElementById(id), id).toBeTruthy();
    });
    // The File entry stays.
    expect(document.getElementById('btn-import-3d')).toBeTruthy();
    // Scene-only entries are disabled until a scene is selected.
    app.ui.syncInsertMenu3d();
    expect(document.getElementById('btn-insert-3d-object').disabled).toBe(true);
    expect(document.getElementById('btn-insert-3d-light').disabled).toBe(true);

    document.getElementById('btn-insert-scene3d').click();
    const scene = engine.layers.find((l) => l.type === 'scene3d' && l.isGroup);
    expect(scene).toBeTruthy();
    expect(app.renderer.selectedLayerId).toBe(scene.id);
    app.ui.syncInsertMenu3d();
    expect(document.getElementById('btn-insert-3d-object').disabled).toBe(false);

    const kids = () => engine.getLayerDescendants(scene.id);
    const objs0 = kids().filter((l) => l.type === 'object3d').length;
    const lights0 = kids().filter((l) => l.type === 'sceneLight3d').length;
    select(app, scene.id);
    document.getElementById('btn-insert-3d-object').click();
    select(app, scene.id);
    document.getElementById('btn-insert-3d-light').click();
    expect(kids().filter((l) => l.type === 'object3d').length).toBe(objs0 + 1);
    expect(kids().filter((l) => l.type === 'sceneLight3d').length).toBe(lights0 + 1);

    // Boolean group needs two objects selected.
    const objIds = kids().filter((l) => l.type === 'object3d').map((l) => l.id);
    app.ui.syncInsertMenu3d();
    expect(document.getElementById('btn-insert-3d-boolean').disabled).toBe(true);
    objIds.slice(0, 2).forEach((id) => app.renderer.setSelection(objIds.slice(0, 2), id));
    app.ui.syncInsertMenu3d();
    expect(document.getElementById('btn-insert-3d-boolean').disabled).toBe(false);
    document.getElementById('btn-insert-3d-boolean').click();
    expect(kids().some((l) => l.type === 'booleanGroup3d')).toBe(true);

    // Import proxies to the File handler's file input.
    let clicked = 0;
    document.getElementById('file-import-3d').click = () => { clicked += 1; };
    document.getElementById('btn-insert-import-3d').click();
    expect(clicked).toBe(1);
  });

  test('opening Insert from the keyboard refreshes the 3D entries; ambient copies are not turned', async () => {
    ctx = await boot();
    const { window, app, engine } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    select(app, gid);
    const trigger = document.getElementById('btn-menu-insert');
    expect(document.getElementById('btn-insert-3d-object').disabled).toBe(true);
    trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(document.getElementById('btn-insert-3d-object').disabled).toBe(false);
    trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const amb = engine.addLightToScene(gid, 'ambient');
    const [copy] = app.ui.duplicateLayers([engine.getLayerById(amb)]);
    expect(copy.params.azimuth).toBe(engine.getLayerById(amb).params.azimuth);
  });

  test('a light or the ground cannot be dragged out of its scene; an object cannot either', async () => {
    ctx = await boot();
    const { window, engine, app } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    const flat = engine.addLayer('wavetable');
    const kids = engine.getLayerDescendants(gid);
    const light = kids.find((l) => l.type === 'sceneLight3d');
    const ground = kids.find((l) => l.type === 'sceneGround3d');
    const obj = kids.find((l) => l.type === 'object3d');
    app.ui.renderLayers();
    await waitForUi();
    [light, ground, obj].forEach((l) => {
      dragTo(window, document, l.id, flat, 90);
      expect(engine.getLayerById(l.id).parentId, l.type).toBe(gid);
    });
  });

  test('dropping an object into another scene re-parents it and both scenes re-render', async () => {
    ctx = await boot();
    const { window, engine, app } = ctx;
    const { document } = window;
    const a = engine.addSceneTree();
    const b = engine.addSceneTree();
    const objA = engine.getLayerDescendants(a).find((l) => l.type === 'object3d');
    const objB = engine.getLayerDescendants(b).find((l) => l.type === 'object3d');
    engine.generate(a); engine.generate(b);
    const ownedPaths = (gid, oid) => (engine.getLayerById(gid).scenePaths || [])
      .filter((p) => p?.meta?.sceneTarget?.objectId === oid).length;
    expect(ownedPaths(a, objA.id)).toBeGreaterThan(0);
    app.ui.renderLayers();
    await waitForUi();
    dragTo(window, document, objA.id, objB.id, 90);
    expect(engine.getLayerById(objA.id).parentId).toBe(b);
    expect(ownedPaths(b, objA.id)).toBeGreaterThan(0);
    expect(ownedPaths(a, objA.id)).toBe(0);
  });

  test('Shift-click range inside a scene keeps to the anchor kind', async () => {
    ctx = await boot();
    const { window, engine, app } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    const o2 = engine.addObjectToScene(gid, 'box');
    const o3 = engine.addObjectToScene(gid, 'box');
    app.ui.renderLayers();
    await waitForUi();
    const kids = engine.getLayerDescendants(gid);
    const objs = kids.filter((l) => l.type === 'object3d').map((l) => l.id);
    const order = app.ui.layerListOrder;
    const objsInOrder = order.filter((id) => objs.includes(id));
    const first = objsInOrder[0];
    const last = objsInOrder[objsInOrder.length - 1];
    select(app, first);
    app.ui.lastLayerClickId = first;
    document.querySelector(`[data-lvl-id="${last}"]`).dispatchEvent(
      new window.MouseEvent('click', { bubbles: true, shiftKey: true }));
    const picked = [...app.renderer.selectedLayerIds];
    expect(picked.length).toBeGreaterThanOrEqual(3);
    picked.forEach((id) => expect(engine.getLayerById(id).type).toBe('object3d'));
    void o2; void o3;
  });

  test('Ground has no Duplicate; duplicating a light or object offsets the copy', async () => {
    ctx = await boot();
    const { window, engine, app } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    const kids = engine.getLayerDescendants(gid);
    const light = kids.find((l) => l.type === 'sceneLight3d');
    const ground = kids.find((l) => l.type === 'sceneGround3d');
    const obj = kids.find((l) => l.type === 'object3d');
    app.ui.renderLayers();
    await waitForUi();
    const dupBtn = (id) => [...document.querySelectorAll(`[data-lvl-id="${id}"] .lvl-ab`)]
      .find((b) => /Duplicate/.test(b.title));
    expect(dupBtn(ground.id)).toBeFalsy();
    expect(dupBtn(obj.id)).toBeTruthy();

    const grounds0 = engine.layers.filter((l) => l.type === 'sceneGround3d').length;
    app.ui.duplicateLayers([ground]);
    expect(engine.layers.filter((l) => l.type === 'sceneGround3d').length).toBe(grounds0);

    const [objCopy] = app.ui.duplicateLayers([obj]);
    expect(objCopy.params.transform.x).not.toBe(obj.params.transform.x);
    const [lightCopy] = app.ui.duplicateLayers([light]);
    expect(lightCopy.params.azimuth).not.toBe(light.params.azimuth);
    // The row button takes the same path.
    dupBtn(obj.id).click();
    const copies = engine.layers.filter((l) => l.type === 'object3d' && /Copy/.test(l.name));
    expect(copies.length).toBe(2);
    expect(new Set(copies.map((c) => c.params.transform.x)).size).toBeGreaterThan(0);
    expect(copies.every((c) => c.params.transform.x !== obj.params.transform.x)).toBe(true);
  });

  test('Ungroup on a 3D Scene is refused and leaves the tree intact', async () => {
    ctx = await boot();
    const { engine, app } = ctx;
    const gid = engine.addSceneTree();
    const n = engine.layers.length;
    app.renderer.setSelection([gid], gid);
    app.ui.ungroupSelection();
    expect(engine.layers.length).toBe(n);
    expect(engine.getLayerById(gid)).toBeTruthy();
    expect(engine.getLayerDescendants(gid).length).toBeGreaterThan(0);
  });
});
