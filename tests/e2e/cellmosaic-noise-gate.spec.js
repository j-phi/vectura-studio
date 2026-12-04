const { test, expect } = require('@playwright/test');

// Cellular Mosaic reads its Noise Rack only when Size Field is Noise (src/config/noise-relevance.js). The real
// panel: no Add noise by default; Noise shows it; switching away keeps the noise behind a locked note; switching
// back restores the rack with the noise.

test.use({ viewport: { width: 1600, height: 2400 } });

test('Cellular Mosaic noise rack follows the Size Field', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('cellMosaic');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  const panel = page.locator('#dynamic-controls');
  const rackAdd = panel.locator('.noise-list:not(.fx-noise-list) .noise-add');
  const note = panel.locator('.noise-locked-note');
  const sizeField = panel.locator('.control-label', { hasText: /^Size Field$/ })
    .locator('xpath=ancestor::*[.//select][1]').locator('select').first();
  const noiseCount = () => page.evaluate(() => (window.app.engine.getActiveLayer().params.noises || []).length);

  await expect(sizeField).toHaveValue('radial');
  await expect(rackAdd).toHaveCount(0);
  await expect(note).toHaveCount(0);

  await sizeField.selectOption('noise');
  await expect(rackAdd).toHaveCount(1);
  await rackAdd.click();
  expect(await noiseCount()).toBe(1);

  await sizeField.selectOption('linear');
  await expect(rackAdd).toHaveCount(0);
  await expect(note).toContainText('Set Size Field to Noise');
  expect(await noiseCount()).toBe(1);

  await sizeField.selectOption('noise');
  await expect(note).toHaveCount(0);
  await expect(panel.locator('.noise-list:not(.fx-noise-list) .noise-card')).toHaveCount(1);
  expect(await noiseCount()).toBe(1);
});
