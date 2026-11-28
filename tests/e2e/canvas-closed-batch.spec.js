const { test, expect } = require('@playwright/test');

// F5: Chrome's closePath() costs O(subpaths already in the canvas path), so one batch of thousands of closed
// loops was quadratic (17.5k topo contours: 15 s). The renderer now strokes every 500 closed subpaths.
// Pins (a) agreement with the unbatched render (edge antialiasing aside), (b) a generous wall-clock bound.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.engine && window.app.renderer));
};

// Installs `n` closed loops (spaced so none touch) as the layer's drawn geometry, then renders once per limit.
// Closed loops drawn with curves on take the PathDraw quadratic branch, which emits closePath.
const renderLoops = (page, { n, curves, limits }) => page.evaluate(({ n, curves, limits }) => {
  const app = window.app; const e = app.engine; const r = app.renderer;
  e.layers.slice().forEach((l) => e.removeLayer(l.id));
  const id = e.addLayer('topo'); e.activeLayerId = id;
  const layer = e.layers.find((l) => l.id === id);
  layer.params.curves = curves;
  const loops = [];
  for (let i = 0; i < n; i += 1) {
    const cx = (i % 120) * 2.2 + 10; const cy = Math.floor(i / 120) * 2.2 + 10; const q = [];
    for (let k = 0; k <= 10; k += 1) { const a = (k / 10) * Math.PI * 2; q.push({ x: cx + 0.9 * Math.cos(a), y: cy + 0.9 * Math.sin(a) }); }
    loops.push(q);
  }
  layer.paths = loops; layer.displayPaths = loops; layer.effectivePaths = loops; layer.optimizedPaths = loops; layer.dividedPaths = null;
  const c = document.getElementById('main-canvas');
  return limits.map((limit) => {
    r.batchClosedLimit = limit;
    const t = performance.now(); r.draw(); const ms = performance.now() - t;
    const px = r.ctx.getImageData(0, 0, c.width, c.height).data;
    r.batchClosedLimit = 0;
    return { limit, ms, px: Array.from(px), loops: loops.length };
  });
}, { n, curves, limits });

for (const curves of [true, false]) {
  test(`closed-loop batches (curves ${curves}) match the single-path render`, async ({ page }) => {
    test.setTimeout(120000);
    await boot(page);
    const [ref, batched] = await renderLoops(page, { n: 1600, curves, limits: [1e9, 0] });
    // Not byte-identical: Skia antialiases a short tail batch with its analytic rasterizer and a huge path with
    // supersampling, which differ by a few levels on edge pixels. Joins, caps and geometry must still agree.
    let max = 0; let off = 0; let ink = 0;
    for (let i = 0; i < ref.px.length; i += 1) {
      const d = Math.abs(ref.px[i] - batched.px[i]);
      if (d > max) max = d;
      if (d > 0) off += 1;
      if (ref.px[i] !== ref.px[i % 4]) ink += 1;
    }
    expect(ink).toBeGreaterThan(1000);
    expect(max).toBeLessThanOrEqual(8);
    expect(off).toBeLessThan(ref.px.length * 0.02);
  });
}

test('thousands of closed contours render in well under the old quadratic time', async ({ page }) => {
  test.setTimeout(120000);
  await boot(page);
  const [r] = await renderLoops(page, { n: 12000, curves: true, limits: [0] });
  // Before: ~10 s for 12k loops (4.8k took 1.9 s, 17.5k took 15 s). Generous bound for a loaded 2-core box.
  expect(r.ms).toBeLessThan(3000);
});
