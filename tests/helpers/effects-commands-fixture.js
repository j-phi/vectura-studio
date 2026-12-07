const { loadVecturaRuntime } = require('./load-vectura-runtime');

// Shared fixture for the tests/integration/effects-commands-*.test.js files (split from one ~281 s file
// by describe, CLAUDE.md "Test Performance Budget"). Every test boots a fresh UI runtime with three
// layers, a normalised history and the event recorder below.

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

// Until the engine (unit 1A) serializes layer.effects, carry them through
// exportState/importState here so undo round trips are observable. Skipped
// automatically once the engine round-trips effects itself.
const ensureEffectsPersist = (engine) => {
  const probe = engine.layers[0];
  probe.effects = [{ id: 'probe', type: 'ripple', enabled: true, locked: false, envelope: { strength: 100, falloffs: [] }, params: {} }];
  const carried = (engine.exportState().layers || []).some((l) => Array.isArray(l.effects) && l.effects.length);
  probe.effects = [];
  if (carried) return false;
  const exp = engine.exportState.bind(engine);
  const imp = engine.importState.bind(engine);
  engine.exportState = (...a) => {
    const s = exp(...a);
    (s.layers || []).forEach((l) => {
      const live = engine.layers.find((x) => x.id === l.id);
      if (live) { l.effects = JSON.parse(JSON.stringify(live.effects || [])); l.effectsEnabled = live.effectsEnabled !== false; }
    });
    return s;
  };
  engine.importState = (state, ...a) => {
    const r = imp(state, ...a);
    (state.layers || []).forEach((l) => {
      const live = engine.layers.find((x) => x.id === l.id);
      if (live) { live.effects = JSON.parse(JSON.stringify(l.effects || [])); live.effectsEnabled = l.effectsEnabled !== false; }
    });
    return r;
  };
  return true;
};

// Call inside a describe(). `bind` receives { runtime, app, cmds, engine, ids } after every beforeEach,
// so the test file can keep plain `let` variables. Returns the shared helpers.
const useEffectsCommandsFixture = (bind) => {
  const s = { runtime: null, app: null, cmds: null, engine: null, ids: null };
  const events = [];
  const hist = () => s.app.history.length;
  const snap = () => JSON.stringify(s.engine.exportState());
  const eff = (id) => s.engine.getLayerById(id).effects || [];
  const same = (a, b) => {
    if (a === b) return;
    let i = 0;
    while (a[i] === b[i]) i += 1;
    throw new Error(`state differs at ${i}: ${a.slice(Math.max(0, i - 80), i + 120)}  !==  ${b.slice(Math.max(0, i - 80), i + 120)}`);
  };

  beforeEach(async () => {
    s.runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    const { window } = s.runtime;
    window.app = new window.Vectura.App();
    await waitForUi();
    s.app = window.app;
    s.engine = s.app.engine;
    const a = s.engine.addLayer('wavetable');
    const b = s.engine.addLayer('rings');
    const c = s.engine.addLayer('harmonograph');
    s.ids = { a, b, c };
    ensureEffectsPersist(s.engine);
    s.app.renderer.setSelection([a], a);
    s.engine.activeLayerId = a;
    // normalize once (importState adds ids to fresh layers' noise stacks) so exact-state comparisons are meaningful
    s.app.applyState(s.app.captureState());
    s.app.history = [];
    s.app.redoStack = [];
    s.app.pushHistory();
    s.cmds = s.app.ui.effects;
    events.length = 0;
    ['effects-changed', 'effect-focus', 'effects-hidden', 'effect-select'].forEach((n) => {
      s.runtime.window.addEventListener(`vectura:${n}`, (e) => events.push({ type: n, detail: e.detail }));
    });
    bind(s);
  });

  afterEach(() => {
    s.cmds?.dispose?.();
    s.runtime?.cleanup?.();
    s.runtime = null;
  });

  return { events, hist, snap, eff, same };
};

module.exports = { useEffectsCommandsFixture };
