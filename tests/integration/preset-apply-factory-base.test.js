/**
 * F13 / F14: applying a preset starts from what a NEW layer gets (factoryParams) and
 * re-applies only the deliberately preserved keys, so
 *  - a preset after Randomize is the same layer as the preset on a fresh layer;
 *  - Flowfield's "Default" preset is exactly a new layer (base flow drift);
 *  - every other preset renders exactly as it did when applied to a fresh layer.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const PRESERVED = ['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation', 'smoothing', 'simplify', 'curves'];
const EXTRA_PRESERVED = { rings: ['outerDiameter', 'centerDiameter'] };
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const noIds = (params, drop = []) => JSON.stringify(canon(params), (k, v) => (k === 'id' || drop.includes(k) ? undefined : v));

describe('preset apply is based on the factory parameters', () => {
  let runtime; let win; let app; let engine; let V;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; V = win.Vectura;
    win.app = new V.App();
    await wait(50);
    app = win.app; engine = app.engine;
  });
  afterEach(() => runtime.cleanup());

  const make = (type, seed = 4242) => {
    const id = engine.addLayer(type);
    engine.activeLayerId = id;
    const l = engine.getLayerById(id);
    l.params.seed = seed;
    app.ui.buildControls();
    return l;
  };
  const sig = (l) => { engine.generate(l.id); return pathSignature(l.paths); };
  const lib = (type) => (V.PresetLibraries[type] || []).filter((p) => p && p.id && p.id !== 'custom');

  it('flowfield: Default equals a new layer (base flow drift); other presets keep base flow none', () => {
    const fresh = make('flowfield');
    const freshSig = sig(fresh);
    expect(fresh.params.baseFlow).toBe('drift');
    const l = make('flowfield');
    app.ui._applyActivePreset('flowfield-default');
    expect(l.params.baseFlow).toBe('drift');
    expect(noIds(l.params, ['paramStates'])).toBe(noIds(fresh.params));
    expect(sig(l)).toBe(freshSig);
    const others = lib('flowfield').filter((p) => p.id !== 'flowfield-default');
    expect(others.length).toBeGreaterThan(3);
    others.forEach((p) => {
      app.ui._applyActivePreset(p.id);
      expect(`${p.id}:${l.params.baseFlow}`).toBe(`${p.id}:none`);
    });
  }, 120000);

  it.each(['halftone', 'petalisDesigner', 'rasterPlane', 'flowfield', 'wavetable'])(
    '%s: a preset after Randomize is the preset on a fresh layer',
    (type) => {
      const presets = lib(type).slice(0, 3);
      if (!presets.length) return;
      presets.forEach((p) => {
        const ref = make(type);
        app.ui._applyActivePreset(p.id);
        const refSig = sig(ref);
        const l = make(type);
        app.ui.randomizeLayerParams(l);
        app.ui._applyActivePreset(p.id);
        const keep = [...PRESERVED, ...(EXTRA_PRESERVED[type] || [])];
        expect(noIds(l.params, keep)).toBe(noIds(ref.params, keep));
        l.params.seed = ref.params.seed;
        PRESERVED.forEach((k) => { if (ref.params[k] !== undefined) l.params[k] = ref.params[k]; });
        expect(sig(l)).toBe(refSig);
      });
    },
    240000,
  );

  const TYPES = () => Object.keys(V.PresetLibraries).filter((type) => {
    const algo = V.ALGO_DEFAULTS[type];
    return algo && !algo.is3d && !['text', 'scene3d', 'object3d', 'sceneGroup3d', 'booleanGroup3d', 'sceneGround3d', 'sceneLight3d'].includes(type) && lib(type).length;
  });
  it('covers every 2D algorithm that has presets', () => {
    expect(TYPES().length).toBeGreaterThan(15);
  });

  // One test per algorithm, so every preset is proven (hash) without one 20-minute test.
  const typeNames = ['attractor', 'boids', 'flowfield', 'grid', 'halftone', 'harmonograph', 'hyphae', 'imageWeave', 'lissajous', 'pendula',
    'petalisDesigner', 'rainfall', 'rings', 'shapePack', 'spiral', 'spirograph', 'svgDistort', 'phylla', 'topo', 'wavetable', 'terrain', 'rasterPlane', 'pattern', 'squiggleSpiral', 'waveInterference'];
  it.each(typeNames)('%s: every preset renders as it did when applied to a fresh layer', (type) => {
    const algo = V.ALGO_DEFAULTS[type];
    if (!algo || !lib(type).length) return;
    const mismatches = [];
    lib(type).forEach((p) => {
      // Reference: the previous apply — ALGO_DEFAULTS + preset over the fresh layer's params.
      const old = make(type);
      const preserved = {};
      [...PRESERVED, ...(EXTRA_PRESERVED[type] || [])].forEach((k) => { if (old.params[k] !== undefined) preserved[k] = old.params[k]; });
      old.params = { ...old.params, ...JSON.parse(JSON.stringify(algo)), ...JSON.parse(JSON.stringify(p.params || {})), ...preserved, preset: p.id };
      const want = sig(old);
      engine.removeLayer(old.id);
      const now = make(type);
      app.ui._applyActivePreset(p.id);
      const got = sig(now);
      engine.removeLayer(now.id);
      if (got !== want) mismatches.push(p.id);
    });
    // The one deliberate change: Flowfield's Default is a new layer (base flow drift).
    expect(mismatches).toEqual(type === 'flowfield' ? ['flowfield-default'] : []);
  }, 900000);
});
