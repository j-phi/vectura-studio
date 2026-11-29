const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/core/rng.js', 'src/core/param-schema.js']);
const defs = () => ([
  { id: 'spacing', type: 'range', default: 2, min: 0.5, max: 10, step: 0.1, randomRange: [1, 5], seedRelevant: false },
  { id: 'jitter', type: 'range', default: 0, min: 0, max: 1, step: 0.01, seedRelevant: (p) => p.jitter > 0 },
  { id: 'angle', type: 'angle', default: 45, min: 0, max: 360, step: 5 },
  { id: 'closed', type: 'checkbox', default: false },
  { id: 'style', type: 'select', default: 'a', options: [{ value: 'a' }, { value: 'b' }, { value: 'c' }], randomExclude: ['c'] },
  { id: 'extra', type: 'range', default: 1, min: 0, max: 10, step: 1, showIf: (p) => p.closed },
  { id: 'band', type: 'rangeDual', minKey: 'bandMin', maxKey: 'bandMax', min: 0, max: 100, step: 5, defaultMin: 20, defaultMax: 60 },
  { id: 'seed', type: 'range', role: 'seed', default: 7, min: 0, max: 9999, step: 1 },
]);

describe('ParamSchema', () => {
  test('defaults() derives every default, including rangeDual pairs', () => {
    const s = load().ParamSchema.create(defs());
    expect(s.defaults()).toEqual({ spacing: 2, jitter: 0, angle: 45, closed: false, style: 'a', extra: 1, bandMin: 20, bandMax: 60, seed: 7 });
  });

  test('rejects duplicate ids', () => {
    expect(() => load().ParamSchema.create([{ id: 'a' }, { id: 'a' }])).toThrow(/duplicate/);
  });

  test('clamp coerces out-of-range, wrong-type and unknown-option values; keeps unknown keys', () => {
    const s = load().ParamSchema.create(defs());
    const out = s.clamp({ spacing: 99, jitter: 'x', style: 'zzz', closed: 1, bandMin: 90, bandMax: 10, other: 'keep' });
    expect(out.spacing).toBe(10);
    expect(out.jitter).toBe(0);
    expect(out.style).toBe('a');
    expect(out.closed).toBe(true);
    expect([out.bandMin, out.bandMax]).toEqual([10, 90]);
    expect(out.other).toBe('keep');
  });

  test('validate reports errors and returns the clamped params', () => {
    const s = load().ParamSchema.create(defs());
    const r = s.validate({ spacing: 50, style: 'q' });
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.id).sort()).toEqual(['spacing', 'style']);
    expect(r.params.spacing).toBe(10);
    expect(s.validate({ spacing: 3 }).ok).toBe(true);
  });

  test('randomize is deterministic with a seeded rng and stays in range / on step', () => {
    const V = load();
    const s = V.ParamSchema.create(defs());
    const a = s.randomize(s.defaults(), { rng: new V.SeededRNG(42) });
    const b = s.randomize(s.defaults(), { rng: new V.SeededRNG(42) });
    expect(a).toEqual(b);
    expect(a.spacing).toBeGreaterThanOrEqual(1);
    expect(a.spacing).toBeLessThanOrEqual(5);
    expect(Math.abs(a.angle / 5 - Math.round(a.angle / 5))).toBeLessThan(1e-9);
    expect(a.style).not.toBe('c');
    expect(a.bandMax - a.bandMin).toBeGreaterThanOrEqual(5);
    expect(a.seed).toBe(7); // seed role is never dice-rolled
  });

  test('randomize honours locks (flat map, scoped map, function) and does not mutate input', () => {
    const V = load();
    const s = V.ParamSchema.create(defs());
    const p = s.defaults();
    const frozen = JSON.stringify(p);
    const flat = s.randomize(p, { rng: new V.SeededRNG(1), locks: { spacing: true, angle: true, band: true } });
    expect(flat.spacing).toBe(2); expect(flat.angle).toBe(45);
    expect([flat.bandMin, flat.bandMax]).toEqual([20, 60]);
    const scoped = s.randomize(p, { rng: new V.SeededRNG(1), locks: { pend1: { spacing: true } }, scope: 'pend1' });
    expect(scoped.spacing).toBe(2);
    const fn = s.randomize(p, { rng: new V.SeededRNG(1), locks: (id) => id !== 'jitter' });
    expect(fn.spacing).toBe(2);
    expect(fn.jitter).not.toBe(0);
    expect(JSON.stringify(p)).toBe(frozen);
  });

  test('locks use the existing padlock shape: pendulumParamLocks[id][key] === true', () => {
    const V = load();
    const s = V.ParamSchema.create(defs());
    const params = { ...s.defaults(), pendulumParamLocks: { p1: { angle: true } } };
    const out = s.randomize(params, { rng: new V.SeededRNG(3), locks: params.pendulumParamLocks, scope: 'p1' });
    expect(out.angle).toBe(45);
  });

  test('showIf hides a def from randomization until its condition holds', () => {
    const V = load();
    const s = V.ParamSchema.create(defs());
    const hidden = s.randomize({ ...s.defaults(), closed: false }, { random: () => 0.99 });
    // closed is itself randomized (0.99 > 0.5 => true) before `extra` is evaluated, so extra gets rolled.
    expect(hidden.closed).toBe(true);
    const locked = s.randomize({ ...s.defaults() }, { random: () => 0.99, locks: { closed: true } });
    expect(locked.closed).toBe(false);
    expect(locked.extra).toBe(1); // still hidden, untouched
  });

  test('seedAffectsOutput reports responsible visible defs', () => {
    const s = load().ParamSchema.create(defs());
    expect(s.seedAffectsOutput({ jitter: 0 })).toEqual({ affects: false, ids: [] });
    expect(s.seedAffectsOutput({ jitter: 0.3 })).toEqual({ affects: true, ids: ['jitter'] });
    const hiddenOnly = load().ParamSchema.create([
      { id: 'on', type: 'checkbox', default: false },
      { id: 'scatter', type: 'range', default: 1, min: 0, max: 2, showIf: (p) => p.on, seedRelevant: true },
    ]);
    expect(hiddenOnly.seedAffectsOutput({ on: false }).affects).toBe(false);
    expect(hiddenOnly.seedAffectsOutput({ on: true }).affects).toBe(true);
  });

  test('rerollSeed stays in range, is deterministic and respects a seed lock', () => {
    const V = load();
    const s = V.ParamSchema.create(defs());
    const a = s.rerollSeed({ seed: 7 }, { rng: new V.SeededRNG(9) });
    expect(a.seed).toBe(s.rerollSeed({ seed: 7 }, { rng: new V.SeededRNG(9) }).seed);
    expect(a.seed).toBeGreaterThanOrEqual(0); expect(a.seed).toBeLessThanOrEqual(9999);
    expect(s.rerollSeed({ seed: 7 }, { locks: { seed: true } }).seed).toBe(7);
  });

  test('matches RandomizationUtils on a shared control: same step snapping and range semantics', () => {
    const V = load();
    const RU = require('../../src/ui/randomization-utils.js');
    const def = { id: 'spacing', type: 'range', default: 2, min: 0, max: 10, step: 0.5 };
    const layer = { type: 't', params: { spacing: 2 } };
    RU.randomizeLayerParams({ layer, controls: { t: [def] }, commonControls: [], random: () => 0.3 });
    const s = V.ParamSchema.create([def]);
    expect(s.randomize({ spacing: 2 }, { random: () => 0.3 }).spacing).toBe(layer.params.spacing);
  });

  test('clamp treats null and empty string as missing for ranged params (default, not 0)', () => {
    const s = load().ParamSchema.create(defs());
    const out = s.clamp({ spacing: null, angle: '', jitter: '  ' });
    expect(out.spacing).toBe(2);
    expect(out.angle).toBe(45);
    expect(out.jitter).toBe(0);
    expect(s.validate({ spacing: null }).ok).toBe(false);
  });

  test('a ranged def without min/max never produces NaN from randomize', () => {
    const s = load().ParamSchema.create([
      { id: 'free', type: 'range', default: 3, step: 0.5 },
      { id: 'half', type: 'range', default: 1, min: 0 },
    ]);
    for (let k = 0; k < 5; k++) {
      const out = s.randomize(s.defaults(), { random: () => 0.37 });
      expect(Number.isNaN(out.free)).toBe(false);
      expect(Number.isNaN(out.half)).toBe(false);
    }
    expect(s.randomize({}, { random: () => 0.4 }).free).toBe(3);
  });
});
