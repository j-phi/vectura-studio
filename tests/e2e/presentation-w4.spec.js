const { test, expect } = require('@playwright/test');

// Gallery as editable copies and the Generator field guide (w4-presentation).
test.describe('Gallery and field guide', () => {
  test('gallery thumbnails draw and a copy opens detached from the source', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.Vectura.UI.Gallery));
    await page.evaluate(() => { window.app.startPage?.hide?.({ restoreFocus: false }); document.getElementById('btn-view-gallery').click(); });
    await expect(page.locator('#gallery-dialog')).toBeVisible();
    await expect(page.locator('#gallery-grid .pw4-thumb-img').first()).toBeVisible({ timeout: 30000 });
    await page.evaluate(() => { window.app.confirmDiscardChanges = async () => true; });
    await page.locator('[data-gallery-id="g-spiral-eye"] [data-action="open-copy"]').click();
    await expect(page.locator('#gallery-dialog')).toBeHidden();
    const r = await page.evaluate(() => ({ name: window.app.documentName, recent: window.app.currentRecentId, types: window.app.engine.layers.map((l) => l.type) }));
    expect(r.name).toBe('Spiral Eye copy');
    expect(r.recent).toBeNull();
    expect(r.types).toContain('spiral');
  });

  test('field guide searches and adds a generator layer', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.Vectura.UI.FieldGuide));
    await page.evaluate(() => { window.app.startPage?.hide?.({ restoreFocus: false }); document.getElementById('btn-view-field-guide').click(); });
    await expect(page.locator('#field-guide')).toBeVisible();
    await page.fill('#field-guide-search', 'ripple');
    await expect(page.locator('#field-guide-list [data-type="ripple"]')).toBeVisible();
    await page.fill('#field-guide-search', 'spiral');
    const before = await page.evaluate(() => window.app.engine.layers.length);
    await page.locator('#field-guide-list [data-kind="generator"][data-type="spiral"] [data-action="add-layer"]').click();
    expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(before + 1);
    await expect(page.locator('#field-guide')).toBeHidden();
  });
});
