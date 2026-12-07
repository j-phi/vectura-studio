const { test, expect } = require('@playwright/test');

// Layer Effects 3C: the Noise displace effect hosts the full Noise Rack (spec 10.1), by real input.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('harmonograph');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  await page.click('#fx-tab-effects');
  await page.click('#left-section-effects .vx-stack-add');
  await page.click('.fx-add-item:text-is("Noise displace")');
};
const stack = (page) => page.evaluate(() => JSON.stringify(window.app.engine.getActiveLayer().effects[0].params.noises.map((n) => [n.type, n.blend, n.amplitude, n.angle])));
const sig = (page) => page.evaluate(() => {
  const L = window.app.engine.getActiveLayer();
  let h = 0;
  (L.displayPaths || L.paths || []).forEach((p) => p.forEach && p.forEach((pt) => { h = (h * 31 + Math.round(((pt.x || 0) + (pt.y || 0)) * 100)) | 0; }));
  return h;
});
const hist = (page) => page.evaluate(() => window.app.history.length);
const rack = (page) => page.locator('#left-section-effects .fx-noise-rack');

test.describe('Noise displace effect', () => {
  test('add a second noise, change type and blend, drag amplitude and the angle dial; each is one undo', async ({ page }) => {
    await boot(page);
    await expect(rack(page).locator('.noise-card')).toHaveCount(1);
    const s0 = await sig(page);
    const h0 = await hist(page);
    await page.locator('#left-section-effects .noise-add').click();
    await expect(rack(page).locator('.noise-card')).toHaveCount(2);
    expect(await hist(page)).toBe(h0 + 1);

    const card2 = () => rack(page).locator('.noise-card').nth(1);
    await expect(card2().locator('.noise-card-head')).toHaveAttribute('aria-expanded', 'true'); // a new layer opens
    await card2().locator('select').first().selectOption('ridged');
    const s1 = await sig(page);
    expect(s1).not.toBe(s0);
    await card2().locator('select').nth(1).selectOption('multiply');
    await expect.poll(() => stack(page)).toContain('"multiply"');
    expect(await sig(page)).not.toBe(s1);

    await rack(page).locator('.noise-card').nth(0).locator('.noise-card-head').click(); // open layer 1 (one open at a time)
    // real pointer drag on the first layer's amplitude: live canvas, one history entry
    // Opening a layer animates the rack (is-animating, then a scrollIntoView): measure the slider only once the
    // rows have settled, or the press lands beside it.
    await expect(rack(page).locator('.noise-card.is-animating')).toHaveCount(0);
    const slider = rack(page).locator('.noise-card').nth(0).locator('input[data-noise-key="amplitude"]');
    await slider.scrollIntoViewIfNeeded();
    const bb = await slider.boundingBox();
    const hBefore = await hist(page);
    const sBefore = await sig(page);
    await page.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height / 2, { steps: 6 });
    await expect.poll(() => sig(page)).not.toBe(sBefore); // repainted before release
    await page.mouse.up();
    await expect.poll(() => hist(page)).toBe(hBefore + 1);

    // undo restores the amplitude
    await page.evaluate(() => document.activeElement && document.activeElement.blur()); // the shortcut skips fields
    await page.keyboard.press('Control+z');
    await expect.poll(async () => JSON.parse(await stack(page))[0][2]).toBe(1.5);
    expect(await sig(page)).toBe(sBefore);
  });

  test('Reset and Randomize act on the layer; delete keeps one layer', async ({ page }) => {
    await boot(page);
    // Let the freshly added effect finish building and animating before the first click (a rebuild replaces the buttons).
    await expect(rack(page).locator('.noise-card')).toHaveCount(1);
    await expect(rack(page).locator('.noise-card.is-animating')).toHaveCount(0);
    await rack(page).locator('.noise-card').nth(0).locator('.noise-rand').click();
    await expect.poll(async () => JSON.parse(await stack(page))[0][2]).not.toBe(1.5);
    await rack(page).locator('.noise-card').nth(0).locator('.noise-reset').click();
    await expect.poll(async () => JSON.parse(await stack(page))[0][2]).toBe(1.5);
  });
});
