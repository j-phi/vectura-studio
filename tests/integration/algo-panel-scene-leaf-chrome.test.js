const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/*
 * 3D review (layers unit) — Add Layer chooser, Insert menu 3D entries, scene-tree
 * drag guards, same-kind range select, and Duplicate rules for scene children.
 */

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

const makeDragEventFactory = (window) => (type, clientY = 0) => {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  e.dataTransfer = {
    effectAllowed: 'move', dropEffect: 'move',
    setData() {}, getData() { return ''; }, clearData() {},
  };
  Object.defineProperty(e, 'clientY', { value: clientY });
  return e;
};

const boot = async () => {
  const runtime = await loadVecturaRuntime({
    includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true,
  });
  const { window } = runtime;
  window.app = new window.Vectura.App();
  await waitForUi();
  window.app.engine.layers = [];
  return { runtime, window, app: window.app, engine: window.app.engine };
};

const select = (app, id) => {
  app.renderer.setSelection([id], id);
  app.engine.setActiveLayerId(id);
  app.ui.buildControls();
};
const shown = (document, id) => {
  let el = document.getElementById(id);
  while (el) { if (el.id !== 'algorithm-transform-body' && el.style && el.style.display === 'none') return false; el = el.parentElement; }
  return true;
};

describe('algorithm panel — scene-tree leaf chrome', () => {
  let ctx;
  afterEach(() => { ctx?.runtime?.cleanup?.(); ctx = null; });

  test('leaves hide Seed and the 2D Transform; the scene keeps Seed only', async () => {
    ctx = await boot();
    const { window, app, engine } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    const kids = engine.getLayerDescendants(gid);
    for (const type of ['sceneLight3d', 'sceneGround3d', 'object3d']) {
      select(app, kids.find((l) => l.type === type).id);
      expect(shown(document, 'inp-seed')).toBe(false);
      expect(shown(document, 'inp-pos-x')).toBe(false);
      expect(shown(document, 'inp-scale-x')).toBe(false);
      expect(document.getElementById('algo-desc').textContent).not.toMatch(/No description/);
    }
    select(app, gid);
    expect(shown(document, 'inp-seed')).toBe(true);
    expect(shown(document, 'btn-rand-seed')).toBe(true);
    expect(document.getElementById('algorithm-transform-section').classList.contains('is-seed-only')).toBe(true);
    expect(document.getElementById('transform-label').textContent).toBe('Seed');
    // A regular layer gets the full section back.
    const r = engine.addLayer('rings');
    select(app, typeof r === 'string' ? r : r.id);
    expect(shown(document, 'inp-pos-x')).toBe(true);
    expect(shown(document, 'inp-seed')).toBe(true);
    expect(document.getElementById('algorithm-transform-section').classList.contains('is-seed-only')).toBe(false);
  });

  test('a boolean group selected with only its operands is not a multiple selection', async () => {
    ctx = await boot();
    const { window, app, engine } = ctx;
    const { document } = window;
    const gid = engine.addSceneTree();
    const a = engine.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const b = engine.addObjectToScene(gid);
    const bg = engine.createBooleanGroupFromSelection([a.id, b]);
    app.renderer.setSelection([bg, a.id, b], bg);
    engine.setActiveLayerId(bg);
    app.ui.buildControls();
    expect(document.getElementById('left-section-multi-selection').style.display).not.toBe('');
    expect(shown(document, 'left-section-algorithm')).toBe(true);
    expect(shown(document, 'inp-seed')).toBe(false);
  });
});
