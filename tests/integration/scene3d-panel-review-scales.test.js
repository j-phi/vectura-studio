/**
 * Scene 3D panel review C: scales and affordances (camera section, Curves-off
 * disabling, light range infinity, light intensity max).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D panel: scales and camera', () => {
  let runtime; let window; let document;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); });
  afterAll(() => runtime.cleanup());
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

  const mountScene = (camera) => {
    const layer = {
      id: 's3d-1', type: 'scene3d', name: 'Scene 1', visible: true, penId: 'pen-1',
      params: {
        sceneVersion: 1, seed: 0,
        objects: [{ id: 'obj-1', name: 'Sphere 1', primitive: 'sphere', params: { radius: 25, detail: 24 }, transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid' }],
        lights: [{ id: 'pt', type: 'point', position: { x: 120, y: 200, z: 120 }, range: 0, intensity: 1, castShadows: true }],
        ground: { enabled: true }, camera, groups: [], assets: {},
        styleTable: { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} },
      },
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    window.Vectura.UI.Scene3DPanel.build({ app: { pushHistory: vi.fn(), regen: vi.fn() }, storeLayerParams: vi.fn() }, layer, container);
    return { layer, container };
  };
  const rowOf = (container, label) => Array.from(container.querySelectorAll('.vs3-camera .vs3-row')).find((r) => r.querySelector('.vs3-lbl') && r.querySelector('.vs3-lbl').textContent === label);
  const chip = (row) => row.querySelector('.slider-val');
  const commitChip = (row, text) => {
    const c = chip(row); c.focus(); c.value = text;
    c.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };

  test('Camera section shows the stored numbers and leaves defaults untouched', () => {
    const { layer, container } = mountScene({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0 });
    expect(chip(rowOf(container, 'Yaw')).value).toBe('-30');
    expect(chip(rowOf(container, 'Pitch')).value).toBe('20');
    expect(chip(rowOf(container, 'Roll')).value).toBe('0');
    expect(chip(rowOf(container, 'Zoom')).value).toBe('1.00×');
    expect(rowOf(container, 'Focal length')).toBeUndefined();
    expect(layer.params.camera).toEqual({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0 });
  });

  test('typing Yaw and Zoom writes params.camera; Perspective reveals focal length and distance', () => {
    const { layer, container } = mountScene({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0 });
    commitChip(rowOf(container, 'Yaw'), '45');
    expect(layer.params.camera.yaw).toBe(45);
    commitChip(rowOf(container, 'Zoom'), '2');
    expect(layer.params.camera.zoom).toBeCloseTo(2, 2);
    container.querySelector('.vs3-camera .seg-opt[data-value="perspective"]').click();
    expect(layer.params.camera.projection).toBe('perspective');
    expect(rowOf(container, 'Focal length')).toBeTruthy();
    expect(rowOf(container, 'Distance')).toBeTruthy();
  });

  test('Reset view restores the default camera', () => {
    const { layer, container } = mountScene({ projection: 'perspective', yaw: 80, pitch: -10, roll: 12, zoom: 3 });
    container.querySelector('[data-camera-reset]').click();
    expect(layer.params.camera).toMatchObject({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0, zoom: 1, cameraDistance: 620, focalLength: 520 });
  });

  test('the numbers follow the gizmo when the pointer returns', () => {
    const { layer, container } = mountScene({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0 });
    layer.params.camera.yaw = 100;
    fire(container.querySelector('.vs3-root') || container.firstElementChild, 'pointerenter');
    expect(chip(rowOf(container, 'Yaw')).value).toBe('100');
  });

  test('Smoothing and Simplify are disabled with a reason while Curves is off', () => {
    const { container } = mountScene({});
    const rows = Array.from(container.querySelectorAll('.vs3-output .vs3-row'));
    const byLabel = (l) => rows.find((r) => r.querySelector('.vs3-lbl').textContent === l);
    expect(byLabel('Smoothing').getAttribute('aria-disabled')).toBe('true');
    expect(byLabel('Simplify').getAttribute('title')).toMatch(/Turn Curves on/);
    byLabel('Curves').querySelector('input[type="checkbox"], [role="switch"], button, .sw').click();
    const after = Array.from(container.querySelectorAll('.vs3-output .vs3-row')).find((r) => r.querySelector('.vs3-lbl').textContent === 'Smoothing');
    expect(after.getAttribute('aria-disabled')).toBeNull();
  });

  test('Light range 0 reads as infinity and intensity allows the normalizer maximum', () => {
    const { container } = mountScene({});
    const lightRow = Array.from(container.querySelectorAll('.vs3-tree-row')).find((r) => /point/i.test(r.textContent));
    fire(lightRow, 'click');
    const range = container.querySelector('input.ctrl-slider[aria-label="Light range (0 = infinite)"]');
    expect(range.closest('.vs3-row').querySelector('.slider-val').value).toBe('∞');
    expect(container.querySelector('input.ctrl-slider[aria-label="Light intensity"]').max).toBe('4');
  });

  test('log sliders reach their true maximum and minimum by dragging', () => {
    const { layer, container } = mountScene({ projection: 'orthographic', yaw: -30, pitch: 20, roll: 0 });
    const zoomRow = rowOf(container, 'Zoom');
    const zr = zoomRow.querySelector('input.ctrl-slider');
    zr.value = zr.max; fire(zr, 'input'); fire(zr, 'change');
    expect(layer.params.camera.zoom).toBe(40);
    zr.value = zr.min; fire(zr, 'input'); fire(zr, 'change');
    expect(layer.params.camera.zoom).toBe(0.05);
    // a position one grid step short of the end still lands on the end
    zr.value = String(Number(zr.max) - 0.004); fire(zr, 'input'); fire(zr, 'change');
    expect(layer.params.camera.zoom).toBe(40);
  });
});
