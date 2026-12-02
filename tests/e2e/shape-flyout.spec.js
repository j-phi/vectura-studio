const { test, expect } = require('@playwright/test');

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.Vectura.UI.ShapeFlyout && window.Vectura.UI.ShapeFlyout._state.installed));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
  });
};

const shapes = ['star', 'heart', 'spiral', 'spirograph', 'lissajous', 'rose'];

test('the Shape flyout opens with the new shapes after the four primitives', async ({ page }) => {
  await boot(page);
  const btn = page.locator('.tool-btn[data-tool="shape"]');
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await expect(page.locator('.tool-submenu[data-menu="shape"]')).toHaveClass(/open/);
  await expect(page.locator('.tool-submenu[data-menu="shape"] .tool-sub-btn')).toHaveCount(10);
  await page.screenshot({ path: 'tmp-screens/w2-workflow/shape-flyout-open.png' });
  await page.mouse.up();
});

test('each parametric shape is drawn by dragging a box and shows up as an editable layer', async ({ page }) => {
  await boot(page);
  const canvas = await page.locator('#main-canvas').boundingBox();
  let col = 0;
  for (const id of shapes) {
    await page.evaluate((s) => window.app.ui.setActiveTool(`shape-${s}`), id);
    const x = canvas.x + 70 + (col % 3) * 300;
    const y = canvas.y + 150 + Math.floor(col / 3) * 340;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 100, y + 100, { steps: 4 });
    await page.mouse.move(x + 200, y + 200, { steps: 4 });
    await page.mouse.up();
    col += 1;
  }
  const types = await page.evaluate(() => window.app.engine.layers.map((l) => `${l.type}:${l.params.kind || ''}`));
  expect(types).toEqual(['curveShape:star', 'curveShape:heart', 'spiral:', 'spirograph:', 'lissajous:', 'curveShape:rose']);
  await page.evaluate(() => window.app.renderer.setSelection([], null));
  await page.screenshot({ path: 'tmp-screens/w2-workflow/shapes-all.png' });
});
