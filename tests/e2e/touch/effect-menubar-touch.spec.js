const { test, expect } = require('@playwright/test');
const touch = require('../helpers/touch');

// Layer Effects F1 (review W4 P1-1): on iPad the Effect menubar submenus used to be clipped by the panel's
// overflow-y:auto, so a tap on Ripple fell through to the canvas. Assert real hit-testing, not visibility.

const hitsItem = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { found: true, ok: !!hit && (hit === el || el.contains(hit)), hit: hit ? (hit.id || hit.className || hit.tagName) : null };
}, selector);

test('touch: Effect > Distort > Ripple adds ripple in one undo step, flyout hit-tests', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  const id = await page.evaluate(() => {
    const a = window.app;
    const lid = a.engine.addLayer('harmonograph');
    a.engine.activeLayerId = lid;
    a.renderer.setSelection([lid], lid);
    a.ui.renderLayers();
    return lid;
  });
  const hist = () => page.evaluate(() => window.app.history.length);
  const h0 = await hist();
  // On a narrow viewport the menubar sits behind the hamburger (as in document-setup.spec.js).
  const ham = page.locator('#btn-menu-hamburger');
  if (await ham.isVisible()) await touch.tap(page, ham);
  await touch.tap(page, page.locator('#btn-menu-effect'));
  await touch.tap(page, page.locator('#btn-effect-distort'));
  const item = '#effect-sub-distort .top-menu-item[data-cmd]:not([disabled])';
  await expect(page.locator(item).first()).toBeVisible();
  const hit = await hitsItem(page, item);
  expect(hit.found).toBe(true);
  expect(hit.ok, `elementFromPoint hit ${hit.hit}`).toBe(true);
  const ripple = page.locator('#effect-sub-distort .top-menu-item[data-cmd*="ripple"]').first();
  expect((await hitsItem(page, '#effect-sub-distort .top-menu-item[data-cmd*="ripple"]')).ok).toBe(true);
  await touch.tap(page, ripple);
  const types = await page.evaluate((i) => (window.app.engine.getLayerById(i).effects || []).map((e) => e.type), id);
  expect(types).toEqual(['ripple']);
  expect(await hist()).toBe(h0 + 1);
  await page.evaluate(() => window.app.undo());
  const after = await page.evaluate((i) => (window.app.engine.getLayerById(i).effects || []).length, id);
  expect(after).toBe(0);
});
