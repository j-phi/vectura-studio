const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/core/param-schema.js', 'src/config/seed-relevance.js']);

describe('SeedRelevance', () => {
  test('pure-math generators ignore the seed', () => {
    const SR = load().SeedRelevance;
    ['spirograph', 'lissajous'].forEach((type) => {
      const r = SR.evaluate(type, { seed: 5, noises: [{ enabled: true }] });
      expect(r).toEqual({ known: true, affects: false, ids: [] });
    });
  });

  test('harmonograph depends on the seed only while gap randomness is above zero', () => {
    const SR = load().SeedRelevance;
    expect(SR.evaluate('harmonograph', { gapRandomness: 0 }).affects).toBe(false);
    const on = SR.evaluate('harmonograph', { gapRandomness: 0.3 });
    expect(on.affects).toBe(true);
    expect(on.ids).toEqual(['gapRandomness']);
  });

  test('undeclared algorithms are unknown and treated as seed-live', () => {
    const SR = load().SeedRelevance;
    expect(SR.evaluate('flowfield', {})).toMatchObject({ affects: true });
    expect(SR.evaluate('flowfield', {}).known).toBe(false);
  });

  test('the notice copy is the agreed line', () => {
    expect(load().SeedRelevance.NOTE).toBe('This result is exact math, so the seed has no effect.');
  });
});
