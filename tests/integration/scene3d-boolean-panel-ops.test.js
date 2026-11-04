/**
 * The boolean group's Operation buttons must change what the scene DRAWS, driven
 * through the real panel DOM and the app's real regen path.
 *
 * Root cause covered: app.regen() calls engine.generate(activeLayerId). A
 * booleanGroup3d is a container (isGroup), and generate() returned early for
 * every group that was not a scene group, so the scene was never recomposed
 * after an Operation click: the canvas stayed pixel-identical across the ops
 * (only the next unrelated edit refreshed it).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('boolean group Operation buttons redraw the scene (real panel + regen)', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());

  const sig = (paths) => (paths || []).map((p) => p.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(' ')).join('|');
  const bboxX = (paths) => {
    const xs = [];
    // The ground quad spans the page; measure the fused body's own ink only.
    (paths || []).filter((p) => !(p.meta && p.meta.sceneTarget && p.meta.sceneTarget.objectId === 'ground')
      && !(p.meta && p.meta.kind && /ground|shadow/i.test(String(p.meta.kind)))).forEach((p) => p.forEach((q) => xs.push(q.x)));
    return [Math.min(...xs), Math.max(...xs)];
  };

  const mount = () => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const sid = engine.addSceneGroup();
    const a = engine.addObjectToScene(sid, 'box');
    const b = engine.addObjectToScene(sid, 'sphere');
    engine.getLayerById(a).params.params = { sx: 40, sy: 40, sz: 40 };
    engine.getLayerById(b).params.params = { radius: 28 };
    engine.getLayerById(b).params.transform = { ...(engine.getLayerById(b).params.transform || {}), x: 30 };
    engine.computeAllDisplayGeometry();
    const ui = {
      app: {
        engine, renderer: { selectedLayerIds: new Set(), setSceneSelection: () => {} },
        pushHistory: () => {}, render: () => {}, setSelection: () => {},
        // The REAL app.regen: generate the active layer.
        regen: (o) => engine.generate(engine.activeLayerId, o),
      },
      renderLayers: () => {}, storeLayerParams: () => {},
    };
    const gid = engine.createBooleanGroupFromSelection([a, b]);
    const layer = engine.getLayerById(gid);
    const container = document.createElement('div');
    document.body.appendChild(container);
    V.UI.Scene3DPanel.build(ui, layer, container);
    return { engine, sid, a, b, gid, layer, container };
  };
  const clickOp = (container, op) => container.querySelector(`.seg-ctrl[aria-label="Boolean operation"] .seg-opt[data-value="${op}"]`).click();

  it('Union / Subtract / Intersect give three different drawings; union keeps both shapes', () => {
    const { engine, sid, container, a, b } = mount();
    const scene = engine.getLayerById(sid);
    // Both operands Solid so Union / Intersect are meaningful and Subtract is explicit.
    engine.getLayerById(a).params.role = 'solid';
    engine.getLayerById(b).params.role = 'hole';
    const draw = {};
    ['union', 'subtract', 'intersect'].forEach((op) => { clickOp(container, op); draw[op] = sig(scene.scenePaths); });
    expect(new Set(Object.values(draw)).size).toBe(3);
    // The sphere sits at +30, the box spans -20..20: the union reaches both sides.
    clickOp(container, 'union');
    const u = bboxX(scene.scenePaths);
    clickOp(container, 'intersect');
    const i = bboxX(scene.scenePaths);
    expect(u[1] - u[0]).toBeGreaterThan((i[1] - i[0]) * 1.5);
  });
});
