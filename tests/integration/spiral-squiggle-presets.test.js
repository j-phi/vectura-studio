/*
 * Squiggle Spiral -> Spiral consolidation: every old Squiggle Spiral preset must still draw
 * (nearly) the same line, both through its converted Spiral preset file and through the
 * migration function that rewrites old saved layers and user presets.
 *
 * The fixture holds fingerprints of the REMOVED generator's output (tests/fixtures/squiggle-spiral-legacy.json).
 * Rose Zigzag is looser: its Wobble (private noise) has no Spiral equivalent and is dropped.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { compare } = require('../helpers/path-similarity');

const fx = require('../fixtures/squiggle-spiral-legacy.json');

const TIGHT = { length: 0.01, meanDist: 0.05, p95Dist: 0.1, gridDiff: 0.02 };
const LOOSE_IDS = { 'squigglespiral-rose-zigzag': { length: 0.06, meanDist: 0.5, p95Dist: 1.2, gridDiff: 0.25 } };

describe('Squiggle Spiral presets drawn as Spiral', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const draw = (params) => {
    const p = { ...JSON.parse(JSON.stringify(params)), seed: fx.seed };
    return V.AlgorithmRegistry.spiral.generate(p, new V.SeededRNG(fx.seed), new V.SimpleNoise(fx.seed), fx.bounds);
  };
  const assertClose = (id, via, entry, paths) => {
    const r = compare(entry, paths, fx.bounds);
    // eslint-disable-next-line no-console
    console.log(`[squiggle->spiral] ${id} via ${via}: lengthRatio=${r.lengthRatio.toFixed(4)} meanDist=${r.meanDist.toFixed(4)} p95Dist=${r.p95Dist.toFixed(4)} gridDiff=${r.gridDiff.toFixed(4)}`);
    const tol = LOOSE_IDS[id] || TIGHT;
    expect(paths).toHaveLength(1);
    expect(Math.abs(r.lengthRatio - 1)).toBeLessThan(tol.length);
    expect(r.meanDist).toBeLessThan(tol.meanDist);
    expect(r.p95Dist).toBeLessThan(tol.p95Dist);
    expect(r.gridDiff).toBeLessThan(tol.gridDiff);
  };

  const ids = Object.keys(fx.presets);

  test('fixture covers the 7 old presets and each has a converted preset id', () => {
    expect(ids).toHaveLength(7);
    ids.forEach((id) => expect(V.SpiralMigrations.SQUIGGLE_PRESET_IDS[id]).toMatch(/^spiral-squiggle-/));
  });

  test.each(ids)('%s: converted preset file draws like the old generator', (id) => {
    const newId = V.SpiralMigrations.SQUIGGLE_PRESET_IDS[id];
    const file = path.join(__dirname, '../../user-presets/spiral', `${newId}.vectura`);
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(doc.meta.system).toBe('spiral');
    expect(doc.meta.group).toBe('Squiggle Spiral');
    const params = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.spiral)), ...doc.layers[0].params };
    assertClose(id, 'preset file', fx.presets[id], draw(params));
  });

  test.each(ids)('%s: the bundled preset library holds the converted preset', (id) => {
    const newId = V.SpiralMigrations.SQUIGGLE_PRESET_IDS[id];
    const hit = (V.PresetLibraries.spiral || []).find((p) => p.id === newId);
    expect(hit, newId).toBeTruthy();
    expect(hit.group).toBe('Squiggle Spiral');
  });

  test.each(ids)('%s: migrating the old params draws like the old generator', (id) => {
    const entry = fx.presets[id];
    const out = V.SpiralMigrations.squiggleParamsToSpiral({ ...entry.params, preset: id }, V.ALGO_DEFAULTS.spiral);
    expect(out.preset).toBe(V.SpiralMigrations.SQUIGGLE_PRESET_IDS[id]);
    assertClose(id, 'migration', entry, draw(out));
  });
});
