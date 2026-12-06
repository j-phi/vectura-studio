const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FILES = ['src/core/utils.js', 'src/config/effects-ui.js', 'src/core/effects-ops.js'];

const mkEngine = (layers) => ({
  layers,
  getLayerById(id) { return this.layers.find((l) => l.id === id) || null; },
});
const L = (id, extra = {}) => ({ id, name: id, type: 'harmonograph', parentId: null, isGroup: false, effects: [], effectsEnabled: true, effectsCollapsed: false, ...extra });
const G = (id, extra = {}) => L(id, { type: 'group', isGroup: true, ...extra });
const fx = (id, type = 'ripple', params = {}, extra = {}) => ({ id, type, enabled: true, locked: false, envelope: { strength: 100, falloffs: [] }, params, ...extra });

describe('EffectsOps', () => {
  let runtime;
  let Ops;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ profile: 'feature', files: FILES });
    Ops = runtime.window.Vectura.EffectsOps;
  });
  afterAll(() => runtime.cleanup());

  const world = () => {
    const g = G('g1');
    const a = L('a', { parentId: 'g1', effects: [fx('r1', 'ripple', { amplitude: 3.2, wavelength: 9 }), fx('j1', 'jitter', { amount: 0.6 })] });
    const b = L('b', { parentId: 'g1' });
    const c = L('c');
    return mkEngine([g, a, b, c]);
  };
  const ids = (engine, id) => engine.getLayerById(id).effects.map((e) => e.id);

  describe('addEffect', () => {
    test('appends to each owner with fresh unique ids, master on and rows expanded', () => {
      const e = world();
      e.getLayerById('b').effectsEnabled = false;
      e.getLayerById('b').effectsCollapsed = true;
      const res = Ops.addEffect(e, ['b', 'c'], 'twist');
      expect(res.added).toHaveLength(2);
      expect(new Set(res.added.map((x) => x.effectId)).size).toBe(2);
      expect(e.getLayerById('b').effects[0]).toMatchObject({ type: 'twist', enabled: true, locked: false });
      expect(e.getLayerById('b').effectsEnabled).toBe(true);
      expect(e.getLayerById('b').effectsCollapsed).toBe(false);
    });
    test('honors index and params override; accepts "mirror:radial"', () => {
      const e = world();
      Ops.addEffect(e, ['a'], 'taper', { index: 1, params: { amount: 10 } });
      expect(e.getLayerById('a').effects[1]).toMatchObject({ type: 'taper', params: expect.objectContaining({ amount: 10 }) });
      const r = Ops.addEffect(e, ['c'], 'mirror:radial');
      const m = e.getLayerById('c').effects[0];
      expect(m.type).toBe('mirror');
      expect(m.params.mirrors[0].type).toBe('radial');
      expect(r.added[0].ownerId).toBe('c');
    });
    test('unknown owner is skipped', () => {
      const e = world();
      expect(Ops.addEffect(e, ['nope'], 'ripple').added).toEqual([]);
    });
    test('does not share param objects between owners', () => {
      const e = world();
      Ops.addEffect(e, ['b', 'c'], 'ripple');
      e.getLayerById('b').effects[0].params.amplitude = 99;
      expect(e.getLayerById('c').effects[0].params.amplitude).not.toBe(99);
    });
  });

  describe('remove / duplicate / reorder', () => {
    test('removeEffect returns the removed effect and index', () => {
      const e = world();
      const res = Ops.removeEffect(e, 'a', 'r1');
      expect(res.removed.id).toBe('r1');
      expect(res.index).toBe(0);
      expect(ids(e, 'a')).toEqual(['j1']);
      expect(Ops.removeEffect(e, 'a', 'zz').removed).toBeNull();
    });
    test('a locked effect cannot be removed', () => {
      const e = world();
      e.getLayerById('a').effects[0].locked = true;
      const res = Ops.removeEffect(e, 'a', 'r1');
      expect(res.removed).toBeNull();
      expect(res.blocked).toBe('effect-locked');
      expect(ids(e, 'a')).toEqual(['r1', 'j1']);
    });
    test('duplicateEffect inserts a deep copy directly below with a new id, unlocked', () => {
      const e = world();
      e.getLayerById('a').effects[0].locked = true;
      const res = Ops.duplicateEffect(e, 'a', 'r1');
      const list = e.getLayerById('a').effects;
      expect(list.map((x) => x.id)).toEqual(['r1', res.effectId, 'j1']);
      expect(list[1].params).toEqual(list[0].params);
      expect(list[1].params).not.toBe(list[0].params);
      expect(list[1].locked).toBe(false);
    });
    test('reorderEffect moves to the final index; no-op when same', () => {
      const e = world();
      Ops.addEffect(e, ['a'], 'twist');
      const tw = e.getLayerById('a').effects[2].id;
      expect(Ops.reorderEffect(e, 'a', tw, 0)).toMatchObject({ moved: true, from: 2, to: 0 });
      expect(ids(e, 'a')[0]).toBe(tw);
      expect(Ops.reorderEffect(e, 'a', tw, 0).moved).toBe(false);
      expect(Ops.reorderEffect(e, 'a', tw, 99)).toMatchObject({ moved: true, to: 2 });
    });
  });

  describe('moveEffect (insertion-slot index)', () => {
    test('same owner: slot below itself or at itself cancels', () => {
      const e = world();
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'a', toIndex: 0 })).toMatchObject({ moved: false, cancelled: true });
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'a', toIndex: 1 })).toMatchObject({ moved: false, cancelled: true });
      expect(ids(e, 'a')).toEqual(['r1', 'j1']);
    });
    test('same owner: slot at end reorders', () => {
      const e = world();
      const res = Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'a', toIndex: 2 });
      expect(res.moved).toBe(true);
      expect(ids(e, 'a')).toEqual(['j1', 'r1']);
    });
    test('cross owner move keeps the id and empties the source slot', () => {
      const e = world();
      const res = Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'c', toIndex: null });
      expect(res).toMatchObject({ moved: true, copied: false, effectId: 'r1' });
      expect(ids(e, 'a')).toEqual(['j1']);
      expect(ids(e, 'c')).toEqual(['r1']);
    });
    test('cross owner copy leaves the source and gives a new id', () => {
      const e = world();
      const res = Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'c', toIndex: 0, copy: true });
      expect(res).toMatchObject({ moved: true, copied: true });
      expect(res.effectId).not.toBe('r1');
      expect(ids(e, 'a')).toEqual(['r1', 'j1']);
      expect(ids(e, 'c')).toEqual([res.effectId]);
    });
    test('copy onto self inserts a clone at the slot', () => {
      const e = world();
      const res = Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'a', toIndex: 2, copy: true });
      expect(res.copied).toBe(true);
      expect(ids(e, 'a')).toEqual(['r1', 'j1', res.effectId]);
    });
    test('missing effect or owner is a no-op', () => {
      const e = world();
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'zz', toOwner: 'c' }).moved).toBe(false);
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'zz' }).moved).toBe(false);
      expect(ids(e, 'a')).toEqual(['r1', 'j1']);
    });
    test('locked effect cannot be moved away but can be copied', () => {
      const e = world();
      e.getLayerById('a').effects[0].locked = true;
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'c' }).moved).toBe(false);
      expect(Ops.moveEffect(e, { fromOwner: 'a', effectId: 'r1', toOwner: 'c', copy: true }).moved).toBe(true);
    });
  });

  describe('moveAllEffects', () => {
    test('move replaces the target list by default and reports counts', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'twist');
      const res = Ops.moveAllEffects(e, 'a', 'c');
      expect(res).toMatchObject({ count: 2, replaced: 1 });
      expect(ids(e, 'c')).toEqual(['r1', 'j1']);
      expect(e.getLayerById('a').effects).toEqual([]);
    });
    test('copy gives new ids and keeps the source', () => {
      const e = world();
      const res = Ops.moveAllEffects(e, 'a', 'c', { copy: true });
      expect(res.count).toBe(2);
      expect(ids(e, 'a')).toEqual(['r1', 'j1']);
      expect(ids(e, 'c').some((id) => id === 'r1')).toBe(false);
      expect(e.getLayerById('c').effects.map((x) => x.type)).toEqual(['ripple', 'jitter']);
    });
    test('replace:false appends', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'twist');
      const res = Ops.moveAllEffects(e, 'a', 'c', { replace: false });
      expect(res.replaced).toBe(0);
      expect(e.getLayerById('c').effects.map((x) => x.type)).toEqual(['twist', 'ripple', 'jitter']);
    });
    test('onto self cancels; empty source is count 0', () => {
      const e = world();
      expect(Ops.moveAllEffects(e, 'a', 'a')).toMatchObject({ count: 0, cancelled: true });
      expect(Ops.moveAllEffects(e, 'b', 'c').count).toBe(0);
    });
  });

  describe('moveEffectsToParent', () => {
    test('appends all in order to the parent group and empties the layer', () => {
      const e = world();
      Ops.addEffect(e, ['g1'], 'twist');
      const res = Ops.moveEffectsToParent(e, 'a', null);
      expect(res).toMatchObject({ parentId: 'g1', count: 2 });
      expect(e.getLayerById('g1').effects.map((x) => x.id)).toEqual([e.getLayerById('g1').effects[0].id, 'r1', 'j1']);
      expect(e.getLayerById('a').effects).toEqual([]);
    });
    test('single effect; no parent is a no-op', () => {
      const e = world();
      expect(Ops.moveEffectsToParent(e, 'a', 'j1')).toMatchObject({ parentId: 'g1', count: 1 });
      expect(ids(e, 'g1')).toEqual(['j1']);
      expect(ids(e, 'a')).toEqual(['r1']);
      Ops.addEffect(e, ['c'], 'twist');
      expect(Ops.moveEffectsToParent(e, 'c', null)).toMatchObject({ parentId: null, count: 0 });
      expect(ids(e, 'c')).toHaveLength(1);
    });
  });

  describe('enable / lock / master', () => {
    test('setEffectEnabled / setEffectLocked report changes', () => {
      const e = world();
      expect(Ops.setEffectEnabled(e, 'a', 'r1', false).changed).toBe(true);
      expect(Ops.setEffectEnabled(e, 'a', 'r1', false).changed).toBe(false);
      expect(e.getLayerById('a').effects[0].enabled).toBe(false);
      expect(Ops.setEffectLocked(e, 'a', 'r1', true).changed).toBe(true);
      expect(e.getLayerById('a').effects[0].locked).toBe(true);
    });
    test('setMasterEnabled applies to every owner', () => {
      const e = world();
      const res = Ops.setMasterEnabled(e, ['a', 'c'], false);
      expect(res.count).toBe(2);
      expect(e.getLayerById('a').effectsEnabled).toBe(false);
      expect(Ops.setMasterEnabled(e, ['a', 'c'], false).count).toBe(0);
    });
  });

  describe('reset and isDefault', () => {
    test('reset restores defaults and reports changed', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'ripple');
      const id = e.getLayerById('c').effects[0].id;
      expect(Ops.resetEffect(e, 'c', id).changed).toBe(false);
      e.getLayerById('c').effects[0].params.amplitude = 5;
      expect(Ops.isDefault(e.getLayerById('c').effects[0])).toBe(false);
      expect(Ops.resetEffect(e, 'c', id).changed).toBe(true);
      expect(Ops.isDefault(e.getLayerById('c').effects[0])).toBe(true);
    });
    test('mirror resets to one Line axis at 90 with center layer', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'mirror:wallpaper');
      const m = e.getLayerById('c').effects[0];
      m.params.center = 'page';
      m.params.mirrors.push({ id: 'x', type: 'arc' });
      Ops.resetEffect(e, 'c', m.id);
      expect(m.params.center).toBe('layer');
      expect(m.params.mirrors).toHaveLength(1);
      expect(m.params.mirrors[0]).toMatchObject({ type: 'line', angle: 90 });
    });
    test('locked effect refuses reset', () => {
      const e = world();
      e.getLayerById('a').effects[0].params.amplitude = 1;
      e.getLayerById('a').effects[0].locked = true;
      expect(Ops.resetEffect(e, 'a', 'r1')).toMatchObject({ changed: false, blocked: 'effect-locked' });
    });
  });

  describe('clear', () => {
    test('counts removed effects across owners', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'twist');
      expect(Ops.clearEffects(e, ['a', 'b', 'c'])).toMatchObject({ count: 3 });
      expect(Ops.clearEffects(e, ['a', 'b', 'c']).count).toBe(0);
    });
  });

  describe('clipboard and paste', () => {
    test('copyList / copyOne snapshot independently of later edits', () => {
      const e = world();
      const list = Ops.copyList(e, 'a');
      const one = Ops.copyOne(e, 'a', 'j1');
      e.getLayerById('a').effects[0].params.amplitude = 1;
      expect(list).toMatchObject({ kind: 'list' });
      expect(list.effects).toHaveLength(2);
      expect(list.effects[0].params.amplitude).toBe(3.2);
      expect(one).toMatchObject({ kind: 'single' });
      expect(one.effects).toHaveLength(1);
      expect(Ops.copyList(e, 'c')).toBeNull();
      expect(Ops.copyOne(e, 'a', 'zz')).toBeNull();
    });
    test('paste list replaces, counts replaced, new ids, master forced on, expanded', () => {
      const e = world();
      const clip = Ops.copyList(e, 'a');
      Ops.addEffect(e, ['c'], 'twist');
      Ops.addEffect(e, ['c'], 'twist');
      e.getLayerById('c').effectsEnabled = false;
      e.getLayerById('c').effectsCollapsed = true;
      const res = Ops.paste(e, ['c', 'b'], clip);
      expect(res).toMatchObject({ replaced: 2, pasted: 4 });
      expect(e.getLayerById('c').effects.map((x) => x.type)).toEqual(['ripple', 'jitter']);
      expect(e.getLayerById('c').effectsEnabled).toBe(true);
      expect(e.getLayerById('c').effectsCollapsed).toBe(false);
      const all = [...ids(e, 'c'), ...ids(e, 'b'), 'r1', 'j1'];
      expect(new Set(all).size).toBe(6);
    });
    test('paste single appends, or inserts below the anchor effect on the anchor owner', () => {
      const e = world();
      const one = Ops.copyOne(e, 'a', 'r1');
      Ops.paste(e, ['c'], one);
      expect(e.getLayerById('c').effects).toHaveLength(1);
      const res = Ops.paste(e, ['a', 'c'], one, { afterEffectId: 'r1', anchorOwner: 'a' });
      expect(res.replaced).toBe(0);
      expect(e.getLayerById('a').effects.map((x) => x.type)).toEqual(['ripple', 'ripple', 'jitter']);
      expect(e.getLayerById('c').effects).toHaveLength(2);
    });
    test('paste of a mirror clip clones nested axis state independently', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'mirror:line');
      const clip = Ops.copyOne(e, 'c', e.getLayerById('c').effects[0].id);
      Ops.paste(e, ['b'], clip);
      e.getLayerById('b').effects[0].params.mirrors[0].angle = 12;
      expect(e.getLayerById('c').effects[0].params.mirrors[0].angle).toBe(90);
    });
    test('empty clip or no owners is a no-op', () => {
      const e = world();
      expect(Ops.paste(e, ['c'], null)).toMatchObject({ pasted: 0, replaced: 0 });
      expect(Ops.paste(e, [], { kind: 'list', effects: [fx('z')] }).pasted).toBe(0);
    });
  });

  describe('scale', () => {
    test('multiplies amplitude, wavelength, jitter and noise amplitude; divides noise zoom; clamps', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'noise', { params: { noises: [{ amplitude: 1.5, zoom: 0.05 }], limitExtremes: false } });
      Ops.addEffect(e, ['c'], 'twist');
      const res = Ops.scaleEffects(e, ['a', 'c'], 2);
      const a = e.getLayerById('a').effects;
      expect(a[0].params.amplitude).toBe(6);
      expect(a[0].params.wavelength).toBe(18);
      expect(a[1].params.amount).toBe(1.2);
      const n = e.getLayerById('c').effects[0].params.noises[0];
      expect(n.amplitude).toBe(3);
      expect(n.zoom).toBeCloseTo(0.025, 6);
      expect(e.getLayerById('c').effects[1].params.angle).toBe(25);
      expect(res.count).toBe(3);
    });
    test('clamps to the slider max and reports capped values', () => {
      const e = world();
      e.getLayerById('a').effects[0].params.amplitude = 5;
      const res = Ops.scaleEffects(e, ['a'], 2);
      expect(e.getLayerById('a').effects[0].params.amplitude).toBe(6);
      expect(res.capped).toBeGreaterThanOrEqual(1);
    });
    test('scale 1 is a no-op', () => {
      const e = world();
      const before = JSON.stringify(e.layers);
      Ops.scaleEffects(e, ['a'], 1);
      expect(JSON.stringify(e.layers)).toBe(before);
    });
  });

  describe('editParams / changeType', () => {
    test('editParams reports changed only on a real change', () => {
      const e = world();
      expect(Ops.editParams(e, 'a', 'r1', (p) => { p.amplitude = 4; }).changed).toBe(true);
      expect(Ops.editParams(e, 'a', 'r1', (p) => { p.amplitude = 4; }).changed).toBe(false);
      expect(e.getLayerById('a').effects[0].params.amplitude).toBe(4);
    });
    test('a mutator may return replacement params; locked effects are blocked', () => {
      const e = world();
      Ops.editParams(e, 'a', 'j1', () => ({ amount: 2 }));
      expect(e.getLayerById('a').effects[1].params).toEqual({ amount: 2 });
      e.getLayerById('a').effects[1].locked = true;
      expect(Ops.editParams(e, 'a', 'j1', (p) => { p.amount = 1; })).toMatchObject({ changed: false, blocked: 'effect-locked' });
    });
    test('changeType within a category carries matching keys and keeps id, enabled, envelope, seed', () => {
      const e = world();
      const j = e.getLayerById('a').effects[1];
      j.params.limitExtremes = true;
      j.seed = 7;
      j.envelope.strength = 40;
      j.enabled = false;
      const res = Ops.changeType(e, 'a', 'j1', 'ripple');
      expect(res.carried).toBe(true);
      expect(j.type).toBe('ripple');
      expect(j.id).toBe('j1');
      expect(j.enabled).toBe(false);
      expect(j.seed).toBe(7);
      expect(j.envelope.strength).toBe(40);
      expect(j.params.limitExtremes).toBe(true);
      expect(j.params.amplitude).toBe(Ops.defaultParams('ripple').amplitude);
    });
    test('changeType across categories resets params', () => {
      const e = world();
      const res = Ops.changeType(e, 'a', 'r1', 'clip');
      expect(res.carried).toBe(false);
      expect(e.getLayerById('a').effects[0]).toMatchObject({ type: 'clip', id: 'r1' });
      expect(e.getLayerById('a').effects[0].params.amplitude).toBeUndefined();
    });
    test('mirror subtype change swaps the axis but keeps the center', () => {
      const e = world();
      Ops.addEffect(e, ['c'], 'mirror:line');
      const m = e.getLayerById('c').effects[0];
      m.params.center = 'page';
      Ops.changeType(e, 'c', m.id, 'mirror', 'radial');
      expect(m.params.mirrors[0].type).toBe('radial');
      expect(m.params.center).toBe('page');
    });
  });

  describe('resolveTargets', () => {
    test('skips descendants of selected ancestors (nested selection)', () => {
      const e = world();
      const r = Ops.resolveTargets(e, ['g1', 'a', 'c']);
      expect(r.ok).toEqual(['g1', 'c']);
      expect(r.skippedNested).toEqual(['a']);
    });
    test('locked targets are skipped; all locked leaves ok empty', () => {
      const e = world();
      const lockedSet = new Set(['c']);
      const r = Ops.resolveTargets(e, ['b', 'c'], { isLocked: (id) => lockedSet.has(id) });
      expect(r.ok).toEqual(['b']);
      expect(r.locked).toEqual(['c']);
      const r2 = Ops.resolveTargets(e, ['c'], { isLocked: () => true });
      expect(r2.ok).toEqual([]);
      expect(r2.locked).toEqual(['c']);
    });
    test('scene3d layers and their children are unsupported (D7)', () => {
      const s = G('s1', { type: 'scene3d', containerRole: 'scene' });
      const k = L('k', { parentId: 's1', type: 'object3d' });
      const e = mkEngine([s, k, L('c')]);
      const r = Ops.resolveTargets(e, ['s1', 'c']);
      expect(r.unsupported).toEqual(['s1']);
      expect(r.ok).toEqual(['c']);
      const r2 = Ops.resolveTargets(e, ['k', 'c']);
      expect(r2.unsupported).toEqual(['k']);
      expect(r2.ok).toEqual(['c']);
    });
    test('unknown and duplicate ids are dropped', () => {
      const e = world();
      expect(Ops.resolveTargets(e, ['c', 'c', 'zz']).ok).toEqual(['c']);
      expect(Ops.resolveTargets(e, []).ok).toEqual([]);
    });
  });

  describe('lock helper (_lvlEffLocked semantics)', () => {
    test('self or ancestor lock counts unless the locked parent is a mask', () => {
      const e = world();
      const isLocked = Ops.makeIsLocked(e, new Set(['g1']));
      expect(isLocked('g1')).toBe(true);
      expect(isLocked('a')).toBe(true);
      expect(isLocked('c')).toBe(false);
      e.getLayerById('g1').mask = { enabled: true };
      expect(Ops.makeIsLocked(e, new Set(['g1']))('a')).toBe(false);
    });
  });

  describe('misc helpers', () => {
    test('hasEnabledEffects looks through a group subtree and honors the master', () => {
      const e = world();
      expect(Ops.hasEnabledEffects(e, 'g1')).toBe(true);
      expect(Ops.hasEnabledEffects(e, 'c')).toBe(false);
      e.getLayerById('a').effectsEnabled = false;
      expect(Ops.hasEnabledEffects(e, 'g1')).toBe(false);
    });
    test('newId is unique across calls', () => {
      const s = new Set();
      for (let i = 0; i < 200; i += 1) s.add(Ops.newId());
      expect(s.size).toBe(200);
    });
  });
});
