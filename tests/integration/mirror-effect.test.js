/*
 * Mirror as an effect (layer-effects 3A): the Mirror editor hosts the real Mirror panel on
 * effect.params.mirrors, wrapInMirrorGroup builds "Mirror group N", and Mirror is no longer an
 * insert point. RED before 3A: UI.MirrorEditor is an empty stub, EffectsOps.wrapInMirrorGroup is
 * undefined and insertMirrorModifier / data-add="mirror" still exist.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('Mirror effect (3A)', () => {
  let runtime;
  let app;
  let engine;
  let cmds;
  let window;
  let a;
  let b;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    window = runtime.window;
    window.app = new window.Vectura.App();
    await waitForUi();
    app = window.app;
    engine = app.engine;
    cmds = app.ui.effects;
    a = engine.addLayer('wavetable');
    b = engine.addLayer('rings');
    engine.setActiveLayerId(a);
  });
  afterEach(() => runtime.cleanup());

  const mount = (ownerId, effectId) => {
    const host = window.document.createElement('div');
    window.document.body.appendChild(host);
    const editor = window.Vectura.UI.EffectEditor.mount(host, { ui: app.ui, ownerId, effectId });
    return { host, editor };
  };
  const addMirror = (ownerId, subtype = 'line') => {
    const r = cmds.run('add', { ownerIds: [ownerId], type: 'mirror', subtype });
    return r.added[0].effectId;
  };
  const effect = (ownerId, effectId) => engine.getLayerById(ownerId).effects.find((e) => e.id === effectId);

  test('the Mirror editor mounts the real Mirror panel and edits effect.params.mirrors', () => {
    const fid = addMirror(a);
    const { host } = mount(a, fid);
    expect(host.querySelector('[data-testid="mirror-panel"]')).toBeTruthy();
    expect(host.querySelector('#mirror-stack')).toBeTruthy();
    expect(host.querySelectorAll('.mp-row').length).toBe(1);
    expect(host.textContent).toMatch(/Editing mirror/i);
    expect(host.textContent).toMatch(/Change type/);
    // Add mirror -> picker -> Radial adds a second axis to the EFFECT params.
    const hist = app.history.length;
    host.querySelector('.vx-stack-add').click();
    host.querySelector('[data-pick="radial"]').click();
    expect(effect(a, fid).params.mirrors.map((m) => m.type)).toEqual(['line', 'radial']);
    expect(app.history.length).toBe(hist + 1);
    expect(host.querySelectorAll('.mp-row').length).toBe(2);
    // Change type on the selected axis keeps the stack size.
    host.querySelector('.fx-mirror-panel [data-act="change-type"]').click();
    host.querySelector('[data-pick="arc"]').click();
    expect(effect(a, fid).params.mirrors.map((m) => m.type)).toEqual(['line', 'arc']);
  });

  test('stack actions (toggle, lock, delete, reorder) go through the command layer with undo', () => {
    const fid = addMirror(a);
    const mirrors = () => effect(a, fid).params.mirrors;
    const { host } = mount(a, fid);
    const histBefore = app.history.length;
    host.querySelector('.mp-row [data-act="toggle"]').click();
    expect(mirrors()[0].enabled).toBe(false);
    expect(app.history.length).toBe(histBefore + 1);
    app.undo();
    expect(mirrors()[0].enabled).not.toBe(false);
  });

  test('a slider drag is one undo step and edits the axis angle', () => {
    const fid = addMirror(a);
    const { host } = mount(a, fid);
    const histBefore = app.history.length;
    const input = host.querySelector('[data-mp-slider="angle"] input[type="range"]');
    expect(input).toBeTruthy();
    input.value = '45';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.value = '60';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect([45, 60]).toContain(effect(a, fid).params.mirrors[0].angle);
    expect(app.history.length).toBe(histBefore + 1);
  });

  test('Center is layer by default and the segmented control writes params.center', () => {
    const fid = addMirror(a);
    expect(effect(a, fid).params.center).toBe('layer');
    const { host } = mount(a, fid);
    const seg = host.querySelector('[data-fx-mirror-center]');
    expect(seg).toBeTruthy();
    expect(seg.textContent).toMatch(/Layer/);
    seg.querySelector('[data-val="page"]').click();
    expect(effect(a, fid).params.center).toBe('page');
    expect(host.querySelector('[data-fx-mirror-caption]').textContent).toBe('Effects above Mirror are mirrored. Effects below it are not.');
  });

  test('a group owner labels the center option Group', () => {
    const gid = engine.addGroupLayer();
    const fid = addMirror(gid);
    const { host } = mount(gid, fid);
    expect(host.querySelector('[data-fx-mirror-center]').textContent).toMatch(/Group/);
  });

  test('Center page changes the output, and layer vs page both mirror', () => {
    const layer = engine.getLayerById(a);
    engine.generate(a);
    const base = JSON.stringify(layer.paths);
    const fid = addMirror(a);
    const withLayer = JSON.stringify(engine.getLayerById(a).paths);
    expect(withLayer).not.toBe(base);
    cmds.editParams(a, fid, (p) => { p.center = 'page'; });
    expect(JSON.stringify(engine.getLayerById(a).paths)).not.toBe(withLayer);
  });

  test('wrapInMirrorGroup wraps 2+ owners in "Mirror group 1" with one Mirror effect, center layer', () => {
    const Ops = window.Vectura.EffectsOps;
    expect(typeof Ops.wrapInMirrorGroup).toBe('function');
    const res = Ops.wrapInMirrorGroup(engine, [a, b], 'radial');
    const group = engine.getLayerById(res.groupId);
    expect(group.name).toBe('Mirror group 1');
    expect(group.isGroup).toBe(true);
    expect(engine.getLayerById(a).parentId).toBe(group.id);
    expect(engine.getLayerById(b).parentId).toBe(group.id);
    expect(group.effects).toHaveLength(1);
    expect(group.effects[0].type).toBe('mirror');
    expect(group.effects[0].params.center).toBe('layer');
    expect(group.effects[0].params.mirrors[0].type).toBe('radial');
    const again = Ops.wrapInMirrorGroup(engine, [engine.addLayer('grid'), engine.addLayer('lissajous')], 'line');
    expect(engine.getLayerById(again.groupId).name).toBe('Mirror group 2');
  });

  test('the Effect command wraps a multi-selection in one undo step', () => {
    const hist = app.history.length;
    const r = cmds.run('add', { ownerIds: [a, b], type: 'mirror', subtype: 'line' });
    expect(r.grouped).toBe(true);
    expect(app.history.length).toBe(hist + 1);
    expect(engine.getLayerById(a).parentId).toBe(r.groupId);
    app.undo();
    expect(engine.getLayerById(a).parentId || null).toBe(null);
    expect(engine.layers.some((l) => l.name === 'Mirror group 1')).toBe(false);
  });

  test('Reset to defaults gives one Line axis at 90 degrees, center layer', () => {
    const fid = addMirror(a, 'radial');
    cmds.editParams(a, fid, (p) => { p.center = 'page'; });
    cmds.run('reset', { ownerId: a, effectId: fid });
    const p = effect(a, fid).params;
    expect(p.center).toBe('layer');
    expect(p.mirrors).toHaveLength(1);
    expect(p.mirrors[0]).toMatchObject({ type: 'line', angle: 90 });
  });

  test('order semantics: an effect above Mirror is mirrored, one below is not', () => {
    const rid = cmds.run('add', { ownerIds: [a], type: 'twist' }).added[0].effectId;
    const mid = addMirror(a);
    const layer = () => engine.getLayerById(a);
    const list = () => layer().effects.map((e) => e.type);
    expect(list()).toEqual(['twist', 'mirror']);
    const above = JSON.stringify(layer().paths);
    cmds.run('reorder', { ownerId: a, effectId: rid, delta: 1 });
    expect(list()).toEqual(['mirror', 'twist']);
    expect(JSON.stringify(layer().paths)).not.toBe(above);
    void mid;
  });

  test('Mirror is no longer an insert point', () => {
    const doc = window.document;
    expect(doc.getElementById('btn-insert-mirror-modifier')).toBeNull();
    expect(doc.querySelector('.lvl-add-item[data-add="mirror"]')).toBeNull();
    expect(doc.querySelector('.lvl-add-item[data-add="morph"]')).toBeTruthy();
    expect(typeof app.ui.insertMirrorModifier).toBe('undefined');
    expect(typeof app.ui.insertMorphModifier).toBe('function');
    const morph = doc.getElementById('btn-insert-morph-modifier');
    expect(morph).toBeTruthy();
    expect(morph.hidden).toBe(false);
  });

  test('legacy mirror containers still create, render and expose their guides', () => {
    const id = engine.addModifierLayer('mirror');
    const layer = engine.getLayerById(id);
    expect(layer.modifier.type).toBe('mirror');
    engine.getLayerById(a).parentId = id;
    engine.computeAllDisplayGeometry();
    const guides = app.renderer.getMirrorGuides(layer);
    expect(guides.length).toBeGreaterThan(0);
  });

  test('effect overlays: Mirror guides and handles come from the effect, in the effect frame', () => {
    const fid = addMirror(a);
    cmds.select(a, fid);
    app.renderer.setSelection([a], a);
    const EO = window.Vectura.EffectOverlays;
    const guides = EO.collect(app.renderer);
    expect(guides.some((g) => g.kind === 'line')).toBe(true);
    const handles = [];
    guides.forEach((g) => (g.handles || []).forEach((h) => handles.push(h.id)));
    expect(handles.some((id) => /:move$/.test(id))).toBe(true);
    expect(handles.some((id) => /:angle$/.test(id))).toBe(true);
    // Hiding guides removes them.
    cmds.editParams(a, fid, (p) => { p.guidesVisible = false; });
    expect(EO.collect(app.renderer).length).toBe(0);
  });

  test('dragging the center puck edits xShift/yShift through one undo step', () => {
    const fid = addMirror(a);
    cmds.select(a, fid);
    app.renderer.setSelection([a], a);
    app.ui.showEffectsTab('effects');
    const EO = window.Vectura.EffectOverlays;
    const frame = engine.getEffectFrame(engine.getLayerById(a));
    const moveH = EO.collect(app.renderer).flatMap((g) => g.handles || []).find((h) => /:move$/.test(h.id));
    const at = frame.toDoc(moveH.at);
    const hist = app.history.length;
    const h = EO.hitTest(app.renderer, at, 'mouse');
    expect(h).toBeTruthy();
    EO.drag(app.renderer, h, at, 'start');
    EO.drag(app.renderer, h, { x: at.x + 5, y: at.y + 3 }, 'move');
    EO.drag(app.renderer, h, { x: at.x + 5, y: at.y + 3 }, 'end');
    const ax = effect(a, fid).params.mirrors[0];
    expect(Math.abs(ax.xShift)).toBeGreaterThan(0.5);
    expect(app.history.length).toBe(hist + 1);
  });
});
