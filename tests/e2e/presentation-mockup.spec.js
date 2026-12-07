const { test, expect } = require('@playwright/test');

// Mockup studio (w3-presentation): opens from View, paints non-blank pixels for every scene, the dragged key light
// moves the shadow, and Export PNG downloads a PNG.
test.describe('Mockup studio', () => {
  test('scenes paint, the light drags, and PNG export downloads', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.Vectura.UI.Mockup));
    await page.evaluate(() => { window.app.engine.addLayer('harmonograph'); });
    await page.evaluate(() => document.getElementById('btn-view-mockup-studio').click());
    await expect(page.locator('#mockup-studio')).toBeVisible();
    await page.waitForTimeout(800);

    const sample = () => page.evaluate(() => {
      const c = document.getElementById('mockup-canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sum = 0; let distinct = new Set();
      for (let i = 0; i < d.length; i += 4 * 97) { sum += d[i]; distinct.add(d[i] >> 4); }
      return { sum, distinct: distinct.size };
    });
    for (const scene of ['framed', 'paper', 'canvas', 'acrylic', 'book']) {
      await page.selectOption('#mockup-scene', scene);
      await page.waitForTimeout(200);
      const s = await sample();
      expect(s.distinct, scene).toBeGreaterThan(4);
    }

    await page.selectOption('#mockup-scene', 'canvas');
    await page.waitForTimeout(200);
    const before = await sample();
    const stage = await page.locator('.mock-stage').boundingBox();
    const h = await page.locator('#mockup-light').boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * 0.85, stage.y + stage.height * 0.85, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const light = await page.evaluate(() => window.Vectura.UI.Mockup.state().light);
    expect(light.x).toBeGreaterThan(0.7);
    const after = await sample();
    expect(after.sum).not.toBe(before.sum);

    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#mockup-export')]);
    expect(dl.suggestedFilename()).toMatch(/^vectura-mockup-canvas\.png$/);

    await page.keyboard.press('Escape');
    await expect(page.locator('#mockup-studio')).toBeHidden();
  });
});
