const { test, expect } = require('@playwright/test');

// Topoform Modifiers: drive the real panel. Add Noise Displace to a torus, raise the amount, watch the canvas paths
// change; add a second modifier and reorder the two with the arrows.

test.use({ viewport: { width: 1600, height: 2400 } });

test('Topoform modifier stack: add, edit, reorder through the panel', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('topoform');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    Object.assign(e.getActiveLayer().params, { sourceMode: 'torus', primitiveDetail: 14, renderMode: 'rings' });
    window.app.regen();
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  const panel = page.locator('#dynamic-controls');
  const list = panel.locator('.mm-list');
  const sig = () => page.evaluate(() => {
    const l = window.app.engine.getActiveLayer();
    let h = 0;
    (l.paths || []).forEach((p) => { if (Array.isArray(p)) p.forEach((pt) => { h = (h * 31 + Math.round(pt.x * 100) * 7 + Math.round(pt.y * 100)) | 0; }); });
    return `${(l.paths || []).length}:${h}`;
  });
  const types = () => page.evaluate(() => window.app.engine.getActiveLayer().params.meshModifiers.map((m) => m.type));

  const baseline = await sig();
  await list.locator('.mm-add').click();
  await list.locator('.mm-add-type[data-mod-type="displace"]').click();
  await expect(list.locator('.noise-card')).toHaveCount(1);
  expect(await types()).toEqual(['displace']);
  const withDisplace = await sig();
  expect(withDisplace).not.toBe(baseline);

  // The shared Noise Rack appears for Noise Displace; the row lands in params.noises.
  const rackAdd = panel.locator('.noise-list:not(.mm-list):not(.fx-noise-list) .noise-add');
  await expect(rackAdd).toHaveCount(1);
  await rackAdd.click();
  expect(await page.evaluate(() => window.app.engine.getActiveLayer().params.noises.length)).toBe(1);

  // Raise the amount with the real slider.
  const amount = list.locator('.noise-card').first().locator('.noise-control', { hasText: 'Amount' }).locator('input[type="range"]');
  const before = await sig();
  await amount.evaluate((el) => { el.value = '12'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(await page.evaluate(() => window.app.engine.getActiveLayer().params.meshModifiers[0].amount)).toBe(12);
  expect(await sig()).not.toBe(before);

  // Add Twist, then move it above Noise Displace.
  await list.locator('.mm-add').click();
  await list.locator('.mm-add-type[data-mod-type="twist"]').click();
  expect(await types()).toEqual(['displace', 'twist']);
  const twisted = await sig();
  await list.locator('.noise-card[data-mod-type="twist"] .mm-up').click();
  expect(await types()).toEqual(['twist', 'displace']);
  await expect(list.locator('.noise-card').first()).toHaveAttribute('data-mod-type', 'twist');
  expect(await sig()).not.toBe(twisted);

  // Remove both: the output returns to the no-modifier baseline for the same rack-free stack.
  await list.locator('.noise-card .noise-delete').first().click();
  await list.locator('.noise-card .noise-delete').first().click();
  expect(await types()).toEqual([]);
  expect(await sig()).toBe(baseline);
  await page.screenshot({ path: test.info().outputPath('topoform-modifiers.png') });
});
