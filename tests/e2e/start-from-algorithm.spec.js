const { test, expect } = require('@playwright/test');

// w3-start-algo: the empty-canvas starting card has a "Start from algorithm" action that opens the
// same algorithm list as Layers > Add Layer > Algorithm Layer and adds the picked layer like it.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
    window.app.ui.setActiveTool('select');
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
};

const picker = (page) => page.locator('#lvl-algo-submenu');
const startBtn = (page) => page.locator('#canvas-onboarding [data-onboarding-action="algorithm"]');

test('Start from algorithm opens the algorithm list and adds exactly one layer of the picked type', async ({ page }) => {
  await boot(page);
  await expect(startBtn(page)).toBeVisible();
  await expect(startBtn(page)).toContainText('Start from algorithm');

  await startBtn(page).click();
  await expect(picker(page)).toBeVisible();
  // The picker is the existing Add Layer algorithm list, not a second list.
  expect(await page.locator('#lvl-algo-submenu .lvl-algo-sub-item').count()).toBeGreaterThan(5);

  await page.locator('#lvl-algo-submenu .lvl-algo-sub-item[data-algo-type="spiral"]').click();
  const after = await page.evaluate(() => ({
    types: window.app.engine.layers.map((l) => l.type),
    selected: window.app.renderer.selectedLayerId || (window.app.renderer.selectedLayerIds && [...window.app.renderer.selectedLayerIds][0]),
    firstId: window.app.engine.layers[0] && window.app.engine.layers[0].id,
  }));
  expect(after.types).toEqual(['spiral']);
  expect(after.selected).toBe(after.firstId);
  await expect(picker(page)).toBeHidden();
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeHidden();

  // One undo step removes the added layer and brings the card back.
  await page.evaluate(() => { window.app.undo(); window.Vectura.UI.CanvasOnboarding.refresh(); });
  expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(0);
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeVisible();
});

test('cancelling the picker adds nothing and leaves the card as it was', async ({ page }) => {
  await boot(page);
  await startBtn(page).click();
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  await expect(startBtn(page)).toBeFocused();
  expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(0);
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeVisible();

  // An outside press cancels too.
  await startBtn(page).click();
  await expect(picker(page)).toBeVisible();
  await page.mouse.click(5, 300);
  await expect(picker(page)).toBeHidden();
  expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(0);
});

test('the picker works from the keyboard', async ({ page }) => {
  await boot(page);
  await startBtn(page).focus();
  await page.keyboard.press('Enter');
  await expect(picker(page)).toBeVisible();
  const first = await page.evaluate(() => document.activeElement && document.activeElement.dataset.algoType);
  expect(first).toBeTruthy();
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement && document.activeElement.dataset.algoType);
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.app.engine.layers.map((l) => l.type))).toEqual([second]);
  await expect(picker(page)).toBeHidden();
});
