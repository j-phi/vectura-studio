const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const PR = () => loadFoundationModules(['src/core/utils.js', 'src/ui/param-reset.js']).ParamReset;

describe('ParamReset', () => {
  const factory = { amplitude: 10, mode: 'a', curve: [1, 2], seed: 0, posX: 0 };

  test('isModified compares with tolerance and by structure, and ignores identity keys', () => {
    const r = PR();
    expect(r.isModified({ amplitude: 10 + 1e-12 }, factory, 'amplitude')).toBe(false);
    expect(r.isModified({ amplitude: 11 }, factory, 'amplitude')).toBe(true);
    expect(r.isModified({ curve: [1, 2] }, factory, 'curve')).toBe(false);
    expect(r.isModified({ curve: [1, 3] }, factory, 'curve')).toBe(true);
    expect(r.isModified({ seed: 99, posX: 40 }, factory, 'seed')).toBe(false);
    expect(r.isModified({ posX: 40 }, factory, 'posX')).toBe(false);
    expect(r.isModified({ unknownKey: 1 }, factory, 'unknownKey')).toBe(false);
  });

  test('modifiedIds lists only changed controls', () => {
    expect(PR().modifiedIds({ amplitude: 3, mode: 'a', curve: [1, 2] }, factory)).toEqual(['amplitude']);
  });

  test('resetValue returns a copy, not the factory object', () => {
    const r = PR();
    const v = r.resetValue(factory, 'curve');
    expect(v).toEqual([1, 2]);
    v.push(9);
    expect(factory.curve).toEqual([1, 2]);
  });

  test('resetAll restores everything unlocked and keeps locked controls', () => {
    const r = PR();
    const cur = { amplitude: 50, mode: 'b', curve: [9], seed: 123, paramLocks: { amplitude: true } };
    const next = r.resetAll(cur, factory);
    expect(next.amplitude).toBe(50);
    expect(next.mode).toBe('a');
    expect(next.curve).toEqual([1, 2]);
    expect(next.seed).toBe(0);
    expect(next.paramLocks).toEqual({ amplitude: true });
    expect(cur.mode).toBe('b'); // input untouched
  });

  test('pendulum padlocks keep the pendulum list and its locks', () => {
    const r = PR();
    const cur = { amplitude: 50, pendulums: [{ id: 'p1', freq: 3 }], pendulumParamLocks: { p1: { freq: true } } };
    const next = r.resetAll(cur, { ...factory, pendulums: [{ id: 'p0', freq: 1 }], pendulumParamLocks: {} });
    expect(next.pendulums).toEqual([{ id: 'p1', freq: 3 }]);
    expect(next.pendulumParamLocks).toEqual({ p1: { freq: true } });
    expect(next.amplitude).toBe(10);
  });

  test('with no true pendulum locks the list resets too', () => {
    const r = PR();
    const cur = { pendulums: [{ id: 'p1' }], pendulumParamLocks: { p1: { freq: false } } };
    const next = r.resetAll(cur, { pendulums: [{ id: 'p0' }], pendulumParamLocks: {} });
    expect(next.pendulums).toEqual([{ id: 'p0' }]);
  });
});
