/**
 * Per-object "Receive shadow" (Auto / On / Off) on every surface: the context-bar
 * Shadow flyout ("This object"), the Object 3D panel (leaf + Inspector) and the
 * Boolean group panel. All write the same `shadow.receive` field (null / true /
 * false), Auto shows the state it resolves to, and the stored value drives the
 * real renderer (a box under a sphere only gets the shadow when it receives).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

const FULL_STACK = {
  includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
};
const nextFrames = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe('Receive shadow — flyout, Object panel and Boolean group panel', () => {
  let runtime, window, document, V, app, CB, render;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    V = window.Vectura;
    window.app = new V.App();
    app = window.app;
    app.maxHistory = 100000;
    CB = V.UI.ContextBar;
    render = S.makeRender(V);
    await nextFrames();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const rowCtl = (root, label, sel) => {
    const row = Array.from(root.querySelectorAll(sel.row)).find((r) => (r.querySelector(sel.lbl) || {}).textContent === label);
    return row ? row.querySelector(sel.ctl) : null;
  };
  const FLY = { row: '.ctxbar-fly-row', lbl: '.ctxbar-fly-label', ctl: '.ctxbar-fly-ctl' };
  const PNL = { row: '.vs3-row', lbl: '.vs3-lbl', ctl: '.vs3-ctl' };
  const seg = (ctl, v) => ctl.querySelector(`.seg-opt[data-value="${v}"]`);
  const active = (ctl) => (ctl.querySelector('.seg-opt.active, .seg-opt[aria-checked="true"], .seg-opt[aria-pressed="true"]') || {}).dataset;
  const toggles = (layer) => V.Scene3D.ShadowReceive.resolveToggles(V.Scene3D.Params.normalizeParams(JSON.parse(JSON.stringify(layer.params))));

  const sceneParams = (shadow) => ({
    sceneVersion: 1, seed: 1, posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0,
    objects: [S.box('receiver'), S.sphere('caster')], lights: [S.SUN],
    ground: { enabled: false }, backdrop: { enabled: false }, camera: { ...S.CAMERA }, groups: [], assets: {},
    styleTable: { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} },
    shadow,
  });

  const openFlyout = (objectIds, shadow = {}) => {
    app.engine.layers = app.engine.layers.filter((l) => l.type !== 'scene3d');
    const scene = new V.Layer(`scene-recv-${Math.random()}`, 'scene3d', 'Scene');
    scene.params = { ...scene.params, ...sceneParams({ ...scene.params.shadow, ...shadow }) };
    app.engine.layers.push(scene);
    app.engine.activeLayerId = scene.id;
    app.engine.generate(scene.id);
    app.renderer.setSelection([scene.id], scene.id);
    app.renderer.setSceneSelection({ layerId: scene.id, mode: 'object', objectIds, faceKeys: [], edgeKeys: [] });
    CB.restoreState();
    Array.from(CB.getContentHost().querySelectorAll('.ctxbar-scene-field')).find((f) => f.getAttribute('aria-label') === 'Shadow').click();
    return { scene, fly: document.querySelector('.ctxbar-scene-flyout.is-open') };
  };

  test('flyout: Receive sits directly under Cast, Auto names its resolved state, writes null/true/false', () => {
    const { scene, fly } = openFlyout(['receiver']);
    const labels = Array.from(fly.querySelectorAll('.ctxbar-fly-label')).map((e) => e.textContent);
    expect(labels.indexOf('Receive shadow')).toBe(labels.indexOf('Cast shadow') + 1);
    let ctl = rowCtl(fly, 'Receive shadow', FLY);
    expect(ctl.querySelector('[aria-label="Object receives shadows from other objects"], .seg-ctrl')).toBeTruthy();
    expect(seg(ctl, 'auto').textContent).toBe('Auto (Off)');
    const obj = () => scene.params.objects.find((o) => o.id === 'receiver');
    seg(ctl, 'on').click();
    expect(obj().shadow.receive).toBe(true);
    expect(toggles(scene).receiveOf('receiver')).toBe(true);
    ctl = rowCtl(document.querySelector('.ctxbar-scene-flyout.is-open'), 'Receive shadow', FLY);
    seg(ctl, 'off').click();
    expect(obj().shadow.receive).toBe(false);
    expect(toggles(scene).receiveOf('receiver')).toBe(false);
    ctl = rowCtl(document.querySelector('.ctxbar-scene-flyout.is-open'), 'Receive shadow', FLY);
    seg(ctl, 'auto').click();
    expect(obj().shadow.receive).toBe(null);
    expect(toggles(scene).receiveOf('receiver')).toBe(null);
  });

  test('flyout: Auto reads "Auto (On)" when the scene default is On; scene row is renamed', () => {
    const { fly } = openFlyout(['receiver'], { shadowReceiveOnObjects: true });
    expect(seg(rowCtl(fly, 'Receive shadow', FLY), 'auto').textContent).toBe('Auto (On)');
    const labels = Array.from(fly.querySelectorAll('.ctxbar-fly-label')).map((e) => e.textContent);
    expect(labels).toContain('Objects receive shadows');
    expect(labels).not.toContain('Shadows land on objects');
    expect(fly.textContent).toContain('Default for objects set to Auto.');
    expect(fly.textContent).toContain('To see it land on another object, turn Receive On for that object.');
  });

  test('flyout: multi-select shows Mixed, ground-only selection has no Receive row', () => {
    const { scene } = openFlyout(['receiver', 'caster']);
    scene.params.objects.find((o) => o.id === 'caster').shadow = { enabled: null, receive: true };
    scene.params.objects.find((o) => o.id === 'receiver').shadow = { enabled: null, receive: null };
    const again = openFlyout(['receiver', 'caster']);
    again.scene.params.objects[0].shadow = { receive: true };
    again.scene.params.objects[1].shadow = { receive: false };
    CB.restoreState();
    Array.from(CB.getContentHost().querySelectorAll('.ctxbar-scene-field')).find((f) => f.getAttribute('aria-label') === 'Shadow').click();
    const fly = document.querySelector('.ctxbar-scene-flyout.is-open');
    expect(rowCtl(fly, 'Receive shadow', FLY).classList.contains('ctxbar-fly-mixed')).toBe(true);
    const ground = openFlyout(['ground']);
    expect(rowCtl(ground.fly, 'Receive shadow', FLY)).toBeNull();
  });

  const mountInspector = () => {
    const layer = {
      id: 's3d-recv', type: 'scene3d', name: 'Scene 1', visible: true, penId: 'pen-1',
      params: { ...sceneParams({}), ground: { enabled: true } },
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    V.UI.Scene3DPanel.build({ app: { pushHistory: () => {}, regen: () => {} }, storeLayerParams: () => {} }, layer, container);
    fire(container.querySelector('.vs3-tree-row'), 'click');
    return { layer, container, page: container.querySelector('.vs3-inspector:not(.vs3-shadow):not(.vs3-output)') };
  };

  test('Object panel: Receive shadow under Cast shadow writes the same field', () => {
    const { layer, page } = mountInspector();
    const labels = Array.from(page.querySelectorAll('.vs3-lbl')).map((e) => e.textContent);
    expect(labels.indexOf('Receive')).toBe(labels.indexOf('Cast') + 1);
    expect(Array.from(page.querySelectorAll('.vs3-subhead')).map((e) => e.textContent)).toContain('Shadow');
    expect(Array.from(page.querySelectorAll('.vs3-lbl')).find((e) => e.textContent === 'Receive').title).toBe('Receive shadow');
    const ctl = rowCtl(page, 'Receive', PNL);
    expect(seg(ctl, 'auto').textContent).toBe('Auto (Off)');
    seg(ctl, 'on').click();
    expect(layer.params.objects[0].shadow.receive).toBe(true);
    seg(rowCtl(page, 'Receive', PNL), 'off').click();
    expect(layer.params.objects[0].shadow.receive).toBe(false);
    seg(rowCtl(page, 'Receive', PNL), 'auto').click();
    expect(layer.params.objects[0].shadow.receive).toBe(null);
  });

  test('Scene panel row is renamed with the new note', () => {
    const { container } = mountInspector();
    const all = container.textContent;
    expect(all).not.toContain('Shadows land on objects');
    expect(all).toContain('Objects receive shadows');
  });

  test('Boolean group panel: Cast + Receive write the group layer params', () => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const gid = engine.addSceneGroup();
    const oids = [engine.addObjectToScene(gid, 'box'), engine.addObjectToScene(gid, 'box')];
    const bid = engine.createBooleanGroupFromSelection(oids);
    const layer = engine.getLayerById(bid);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const ui = { app: { engine, renderer: { selectedLayerIds: new Set(), setSceneSelection: () => {} }, pushHistory: () => {}, regen: () => {}, render: () => {}, setSelection: () => {} }, renderLayers: () => {}, storeLayerParams: () => {} };
    V.UI.Scene3DPanel.build(ui, layer, container);
    seg(rowCtl(container, 'Receive', PNL), 'on').click();
    expect(layer.params.shadow.receive).toBe(true);
    seg(rowCtl(container, 'Cast', PNL), 'off').click();
    expect(layer.params.shadow.enabled).toBe(false);
    seg(rowCtl(container, 'Receive', PNL), 'auto').click();
    expect(layer.params.shadow.receive).toBe(null);
  });

  test('stored value drives the render: box under a sphere changes only when it receives', () => {
    const base = (receive, scene) => render({
      receive: scene, objects: [S.box('receiver', receive === undefined ? {} : { shadow: { enabled: null, receive }}), S.sphere('caster')],
    });
    const off = S.sig(S.fillsOf(base(undefined, false), 'receiver'));
    const autoOff = S.sig(S.fillsOf(base(null, false), 'receiver'));
    const explicitOff = S.sig(S.fillsOf(base(false, true), 'receiver'));
    const on = S.sig(S.fillsOf(base(true, false), 'receiver'));
    const autoOn = S.sig(S.fillsOf(base(null, true), 'receiver'));
    expect(autoOff).toBe(off);
    expect(explicitOff).toBe(off);
    expect(on).not.toBe(off);
    expect(autoOn).toBe(on);
  });
});
