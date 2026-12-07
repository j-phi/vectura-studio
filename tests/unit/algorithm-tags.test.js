/*
 * Algorithm picker tags (src/config/algorithm-tags.js): every visible algorithm carries exactly one intent and one or
 * two traits, so a new algorithm cannot reach the picker untagged and un-filterable.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('algorithm picker tags', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const visibleTypes = () => Object.keys(V.ALGO_DEFAULTS)
    .filter((t) => V.ALGO_DEFAULTS[t] && typeof V.ALGO_DEFAULTS[t] === 'object' && !V.ALGO_DEFAULTS[t].hidden);

  test('the vocabulary is the approved intent and trait list', () => {
    expect(V.ALGORITHM_TAGS.intents).toEqual(['Organic', 'Geometric', 'Harmonic', 'Nature', '3D forms', 'From image']);
    expect(V.ALGORITHM_TAGS.traits).toEqual([
      'Noise-driven', 'Single line', 'Tiles', 'Growth', 'Physics', 'Curves', 'Contours', 'Image input', 'Hidden-line 3D',
    ]);
  });

  test('every non-hidden algorithm has exactly one intent and 1-2 valid traits', () => {
    const T = V.ALGORITHM_TAGS;
    const bad = [];
    visibleTypes().forEach((type) => {
      const tag = T.byType[type];
      if (!tag) { bad.push(`${type}: untagged`); return; }
      if (typeof tag.intent !== 'string' || !T.intents.includes(tag.intent)) bad.push(`${type}: intent ${tag.intent}`);
      if (!Array.isArray(tag.traits) || tag.traits.length < 1 || tag.traits.length > 2) bad.push(`${type}: trait count`);
      else if (new Set(tag.traits).size !== tag.traits.length || tag.traits.some((x) => !T.traits.includes(x))) bad.push(`${type}: traits ${tag.traits}`);
      if (!Array.isArray(tag.goodFor) || !tag.goodFor.length || tag.goodFor.some((g) => !g || typeof g !== 'string')) bad.push(`${type}: goodFor`);
    });
    expect(bad).toEqual([]);
  });

  test('no tag row is left behind for an algorithm that no longer exists or is hidden', () => {
    const visible = new Set(visibleTypes());
    expect(Object.keys(V.ALGORITHM_TAGS.byType).filter((t) => !visible.has(t))).toEqual([]);
  });
});
