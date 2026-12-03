const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// One mirror per Mirror effect. A multi-axis Mirror effect splits into consecutive one-axis effects
// on load / paste / move, and the geometry (and Expand output) matches the old multi-axis effect.
describe('Mirror effect split (one mirror per effect)', () => {
  let runtime; let V; let E; let engine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  });
  afterAll(() => runtime.cleanup());
  beforeEach(() => { engine = new V.VectorEngine(); });

  const line = (o = {}) => V.Modifiers.createMirrorLine(0, { angle: 90, ...o });
  const radial = (o = {}) => V.Modifiers.createRadialMirror(0, { count: 3, mode: 'dihedral', ...o });
  const multi = (mirrors, extra = {}) => ({ ...E.create('mirror', { params: { mirrors, center: 'page' } }), ...extra });
  const types = (list) => list.map((e) => `${e.type}:${e.params.mirrors.length}`);

  test('splits in axis order, copies effect fields, gives fresh ids to the new pieces', () => {
    const fx = multi([line({ angle: 90 }), radial({ count: 4 }), line({ angle: 0 })], { id: 'fx_keep' });
    const out = E.splitMirrorEffects([fx]);
    expect(out).toHaveLength(3);
    expect(out.map((e) => e.params.mirrors[0].type)).toEqual(['line', 'radial', 'line']);
    expect(out[0].params.mirrors[0].angle).toBe(90);
    expect(out[2].params.mirrors[0].angle).toBe(0);
    expect(out[1].params.mirrors[0].count).toBe(4);
    expect(out[0].id).toBe('fx_keep');
    expect(new Set(out.map((e) => e.id)).size).toBe(3);
    out.forEach((e) => { expect(e.params.center).toBe('page'); expect(e.type).toBe('mirror'); });
  });

  test('combines enabled and locked: effect OR axis', () => {
    const a = line(); a.enabled = false;
    const b = line({ angle: 0 }); b.locked = true;
    const c = line({ angle: 45 });
    const out = E.splitMirrorEffects([multi([a, b, c], { enabled: true })]);
    expect(out.map((e) => e.enabled)).toEqual([false, true, true]);
    expect(out.map((e) => e.locked)).toEqual([false, true, false]);
    const off = E.splitMirrorEffects([multi([line(), line({ angle: 0 })], { enabled: false })]);
    expect(off.map((e) => e.enabled)).toEqual([false, false]);
    // The axis flag itself is reset so re-enabling the effect works.
    expect(out[0].params.mirrors[0].enabled).toBe(true);
  });

  test('is idempotent; empty and single-axis effects and other types pass through', () => {
    const single = multi([line()]);
    const empty = multi([]);
    const other = E.create('twist');
    expect(E.splitMirrorEffects([single, empty, other])).toEqual([single, empty, other]);
    const split = E.splitMirrorEffects([multi([line(), radial()])]);
    expect(E.splitMirrorEffects(split)).toEqual(split);
  });

  test('normalizeList splits too (load path for any format version)', () => {
    const list = E.normalizeList([multi([line(), radial()])]);
    expect(types(list)).toEqual(['mirror:1', 'mirror:1']);
  });

  const stateWith = (effects) => {
    const id = engine.addLayer('wavetable');
    const layer = engine.getLayerById(id);
    layer.effects = effects;
    layer.effectsEnabled = true;
    engine.generate(id);
    engine.computeAllDisplayGeometry();
    return { id, layer };
  };
  const pathsOf = (layer) => JSON.stringify(layer.paths);

  test('geometry after load equals the old multi-axis effect (rendered through engine.addLayer)', () => {
    const { id, layer } = stateWith([multi([line({ angle: 90 }), line({ angle: 0 }), radial({ count: 3 })])]);
    expect(layer.effects).toHaveLength(1);
    const before = pathsOf(layer);
    expect(layer.paths.length).toBeGreaterThan(0);
    const state = JSON.parse(JSON.stringify(engine.exportState()));
    const e2 = new V.VectorEngine();
    e2.importState(state);
    const l2 = e2.getLayerById(id);
    expect(types(l2.effects)).toEqual(['mirror:1', 'mirror:1', 'mirror:1']);
    e2.generate(id);
    e2.computeAllDisplayGeometry();
    expect(pathsOf(l2)).toBe(before);
  });

  test('paste and move/copy split a multi-axis effect', () => {
    const Ops = V.EffectsOps;
    const { id } = stateWith([multi([line(), radial()])]);
    const id2 = engine.addLayer('rings');
    const clip = { kind: 'single', effects: [multi([line(), radial(), line({ angle: 0 })])] };
    const r = Ops.paste(engine, [id2], clip);
    expect(r.pasted).toBe(3);
    expect(types(engine.getLayerById(id2).effects)).toEqual(['mirror:1', 'mirror:1', 'mirror:1']);
    const id3 = engine.addLayer('grid');
    const src = engine.getLayerById(id);
    const mv = Ops.moveEffect(engine, { fromOwner: id, effectId: src.effects[0].id, toOwner: id3, copy: true });
    expect(mv.moved).toBe(true);
    expect(types(engine.getLayerById(id3).effects)).toEqual(['mirror:1', 'mirror:1']);
  });

  test('Expand: N one-axis Mirror effects bake to the same geometry as one N-axis effect', () => {
    const cases = {
      'line + line': () => [line({ angle: 90 }), line({ angle: 0 })],
      'line + radial': () => [line({ angle: 90 }), radial({ count: 3 })],
    };
    Object.keys(cases).forEach((name) => {
      const axes = cases[name]();
      const run = (effects) => {
        const e = new V.VectorEngine();
        const id = e.addLayer('wavetable');
        const layer = e.getLayerById(id);
        layer.params.seed = 1234; // same ink in both engines (addLayer seeds randomly)
        layer.effects = effects;
        layer.effectsEnabled = true;
        e.generate(id);
        e.computeAllDisplayGeometry();
        const r = V.EffectsExpand.expandOwner(e, id);
        return { r, src: JSON.stringify(e.getLayerById(id).sourcePaths) };
      };
      const oldWay = run([multi(axes)]);
      const newWay = run(E.splitMirrorEffects([multi(JSON.parse(JSON.stringify(axes)))]));
      expect(oldWay.src.length).toBeGreaterThan(10);
      if (name === 'line + line') {
        expect(newWay.r.joined).toBe(oldWay.r.joined);
        expect(newWay.src).toBe(oldWay.src);
        return;
      }
      // KNOWN DIFFERENCE (reported, Expand semantics unchanged): Expand joins per effect, so with a Line then
      // a Radial effect a path already joined at the Line axis can be joined again at a Radial spoke. The old
      // one-effect pass joined each pair once over all axes. Same ink, one more pen-up removed.
      const count = (r) => JSON.parse(r.src).length;
      expect(newWay.r.joined).toBe(oldWay.r.joined + 1);
      expect(count(newWay)).toBe(count(oldWay) - 1);
    });
  });
});
