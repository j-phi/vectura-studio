const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Swapping a layer's algorithm to "Scene 3D" (docked Algorithm dropdown, or the
 * context-bar "Switch algorithm" pill — both fire `#generator-module` change) must
 * build exactly what Add Layer -> 3D Scene builds: a scene GROUP with object3d +
 * sceneLight3d + sceneGround3d children. Before the fix it left a legacy monolith
 * (isGroup:false, inline objects/lights/ground, seed 0, no seedMode).
 */
describe('swapping a layer to 3D Scene builds a scene TREE (parity with Add Layer)', () => {
  let rt, window, document, app;

  beforeEach(async () => {
    rt = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = rt);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterEach(() => { rt?.cleanup?.(); rt = null; });

  const swap = (type) => {
    const select = document.getElementById('generator-module');
    select.value = type;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const shape = (e) => e.layers.map((l) => [l.type, !!l.isGroup, l.containerRole || null]);
  const types = () => app.engine.layers.map((l) => l.type);
  // paramStates is the parked per-algorithm param memory (lets a swap back restore
  // the user's old tuning); it is not part of what a layer renders.
  const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (
    ['id', 'parentId', 'name', 'seed', 'updatedAt', 'createdAt', 'activeLayerId', 'paramStates'].includes(k) ? undefined : x)));
  // Add Layer in the app is followed by a regen; do the same so both sides are normalized alike.
  const freshTree = () => {
    app.engine.addLayer('scene3d');
    app.regen();
    app.ui.renderLayers();
    app.ui.buildControls();
  };

  test.each(['flowfield', 'rings', 'topoform', 'polyhedron', 'wavetable', 'text'])(
    '%s -> scene3d matches a fresh Add Layer tree',
    (src) => {
      freshTree();
      const freshShape = shape(app.engine);
      const freshLayers = app.engine.exportState().layers;
      const freshMode = app.engine.layers[0].params.seedMode;
      app.engine.layers.length = 0;

      const id = app.engine.addLayer(src);
      app.engine.activeLayerId = id;
      app.ui.renderLayers();
      app.ui.buildControls();
      swap('scene3d');

      expect(shape(app.engine)).toEqual(freshShape);
      const grp = app.engine.getLayerById(id);
      expect(grp.isGroup && grp.containerRole === 'scene' && grp.groupType === 'scene').toBe(true);
      expect(grp.params.objects).toEqual([]);
      expect(grp.params.lights).toEqual([]);
      expect(grp.params.ground).toEqual({ enabled: false });
      expect(freshMode).toBeDefined();
      expect(grp.params.seedMode).toBe(freshMode);
      expect(grp.name).toMatch(/^3D Scene \d+$/);
      expect(app.engine.layers.filter((l) => l.parentId === id).map((l) => l.type))
        .toEqual(['object3d', 'sceneLight3d', 'sceneGround3d']);
      // Same serialized content as a fresh tree (ids / names / seeds aside).
      expect(strip(app.engine.exportState().layers)).toEqual(strip(freshLayers));
    },
  );

  test('only that layer converts; id, parent and z-order are kept; sibling untouched', () => {
    app.engine.addLayer('rings');
    const f = app.engine.addLayer('flowfield');
    app.engine.addLayer('wavetable');
    app.engine.activeLayerId = f;
    app.ui.buildControls();
    swap('scene3d');
    expect(types()).toEqual(['rings', 'scene3d', 'object3d', 'sceneLight3d', 'sceneGround3d', 'wavetable']);
    expect(app.engine.layers[1].id).toBe(f);
  });

  test('a layer inside a plain group stays in that group', () => {
    const f = app.engine.addLayer('flowfield');
    const g = app.engine.addLayer('rings');
    app.engine.getLayerById(f).parentId = null;
    const grp = app.engine.getLayerById(g);
    grp.isGroup = true; grp.containerRole = 'group'; grp.type = 'group';
    app.engine.getLayerById(f).parentId = g;
    app.engine.activeLayerId = f;
    app.ui.buildControls();
    swap('scene3d');
    expect(app.engine.getLayerById(f).parentId).toBe(g);
    expect(app.engine.getLayerById(f).isGroup).toBe(true);
  });

  test('source pen moves onto the object child; the group gets the default pen', () => {
    const pens = window.Vectura.SETTINGS.pens;
    const id = app.engine.addLayer('flowfield');
    const src = app.engine.getLayerById(id);
    const srcPen = pens[1] ? pens[1].id : src.penId;
    src.penId = srcPen;
    src.color = '#ff0000';
    src.strokeWidth = 1.5;
    app.engine.activeLayerId = id;
    app.ui.buildControls();
    swap('scene3d');
    const child = app.engine.layers.find((l) => l.parentId === id && l.type === 'object3d');
    expect(child.color).toBe('#ff0000');
    expect(child.strokeWidth).toBe(1.5);
    expect(child.penId).toBe(srcPen);
    expect(app.engine.getLayerById(id).penId).toBe(pens[0].id);
    expect(app.engine.getLayerById(id).color).not.toBe('#ff0000');
    expect(app.engine.getLayerById(id).strokeWidth).not.toBe(1.5);
  });

  test('stale paramStates.scene3d is dropped (no stored monolith resurrected)', () => {
    const id = app.engine.addLayer('flowfield');
    const l = app.engine.getLayerById(id);
    l.paramStates = { scene3d: { objects: [{ id: 'stale' }], lights: [{ id: 'x' }] } };
    app.engine.activeLayerId = id;
    app.ui.buildControls();
    swap('scene3d');
    expect(l.params.objects).toEqual([]);
    expect(l.paramStates.scene3d).toBeUndefined();
  });

  test('one history step: undo restores the source layer exactly; redo re-applies', () => {
    app.engine.addLayer('rings');
    const f = app.engine.addLayer('flowfield');
    app.engine.activeLayerId = f;
    app.ui.buildControls();
    const before = JSON.stringify(strip(app.engine.exportState().layers));
    const depth = app.history.length;
    swap('scene3d');
    expect(app.history.length).toBe(depth + 1);
    const after = types();
    expect(after).toContain('object3d');
    app.undo();
    expect(types()).toEqual(['rings', 'flowfield']);
    expect(JSON.stringify(strip(app.engine.exportState().layers))).toBe(before);
    app.redo();
    expect(types()).toEqual(after);
    // Export -> import keeps the tree.
    app.engine.importState(JSON.parse(JSON.stringify(app.engine.exportState())));
    expect(types()).toEqual(after);
  });

  test('reverse guard: swapping a scene GROUP or a scene child to another algorithm is a no-op', () => {
    const gid = app.engine.addLayer('scene3d');
    const snapshot = () => JSON.stringify(strip(app.engine.exportState().layers));
    app.engine.activeLayerId = gid;
    app.ui.buildControls();
    const before = snapshot();
    const undoDepth = () => app.history.length;
    const histBefore = undoDepth();
    const select = document.getElementById('generator-module');
    expect(select.disabled).toBe(true);
    swap('rings');
    expect(snapshot()).toBe(before);
    expect(app.engine.getLayerById(gid).type).toBe('scene3d');
    expect(select.value).toBe('scene3d');

    const objId = app.engine.layers.find((l) => l.type === 'object3d').id;
    app.engine.activeLayerId = objId;
    app.ui.buildControls();
    expect(document.getElementById('generator-module').disabled).toBe(true);
    swap('rings');
    expect(snapshot()).toBe(before);
    expect(undoDepth()).toBe(histBefore);
  });
});
