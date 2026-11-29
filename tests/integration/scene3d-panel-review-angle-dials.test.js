/**
 * Scene 3D panel review (items A1/A2): one Angle convention on every surface
 * and dials that reach their descriptor's full range.
 *
 *   - The numeric field of every fillAngle dial shows the STORED value
 *     (default 45), never a dial-space value; typing 0 stores 0. Only the hand
 *     is drawn 90 degrees ahead (stored 0 = east, dial 0 = up).
 *   - Range-limited dials (Cross angle 10..170, Slice Tilt -180..180) pass
 *     their min/max to the dial so the whole range is reachable.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const fixtureParams = (overrides = {}) => ({
  sceneVersion: 1, seed: 0, posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0,
  objects: [], lights: [{ id: 'sun', type: 'directional', azimuth: 135, elevation: 45, castShadows: true }],
  ground: { enabled: true }, backdrop: { enabled: false },
  camera: { projection: 'orthographic', yaw: -30, pitch: -20, roll: 0, cameraDistance: 620, focalLength: 520, zoom: 1 },
  groups: [], assets: {},
  styleTable: { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} },
  ...overrides,
});
const fixtureObject = (n) => ({
  id: `obj-${n}`, name: `Box ${n}`, primitive: 'box', params: { sx: 40, sy: 40, sz: 40 },
  transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid',
});

describe('Scene3D panel: angle dials share one convention and reach their full range', () => {
  let runtime; let window; let document;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); });
  afterAll(() => runtime.cleanup());

  const fire = (el, type, init = {}) => el.dispatchEvent(new window.Event(type, { bubbles: true, ...init }));
  const clickTab = (c, v) => fire(c.querySelector(`.tab-btn[data-value="${v}"]`), 'click');
  const key = (el, k) => { const ev = new window.Event('keydown', { bubbles: true, cancelable: true }); ev.key = k; el.dispatchEvent(ev); };

  const mountLeaf = (mapper = 'hatch', styleParams = {}) => {
    const { UI } = window.Vectura;
    const layer = {
      id: 'obj-leaf', type: 'object3d', name: 'Box', visible: true, parentId: null,
      params: {
        primitive: 'box', params: { sx: 40, sy: 40, sz: 40 },
        transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid',
        style: { penId: null, mapper, params: { ...styleParams } },
      },
    };
    const ui = { app: { pushHistory: vi.fn(), regen: vi.fn() }, storeLayerParams: vi.fn() };
    const container = document.createElement('div');
    document.body.appendChild(container);
    UI.Scene3DPanel.build(ui, layer, container);
    return { layer, container };
  };
  const mountGroupObjectScope = () => {
    const { UI } = window.Vectura;
    const layer = { id: 's3d-1', type: 'scene3d', name: 'Scene 1', visible: true, penId: 'pen-1', params: fixtureParams({ objects: [fixtureObject(1)] }) };
    const ui = { app: { pushHistory: vi.fn(), regen: vi.fn() }, storeLayerParams: vi.fn() };
    const container = document.createElement('div');
    document.body.appendChild(container);
    UI.Scene3DPanel.build(ui, layer, container);
    fire(container.querySelector('.vs3-tree-row'), 'click');
    return { layer, container };
  };
  const setMapper = (container, mapper) => {
    const sel = [...container.querySelectorAll('select')].find((s) => [...(s.options || [])].some((o) => o.value === 'contour'));
    sel.value = mapper; fire(sel, 'change');
  };
  const dialOf = (container, aria) => container.querySelector(`input.angle-inp[aria-label="${aria} (degrees)"]`).closest('.angle-ctrl').querySelector('svg.angle-dial');
  const needleOf = (container) => container.querySelector('.angle-ctrl line.dial-needle');
  const typeAngle = (container, aria, text) => {
    const input = container.querySelector(`input.angle-inp[aria-label="${aria} (degrees)"]`);
    input.value = text; key(input, 'Enter');
  };

  test('leaf: the numeric field shows the stored angle (45 by default) and typing 0 stores 0', () => {
    const { container, layer } = mountLeaf('hatch');
    clickTab(container, 'style');
    const input = container.querySelector('input.angle-inp');
    expect(input.value).toBe('45');
    typeAngle(container, 'Fill angle', '0');
    expect(layer.params.style.params.fillAngle).toBe(0);
  });

  const handOf = (c) => { const n = needleOf(c); return [Number(n.getAttribute('x2')) - 19, Number(n.getAttribute('y2')) - 19]; };
  const storedStyle = (layer) => (layer.params.styleTable.byObject['obj-1'] || { params: {} }).params;

  test('leaf and scene Style tab agree: same stored value, same hand direction', () => {
    const leaf = mountLeaf('hatch', { fillAngle: 0 });
    clickTab(leaf.container, 'style');
    const leafHand = handOf(leaf.container);
    const leafValue = leaf.container.querySelector('input.angle-inp').value;
    const scene = mountGroupObjectScope();
    clickTab(scene.container, 'style');
    setMapper(scene.container, 'hatch');
    typeAngle(scene.container, 'Hatch angle', '0');
    expect(storedStyle(scene.layer).fillAngle).toBe(0);
    expect(leafValue).toBe('0');
    expect(scene.container.querySelector('input.angle-inp').value).toBe('0');
    const [sx, sy] = handOf(scene.container);
    // stored 0 = hatch runs east -> hand points right (+x, ~0 y), on both surfaces
    expect(leafHand[0]).toBeGreaterThan(10); expect(Math.abs(leafHand[1])).toBeLessThan(1);
    expect(sx).toBeCloseTo(leafHand[0], 3); expect(sy).toBeCloseTo(leafHand[1], 3);
  });

  test('Cross angle dial reports its 10..170 domain and Arrow keys stay inside it', () => {
    const { container, layer } = mountGroupObjectScope();
    clickTab(container, 'style');
    setMapper(container, 'crosshatch');
    expect(dialOf(container, 'Crosshatch angle delta').getAttribute('aria-valuemin')).toBe('10');
    expect(dialOf(container, 'Crosshatch angle delta').getAttribute('aria-valuemax')).toBe('170');
    for (let i = 0; i < 100; i++) key(dialOf(container, 'Crosshatch angle delta'), 'ArrowRight');
    expect(storedStyle(layer).crossAngleDelta).toBe(170);
    for (let i = 0; i < 200; i++) key(dialOf(container, 'Crosshatch angle delta'), 'ArrowLeft');
    expect(storedStyle(layer).crossAngleDelta).toBe(10);
  });

  test('Slice Tilt dial reaches negative values (-180..180)', () => {
    const { container, layer } = mountGroupObjectScope();
    clickTab(container, 'style');
    setMapper(container, 'contourSlice');
    expect(dialOf(container, 'Slice plane tilt').getAttribute('aria-valuemin')).toBe('-180');
    expect(dialOf(container, 'Slice plane tilt').getAttribute('aria-valuemax')).toBe('180');
    key(dialOf(container, 'Slice plane tilt'), 'ArrowLeft');
    key(dialOf(container, 'Slice plane tilt'), 'ArrowLeft');
    expect(storedStyle(layer).sliceTilt).toBe(-2);
  });
});
