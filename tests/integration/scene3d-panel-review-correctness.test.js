/**
 * Scene 3D panel review, group A (correctness) driven through the real panel
 * DOM and the real engine:
 *
 *   A3  Contour "Step" Auto -> Set starts from the engine's own auto spacing.
 *   A4  Scene-tree panel "+ Sun/Point/..." and "+ New Group" create real
 *       sceneLight3d / booleanGroup3d LAYERS, never inline params.lights/groups.
 *   A5  No dead in-panel "Ground" row on a tree scene.
 *   A6  No placeholder Output tab / disabled "STL import arrives in Phase 4"
 *       stub; a working "Import 3D Model..." button instead.
 *   A7  The Boolean Group Style tab mounts the shared style rows and the
 *       Operation buttons have plain-word tooltips.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D panel: correctness fixes (tree scenes)', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());

  const fire = (el, type, init = {}) => el.dispatchEvent(new window.Event(type, { bubbles: true, ...init }));
  const clickTab = (c, v) => fire(c.querySelector(`.tab-btn[data-value="${v}"]`), 'click');
  const rowByLabel = (root, text) => Array.from(root.querySelectorAll('.vs3-row'))
    .find((r) => r.querySelector('.vs3-lbl') && r.querySelector('.vs3-lbl').textContent.trim() === text);

  const mountTree = ({ objects = 0, selected = [] } = {}) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneGroup();
    const oids = [];
    for (let i = 0; i < objects; i++) oids.push(engine.addObjectToScene(gid, 'box'));
    const group = engine.getLayerById(gid);
    const renderer = { selectedLayerIds: new Set(selected.map((i) => oids[i])), setSceneSelection: () => {} };
    const ui = {
      app: { engine, renderer, pushHistory: vi.fn(), regen: vi.fn(), render: vi.fn(), setSelection: vi.fn() },
      renderLayers: vi.fn(), storeLayerParams: vi.fn(),
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    V.UI.Scene3DPanel.build(ui, group, container);
    return { engine, gid, group, oids, ui, container };
  };
  const childrenOfType = (engine, gid, type) => engine.getLayerDescendants(gid).filter((l) => l && l.type === type);

  describe('A3 contour Step starts from the engine auto spacing', () => {
    test('Auto -> Set at the default density writes 7.5 mm (hatchSpacing(50)), not 3', () => {
      const { container, group } = mountTree();
      clickTab(container, 'style');
      const sel = [...container.querySelectorAll('select')].find((s) => [...(s.options || [])].some((o) => o.value === 'contour'));
      sel.value = 'contour'; fire(sel, 'change');
      const seg = container.querySelector('.seg-ctrl[aria-label="Contour step (mm) mode"]');
      expect(seg).toBeTruthy();
      seg.querySelector('.seg-opt[data-value="set"]').click();
      expect(group.params.styleTable.scene.params.contourStep).toBe(7.5);
    });
  });

  describe('A3b Auto -> Set at high density starts at the engine auto value', () => {
    test.each([[200, 0.3], [500, 0.18]])('contour Step at density %i starts at %f mm', (density, mm) => {
      const { container, group } = mountTree();
      group.params.styleTable.scene.params.fillDensity = density;
      clickTab(container, 'style');
      const sel = [...container.querySelectorAll('select')].find((s) => [...(s.options || [])].some((o) => o.value === 'contour'));
      sel.value = 'contour'; fire(sel, 'change');
      container.querySelector('.seg-ctrl[aria-label="Contour step (mm) mode"] .seg-opt[data-value="set"]').click();
      expect(group.params.styleTable.scene.params.contourStep).toBeCloseTo(mm, 2);
    });
  });

  describe('A4 tree scenes create real light / boolean-group layers', () => {
    test.each(['directional', 'point', 'spot', 'area', 'ambient'])('"+ %s" adds a sceneLight3d layer and no inline light', (type) => {
      const { engine, gid, group, container } = mountTree({ objects: 1 });
      const before = childrenOfType(engine, gid, 'sceneLight3d').length;
      const inlineBefore = JSON.stringify(group.params.lights || []);
      const btn = container.querySelector(`.vs3-tree-addbtn[data-light="${type}"]`);
      expect(btn).toBeTruthy();
      btn.click();
      const lights = childrenOfType(engine, gid, 'sceneLight3d');
      expect(lights.length).toBe(before + 1);
      expect(lights[lights.length - 1].params.type).toBe(type);
      expect(JSON.stringify(group.params.lights || [])).toBe(inlineBefore);
    });

    // The scene panel is only mounted while the SCENE is selected (selecting
    // objects in Layers swaps in their own panel), so New Group works on the
    // scene's own object children and never reads the Layers selection.
    test('"+ New Group" with fewer than two objects creates nothing and explains a flow that works', () => {
      const { engine, gid, container } = mountTree({ objects: 1 });
      container.querySelector('.vs3-grp-new').click();
      expect(childrenOfType(engine, gid, 'booleanGroup3d').length).toBe(0);
      const text = container.querySelector('.vs3-groups').textContent;
      expect(text).toMatch(/add a second object/i);
      expect(text).toMatch(/Create boolean group/);
    });

    test('"+ New Group" on a scene with exactly two objects fuses them', () => {
      const { engine, gid, group, container, oids } = mountTree({ objects: 2 });
      container.querySelector('.vs3-grp-new').click();
      const groups = childrenOfType(engine, gid, 'booleanGroup3d');
      expect(groups.length).toBe(1);
      expect(oids.every((id) => engine.getLayerById(id).parentId === groups[0].id)).toBe(true);
      expect(group.params.groups || []).toEqual([]);
    });

    test('with three objects "+ New Group" opens a checklist and fuses only the ticked ones', () => {
      const { engine, gid, container, oids } = mountTree({ objects: 3 });
      container.querySelector('.vs3-grp-new').click();
      expect(childrenOfType(engine, gid, 'booleanGroup3d').length).toBe(0);
      const boxes = Array.from(container.querySelectorAll('.vs3-grp-pick input[type="checkbox"]'));
      expect(boxes.length).toBe(3);
      const create = container.querySelector('.vs3-grp-pick-create');
      create.click(); // nothing ticked: still nothing created
      expect(childrenOfType(engine, gid, 'booleanGroup3d').length).toBe(0);
      boxes[0].checked = true; fire(boxes[0], 'change');
      boxes[2].checked = true; fire(boxes[2], 'change');
      container.querySelector('.vs3-grp-pick-create').click();
      const groups = childrenOfType(engine, gid, 'booleanGroup3d');
      expect(groups.length).toBe(1);
      expect(engine.getLayerById(oids[0]).parentId).toBe(groups[0].id);
      expect(engine.getLayerById(oids[2]).parentId).toBe(groups[0].id);
      expect(engine.getLayerById(oids[1]).parentId).toBe(gid);
    });
  });

  describe('A5 no dead Ground row on a tree scene', () => {
    test('the in-panel tree has no Ground row (the Ground layer is the control)', () => {
      const { container } = mountTree({ objects: 1 });
      expect(container.querySelector('.vs3-tree-ground')).toBeFalsy();
    });
  });

  describe('A5b no empty Inspector on a tree scene', () => {
    test('the scene tab has no Inspector section (objects/lights/ground are layers with their own panels)', () => {
      const { container } = mountTree({ objects: 1 });
      expect(container.querySelector('.vs3-inspector:not(.vs3-shadow):not(.vs3-output):not(.vs3-camera):not(.s3p-passes)')).toBeFalsy();
    });
  });

  describe('A6 placeholders are gone', () => {
    test('no Output tab / placeholder, no disabled phase stub, a working Import 3D Model button', () => {
      const importBtn = document.createElement('button');
      importBtn.id = 'btn-import-3d';
      const spy = vi.fn();
      importBtn.addEventListener('click', spy);
      document.body.appendChild(importBtn);
      const { container } = mountTree();
      const tabs = Array.from(container.querySelectorAll('.tab-btn')).map((b) => b.dataset.value);
      expect(tabs).toEqual(['scene', 'style']);
      expect(container.textContent).not.toMatch(/later phase|Phase 4/);
      expect(container.querySelector('.vs3-shelf-btn[data-stub="import"]')).toBeFalsy();
      const btn = container.querySelector('.vs3-shelf-btn[data-import="model"]');
      expect(btn).toBeTruthy();
      expect(btn.disabled).toBe(false);
      expect(btn.getAttribute('aria-label')).toBe('Import 3D Model…');
      btn.click();
      expect(spy).toHaveBeenCalledTimes(1);
      document.body.removeChild(importBtn);
    });
  });

  describe('A7 boolean group Style tab', () => {
    const mountBoolean = () => {
      const t = mountTree({ objects: 2 });
      const gid = t.engine.createBooleanGroupFromSelection(t.oids);
      const layer = t.engine.getLayerById(gid);
      const container = document.createElement('div');
      document.body.appendChild(container);
      V.UI.Scene3DPanel.build(t.ui, layer, container);
      return { ...t, layer, container };
    };

    test('operation buttons carry readable tooltips', () => {
      const { container } = mountBoolean();
      const seg = container.querySelector('.seg-ctrl[aria-label="Boolean operation"]');
      const titles = Array.from(seg.querySelectorAll('.seg-opt')).map((b) => b.title);
      expect(titles).toEqual(['Union: fuse the shapes into one', 'Subtract: cut the later shapes out of the first', 'Intersect: keep only where the shapes overlap']);
    });

    test('a fused Hatch group gets Density, Angle and the Stroke rows', () => {
      const { container, layer } = mountBoolean();
      clickTab(container, 'style');
      const sel = container.querySelector('select[aria-label="Fused fill type"]');
      sel.value = 'hatch'; fire(sel, 'change');
      const density = container.querySelector('input.ctrl-slider[aria-label="Fill density"]');
      expect(density).toBeTruthy();
      density.value = String(Math.log2(80)); fire(density, 'input'); fire(density, 'change');
      expect(layer.params.style.params.fillDensity).toBe(80);
      const angle = container.querySelector('.mp-dial[data-dial-param="fillAngle"]');
      expect(angle).toBeTruthy();
      expect(angle.getAttribute('aria-valuenow')).toBe('45');
      expect(angle.closest('.mp-dial-row').querySelector('input[type="range"]').value).toBe('45');
      expect(container.textContent).toMatch(/Stroke/);
      expect(container.textContent).toMatch(/Highlight/);
    });
  });
});
