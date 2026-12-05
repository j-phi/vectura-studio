/**
 * Scene3D shared hatch panel block (w4-scene3d): the controls write params.sharedHatch, one undo step per edit, and an
 * untouched scene keeps no key.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const nextFrames = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('Scene3D shared hatch panel', () => {
  let runtime; let window; let document; let V; let app; let group; let host; let ctl;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    V = window.Vectura;
    window.app = new V.App();
    app = window.app;
    app.maxHistory = 100000;
    await nextFrames();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const mountFresh = () => {
    if (ctl) ctl.destroy();
    if (host && host.parentNode) host.parentNode.removeChild(host);
    const gid = app.engine.addLayer('scene3d');
    app.engine.activeLayerId = gid;
    group = app.engine.getLayerById(gid);
    app.engine.generate(gid);
    host = document.createElement('div');
    document.body.appendChild(host);
    ctl = V.UI.Scene3DSheet.mount(host, { layer: group, ui: app.ui, pushHist: () => app.pushHistory(), store: () => {}, regen: () => app.regen() });
    return group;
  };
  const select = (aria) => host.querySelector(`select[aria-label="${aria}"]`);
  const choose = (aria, value) => { const s = select(aria); s.value = value; fire(s, 'change'); };
  const toggleOf = (aria) => host.querySelector(`.sw-toggle[aria-label="${aria}"] input`);

  test('an untouched scene has the switch off and keeps no key; its controls are hidden', () => {
    mountFresh();
    expect(toggleOf('Shared hatch').checked).toBe(false);
    expect(group.params.sharedHatch).toBeUndefined();
    expect(select('Shared hatch dark density')).toBeNull();
  });

  test('the switch writes the key as one undo step and reveals one density and pen per class', () => {
    mountFresh();
    const before = app.history.length;
    const t = toggleOf('Shared hatch');
    t.checked = true; fire(t, 'change');
    expect(app.history.length).toBe(before + 1);
    expect(group.params.sharedHatch.enabled).toBe(true);
    ['lit', 'shade', 'dark', 'shadow'].forEach((id) => {
      expect(select(`Shared hatch ${id} density`)).toBeTruthy();
      expect(select(`Shared hatch ${id} ink`)).toBeTruthy();
    });
    choose('Shared hatch dark density', '3');
    expect(group.params.sharedHatch.classes.dark.every).toBe(3);
    choose('Shared hatch dark density', '1');
    expect(group.params.sharedHatch.classes.dark.every).toBe(1);
    const off = toggleOf('Shared hatch');
    off.checked = false; fire(off, 'change');
    expect(group.params.sharedHatch.enabled).toBe(false);
  });
});
