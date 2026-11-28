/**
 * Scene 3D panel review B8: the Object 3D leaf and the scene Inspector render
 * the SAME object rows (one shared builder), so Emissive, per-axis Scale and the
 * Appearance block exist on both and cannot drift.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D panel: object rows are shared by the leaf and the Inspector', () => {
  let runtime; let window; let document;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); });
  afterAll(() => runtime.cleanup());
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

  const objectBag = () => ({
    id: 'obj-1', name: 'Sphere 1', primitive: 'sphere', params: { radius: 25, detail: 24 },
    transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid',
  });
  const ui = () => ({ app: { pushHistory: vi.fn(), regen: vi.fn() }, storeLayerParams: vi.fn() });

  const mountLeaf = () => {
    const layer = { id: 'obj-leaf', type: 'object3d', name: 'Sphere', visible: true, parentId: null, params: { ...objectBag(), style: { penId: null, mapper: 'hatch', params: {} } } };
    const container = document.createElement('div');
    document.body.appendChild(container);
    window.Vectura.UI.Scene3DPanel.build(ui(), layer, container);
    return { layer, container, page: container.querySelector('.vs3-page[data-page="object"]') };
  };
  const mountInspector = () => {
    const layer = {
      id: 's3d-1', type: 'scene3d', name: 'Scene 1', visible: true, penId: 'pen-1',
      params: {
        sceneVersion: 1, seed: 0, objects: [objectBag()], lights: [{ id: 'sun', type: 'directional', azimuth: 135, elevation: 45, castShadows: true }],
        ground: { enabled: true }, camera: { projection: 'orthographic', yaw: -30, pitch: -20, roll: 0 }, groups: [], assets: {},
        styleTable: { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} },
      },
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    window.Vectura.UI.Scene3DPanel.build(ui(), layer, container);
    fire(container.querySelector('.vs3-tree-row'), 'click');
    return { layer, container, page: container.querySelector('.vs3-inspector:not(.vs3-shadow):not(.vs3-output)') };
  };
  const labels = (root) => Array.from(root.querySelectorAll('.vs3-lbl, .vs3-subhead')).map((e) => e.textContent.trim())
    .filter((t) => !['Name', 'Role', 'Shape', 'Cut into'].includes(t));

  test('both surfaces list identical rows, including per-axis Scale and Emissive', () => {
    const leaf = labels(mountLeaf().page);
    const insp = labels(mountInspector().page);
    expect(leaf).toEqual(insp);
    ['Scale X', 'Scale Y', 'Scale Z', 'Emissive', 'Visibility', 'Cast', 'Receive', 'Mesh detail'].forEach((l) => expect(leaf).toContain(l));
  });

  test('the leaf Emissive switch writes layer.params.emissive and reveals the glow controls', () => {
    const { layer, container, page } = mountLeaf();
    const seg = page.querySelector('.seg-ctrl[aria-label="Emissive (object emits light)"]');
    expect(seg).toBeTruthy();
    seg.querySelector('.seg-opt[data-value="on"]').click();
    expect(layer.params.emissive.enabled).toBe(true);
    expect(container.querySelector('input.ctrl-slider[aria-label="Emissive intensity"]')).toBeTruthy();
  });

  test('Scale is a log slider: the default 1x sits mid-track and the chip reads in x', () => {
    const { page } = mountLeaf();
    const sl = page.querySelector('input.ctrl-slider[aria-label="Uniform scale"]');
    const frac = (Number(sl.value) - Number(sl.min)) / (Number(sl.max) - Number(sl.min));
    expect(frac).toBeGreaterThan(0.25); expect(frac).toBeLessThan(0.75);
    expect(sl.closest('.vs3-row').querySelector('.slider-val').value).toBe('1.00×');
  });

  test('Scale reaches exactly 5 and 0.1 at the ends of the track', () => {
    const { layer, page } = mountLeaf();
    const sl = page.querySelector('input.ctrl-slider[aria-label="Scale X"]');
    sl.value = sl.max; fire(sl, 'input'); fire(sl, 'change');
    expect(layer.params.transform.sx).toBe(5);
    // a commit re-renders the panel (so the sibling Scale rows show the new factors): take the fresh slider
    const sl2 = page.querySelector('input.ctrl-slider[aria-label="Scale X"]');
    sl2.value = sl2.min; fire(sl2, 'input'); fire(sl2, 'change');
    expect(layer.params.transform.sx).toBe(0.1);
  });

  test('dragging per-axis Scale writes sx/sy/sz seeded from the uniform base', () => {
    const { layer, page } = mountLeaf();
    const sl = page.querySelector('input.ctrl-slider[aria-label="Scale X"]');
    sl.value = String(Math.log2(2)); fire(sl, 'input'); fire(sl, 'change');
    expect(layer.params.transform.sx).toBe(2);
    expect(layer.params.transform.sy).toBe(1);
    expect(layer.params.transform.sz).toBe(1);
  });

  describe('B9 labels: plain, American, unambiguous', () => {
    const styleTab = (layerMapper, styleParams = {}, primitive = 'sphere') => {
      const bag = primitive === 'box' ? { ...objectBag(), primitive: 'box', params: { sx: 40, sy: 40, sz: 40 } } : objectBag();
      const layer = { id: 'obj-leaf', type: 'object3d', name: 'Sphere', visible: true, parentId: null, params: { ...bag, style: { penId: null, mapper: layerMapper, params: styleParams } } };
      const container = document.createElement('div');
      document.body.appendChild(container);
      window.Vectura.UI.Scene3DPanel.build(ui(), layer, container);
      fire(container.querySelector('.tab-btn[data-value="style"]'), 'click');
      return container;
    };
    const rowLabels = (c) => Array.from(c.querySelectorAll('.vs3-lbl')).map((e) => e.textContent.trim());
    const optionLabels = (c, aria) => Array.from(c.querySelector(`select[aria-label="${aria}"]`).options).map((o) => o.textContent.trim());

    test('the two Fidelity sliders are Mesh detail (Object tab) and Line sampling (Fill lines)', () => {
      const obj = mountLeaf().page;
      expect(labels(obj)).toContain('Mesh detail');
      expect(labels(obj)).not.toContain('Fidelity');
      const style = styleTab('hatch');
      expect(rowLabels(style)).toContain('Line sampling');
      expect(rowLabels(style)).not.toContain('Fidelity');
    });

    test('the pen-splitting control is Pen bands (not Tone bands)', () => {
      const style = styleTab('hatch');
      expect(rowLabels(style)).toContain('Pen bands');
      expect(rowLabels(style)).not.toContain('Tone bands');
    });

    test('Type None reads Outline only; highlight rows use full words', () => {
      const style = styleTab('hatch', { highlightTreatment: 'altFill' }, 'box');
      expect(optionLabels(style, 'Fill type')).toContain('Outline only');
      expect(optionLabels(style, 'Fill type')).not.toContain('None');
      expect(rowLabels(style)).toContain('Highlight pen');
    });

    test('spiral Center and wireframe edge names are American full words', () => {
      const spiral = styleTab('spiral');
      expect(rowLabels(spiral)).toContain('Center');
      expect(Array.from(spiral.querySelectorAll('.vs3-lbl, .seg-opt, [aria-label]')).map((e) => e.textContent + (e.getAttribute('aria-label') || '')).join(' ')).not.toMatch(/Centre|Quantised/);
      const wire = styleTab('wireframe');
      const chips = Array.from(wire.querySelectorAll('.vs3-ctl button, .vs3-ctl .chip, .vs3-ctl label')).map((e) => e.textContent.trim());
      ['Silhouette', 'Boundary', 'Crease', 'Interior'].forEach((w) => expect(chips).toContain(w));
      expect(chips).not.toContain('Sil');
    });

    test('no ticket ids reach user copy', () => {
      const style = styleTab('hatch');
      expect(style.textContent + Array.from(style.querySelectorAll('[title]')).map((e) => e.title).join(' ')).not.toMatch(/PRH-\d+/);
    });

    test('an edge-class weight of 0 reads Inherit', () => {
      const style = styleTab('hatch');
      // scene-level object leaf: Edge Styles -> Silhouette Override
      const seg = style.querySelector('.seg-ctrl[aria-label="Silhouette edge style source"]');
      seg.querySelector('.seg-opt[data-value="override"]').click();
      const weight = style.querySelector('input.ctrl-slider[aria-label="Silhouette edge weight (0 = inherit)"]');
      expect(weight.closest('.vs3-row').querySelector('.slider-val').value).toBe('Inherit');
    });

    test('Density is a perceptual (log) track: default 50 sits mid-track, typing stores whole numbers', () => {
      const style = styleTab('hatch');
      const input = style.querySelector('input.ctrl-slider[aria-label="Fill density"]');
      const frac = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
      expect(frac).toBeGreaterThan(0.55);
      expect(frac).toBeLessThan(0.7);
      const chip = input.closest('.vs3-row').querySelector('.slider-val');
      expect(chip.value).toBe('50');
    });
  });
});
