/**
 * Hide all effects yields exactly the no-effects geometry, for group effects too (layer-effects F3).
 * Scenario from the 5C export spec: two layers in a Mirror group that also carries a group Twist,
 * one of them with its own Ripple. Before the fix a leaf under a group with active effects still
 * went through the drawn-curve flatten while hidden (5075 flattened points vs 200).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Hide all effects with group effects', () => {
  let runtime; let V; let E;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; E = V.Effects; }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const build = (withEffects) => {
    const engine = new V.VectorEngine();
    const a = engine.addLayer('harmonograph');
    const b = engine.addLayer('spirograph');
    [a, b].forEach((id) => { engine.layers.find((l) => l.id === id).params.curves = true; engine.generate(id); });
    if (withEffects) {
      const la = engine.layers.find((l) => l.id === a);
      la.effects = [E.create('ripple')];
      const { groupId } = V.EffectsOps.wrapInMirrorGroup(engine, [a, b], 'line');
      engine.layers.find((l) => l.id === groupId).effects.push(E.create('twist'));
      engine.regenerateEffects([groupId]); // what the UI command does after adding group effects
    }
    engine.computeAllDisplayGeometry();
    return { engine, ids: [a, b] };
  };
  const geom = ({ engine, ids }) => ids.map((id) => {
    const l = engine.layers.find((x) => x.id === id);
    return engine.getRenderablePaths(l).map((p) => p.map((q) => [q.x, q.y]));
  });

  test('hidden equals the same document with no effects, on canvas geometry; unhiding restores the effects', () => {
    const bare = geom(build(false));
    const fx = build(true);
    const shown = geom(fx);
    fx.engine.computeAllDisplayGeometry();
    expect(geom(fx)).toEqual(shown); // a plain recompute is stable (so the unhide check below is meaningful)
    expect(JSON.stringify(shown)).not.toBe(JSON.stringify(bare)); // mutation proof: the effects do change the geometry
    fx.engine.setEffectsHidden(true);
    const hidden = geom(fx);
    expect(hidden.map((l) => l.length)).toEqual(bare.map((l) => l.length));
    expect(hidden).toEqual(bare);
    fx.engine.setEffectsHidden(false);
    expect(geom(fx)).toEqual(shown);
  }, 120000);
});
