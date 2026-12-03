/**
 * Scene3D "Sheet and legend" panel section (w3-scene3d): the controls write params.sheet / legend / readMap, one undo step per
 * edit, and an untouched scene keeps none of the keys.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const nextFrames = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('Scene3D sheet / legend / reading map panel', () => {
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

  test('an untouched scene has the three sections and keeps no keys', () => {
    mountFresh();
    expect(select('Sheet views').value).toBe('off');
    expect(toggleOf('Show legend').checked).toBe(false);
    expect(toggleOf('Ink bands').checked).toBe(false);
    expect(group.params.sheet).toBeUndefined();
    expect(group.params.legend).toBeUndefined();
    expect(group.params.readMap).toBeUndefined();
  });

  test('choosing a sheet writes params.sheet as one undo step and turntable shows its view count', () => {
    mountFresh();
    const before = app.history.length;
    choose('Sheet views', 'turntable');
    expect(app.history.length).toBe(before + 1);
    expect(group.params.sheet.mode).toBe('turntable');
    expect(host.querySelector('[aria-label="Turntable views"]')).toBeTruthy();
    choose('Sheet views', 'off');
    expect(group.params.sheet).toBeUndefined();
  });

  test('the legend switch reveals its controls and writes the legend', () => {
    mountFresh();
    const t = toggleOf('Show legend');
    t.checked = true; fire(t, 'change');
    expect(group.params.legend.enabled).toBe(true);
    choose('Legend corner', 'tl');
    expect(group.params.legend.corner).toBe('tl');
    expect(group.scenePaths.some((p) => p.meta && p.meta.kind === 'sceneLegend')).toBe(true);
  });

  test('the reading map shows one pen per band and writes the band pens', () => {
    mountFresh();
    const t = toggleOf('Ink bands');
    t.checked = true; fire(t, 'change');
    expect(group.params.readMap.enabled).toBe(true);
    expect(host.querySelectorAll('select[aria-label$=" pen"]').length).toBe(3);
    const pens = V.SETTINGS.pens;
    choose('Band 2 pen', pens[0].id);
    expect(group.params.readMap.pens[1]).toBe(pens[0].id);
    choose('Reading map mode', 'blend');
    expect(host.querySelectorAll('select[aria-label^="Blend pen"]').length).toBe(2);
    expect(host.querySelector('[aria-label="Reading map bands"]')).toBeNull();
  });
});
