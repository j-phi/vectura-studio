const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/config/ink-sets.js', 'src/core/ink-mix.js']);

describe('InkMix role fallback', () => {
  const M = load().InkMix;
  const expected = {
    1: { key: 'key', shadow: 'key', accent: 'key', tint: 'key', paper: 'key' },
    2: { key: 'key', shadow: 'shadow', accent: 'shadow', tint: 'shadow', paper: 'shadow' },
    3: { key: 'key', shadow: 'shadow', accent: 'accent', tint: 'accent', paper: 'accent' },
    4: { key: 'key', shadow: 'shadow', accent: 'accent', tint: 'tint', paper: 'tint' },
    5: { key: 'key', shadow: 'shadow', accent: 'accent', tint: 'tint', paper: 'paper' },
  };
  for (let n = 1; n <= 5; n++) {
    it(`resolves every role at ${n} pen(s)`, () => {
      Object.keys(expected[n]).forEach((role) => expect(M.resolveRole(role, n)).toBe(expected[n][role]));
      expect(M.activeRoles(n)).toEqual(['key', 'shadow', 'accent', 'tint', 'paper'].slice(0, n));
    });
  }
  it('clamps the count and tolerates junk', () => {
    expect(M.clampCount(0)).toBe(1);
    expect(M.clampCount(99)).toBe(5);
    expect(M.clampCount('x')).toBe(3);
    expect(M.resolveRole('nope', 3)).toBe('key');
  });
  it('maps roles to pen objects, walking on when the pen list is short', () => {
    const pens = [{ id: 'a' }, { id: 'b' }];
    expect(M.resolvePenId('tint', { pens, count: 4 })).toBe('b');
    expect(M.resolvePenId('key', { pens, count: 4 })).toBe('a');
    expect(M.resolvePenId('accent', { pens, count: 1 })).toBe('a');
    expect(M.resolvePenId('key', { pens: [], count: 3 })).toBe(null);
  });
  it('sheet count reads the setting, else the pen count', () => {
    expect(M.sheetCount({ pens: [{}, {}] })).toBe(2);
    expect(M.sheetCount({ pens: [{}], inkMix: { count: 4 } })).toBe(4);
    const S = {};
    expect(M.setSheetCount(9, S)).toBe(5);
    expect(S.inkMix.count).toBe(5);
  });
});

describe('InkMix screen angles', () => {
  const M = load().InkMix;
  it('pen i sits at base + 180 * i / n', () => {
    expect(M.screenAngles(1, 15)).toEqual([15]);
    expect(M.screenAngles(2, 0)).toEqual([0, 90]);
    expect(M.screenAngles(3, 10)).toEqual([10, 70, 130]);
    const a = M.screenAngles(5, 45);
    a.forEach((v, i) => expect(v).toBeCloseTo(45 + (36 * i), 9));
  });
});

describe('InkMix sets and apply plan', () => {
  const M = load().InkMix;
  const set = { name: 'S', roles: { key: '#000000', shadow: '#111111', accent: '#222222', tint: '#333333', paper: '#ffffff' } };
  it('normalizes untrusted sets', () => {
    expect(M.normalizeSet({ name: 'x', roles: { key: '#ABC' } }).roles.key).toBe('#aabbcc');
    expect(M.normalizeSet({ name: 'x', roles: { shadow: '#000000' } })).toBe(null);
    expect(M.normalizeSet({ name: '', roles: { key: '#000000' } })).toBe(null);
    expect(M.normalizeSet({ name: 'x', roles: { key: 'red' } })).toBe(null);
    const poisoned = JSON.parse('{"name":"x","roles":{"key":"#000000","__proto__":{"a":1}}}');
    expect(Object.keys(M.normalizeSet(poisoned).roles)).toEqual(['key']);
  });
  it('colorFor falls back along the chain', () => {
    const partial = { roles: { key: '#000000', shadow: '#111111' } };
    expect(M.colorFor(partial, 'tint', 4)).toBe('#111111');
  });
  it('apply never recolors existing pens unless asked', () => {
    const pens = [{ color: '#abcdef' }, { color: '#fedcba' }];
    const keep = M.planApply(set, pens, 4, { recolor: false });
    expect(keep.add).toEqual([2, 3]);
    expect(keep.recolor).toEqual([]);
    expect(keep.colors).toEqual(['#000000', '#111111', '#222222', '#333333']);
    const all = M.planApply(set, pens, 4, { recolor: true });
    expect(all.recolor).toEqual([0, 1]);
  });
});
