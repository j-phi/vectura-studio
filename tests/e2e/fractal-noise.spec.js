const { test, expect } = require('@playwright/test');

// Fractal (fbm) is a real noise type: picking it in the type picker and changing Octaves must change what is drawn,
// on an algorithm that calls rack.evaluate directly (wavetable) and one that goes through sampleScalar (grid).

const boot = async (page, algo) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate((algo) => {
    const e = window.app.engine; const id = e.addLayer(algo); e.activeLayerId = id;
    window.app.renderer.setSelection([id], id); window.app.ui.renderLayers(); window.app.ui.buildControls();
  }, algo);
};
const canvasShot = (page) => page.locator('#main-canvas').screenshot();
const pickType = async (page, type) => {
  const trigger = page.locator('#dynamic-controls [data-noise-type-trigger]').first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await page.locator(`#dynamic-controls .fx-noise-picker .vx-type-card[data-pick="${type}"]`).click();
  await expect.poll(() => page.evaluate(() => window.app.engine.getActiveLayer().params.noises[0].type)).toBe(type);
};
const setOctaves = async (page, value) => {
  const input = page.locator('#dynamic-controls input[aria-label="Octaves: numeric"]').first();
  await input.scrollIntoViewIfNeeded();
  await input.fill(String(value));
  await input.press('Enter');
  await expect.poll(() => page.evaluate(() => window.app.engine.getActiveLayer().params.noises[0].octaves)).toBe(value);
};

for (const algo of ['wavetable', 'grid']) {
  test(`${algo}: Fractal differs from Simplex and its Octaves change the canvas`, async ({ page }) => {
    await boot(page, algo);
    const simplex = await canvasShot(page);
    await pickType(page, 'fbm');
    await setOctaves(page, 1);
    const oct1 = await canvasShot(page);
    expect(Buffer.compare(oct1, simplex)).not.toBe(0);
    await setOctaves(page, 4);
    const oct4 = await canvasShot(page);
    expect(Buffer.compare(oct4, oct1)).not.toBe(0);
    await setOctaves(page, 6);
    const oct6 = await canvasShot(page);
    expect(Buffer.compare(oct6, oct4)).not.toBe(0);
  });
}
