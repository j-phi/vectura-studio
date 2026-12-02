/**
 * Scene3D "Passes" panel section: add, duplicate, delete, reorder (drag and keyboard), the eye, pen / mask / visibility
 * controls and the Style menu, all on the real app. One undo step per edit; an untouched scene keeps no `passes` key.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const nextFrames = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('Scene3D passes panel', () => {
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

  const fire = (el, type, init) => el.dispatchEvent(new window.Event(type, { bubbles: true, ...(init || {}) }));
  // The app rebuilds the panel when undo swaps the layer objects: remount() does the same.
  const remount = (gid) => {
    if (ctl) ctl.destroy();
    if (host && host.parentNode) host.parentNode.removeChild(host);
    app.engine.activeLayerId = gid;
    group = app.engine.getLayerById(gid);
    app.engine.generate(gid);
    host = document.createElement('div');
    document.body.appendChild(host);
    ctl = V.UI.Scene3DPasses.mount(host, {
      layer: group,
      ui: app.ui,
      pushHist: () => app.pushHistory(),
      store: () => {},
      regen: () => app.regen(),
    });
    return group;
  };
  const mountFresh = () => remount(app.engine.addLayer('scene3d'));
  const cards = () => Array.from(host.querySelectorAll('.s3p-pass'));
  const families = () => cards().map((c) => c.dataset.family);
  const select = (root, aria) => root.querySelector(`select[aria-label="${aria}"]`);
  const choose = (sel, value) => { sel.value = value; fire(sel, 'change'); };

  test('an untouched scene shows its default stack and keeps no passes key', () => {
    mountFresh();
    expect(group.params.passes).toBeUndefined();
    expect(families()).toEqual(['fill', 'outline', 'detail', 'shadow', 'ground']);
    expect(select(host, 'Pass style').value).toBe('default');
  });

  test('the first edit writes the whole stack, as one undo step', () => {
    mountFresh();
    const before = app.history.length;
    host.querySelectorAll('.s3p-eye')[0].click();
    expect(app.history.length).toBe(before + 1);
    expect(group.params.passes.map((p) => p.family)).toEqual(['fill', 'outline', 'detail', 'shadow', 'ground']);
    expect(group.params.passes[0].enabled).toBe(false);
    expect(cards()[0].classList.contains('is-off')).toBe(true);
    app.undo();
    remount(group.id);
    expect(group.params.passes).toBeUndefined();
  });

  test('add, duplicate and delete', () => {
    mountFresh();
    choose(select(host, 'Add pass'), 'outline');
    expect(families()).toEqual(['fill', 'outline', 'detail', 'shadow', 'ground', 'outline']);
    cards()[0].querySelector('.s3p-dup').click();
    expect(families()).toEqual(['fill', 'fill', 'outline', 'detail', 'shadow', 'ground', 'outline']);
    expect(group.params.passes[1].name).toBe('Fill copy');
    expect(new Set(group.params.passes.map((p) => p.id)).size).toBe(7);
    cards()[1].querySelector('.s3p-del').click();
    expect(families()).toEqual(['fill', 'outline', 'detail', 'shadow', 'ground', 'outline']);
  });

  test('pen, tone mask, band and visibility write the pass', () => {
    mountFresh();
    const penId = V.SETTINGS.pens[1].id;
    choose(select(cards()[0], 'Fill pen'), penId);
    expect(group.params.passes[0].pen).toBe(penId);
    choose(select(cards()[0], 'Fill tone mask'), 'band');
    expect(group.params.passes[0].mask).toBe('band');
    expect(select(cards()[0], 'Fill tone band')).toBeTruthy();
    choose(select(cards()[0], 'Fill tone band'), '2');
    expect(group.params.passes[0].band).toBe(2);
    choose(select(cards()[1], 'Outline visibility'), 'both');
    expect(group.params.passes[1].visibility).toBe('both');
    choose(select(cards()[0], 'Fill tone mask'), 'all');
    expect(select(cards()[0], 'Fill tone band')).toBeNull();
  });

  test('reorder by keyboard and by drag', () => {
    mountFresh();
    const grip = (i) => cards()[i].querySelector('.s3p-grip');
    grip(1).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(families().slice(0, 2)).toEqual(['outline', 'fill']);
    // drag the last pass onto the first: the grip uses the shared pointer reorder (mouse, pen and touch)
    const PR = window.Vectura.UI.PointerReorder;
    const binds = [];
    const orig = PR.bind;
    PR.bind = (el, opts) => { binds.push({ el, opts }); return orig.call(PR, el, opts); };
    try { mountFresh(); } finally { PR.bind = orig; }
    const last = binds.find((b) => b.el === grip(4));
    expect(last).toBeTruthy();
    expect(last.opts.itemSelector).toBe('.s3p-pass');
    expect(grip(4).draggable).toBe(false);
    last.opts.onCommit(0, 4);
    expect(families()[0]).toBe('ground');
    expect(group.params.passes[0].family).toBe('ground');
  });

  test('a style choice replaces the stack in one undo step; Default clears it', () => {
    mountFresh();
    const before = app.history.length;
    choose(select(host, 'Pass style'), 'blueprint');
    expect(app.history.length).toBe(before + 1);
    expect(group.params.passes.length).toBe(6);
    expect(group.params.passes.find((p) => p.visibility === 'hidden')).toBeTruthy();
    expect(select(host, 'Pass style').value).toBe('blueprint');
    app.undo();
    remount(group.id);
    expect(group.params.passes).toBeUndefined();
    choose(select(host, 'Pass style'), 'etching');
    choose(select(host, 'Pass style'), 'default');
    expect(group.params.passes).toBeUndefined();
    choose(select(host, 'Pass style'), 'clean-outline');
    host.querySelectorAll('.s3p-eye')[0].click();
    expect(select(host, 'Pass style').value).toBe('custom');
  });

  test('w2: hatch layer and light-occlusion controls write the pass', () => {
    mountFresh();
    choose(select(host, 'Pass style'), 'level-hatching');
    const fills = group.params.passes.filter((p) => p.family === 'fill');
    expect(fills.map((p) => p.layer)).toEqual(['primary', 'cross']);
    const card = cards()[0];
    expect(select(card, 'Level 1: primary hatch hatch layer').value).toBe('primary');
    choose(select(card, 'Level 1: primary hatch hatch layer'), 'cross');
    expect(group.params.passes[0].layer).toBe('cross');
    choose(select(cards()[0], 'Level 1: primary hatch light occlusion'), 'self');
    expect(group.params.passes[0].occlusion).toBe(false);
    // an outline pass has no hatch layer control
    expect(select(cards()[2], 'Outline hatch layer')).toBeNull();
  });

  test('w2: echo writes the pass and reveals its gap and angle', () => {
    mountFresh();
    host.querySelectorAll('.s3p-eye')[0].click(); host.querySelectorAll('.s3p-eye')[0].click();
    const name = group.params.passes[0].name;
    expect(select(cards()[0], `${name} echo copies`).value).toBe('0');
    expect(cards()[0].querySelector(`[aria-label="${name} echo gap"]`)).toBeNull();
    choose(select(cards()[0], `${name} echo copies`), '2');
    expect(group.params.passes[0].echo).toBe(2);
    expect(cards()[0].querySelector(`[aria-label="${name} echo gap"]`)).not.toBeNull();
  });
});
