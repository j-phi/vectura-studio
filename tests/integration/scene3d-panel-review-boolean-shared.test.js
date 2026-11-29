/**
 * Panel follow-up: boolean group style/role/status behavior, shared wording
 * constants (cast shadow, inherit pen), and the greyed Stroke Fill value.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D panel: boolean group and shared wording', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const clickTab = (c, v) => fire(c.querySelector(`.tab-btn[data-value="${v}"]`), 'click');
  const rowByLabel = (root, text) => Array.from(root.querySelectorAll('.vs3-row'))
    .find((r) => r.querySelector('.vs3-lbl') && r.querySelector('.vs3-lbl').textContent.trim() === text);

  const mountTree = (objects = 2) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneGroup();
    const oids = [];
    for (let i = 0; i < objects; i++) oids.push(engine.addObjectToScene(gid, 'box'));
    const ui = { app: { engine, renderer: { selectedLayerIds: new Set(), setSceneSelection: () => {} }, pushHistory: vi.fn(), regen: vi.fn(), render: vi.fn(), setSelection: vi.fn() }, renderLayers: vi.fn(), storeLayerParams: vi.fn() };
    return { engine, gid, oids, ui };
  };
  const mount = (ui, layer) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    V.UI.Scene3DPanel.build(ui, layer, container);
    return container;
  };
  const mountBoolean = () => {
    const t = mountTree(2);
    const bid = t.engine.createBooleanGroupFromSelection(t.oids);
    const layer = t.engine.getLayerById(bid);
    return { ...t, layer, container: mount(t.ui, layer) };
  };

  test('a deliberate Type pick on a fused group marks the style as user-set', () => {
    const { container, layer } = mountBoolean();
    clickTab(container, 'style');
    const sel = container.querySelector('select[aria-label="Fused fill type"]');
    sel.value = 'wireframe'; fire(sel, 'change');
    expect(layer.params.style.mapper).toBe('wireframe');
    expect(layer.params.style.params.userSet).toBe(true);
  });

  test('a deliberate pen pick on a fused group marks the style as user-set', () => {
    const { container, layer } = mountBoolean();
    clickTab(container, 'style');
    const pen = container.querySelector('select[aria-label="Fused style pen"]');
    pen.value = ''; fire(pen, 'change');
    expect(layer.params.style.params.userSet).toBe(true);
  });

  test('Role is replaced by "Roles apply to Subtract" when the group is not Subtract', () => {
    const t = mountTree(2);
    const bid = t.engine.createBooleanGroupFromSelection(t.oids);
    const bl = t.engine.getLayerById(bid);
    bl.params.op = 'union';
    const objContainer = mount(t.ui, t.engine.getLayerById(t.oids[1]));
    expect(objContainer.querySelector('[aria-label="CSG role (solid or hole)"]')).toBeFalsy();
    expect(objContainer.textContent).toContain('Roles apply to Subtract');
    bl.params.op = 'subtract';
    const again = mount(t.ui, t.engine.getLayerById(t.oids[1]));
    expect(again.querySelector('[aria-label="CSG role (solid or hole)"]')).toBeTruthy();
  });

  test.each([
    ['empty', 'subtract', 'The subtraction removes everything — showing the shapes uncarved.'],
    ['empty', 'intersect', 'The intersection removes everything — showing the shapes uncarved.'],
    ['budget', 'subtract', 'This shape is too detailed to combine — showing the shapes uncarved.'],
  ])('booleanStatus %s with %s shows its notice', (status, op, text) => {
    const t = mountTree(2);
    const bid = t.engine.createBooleanGroupFromSelection(t.oids);
    const layer = t.engine.getLayerById(bid);
    layer.params.op = op;
    layer.booleanStatus = status;
    const c = mount(t.ui, layer);
    expect(c.querySelector('.vs3-bool-status').textContent).toBe(text);
  });

  test.each(['ok', 'draft', undefined])('booleanStatus %s shows nothing', (status) => {
    const t = mountTree(2);
    const bid = t.engine.createBooleanGroupFromSelection(t.oids);
    const layer = t.engine.getLayerById(bid);
    layer.booleanStatus = status;
    const c = mount(t.ui, layer);
    expect(c.querySelector('.vs3-bool-status').textContent).toBe('');
  });

  test('Cast shadow reads On | Off like the context bar (null reads On)', () => {
    const t = mountTree(1);
    const c = mount(t.ui, t.engine.getLayerById(t.oids[0]));
    const seg = c.querySelector('.seg-ctrl[aria-label="Object casts shadow"]');
    const labels = Array.from(seg.querySelectorAll('.seg-opt')).map((b) => b.textContent);
    expect(labels).toEqual(['On', 'Off']);
    expect(seg.querySelector('.seg-opt.active, .seg-opt[aria-pressed="true"]').dataset.value).toBe('on');
    seg.querySelector('.seg-opt[data-value="off"]').click();
    expect(t.engine.getLayerById(t.oids[0]).params.shadow.enabled).toBe(false);
  });

  test('the inherit pen option uses the shared wording', () => {
    const t = mountTree(1);
    const c = mount(t.ui, t.engine.getLayerById(t.oids[0]));
    clickTab(c, 'style');
    const pen = c.querySelector('select[aria-label="Style pen"]');
    expect(pen.options[0].text).toBe(V.SCENE_PEN_INHERIT);
  });

  test('Stroke Fill shows no stale "Spiral" while it is greyed', () => {
    const t = mountTree(1);
    const c = mount(t.ui, t.engine.getLayerById(t.oids[0]));
    clickTab(c, 'style');
    const row = rowByLabel(c, 'Stroke Fill');
    expect(row.classList.contains('is-disabled')).toBe(true);
    const sel = row.querySelector('select');
    expect(sel.options[sel.selectedIndex].text).not.toBe('Spiral');
  });
});
