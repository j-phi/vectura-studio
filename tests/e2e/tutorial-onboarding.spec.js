const { test, expect } = require('@playwright/test');

// Onboarding tour regressions: Algorithm tab on the "Swap Algorithm" step, popover never covering the
// effect picker or the Mirror controls, and the right-click "Add effect" path.

test.use({ viewport: { width: 1600, height: 1000 } });

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.Vectura.Tutorial));
  await page.evaluate(() => {
    window.app.engine.layers = [];
    window.app.engine.activeLayerId = null;
    window.app.ui.renderLayers();
  });
};
const addRings = (page) => page.evaluate(() => {
  const { engine, renderer, ui } = window.app;
  const id = engine.addLayer('rings');
  engine.activeLayerId = id;
  renderer.setSelection([id], id);
  ui.renderLayers();
  ui.buildControls();
  return id;
});
const goTo = (page, title) => page.evaluate((t) => {
  const T = window.Vectura.Tutorial;
  T.goTo(T.getSteps().findIndex((s) => s.title === t), 0);
}, title);
const rect = (loc) => loc.boundingBox();
const overlaps = (a, b) => a && b && a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

test.describe('Onboarding tutorial', () => {
  test('step "Swap Algorithm" shows the Algorithm tab even after the user used the Effects tab', async ({ page }) => {
    await boot(page);
    await addRings(page);
    await page.click('#fx-tab-effects');
    await expect(page.locator('#fx-tab-effects')).toHaveAttribute('aria-selected', 'true');
    await page.evaluate(() => window.Vectura.Tutorial.start(() => {}));
    await goTo(page, 'Swap Algorithm in the Panel');
    await expect(page.locator('#fx-tab-algorithm')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#generator-module-trigger')).toBeVisible();
    // A layer created afterwards stays on the Algorithm tab.
    await page.evaluate(() => { const e = window.app.engine; e.layers = []; });
    await addRings(page);
    await expect(page.locator('#fx-tab-algorithm')).toHaveAttribute('aria-selected', 'true');
  });

  test('effect step: popover never covers the Effect menu or its Mirror submenu', async ({ page }) => {
    await boot(page);
    await addRings(page);
    await page.evaluate(() => window.Vectura.Tutorial.start(() => {}));
    await goTo(page, 'Add a Mirror effect');
    const pop = page.locator('#tutorial-popover');
    await page.waitForTimeout(300);
    await page.click('#btn-menu-effect');
    await page.click('#btn-effect-mirror');
    await expect(page.locator('#effect-sub-mirror')).toBeVisible();
    await page.waitForTimeout(500);
    const popR = await rect(pop);
    expect(overlaps(popR, await rect(page.locator('#btn-menu-effect ~ .top-menu-panel')))).toBe(false);
    expect(overlaps(popR, await rect(page.locator('#effect-sub-mirror')))).toBe(false);
  });

  test('effect step: right-click layer offers Add effect > Mirror > Line without the popover on top of it', async ({ page }) => {
    await boot(page);
    await addRings(page);
    await page.evaluate(() => window.Vectura.Tutorial.start(() => {}));
    await goTo(page, 'Add a Mirror effect');
    await page.locator('#layer-list [data-layer-id]').first().click({ button: 'right' });
    const add = page.locator('.menu-dropdown .menu-entry', { hasText: 'Add effect' });
    await expect(add).toBeVisible();
    await add.hover();
    const line = page.locator('.menu-dropdown .menu-entry', { hasText: /^Line$/ });
    await expect(line).toBeVisible();
    await page.waitForTimeout(500);
    const popR = await rect(page.locator('#tutorial-popover'));
    for (const d of await page.locator('.menu-dropdown:visible').all()) expect(overlaps(popR, await rect(d))).toBe(false);
    await line.click();
    await expect.poll(() => page.evaluate(() => window.app.engine.layers.some((l) => (l.effects || []).some((e) => e.type === 'mirror')))).toBe(true);
  });

  test('step "Play with the Mirror": popover leaves the Effects panel / Mirror controls visible', async ({ page }) => {
    await boot(page);
    const id = await addRings(page);
    await page.evaluate((i) => {
      const { ui } = window.app;
      ui.effects?.add ? null : null;
    }, id);
    await page.click('#fx-tab-effects');
    await page.click('#left-section-effects .vx-stack-add');
    await page.click('.fx-add-item:text-is("Line")');
    await page.evaluate(() => window.Vectura.Tutorial.start(() => {}));
    await goTo(page, 'Play with the Mirror');
    await page.waitForTimeout(500);
    const popR = await rect(page.locator('#tutorial-popover'));
    expect(overlaps(popR, await rect(page.locator('#left-pane')))).toBe(false);
    expect(overlaps(popR, await rect(page.locator('#left-section-effects')))).toBe(false);
  });

  test('a newly created algorithm layer opens on the Algorithm tab after the user used Effects', async ({ page }) => {
    await boot(page);
    const firstId = await addRings(page);
    await page.click('#fx-tab-effects');
    await expect(page.locator('#fx-tab-effects')).toHaveAttribute('aria-selected', 'true');
    // Add Layer menu path (real UI)
    await page.click('#btn-add-layer');
    await page.locator('#layer-add-menu [data-add="algo-parent"]').hover();
    await page.locator('#lvl-algo-submenu .lvl-algo-sub-item').first().click();
    await expect(page.locator('#fx-tab-algorithm')).toHaveAttribute('aria-selected', 'true');
    // Selecting the older layer again keeps the remembered tab (Effects).
    await page.evaluate((id) => {
      const { engine, renderer, ui } = window.app;
      engine.activeLayerId = id;
      renderer.setSelection([id], id);
      ui.renderLayers();
      ui.buildControls();
    }, firstId);
    await expect(page.locator('#fx-tab-effects')).toHaveAttribute('aria-selected', 'true');
  });
});
