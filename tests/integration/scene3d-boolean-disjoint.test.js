/**
 * Boolean groups whose operands do not touch report status 'disjoint' (so the
 * panel can say why Subtract / Intersect look like they do nothing), and the
 * drag-in reparent path assigns roles by size like group creation does.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('boolean disjoint hint and drag-in roles', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());

  const setup = (apart) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const sid = engine.addSceneGroup();
    const a = engine.addObjectToScene(sid, 'box');
    const b = engine.addObjectToScene(sid, 'box');
    if (!apart) engine.getLayerById(b).params.transform.x = engine.getLayerById(a).params.transform.x + 10;
    const gid = engine.createBooleanGroupFromSelection([a, b]);
    engine.computeAllDisplayGeometry();
    return { engine, sid, a, b, gid };
  };
  const mountPanel = (engine, gid) => {
    const ui = {
      app: { engine, renderer: { selectedLayerIds: new Set(), setSceneSelection: () => {} }, pushHistory: () => {}, render: () => {}, setSelection: () => {}, regen: (o) => engine.generate(engine.activeLayerId, o) },
      renderLayers: () => {}, storeLayerParams: () => {},
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    V.UI.Scene3DPanel.build(ui, engine.getLayerById(gid), container);
    return container;
  };
  const click = (c, op) => c.querySelector(`.seg-ctrl[aria-label="Boolean operation"] .seg-opt[data-value="${op}"]`).click();

  it("side-by-side operands: status 'disjoint'; overlapping: 'ok'", () => {
    const s = setup(true);
    expect(s.engine.getLayerById(s.gid).booleanStatus).toBe('disjoint');
    const o = setup(false);
    expect(o.engine.getLayerById(o.gid).booleanStatus).toBe('ok');
  });

  it('the panel explains it for Subtract and Intersect, never moves anything, and clears once they overlap', () => {
    const { engine, a, b, gid } = setup(true);
    const before = JSON.stringify([a, b].map((id) => engine.getLayerById(id).params.transform));
    const c = mountPanel(engine, gid);
    const hint = () => c.querySelector('.vs3-bool-status');
    expect(hint().textContent).toBe("These shapes don't overlap yet — move one into the other to see the cut.");
    click(c, 'intersect');
    expect(hint().textContent).toBe("These shapes don't overlap yet — move one into the other to see where they meet.");
    expect(JSON.stringify([a, b].map((id) => engine.getLayerById(id).params.transform))).toBe(before);
    engine.getLayerById(b).params.transform.x = engine.getLayerById(a).params.transform.x + 10;
    click(c, 'subtract');
    expect(hint().textContent).toBe('');
  });

  it('dragging a larger object into a group makes it the Solid; a smaller one stays a Hole', () => {
    const { engine, sid, a, b, gid } = setup(false); // a, b: 40 boxes, a Solid
    const big = engine.addObjectToScene(sid, 'box');
    engine.getLayerById(big).params.params = { sx: 90, sy: 90, sz: 90 };
    engine.setObjectLayerParent(big, gid);
    expect(engine.getLayerById(big).params.role).toBe('solid');
    expect(engine.getLayerById(a).params.role).toBe('hole');
    const small = engine.addObjectToScene(sid, 'sphere');
    engine.getLayerById(small).params.params = { radius: 5 };
    engine.setObjectLayerParent(small, gid);
    expect(engine.getLayerById(small).params.role).toBe('hole');
    expect(engine.getLayerById(big).params.role).toBe('solid');
    expect(b).toBeTruthy();
  });
});
