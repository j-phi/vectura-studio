const { test, expect } = require('@playwright/test');

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
};

const emptySheet = async (page) => {
  await page.evaluate(() => {
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
    window.app.ui.setActiveTool('select');
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
};

test('empty sheet offers Draw, Write, Import, Start from algorithm; choosing a tool swaps in a gesture pill', async ({ page }) => {
  await boot(page);
  await emptySheet(page);
  const root = page.locator('#canvas-onboarding');
  await expect(root).toBeVisible();
  await expect(root.locator('[data-onboarding-action]')).toHaveText([/Draw/, /Write/, /Import/, /Start from algorithm/]);

  await root.locator('[data-onboarding-action="write"]').click();
  expect(await page.evaluate(() => window.app.renderer.activeTool)).toBe('type');
  const pill = root.locator('.canvas-onboarding-pill');
  await expect(pill).toBeVisible();
  await expect(pill).toContainText('Type');
  await expect(root.locator('.canvas-onboarding-card')).toBeHidden();

  await page.evaluate(() => { window.app.ui.setActiveTool('shape-rect'); window.Vectura.UI.CanvasOnboarding.refresh(); });
  await expect(pill).toContainText('Drag to draw a rectangle');
  await page.screenshot({ path: 'tmp-screens/w2-workflow/onboarding-pill.png' });
});

test('Import starts the existing file picker flow', async ({ page }) => {
  await boot(page);
  await emptySheet(page);
  const chooserP = page.waitForEvent('filechooser');
  await page.locator('[data-onboarding-action="import"]').click();
  const chooser = await chooserP;
  expect(chooser).toBeTruthy();
});

test('goes away once a layer exists and stays away from the Start Page', async ({ page }) => {
  await boot(page);
  await emptySheet(page);
  await page.screenshot({ path: 'tmp-screens/w2-workflow/onboarding-card.png' });
  await page.evaluate(() => {
    document.documentElement.dataset.startPage = 'open';
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
  await expect(page.locator('#canvas-onboarding')).toBeHidden();
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.addLayer('wavetable');
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
  await expect(page.locator('#canvas-onboarding')).toBeHidden();
});

test('a tool switch hides the card at once so the next canvas gesture never lands on it', async ({ page }) => {
  await boot(page);
  await emptySheet(page);
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeVisible();
  // No manual refresh and no waiting for the poll: the very next canvas click must reach the canvas.
  const hit = await page.evaluate(() => {
    window.app.ui.setActiveTool('shape-oval');
    const c = document.getElementById('main-canvas').getBoundingClientRect();
    const el = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2);
    return el && el.id;
  });
  expect(hit).toBe('main-canvas');
});
