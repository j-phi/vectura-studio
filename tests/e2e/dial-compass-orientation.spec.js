const { test, expect } = require('@playwright/test');

// Angle dials are compass dials (0 at the top, clockwise) and keep fractional steps, by real mouse and keyboard.
const boot = async (page, type, params = {}) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate(({ type, params }) => {
    const e = window.app.engine;
    const id = e.addLayer(type);
    Object.assign(e.getLayerById(id).params, params);
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    return id;
  }, { type, params });
};
const param = (page, id, key) => page.evaluate(({ id, key }) => window.app.engine.getLayerById(id).params[key], { id, key });

test('rings Weave Angle: needle at 30 deg points north-east and a press on the top stores 0', async ({ page }) => {
  const id = await boot(page, 'rings', { barkRings: 3, barkType: 'woven', barkWeaveAngle: 30 });
  const dial = page.locator('#dynamic-controls .mp-dial[data-dial-param="barkWeaveAngle"]');
  await dial.scrollIntoViewIfNeeded();
  expect(await dial.locator('.mp-dial-pin').evaluate((el) => el.style.getPropertyValue('--angle'))).toBe('30deg');
  const b = await dial.boundingBox();
  const cx = b.x + b.width / 2; const cy = b.y + b.height / 2;
  await page.mouse.click(cx + 1, cy - 20);
  await expect.poll(() => param(page, id, 'barkWeaveAngle')).toBeLessThanOrEqual(3);
  await page.mouse.click(cx + 20, cy);
  await expect.poll(() => param(page, id, 'barkWeaveAngle')).toBe(90);
  await page.mouse.click(cx, cy + 20);
  await expect.poll(() => param(page, id, 'barkWeaveAngle')).toBe(180);
});

test('phyllotaxis Angle 137.5 survives a focus + Enter and a focus + Tab on the value box', async ({ page }) => {
  const id = await boot(page, 'phylla');
  const dial = page.locator('#dynamic-controls .mp-dial[data-dial-param="angleStr"]');
  await dial.scrollIntoViewIfNeeded();
  const chip = dial.locator('xpath=ancestor::*[contains(@class,"mp-dial-row")]').locator('.slider-val');
  await expect(chip).toHaveValue('137.5°');
  await chip.focus();
  await page.keyboard.press('Enter');
  expect(await param(page, id, 'angleStr')).toBe(137.5);
  await chip.focus();
  await page.keyboard.press('Tab');
  expect(await param(page, id, 'angleStr')).toBe(137.5);
  await expect(chip).toHaveValue('137.5°');
  await chip.fill('222.25');
  await page.keyboard.press('Enter');
  await expect.poll(() => param(page, id, 'angleStr')).toBe(222.25);
});
