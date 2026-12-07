const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

describe('Scale effects (spec 8 behavior 26, D13)', () => {
  let runtime; let app; let engine; let cmds; let Ops; let win;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window;
    win.app = new win.Vectura.App();
    await waitForUi();
    app = win.app; engine = app.engine; cmds = app.ui.effects; Ops = win.Vectura.EffectsOps;
    app.history = []; app.redoStack = []; app.pushHistory();
  });
  afterEach(() => { cmds?.dispose?.(); runtime?.cleanup?.(); });

  const fx = (id, i = 0) => engine.getLayerById(id).effects[i];

  test('200% -> Ripple amplitude 6 (capped), wavelength 18, toast reports the cap, undo restores', () => {
    const id = engine.addLayer('harmonograph');
    Ops.addEffect(engine, [id], 'ripple', {});
    // The default amplitude (config) is below the cap at 200%; pin one that hits it.
    fx(id).params.amplitude = 3.2;
    const amp = fx(id).params.amplitude; const wl = fx(id).params.wavelength;
    expect([amp, wl]).toEqual([3.2, win.Vectura.EFFECTS_CONFIG.defaults.ripple.wavelength]);
    const r = cmds.run('scale', { ownerIds: [id], percent: 200 });
    expect(r.ok).toBe(true);
    expect(fx(id).params.amplitude).toBe(6);
    expect(fx(id).params.wavelength).toBe(18);
    expect(cmds.lastToast.message).toBe('Scaled effects to 200% · 1 value capped at its maximum');
    app.undo();
    expect([fx(id).params.amplitude, fx(id).params.wavelength]).toEqual([3.2, win.Vectura.EFFECTS_CONFIG.defaults.ripple.wavelength]);
  });

  test('noise zoom is divided and amplitude multiplied', () => {
    const id = engine.addLayer('harmonograph');
    Ops.addEffect(engine, [id], 'noise', {});
    const n0 = fx(id).params.noises[0];
    cmds.run('scale', { ownerIds: [id], percent: 200 });
    const n1 = fx(id).params.noises[0];
    expect(n1.zoom).toBeCloseTo(n0.zoom / 2, 3);
    expect(n1.amplitude).toBeGreaterThan(n0.amplitude);
  });

  test('without a percent the dialog opens; typing 150 and Enter scales; Esc cancels', async () => {
    const id = engine.addLayer('harmonograph');
    Ops.addEffect(engine, [id], 'jitter', {});
    const a0 = fx(id).params.amount;
    const r = cmds.run('scale', { ownerIds: [id] });
    expect(r.pending).toBe(true);
    const input = win.document.getElementById('fx-scale-input');
    expect(input).toBeTruthy();
    expect(input.value).toBe('100');
    input.value = '150';
    input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(fx(id).params.amount).toBeCloseTo(a0 * 1.5, 3);
    expect(win.document.getElementById('fx-scale-input')).toBeNull();
    cmds.run('scale', { ownerIds: [id] });
    win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(win.document.getElementById('fx-scale-input')).toBeNull();
    expect(fx(id).params.amount).toBeCloseTo(a0 * 1.5, 3);
  });

  test('Transform option: off keeps absolute effect size on resize; on leaves params alone', () => {
    const id = engine.addLayer('harmonograph');
    Ops.addEffect(engine, [id], 'ripple', {});
    const layer = engine.getLayerById(id);
    const renderer = app.renderer;
    win.Vectura.UI.TransformPanel._controller.ensureMounted();
    renderer.tempTransform = { origin: { x: 0, y: 0 } };
    const prof = { width: 100, height: 100 };
    win.Vectura.SETTINGS.scaleEffectsOnTransform = true;
    renderer._applyCommittedTransformToLeaf(layer, 'resize', { scaleX: 2, scaleY: 2, prof });
    const D = win.Vectura.EFFECTS_CONFIG.defaults.ripple;
    expect(fx(id).params.amplitude).toBe(D.amplitude);
    win.Vectura.SETTINGS.scaleEffectsOnTransform = false;
    renderer._applyCommittedTransformToLeaf(layer, 'resize', { scaleX: 2, scaleY: 2, prof });
    expect(fx(id).params.amplitude).toBeCloseTo(D.amplitude / 2, 3);
    expect(fx(id).params.wavelength).toBeCloseTo(D.wavelength / 2, 3);
  });

  test('editEnvelope is one undo entry per gesture; legacy probe-marker mutators still work', () => {
    const id = engine.addLayer('harmonograph');
    Ops.addEffect(engine, [id], 'ripple', {});
    const eid = fx(id).id;
    const h0 = app.history.length;
    cmds.editEnvelope(id, eid, (env) => { env.strength = 80; }, { preview: true, gestureKey: 'g1' });
    cmds.editEnvelope(id, eid, (env) => { env.strength = 60; }, { preview: true, gestureKey: 'g1' });
    cmds.editEnvelope(id, eid, (env) => { env.strength = 50; }, { preview: false, gestureKey: 'g1' });
    expect(app.history.length).toBe(h0 + 1);
    expect(fx(id).envelope.strength).toBe(50);
    // no-op edits create no entry
    cmds.editEnvelope(id, eid, (env) => { env.strength = 50; });
    expect(app.history.length).toBe(h0 + 1);
    // legacy 2A/2D style mutator
    const legacy = (params, eff) => { if (params !== eff.params) { params.__fxProbe = 1; return undefined; } eff.envelope.strength = 20; return undefined; };
    cmds.editParams(id, eid, legacy);
    expect(fx(id).envelope.strength).toBe(20);
    expect(app.history.length).toBe(h0 + 2);
    // seed edits count too
    cmds.editEnvelope(id, eid, (env, eff) => { eff.seed = 7; });
    expect(fx(id).seed).toBe(7);
  });
});
