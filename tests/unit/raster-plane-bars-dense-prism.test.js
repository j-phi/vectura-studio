/*
 * Raster-Plane bars: a dense prism grid must not overflow the call stack.
 * Randomize produced 31 x 34 heptagons with See-Through ON. The edge list was spread into
 * `paths.push(...edges)`, which throws "Maximum call stack size exceeded" and left the layer blank.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Raster-Plane bars: dense prism grids', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const gen = (extra) => V.AlgorithmRegistry.rasterPlane.generate(
    { mode: 'bars', amplitude: 6.5, artworkSize: 193, smoothing: 0, ...extra },
    null,
    new V.SimpleNoise(5),
    { width: 400, height: 400 },
  );

  test.each([true, false])('31 x 34 heptagons (seeThrough %s) draw paths instead of throwing', (seeThrough) => {
    const paths = gen({
      barRows: 31, barColumns: 34, barSides: 7, barRotate: -24, barCornerRadius: 89,
      barGap: 1.6, barHeightSteps: 16, seeThrough,
    });
    expect(paths.length).toBeGreaterThan(0);
  });
});
