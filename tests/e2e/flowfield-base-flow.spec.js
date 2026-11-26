const { test, expect } = require('@playwright/test');

// Flowfield base flow is the always-on foundation; noise layers add on top of it.
const setup = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('flowfield');
    Object.assign(e.getLayerById(id).params, { density: 500, maxSteps: 120, chaos: 0, force: 1, smoothing: 0, simplify: 0 });
    e.generate(id);
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    return id;
  });
};
const sigOf = (page, id) => page.evaluate((id) => {
  const L = window.app.engine.getLayerById(id);
  return (L.paths || []).slice(0, 40).map((p) => p.slice(0, 6).map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(';')).join('|');
}, id);
const typeSelect = (page) => page.locator('#dynamic-controls select:not(.sr-only)')
  .filter({ has: page.locator('option[value="swirl"]') });

test('a new flowfield layer is born with the drift base flow', async ({ page }) => {
  const id = await setup(page);
  const params = await page.evaluate((id) => window.app.engine.getLayerById(id).params, id);
  expect(params.baseFlow).toBe('drift');
  expect(params.baseFlowWeight).toBe(1);
  await expect(typeSelect(page)).toHaveValue('drift');
  await expect(page.locator('#dynamic-controls .control-section-hint', { hasText: 'noise layers add on top' })).toBeVisible();
});

test('changing the base flow type with noise on changes the canvas', async ({ page }) => {
  const id = await setup(page);
  const before = await page.locator('#main-canvas').screenshot();
  const beforeSig = await sigOf(page, id);
  await typeSelect(page).selectOption('swirl');
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.baseFlow, id)).toBe('swirl');
  await expect.poll(() => sigOf(page, id)).not.toBe(beforeSig);
  await page.waitForTimeout(400);
  expect((await page.locator('#main-canvas').screenshot()).equals(before)).toBe(false);
});

test('toggling the noise eye changes the canvas', async ({ page }) => {
  const id = await setup(page);
  const beforeSig = await sigOf(page, id);
  const before = await page.locator('#main-canvas').screenshot();
  await page.getByRole('button', { name: 'Disable noise 1' }).click();
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.noises[0].enabled, id)).toBe(false);
  await expect.poll(() => sigOf(page, id)).not.toBe(beforeSig);
  await page.waitForTimeout(400);
  expect((await page.locator('#main-canvas').screenshot()).equals(before)).toBe(false);
});

test('Field weight 0 (typed in the UI) leaves the base flow, not horizontal lines', async ({ page }) => {
  const id = await setup(page);
  const input = page.getByLabel('Field weight: numeric').first();
  await input.fill('0');
  await input.press('Enter');
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.noises[0].amplitude, id)).toBe(0);
  await expect.poll(async () => page.evaluate((id) => {
    const L = window.app.engine.getLayerById(id);
    let sx = 0; let sy = 0; let n = 0;
    (L.paths || []).forEach((p) => { for (let i = 1; i < p.length; i += 1) { const t = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x); sx += Math.cos(t); sy += Math.sin(t); n += 1; } });
    return n ? 1 - Math.hypot(sx, sy) / n : 0;
  }, id)).toBeGreaterThan(0.02);
});
