const { test, expect } = require('@playwright/test');
const touch = require('../helpers/touch');
const { fingerDragInList } = require('../helpers/layer-effects');
const appClock = require('../helpers/app-clock');

// Layer Effects (2B): a touch drag of the fx badge opens the Move here / Copy here / Cancel
// chooser, and Copy here copies (iPad has no Option key).

const paneOpen = (page) => page.evaluate(() => {
  const r = document.getElementById('right-pane').getBoundingClientRect();
  return r.width > 100 && r.right > 0 && r.left < innerWidth;
});

test('touch drag of the badge opens the chooser; Copy here copies', async ({ page }) => {
  // The drag runs on app time (frozen page clock): a slow runner must not stretch touchstart-to-first-move past the 500 ms hold.
  await appClock.install(page);
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  const { a, s } = await page.evaluate(() => {
    const e = window.app.engine;
    const a = e.addLayer('harmonograph');
    const s = e.addLayer('spirograph');
    ['ripple', 'jitter'].forEach((t) => window.app.ui.effects.run('add', { type: t, ownerIds: [a], focus: false }));
    window.app.ui.renderLayers();
    return { a, s };
  });
  if (!(await paneOpen(page))) {
    await page.evaluate(() => document.getElementById('btn-pane-toggle-right')?.click());
    await page.waitForTimeout(700);
  }
  const badge = page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`);
  const target = page.locator(`#layer-list [data-lvl-id="${s}"]`);
  await fingerDragInList(page, touch, badge, target);
  const chooser = page.locator('.fx-chooser');
  await expect(chooser).toBeVisible();
  await expect(chooser.locator('button')).toHaveText(['Move here', 'Copy here', 'Cancel']);
  await touch.tap(page, chooser.locator('[data-choice="copy"]'));
  const n = (id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.length, id);
  expect(await n(s)).toBe(2);
  expect(await n(a)).toBe(2);
});
