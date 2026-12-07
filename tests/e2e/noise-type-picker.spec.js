const { test, expect } = require('@playwright/test');

// Layer Effects 4A: the Noise Type picker, by real input (mouse, keyboard) in the Source rack and the effect rack.

const bootWave = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine; const id = e.addLayer('wavetable'); e.activeLayerId = id;
    window.app.renderer.setSelection([id], id); window.app.ui.renderLayers(); window.app.ui.buildControls();
  });
};
const noiseType = (page, i = 0) => page.evaluate((i) => window.app.engine.getActiveLayer().params.noises[i].type, i);
const hist = (page) => page.evaluate(() => window.app.history.length);

test.describe('Noise type picker', () => {
  test('wavetable rack: open, search, pick with the mouse; one undo restores', async ({ page }) => {
    await bootWave(page);
    const trigger = page.locator('#dynamic-controls [data-noise-type-trigger]').first();
    await trigger.scrollIntoViewIfNeeded();
    const h0 = await hist(page);
    await trigger.click();
    const picker = page.locator('#dynamic-controls .fx-noise-picker');
    await expect(picker).toBeVisible();
    await expect(picker.locator('.vx-type-card.is-current .vx-current-marker')).toBeVisible();
    await expect(picker.locator('.vx-picker-group-label').first()).toBeVisible();
    await picker.locator('[data-vx-picker-search]').fill('distance');
    await expect(picker.locator('.vx-type-card:visible')).toHaveCount(1);
    await picker.locator('.vx-type-card:visible').click();
    await expect.poll(() => noiseType(page)).toBe('voronoi');
    await expect(picker).toHaveCount(0);
    expect(await hist(page)).toBe(h0 + 1);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+z');
    await expect.poll(() => noiseType(page)).toBe('simplex');
  });

  test('keyboard: Enter opens, arrows move, Enter picks; Escape cancels and refocuses the trigger', async ({ page }) => {
    await bootWave(page);
    const trigger = page.locator('#dynamic-controls [data-noise-type-trigger]').first();
    await trigger.focus();
    await page.keyboard.press('Enter');
    const picker = page.locator('#dynamic-controls .fx-noise-picker');
    await expect(picker).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await picker.locator('.vx-type-card.is-current').focus();
    await page.keyboard.press('ArrowRight');
    const next = await page.evaluate(() => document.activeElement.dataset.pick);
    expect(next).toBe('perlin');
    await page.keyboard.press('Enter');
    await expect.poll(() => noiseType(page)).toBe('perlin');
  });

  test('Noise Angle is a dial + slider: a real dial drag writes the angle', async ({ page }) => {
    await bootWave(page);
    const dial = page.locator('#dynamic-controls .noise-control .mp-dial[data-dial-param="angle"]').first();
    await dial.scrollIntoViewIfNeeded();
    const bb = await dial.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width + 20, bb.y + bb.height / 2, { steps: 4 }); // pointing right = 90
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.app.engine.getActiveLayer().params.noises[0].angle)).toBeGreaterThan(60);
  });

  test('effect rack: compact cards, picker per layer, one undo per pick', async ({ page }) => {
    await bootWave(page);
    await page.evaluate(() => {
      const e = window.app.engine; const id = e.addLayer('harmonograph'); e.activeLayerId = id;
      window.app.renderer.setSelection([id], id); window.app.ui.renderLayers(); window.app.ui.buildControls();
    });
    await page.click('#fx-tab-effects');
    await page.click('#left-section-effects .vx-stack-add');
    await page.click('.fx-add-item:text-is("Noise displace")');
    await page.locator('#left-section-effects .noise-add').click();
    const cards = page.locator('#left-section-effects .fx-noise-rack .noise-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toHaveClass(/is-collapsed/);
    await expect(cards.nth(0).locator('.pendulum-controls')).toBeHidden();
    await cards.nth(0).locator('.noise-card-head').click();
    await expect(cards.nth(0).locator('.pendulum-controls')).toBeVisible();
    await expect(cards.nth(1)).toHaveClass(/is-collapsed/);
    const h0 = await hist(page);
    await cards.nth(0).locator('[data-noise-type-trigger]').click();
    await page.locator('#left-section-effects .vx-type-card[data-pick="ridged"]').click();
    await expect.poll(() => page.evaluate(() => window.app.engine.getActiveLayer().effects[0].params.noises[0].type)).toBe('ridged');
    expect(await hist(page)).toBe(h0 + 1);
  });
});
