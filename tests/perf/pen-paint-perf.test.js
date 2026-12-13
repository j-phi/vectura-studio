/**
 * Pen Paint perf: 5,000 paths x 200 points, stroke crossing roughly 10% of them.
 * One generous absolute ceiling (target is well under 100 ms; CI gets headroom).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FILES = [
  'src/vendor/polygon-clipping.umd.js',
  'src/core/geometry-utils.js',
  'src/core/path-draw.js',
  'src/core/path-boolean.js',
  'src/core/fill-boolean.js',
  'src/core/pen-paint.js',
];

describe('PenPaint perf', () => {
  let runtime; let PP;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ profile: 'feature', files: FILES });
    PP = runtime.window.Vectura.PenPaint;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  test('5000 paths x 200 points paint under budget', () => {
    const paths = [];
    for (let row = 0; row < 50; row++) {
      for (let col = 0; col < 100; col++) {
        const p = [];
        for (let i = 0; i < 200; i++) {
          p.push({ x: col * 50 + (i / 199) * 40, y: row * 20 + Math.sin(i * 0.3) * 3 });
        }
        p.meta = { penId: 'red' };
        paths.push(p);
      }
    }
    const samples = [];
    for (let i = 0; i <= 120; i++) samples.push({ x: 200 + i * 8, y: 500 + Math.sin(i * 0.2) * 250 });
    const region = PP.buildBrushRegion(samples, 6);
    PP.paintPaths(paths.slice(0, 300), region, 'blue'); // warm up the JIT
    const t0 = performance.now();
    const res = PP.paintPaths(paths, region, 'blue');
    const ms = performance.now() - t0;
    const touched = res.stats.split + res.stats.retagged;
    // eslint-disable-next-line no-console
    console.log(`[pen-paint perf] ${ms.toFixed(1)} ms, touched ${touched}/${paths.length}, tested ${res.stats.tested}`);
    expect(touched).toBeGreaterThan(paths.length * 0.03);
    expect(touched).toBeLessThan(paths.length * 0.25);
    expect(res.changed).toBe(true);
    expect(ms).toBeLessThan(400);
  });
});
