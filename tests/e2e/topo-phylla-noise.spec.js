const { test, expect } = require('@playwright/test');

const boot = async (page, type) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate((type) => {
    const e = window.app.engine;
    const id = e.addLayer(type);
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    window.app.regen();
    return id;
  }, type);
};
const layerPaths = (page, id) =>
  page.evaluate((id) => {
    const l = window.app.engine.getLayerById(id);
    return (l.paths || []).map((p) => (p.meta && p.meta.kind === 'circle' ? [{ x: p.meta.cx, y: p.meta.cy }] : p.map((q) => ({ x: q.x, y: q.y }))));
  }, id);

test('topo: hiding every noise layer keeps contours (built-in base field)', async ({ page }) => {
  const id = await boot(page, 'topo');
  const before = await layerPaths(page, id);
  expect(before.length).toBeGreaterThan(3);
  await page.locator('#left-panel-content button[aria-label="Disable noise 1"]').click();
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.noises.every((n) => n.enabled === false), id)).toBe(true);
  await expect.poll(async () => (await layerPaths(page, id)).length).toBeGreaterThan(3);
  const after = await layerPaths(page, id);
  expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));
  expect(after.flat().every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))).toBe(true);
});

test('phylla: Noise Influence moves dots off the 45 degree diagonal', async ({ page }) => {
  const id = await boot(page, 'phylla');
  const still = await layerPaths(page, id);
  const chip = page.locator('#dynamic-controls input.slider-val[aria-label="Noise Infl.: numeric"]');
  await chip.scrollIntoViewIfNeeded();
  await chip.fill('8');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.noiseInf, id)).toBe(8);
  const moved = await layerPaths(page, id);
  const d = moved.map((p, i) => (still[i] ? { dx: p[0].x - still[i][0].x, dy: p[0].y - still[i][0].y } : null)).filter(Boolean);
  expect(d.length).toBeGreaterThan(50);
  expect(d.filter((v) => Math.abs(v.dx - v.dy) > 1e-6).length / d.length).toBeGreaterThan(0.9);
});
