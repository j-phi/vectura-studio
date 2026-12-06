/**
 * Noise stack sampler parity, group b (consolidation study 5.6).
 *
 * Every type below draws exactly what it drew before its per-layer noise loop
 * moved onto NoiseRack.createStackSampler. See tests/helpers/noise-stack-parity.js.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { createParity, checkCases } = require('../helpers/noise-stack-parity');

const TYPES = ['flowfield', 'grid', 'phylla', 'cellMosaic', 'diffGrowth', 'isoVoxel', 'noiseTorus', 'radialRays', 'scaleTess', 'truchet', 'petalisDesigner', 'imageNoiseField'];

describe('noise stack sampler parity (b)', () => {
  let rt;
  let parity;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    parity = createParity(rt.window.Vectura);
  });
  afterAll(() => rt && rt.cleanup());

  test.each(TYPES)('%s draws exactly as before', (type) => {
    const cases = type === 'imageNoiseField' ? parity.imageNoiseFieldCases() : parity.cases(type);
    const { mismatches, missing } = checkCases(cases);
    // Joined strings, so a CI failure names the case and both signatures.
    expect(mismatches.join('\n')).toBe('');
    expect(missing.join('\n')).toBe('');
  }, 300000);
});
