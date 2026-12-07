const { test, expect } = require('@playwright/test');
const touch = require('../helpers/touch');

// Layer Effects 4B (review W3 P2-5, P3-5): on touch, a long-press anywhere on an Effects-tab card
// (grip and thumbnail included) opens its menu, and the Change type picker opens inside the viewport.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  await page.evaluate(() => {
    const a = window.app;
    const id = a.engine.addLayer('harmonograph');
    a.engine.activeLayerId = id;
    a.renderer.setSelection([id], id);
    a.ui.renderLayers();
    a.ui.buildControls();
    ['ripple', 'jitter', 'twist', 'taper', 'ripple', 'jitter', 'twist'].forEach((t) => a.ui.effects.run('add', { type: t, ownerIds: [id], focus: false }));
    a.ui.effects.select(id, a.engine.getLayerById(id).effects[0].id);
  });
  const open = await page.evaluate(() => { const r = document.getElementById('left-pane').getBoundingClientRect(); return r.width > 100 && r.right > 0; });
  if (!open) { await page.evaluate(() => document.getElementById('btn-pane-toggle-left')?.click()); await page.waitForTimeout(700); }
  await page.click('#fx-tab-effects');
  await page.waitForSelector('#left-section-effects .vx-row');
};

// The row thumbnail is not rendered on touch (P3 polish: one compact line per row), so the grip is the target.
for (const part of ['.vx-row-grip']) {
  test(`long-press on the card ${part} opens the effect menu`, async ({ page }) => {
    await boot(page);
    const target = page.locator(`#left-section-effects .vx-row >> nth=1`).locator(part).first();
    await target.scrollIntoViewIfNeeded();
    await touch.longPress(page, target, 700);
    await expect(page.locator('.menu-dropdown.is-context-menu.open')).toBeVisible();
  });
}

test('Change type opens its picker inside the viewport', async ({ page }) => {
  await boot(page);
  const btn = page.locator('#left-section-effects [data-act="change-type"]');
  await btn.scrollIntoViewIfNeeded();
  await touch.tap(page, btn);
  const card = page.locator('#left-section-effects .vx-type-card, #left-section-effects .vx-picker-card, #left-section-effects [data-pick]').first();
  await expect(card).toBeVisible();
  await page.waitForTimeout(300);
  const box = await card.boundingBox();
  const vh = await page.evaluate(() => window.innerHeight);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + Math.min(box.height, 40)).toBeLessThanOrEqual(vh);
});
