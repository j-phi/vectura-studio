const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Harmonograph studio UI (the former Pendula studio): the harmonograph control panel + a Motion Rack, with its
 * own preset gallery (some presets ship pre-wired LFO patches).
 */
describe('Harmonograph studio — controls, presets, Motion Rack', () => {
  let runtime, window, document, app;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer('harmonograph');
    app.ui.renderLayers();
    app.ui.buildControls();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const layer = () => app.engine.getActiveLayer();
  // The preset selector is now a compact dropdown, not a card gallery.
  const presetCard = (id) => document.querySelector(`.hg-preset-option[data-preset-id="${id}"]`);

  test('the five converted Pendula presets are in the harmonograph library', () => {
    const lib = window.Vectura.PresetLibraries.harmonograph;
    expect(lib.map((p) => p.id)).toEqual(expect.arrayContaining([
      'harmonograph-pendula-classic', 'harmonograph-breathing-orbit', 'harmonograph-drift-star',
      'harmonograph-tidal-lissajous', 'harmonograph-pulsing-web',
    ]));
    expect(window.Vectura.PresetLibraries.pendula).toBeUndefined();
    expect(lib.every((p) => p.preset_system === 'harmonograph')).toBe(true);
  });

  test('harmonograph panel renders the preset dropdown, the virtual plotter, and the Motion Rack', () => {
    expect(document.querySelector('.hg-preset-dropdown-wrap')).toBeTruthy();
    expect(presetCard('harmonograph-breathing-orbit')).toBeTruthy();
    expect(document.querySelector('.harmonograph-plotter')).toBeTruthy(); // reused live plotter
    expect(document.querySelector('.motion-rack')).toBeTruthy();
    expect(document.querySelector('.motion-add-lfo')).toBeTruthy();
  });

  test('applying a motion-bearing preset wires up a live patch (Breathing Orbit)', () => {
    presetCard('harmonograph-breathing-orbit').click();
    const p = layer().params;
    expect(p.preset).toBe('harmonograph-breathing-orbit');
    expect(window.Vectura.HarmonographModulation.hasActiveEdges(p.motion)).toBe(true);
    expect(p.motion.edges[0].targetParamPath).toBe('pendulums.1.freq');
  });

  test('every harmonograph preset evaluates to a real figure; motion ones actually evolve', () => {
    const core = window.Vectura.HarmonographCore;
    const mod = window.Vectura.HarmonographModulation;
    window.Vectura.PresetLibraries.harmonograph.forEach((preset) => {
      const params = { ...window.Vectura.ALGO_DEFAULTS.harmonograph, ...preset.params };
      const { path } = core.evaluatePath(params, { sampleCap: 1200 });
      const xs = path.map((p) => p.x), ys = path.map((p) => p.y);
      expect(Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeGreaterThan(1);
      if (mod.hasActiveEdges(params.motion)) {
        const dur = params.duration || 30;
        const a = core.evaluatePath(mod.applyModulation(params, params.motion, dur * 0.25, dur), { sampleCap: 1200 }).path;
        const b = core.evaluatePath(mod.applyModulation(params, params.motion, dur * 0.75, dur), { sampleCap: 1200 }).path;
        let maxDelta = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
          maxDelta = Math.max(maxDelta, Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y));
        }
        expect(maxDelta).toBeGreaterThan(1);
      }
    });
  });

  test('Motion Rack on a harmonograph layer: add LFO + assign creates an edge', () => {
    document.querySelector('.motion-add-lfo').click();
    expect(layer().params.motion.sources.length).toBe(1);
    const tgt = document.querySelector('.motion-assign-target');
    tgt.value = 'pendulums.0.freq';
    document.querySelector('.motion-assign-add').click();
    expect(layer().params.motion.edges.length).toBe(1);
    expect(layer().params.motion.edges[0].targetParamPath).toBe('pendulums.0.freq');
  });

  test('Motion Rack: "+ Macro" adds a macro source with a value control and no shape selector', () => {
    document.querySelector('.motion-add-macro').click();
    const sources = layer().params.motion.sources;
    expect(sources.length).toBe(1);
    expect(sources[0].type).toBe('macro');
    expect(typeof sources[0].value).toBe('number');
    const card = document.querySelector('.motion-macro-card');
    expect(card).toBeTruthy();
    expect(card.querySelector('.motion-macro-value')).toBeTruthy();
    expect(card.querySelector('.motion-lfo-shape')).toBeNull();
  });

  test('Motion Rack: a macro can be assigned to a param edge like any other source', () => {
    document.querySelector('.motion-add-macro').click();
    const tgt = document.querySelector('.motion-macro-card .motion-assign-target');
    tgt.value = 'scale';
    document.querySelector('.motion-macro-card .motion-assign-add').click();
    const edges = layer().params.motion.edges;
    expect(edges.length).toBe(1);
    expect(edges[0].sourceId).toBe(layer().params.motion.sources[0].id);
    expect(edges[0].targetParamPath).toBe('scale');
  });

  test('Motion Rack: selecting shape "drawn" mounts the curve editor and seeds points', () => {
    document.querySelector('.motion-add-lfo').click();
    const shapeSel = document.querySelector('.motion-lfo-shape');
    expect(Array.from(shapeSel.options).some((o) => o.value === 'drawn')).toBe(true);
    shapeSel.value = 'drawn';
    shapeSel.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(layer().params.motion.sources[0].shape).toBe('drawn');
    expect(Array.isArray(layer().params.motion.sources[0].points)).toBe(true);
    expect(layer().params.motion.sources[0].points.length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector('.motion-drawn-editor')).toBeTruthy();
  });

  test('Motion Rack: macro and drawn sources serialize into layer.params.motion', () => {
    document.querySelector('.motion-add-macro').click();
    document.querySelector('.motion-add-lfo').click();
    const shapeSel = document.querySelectorAll('.motion-lfo-shape')[0];
    shapeSel.value = 'drawn';
    shapeSel.dispatchEvent(new window.Event('change', { bubbles: true }));
    const serialized = JSON.parse(JSON.stringify(layer().params.motion));
    expect(serialized.sources.some((s) => s.type === 'macro')).toBe(true);
    const drawn = serialized.sources.find((s) => s.shape === 'drawn');
    expect(drawn).toBeTruthy();
    expect(Array.isArray(drawn.points)).toBe(true);
  });

  test('Motion Rack: an existing edge row renders a re-target select that re-points the edge (amount unchanged)', () => {
    document.querySelector('.motion-add-lfo').click();
    const tgt = document.querySelector('.motion-assign-target');
    tgt.value = 'paperRotation';
    document.querySelector('.motion-assign-add').click();
    expect(layer().params.motion.edges.length).toBe(1);
    const originalAmount = layer().params.motion.edges[0].amount;

    const retarget = document.querySelector('.motion-edge .motion-edge-retarget');
    expect(retarget).toBeTruthy();
    expect(retarget.value).toBe('paperRotation');
    expect(layer().params.motion.edges[0].targetParamPath).toBe('paperRotation');

    retarget.value = 'loopDrift';
    retarget.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(layer().params.motion.edges[0].targetParamPath).toBe('loopDrift');
    // Re-targeting must not rewrite the amount.
    expect(layer().params.motion.edges[0].amount).toBe(originalAmount);
  });

  test('Motion Rack: every control wears an info button keyed harmonograph.motion.*', () => {
    document.querySelector('.motion-add-lfo').click();
    const tgt = document.querySelector('.motion-assign-target');
    tgt.value = 'pendulums.0.freq';
    document.querySelector('.motion-assign-add').click();

    const infoBtns = document.querySelectorAll('.motion-rack .info-btn[data-info^="harmonograph.motion."]');
    expect(infoBtns.length).toBeGreaterThan(0);
    const keys = new Set(Array.from(infoBtns).map((b) => b.dataset.info));
    ['harmonograph.motion.rack', 'harmonograph.motion.addLfo', 'harmonograph.motion.shape', 'harmonograph.motion.targetParamPath']
      .forEach((k) => expect(keys.has(k)).toBe(true));
  });

  test('Motion Rack: no dangling info buttons — every emitted data-info key exists in INFO', () => {
    // Build a rack rich enough to emit every key: an LFO (drawn) and a macro,
    // each with an assigned edge.
    document.querySelector('.motion-add-lfo').click();
    const shapeSel = document.querySelector('.motion-lfo-shape');
    shapeSel.value = 'drawn';
    shapeSel.dispatchEvent(new window.Event('change', { bubbles: true }));
    document.querySelector('.motion-lfo-card .motion-assign-target').value = 'scale';
    document.querySelector('.motion-lfo-card .motion-assign-add').click();
    document.querySelector('.motion-add-macro').click();
    document.querySelector('.motion-macro-card .motion-assign-target').value = 'loopDrift';
    document.querySelector('.motion-macro-card .motion-assign-add').click();

    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    const keys = Array.from(document.querySelectorAll('.motion-rack .info-btn'))
      .map((b) => b.dataset.info);
    expect(keys.length).toBeGreaterThan(0);
    keys.forEach((k) => expect(INFO[k], `missing INFO entry for ${k}`).toBeTruthy());
  });

  test('an active LFO edge reaches the final algorithm output (motion is baked into the geometry)', () => {
    const l = layer();
    l.params.scale = 0.5;
    l.params.motion = {
      sources: [{ id: 's', shape: 'sine', syncMode: 'sync', rate: 1, depth: 1, phase: 0, polarity: 'bi', enabled: true }],
      edges: [{ id: 'e', sourceId: 's', targetParamPath: 'scale', amount: 0.4 }],
    };
    app.engine.generate(l.id);
    const withMotion = JSON.stringify(l.paths || l.sourcePaths);
    l.params.motion = { sources: [], edges: [] };
    app.engine.generate(l.id);
    const without = JSON.stringify(l.paths || l.sourcePaths);
    expect(withMotion).not.toBe(without);
  });
});
