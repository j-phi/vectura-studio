const { test, expect } = require('@playwright/test');

// Dec-1 UI sizing pass: small glyphs/icons must be legible, and the Pen / Paper tab must scroll.
const boot = async (page, size) => {
  if (size) await page.setViewportSize(size);
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
};

test.describe('UI sizing legibility', () => {
  test('menu shortcut glyphs are at least 12px', async ({ page }) => {
    await boot(page, { width: 1400, height: 900 });
    await page.evaluate(() => {
      const { engine, ui, renderer } = window.app;
      engine.layers = [];
      const id = engine.addLayer('wavetable');
      renderer.setSelection([id], id);
      engine.activeLayerId = id;
      ui.renderLayers();
    });
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    const menu = page.locator('.menu-dropdown.open').first();
    await expect(menu).toBeVisible();
    const sizes = await menu.locator('.msc').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect(s).toBeGreaterThanOrEqual(12);
    const topSc = await page.evaluate(() => {
      const e = document.querySelector('.top-menu-shortcut');
      return e ? parseFloat(getComputedStyle(e).fontSize) : 12;
    });
    expect(topSc).toBeGreaterThanOrEqual(12);
  });

  test('layer row icons are >=14px with >=24px hit areas; fx badge is 24px tall', async ({ page }) => {
    await boot(page, { width: 1400, height: 900 });
    await page.evaluate(() => {
      const { engine, ui, renderer } = window.app;
      engine.layers = [];
      const id = engine.addLayer('wavetable');
      renderer.setSelection([id], id);
      engine.activeLayerId = id;
      engine.layers[0].effects = [{ id: 'fx1', type: 'ripple', enabled: true, params: {} }];
      ui.renderLayers();
    });
    const row = page.locator('#layer-list [data-layer-id]').first();
    await row.hover();
    const boxes = await row.locator('.lvl-ib, .lvl-ab').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      const s = e.querySelector('svg').getBoundingClientRect();
      return { w: r.width, h: r.height, iw: s.width, ih: s.height };
    }));
    expect(boxes.length).toBeGreaterThan(3);
    for (const b of boxes) {
      expect(b.w).toBeGreaterThanOrEqual(24);
      expect(b.h).toBeGreaterThanOrEqual(24);
      expect(b.iw).toBeGreaterThanOrEqual(14);
      expect(b.ih).toBeGreaterThanOrEqual(14);
    }
    const fx = row.locator('.l6-fx').first();
    if (await fx.count()) {
      const h = await fx.evaluate((e) => e.getBoundingClientRect().height);
      expect(h).toBeGreaterThanOrEqual(24);
      const c = await fx.locator('svg').evaluate((e) => e.getBoundingClientRect().width);
      expect(c).toBeGreaterThanOrEqual(10);
    }
    // No row overflow: name keeps room.
    const nameW = await row.locator('.lvl-name').evaluate((e) => e.getBoundingClientRect().width);
    expect(nameW).toBeGreaterThan(40);
  });

  test('Pen / Paper tab scrolls Auto-Colorization into view at a short viewport', async ({ page }) => {
    await boot(page, { width: 1400, height: 700 });
    await page.click('.right-pane-tab[data-tab="pens"]');
    await page.click('#auto-colorization-header');
    await expect(page.locator('#auto-colorization-body')).toBeVisible();
    const info = await page.evaluate(() => {
      const body = document.getElementById('auto-colorization-body');
      let e = body.parentElement;
      while (e && e !== document.body) {
        const oy = getComputedStyle(e).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight + 1) {
          const target = document.getElementById('auto-colorization-params');
          e.scrollTop = e.scrollHeight;
          const bottom = target.getBoundingClientRect().bottom;
          return { found: true, bottom, vh: innerHeight, id: e.id };
        }
        e = e.parentElement;
      }
      return { found: false };
    });
    expect(info.found).toBe(true);
    expect(info.bottom).toBeLessThanOrEqual(info.vh + 1);
  });
});
