// Parity P3a (layer-effects 1B): wavetable Edge/Vertical Noise Dampening now
// computed by Vectura.Falloff must stay byte-identical to the pre-refactor
// output pinned in tests/fixtures/falloff/wavetable-dampening-golden.json.
// Regenerate only on an intended change: node scripts/gen-falloff-golden.js
const fs = require('fs');
const path = require('path');
const { buildCases, renderCase, exactHash, loadVecturaRuntime } = require('../helpers/wavetable-dampening-grid');

const golden = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'falloff', 'wavetable-dampening-golden.json'), 'utf8')
);

describe('wavetable dampening parity (Falloff core)', () => {
  let runtime;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });
  afterAll(() => runtime.cleanup());

  const cases = buildCases();

  test('golden covers every case in the grid', () => {
    expect(Object.keys(golden).sort()).toEqual(cases.map((c) => c.id).sort());
    expect(cases.length).toBeGreaterThanOrEqual(100);
  });

  test('dampening actually changes output (the grid is not vacuous)', () => {
    const hashes = new Set(Object.values(golden).map((g) => g.hash));
    expect(hashes.size).toBeGreaterThan(25);
  });

  test.each(cases.map((c) => [c.id, c]))('%s is byte-identical to the golden', (id, c) => {
    const paths = renderCase(runtime, c.params);
    expect({ paths: paths.length, points: paths.reduce((n, p) => n + p.length, 0), hash: exactHash(paths) }).toEqual(golden[id]);
  });

  test('saved param keys are unchanged (edgeFade*, verticalFade*)', () => {
    const { Falloff } = runtime.window.Vectura;
    const keys = Object.keys(Falloff.toWavetableParams(Falloff.fromWavetableParams({ edgeFade: 10, verticalFade: 10 }))).sort();
    expect(keys).toEqual([
      'edgeFade', 'edgeFadeFeather', 'edgeFadeMode', 'edgeFadeThreshold',
      'verticalFade', 'verticalFadeFeather', 'verticalFadeMode', 'verticalFadeThreshold',
    ]);
  });
});
