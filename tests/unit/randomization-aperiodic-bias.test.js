/*
 * Randomize must not pick Aperiodic Tiles settings that draw nothing. A 50 mm Tile Scale, a 68 % circle clip
 * at the lower left, Show = Small only and Drop Tiles = 48 % leave 0 tiles on a 279 x 216 mm page.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { applyAlgorithmBias } = require('../../src/ui/randomization-utils.js');

const BLANK = {
  tiling: 'penroseP2', generations: 4, tileScale: 50.5, rotation: -102, drawOutline: false, drawArcs: false,
  drawInset: false, insetAmount: 49, smoothing: 0, simplify: 0, curves: true, offsetX: -32, offsetY: 40,
  clipShape: 'circle', clipSize: 68, lens: -19, warp: 12, warpScale: 81, dropChance: 48, scatter: 52,
  showClasses: 'small', arcFamily: 'primary', arcLines: 4, arcGap: 11.5, insetCount: 4, drawStrap: false,
  contactAngle: 39, strapWidth: 8.5, spokes: 'corners', vertexDots: 2, dotScaling: 'uniform',
  hatchMode: 'all', hatchSpacing: 13.4, hatchAngle: 28, seed: 95188,
};
const BOUNDS = { width: 279, height: 216, m: 20, truncate: true, penWidth: 0.3 };

describe('Randomize bias for Aperiodic Tiles', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const points = (params) => V.AlgorithmRegistry.aperiodic.generate(params, null, new V.SimpleNoise(5), BOUNDS)
    .reduce((n, p) => n + (Array.isArray(p) ? p.length : 0), 0);

  test('the pinned parameters really draw nothing without the bias (repro)', () => {
    expect(points({ ...BLANK })).toBe(0);
  });

  test('the bias keeps enough tiles in view to draw', () => {
    const layer = { type: 'aperiodic', params: { ...BLANK } };
    applyAlgorithmBias(layer, () => 0.5);
    expect(points(layer.params)).toBeGreaterThan(0);
  });

  test('the bias leaves a dense, unclipped setup alone', () => {
    const layer = { type: 'aperiodic', params: { ...BLANK, tileScale: 12, clipShape: 'page', showClasses: 'both', dropChance: 30 } };
    applyAlgorithmBias(layer, () => 0.5);
    expect(layer.params.tileScale).toBe(12);
    expect(layer.params.dropChance).toBe(30);
  });
});
