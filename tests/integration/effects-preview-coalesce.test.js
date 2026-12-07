/**
 * Effect slider drags regenerate at most once per animation frame (layer-effects W3 fix, review P2-2):
 * the first move of a frame runs, the rest of the frame's moves collapse into one trailing run with
 * the latest value, and the release pass is one full-quality regeneration that cancels the queue.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('drag preview coalescing', () => {
  let runtime; let app; let engine; let cmds; let window;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    window = runtime.window;
    window.app = new window.Vectura.App();
    await new Promise((r) => setTimeout(r, 80));
    app = window.app; engine = app.engine; cmds = app.ui.effects;
    app.history = []; app.redoStack = []; app.pushHistory();
  }, 60000);
  afterEach(() => { cmds?.dispose?.(); runtime?.cleanup?.(); });

  test('many moves in one frame cost one leading and one trailing regeneration; release is one full pass', async () => {
    const id = engine.addLayer('harmonograph');
    window.Vectura.EffectsOps.addEffect(engine, [id], 'ripple');
    engine.generate(id); engine.computeAllDisplayGeometry();
    const fx = engine.getLayerById(id).effects[0];

    // A manual frame clock, so the test owns what "one frame" means.
    const frames = [];
    window.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
    window.cancelAnimationFrame = (h) => { frames[h - 1] = null; };
    const runFrame = () => { const f = frames.splice(0); f.forEach((fn) => fn && fn()); };

    const calls = [];
    const orig = engine.regenerateEffects.bind(engine);
    engine.regenerateEffects = (ids, opts) => { calls.push({ preview: Boolean(opts && opts.preview), amp: engine.getLayerById(id).effects[0].params.amplitude }); return orig(ids, opts); };

    for (let k = 1; k <= 20; k += 1) cmds.editParams(id, fx.id, (p) => { p.amplitude = 0.5 + k * 0.1; }, { preview: true });
    // The model follows every move at once; only the regeneration is coalesced.
    expect(engine.getLayerById(id).effects[0].params.amplitude).toBeCloseTo(2.5, 6);
    expect(calls.map((c) => c.preview)).toEqual([true]);

    runFrame(); // the frame fires: the queued move runs once, with the latest value
    expect(calls.map((c) => c.preview)).toEqual([true, true]);
    expect(calls[1].amp).toBeCloseTo(2.5, 6);

    runFrame(); // nothing pending: no extra run
    expect(calls).toHaveLength(2);

    // Release: one full-quality pass (a queued preview is dropped).
    cmds.editParams(id, fx.id, (p) => { p.amplitude = 2.6; }, { preview: true });
    cmds.editParams(id, fx.id, (p) => { p.amplitude = 2.7; }, { preview: true });
    const before = calls.length;
    cmds.editParams(id, fx.id, (p) => { p.amplitude = 2.8; }, { preview: false });
    expect(calls.slice(before).map((c) => c.preview)).toEqual([false]);
    runFrame();
    expect(calls.slice(before).map((c) => c.preview)).toEqual([false]);
    expect(engine.getLayerById(id).effects[0].params.amplitude).toBeCloseTo(2.8, 6);
  }, 60000);
});
