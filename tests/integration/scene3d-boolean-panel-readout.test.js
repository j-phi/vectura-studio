/**
 * Boolean panel readout ("Box - Sphere"), Swap button, single Shadow heading.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('scene tree creation defaults', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());

  const fresh = () => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const sid = engine.addSceneGroup();
    return { engine, sid };
  };
  const names = (engine, sid, type) => engine.getLayerDescendants(sid).filter((l) => l.type === type).map((l) => l.name);

  describe('boolean panel', () => {
    const mount = () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'sphere');
      const b = engine.addObjectToScene(sid, 'box');
      engine.getLayerById(b).params.params = { sx: 80, sy: 80, sz: 80 };
      const gid = engine.createBooleanGroupFromSelection([a, b]);
      const ui = {
        app: {
          engine, renderer: { selectedLayerIds: new Set(), setSceneSelection: () => {} },
          pushHistory: () => {}, render: () => {}, setSelection: () => {}, regen: (o) => engine.generate(engine.activeLayerId, o),
        },
        renderLayers: () => {}, storeLayerParams: () => {},
      };
      const container = document.createElement('div');
      document.body.appendChild(container);
      V.UI.Scene3DPanel.build(ui, engine.getLayerById(gid), container);
      return { engine, sid, a, b, gid, container };
    };
    it('has exactly one Shadow heading', () => {
      const { container } = mount();
      const heads = Array.from(container.querySelectorAll('.vs3-subhead')).filter((h) => /^shadow$/i.test(h.textContent.trim()));
      expect(heads.length).toBe(1);
    });
    it('reads out which shape is cut from which and Swap flips it', () => {
      const { container, engine, a, b } = mount();
      const read = container.querySelector('.vs3-bool-formula');
      expect(read.textContent).toBe('Box 1 − Sphere 1');
      container.querySelector('.vs3-bool-swap').click();
      expect(engine.getLayerById(a).params.role).toBe('solid');
      expect(engine.getLayerById(b).params.role).toBe('hole');
      expect(container.querySelector('.vs3-bool-formula').textContent).toBe('Sphere 1 − Box 1');
    });
    it('Union and Intersect read out without a Swap', () => {
      const { container } = mount();
      container.querySelector('.seg-ctrl[aria-label="Boolean operation"] .seg-opt[data-value="union"]').click();
      expect(container.querySelector('.vs3-bool-formula').textContent).toBe('Sphere 1 + Box 1');
      expect(container.querySelector('.vs3-bool-swap').hidden).toBe(true);
    });
  });
});
