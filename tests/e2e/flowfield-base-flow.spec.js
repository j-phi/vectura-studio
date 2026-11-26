const { test, expect } = require('@playwright/test');

// Flowfield base flow: with the only noise layer hidden, the Base flow control still steers the lines.
test('hiding the noise layer then changing Base flow changes the drawing', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  const id = await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('flowfield');
    Object.assign(e.getLayerById(id).params, { density: 500, maxSteps: 120, angleOffset: 90, chaos: 0, force: 1, smoothing: 0, simplify: 0 });
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    return id;
  });
  const sig = () => page.evaluate((id) => {
    const L = window.app.engine.getLayerById(id);
    return (L.paths || []).slice(0, 40).map((p) => p.slice(0, 6).map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(';')).join('|');
  }, id);
  const canvasShot = () => page.locator('#main-canvas').screenshot();

  await page.getByRole('button', { name: 'Disable noise 1' }).click();
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.noises[0].enabled, id)).toBe(false);

  const hint = page.locator('#dynamic-controls .control-section-hint', { hasText: 'Used when no noise layer is active' });
  await expect(hint).toBeVisible();

  const select = page.locator('#dynamic-controls select:not(.sr-only)')
    .filter({ has: page.locator('option[value="drift"]') })
    .filter({ has: page.locator('option[value="none"]') });
  await select.selectOption('none');
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.baseFlow, id)).toBe('none');
  await expect.poll(sig).toBeTruthy();
  const straight = await canvasShot();
  const straightSig = await sig();

  await select.selectOption('waves');
  await expect.poll(() => page.evaluate((id) => window.app.engine.getLayerById(id).params.baseFlow, id)).toBe('waves');
  await expect.poll(sig).not.toBe(straightSig);
  await page.waitForTimeout(400);
  expect((await canvasShot()).equals(straight)).toBe(false);
});
