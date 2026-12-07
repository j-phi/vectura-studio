/**
 * Topoform Ring Lines perf smoke. Torus, primitiveDetail 70, ring family 'both', Hidden Lines = Remove,
 * displace modifier (amount 8). Measured in node on 2026-12-06: about 0.55 s per generate() (9.9k two-point
 * segments occluded against about 5k faces, batched). The budget is a generous absolute ceiling (about 3x the
 * measurement, 1.7 s) rounded up for loaded machines; the segment count pins the workload so the budget cannot
 * be met by drawing less.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const BUDGET_MS = 2000;

describe('Topoform Ring Lines perf', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  test('torus detail 70, both families, hidden-line remove, displace stays inside the budget', () => {
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const params = {
      sourceMode: 'torus', renderMode: 'rings', primitiveDetail: 70, ringFamily: 'both', hiddenLineMode: 'remove',
      primitiveScaleX: 60, primitiveScaleY: 60, primitiveScaleZ: 60, showOutline: false,
      meshModifiers: [{ id: 'd1', type: 'displace', amount: 8, scale: 0.03 }],
    };
    const run = () => AlgorithmRegistry.topoform.generate({ ...params }, new SeededRNG(0), new SimpleNoise(0), { width: 400, height: 400 });
    run(); // warm up
    const t0 = Date.now();
    const paths = run();
    const elapsed = Date.now() - t0;
    expect(paths.length).toBeGreaterThan(5000);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  }, 60000);
});
