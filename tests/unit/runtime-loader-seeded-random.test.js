// The shared loader seeds the app's Math.random, so a layer a test adds without a seed is the same layer on every run.
// Before this, unlucky random seeds failed CI now and then (shape Simplify, Topo Randomize, Reaction Diffusion).
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const newLayerSeeds = async (options) => {
  const runtime = await loadVecturaRuntime(options);
  try {
    const engine = new runtime.window.Vectura.VectorEngine();
    return [0, 1, 2, 3].map(() => {
      const id = engine.addLayer('spiral');
      return engine.layers.find((l) => l.id === id).params.seed;
    });
  } finally { runtime.cleanup(); }
};

describe('shared runtime loader: seeded Math.random', () => {
  test('two fresh runtimes give new layers the same seeds, and the seeds still differ from layer to layer', async () => {
    const first = await newLayerSeeds();
    expect(await newLayerSeeds()).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });

  test('the test file keeps its own Math.random', async () => {
    const own = Math.random;
    const runtime = await loadVecturaRuntime();
    expect(Math.random).toBe(own);
    expect(runtime.window.Math.random).not.toBe(own);
    runtime.cleanup();
  });
});
