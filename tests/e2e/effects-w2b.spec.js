const { test, expect } = require('@playwright/test');

// Layer Effects W2b review fixes: menus, touch long-press, focus, dimming, toasts. Real input only.
test.use({ viewport: { width: 1440, height: 900 } });

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate(() => {
    const e = window.app.engine;
    const a = e.addLayer('harmonograph');
    const s = e.addLayer('spirograph');
    e.getLayerById(a).name = 'Harmonograph 01';
    e.getLayerById(s).name = 'Spirograph 02';
    const fx = window.app.ui.effects;
    ['ripple', 'jitter', 'twist'].forEach((t) => fx.run('add', { type: t, ownerIds: [a], focus: false }));
    e.activeLayerId = a;
    window.app.renderer.setSelection([a], a);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    return { a, s };
  });
};
const menu = (page) => page.locator('.menu-dropdown.open').first();
const labels = (page) => menu(page).locator('.menu-entry').allTextContents();

test.describe('W2b: menus', () => {
  test('P1-2: badge and sub-row menus never show a raw {group} and omit Move without a parent', async ({ page }) => {
    const { a } = await boot(page);
    await page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    const t1 = (await labels(page)).join('|');
    expect(t1).not.toContain('{');
    expect(t1).not.toContain('Move effects to');
    await page.keyboard.press('Escape');
    await page.locator('#layer-list [data-fx-subrow]').first().click({ button: 'right' });
    expect((await labels(page)).join('|')).not.toContain('{');
    await page.keyboard.press('Escape');
  });

  test('P2-1: right-click on an Effects-tab card body opens the effect menu', async ({ page }) => {
    await boot(page);
    await page.locator('#left-tabs button:has-text("Effects")').first().click();
    const card = page.locator('#left-section-effects .vx-row').nth(1);
    await card.locator('.vx-row-name').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    expect((await labels(page)).join('|')).toContain('Duplicate');
  });

  test('P2-2: Shift+F10 after clicking a layer row opens that row menu with Rename first', async ({ page }) => {
    const { s } = await boot(page);
    await page.locator(`#layer-list [data-lvl-id="${s}"] .lvl-name`).click();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    const items = await labels(page);
    expect(items[0]).toMatch(/Rename/);
    expect(items.join('|')).not.toContain('Select all');
  });

  test('P2-5: context-menu Add effect is one submenu with category headers', async ({ page }) => {
    const { a } = await boot(page);
    await page.locator(`#layer-list [data-lvl-id="${a}"] .lvl-name`).click({ button: 'right' });
    await menu(page).locator('[data-cmd="fx-add-sub"]').hover();
    const sub = page.locator('.menu-submenu').first();
    await expect(sub.locator('.menu-cat').first()).toBeVisible();
    expect(await sub.locator('.menu-entry.has-sub').count()).toBe(0);
    await sub.locator('[data-cmd="fx-add:ripple"]').click();
    expect(await page.evaluate((id) => window.app.engine.getLayerById(id).effects.length, a)).toBe(4);
  });

  test('P2-6: effect toasts sit bottom-centre over the canvas', async ({ page }) => {
    const { a } = await boot(page);
    await page.locator(`#layer-list [data-lvl-id="${a}"] .lvl-name`).click({ button: 'right' });
    await menu(page).locator('[data-cmd="fx-clear"]').click();
    const t = page.locator('#vectura-toast-host-fx .vectura-toast').first();
    await expect(t).toBeVisible();
    const b = await t.boundingBox();
    const c = await page.locator('#viewport-container').boundingBox();
    expect(Math.abs(b.x + b.width / 2 - (c.x + c.width / 2))).toBeLessThan(6);
    expect(b.y).toBeGreaterThan(c.y + c.height / 2);
  });

  test('P2-3: Hide all dims the Layers effect rows and the Effects tab shows its notice', async ({ page }) => {
    await boot(page);
    await page.locator('#left-tabs button:has-text("Effects")').first().click();
    await page.locator('#btn-menu-effect').click();
    await page.locator('#btn-effect-hide-all').click();
    const op = await page.locator('#layer-list .l6-fxr').first().evaluate((n) => getComputedStyle(n).opacity);
    expect(Number(op)).toBeLessThan(0.8);
    await expect(page.locator('#left-section-effects [data-fx-banner="all"]')).toContainText('All effects are hidden');
    const rop = await page.locator('#left-section-effects .vx-stack-list .vx-row').first().evaluate((n) => getComputedStyle(n).opacity);
    expect(Number(rop)).toBeLessThan(0.8);
  });

  test('P2-12: Ctrl+Z after a slider drag undoes', async ({ page }) => {
    await boot(page);
    await page.locator('#left-tabs button:has-text("Effects")').first().click();
    const range = page.locator('#left-section-effects input[type="range"]').first();
    await range.scrollIntoViewIfNeeded();
    const bb = await range.boundingBox();
    await page.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width * 0.8, bb.y + bb.height / 2, { steps: 6 });
    await page.mouse.up();
    const val = await range.inputValue();
    await page.keyboard.press('Control+z');
    expect(await range.inputValue()).not.toBe(val);
  });

  test('P3: labels, group menu, collapse history', async ({ page }) => {
    const { a, s } = await boot(page);
    await page.evaluate(([x, y]) => { window.app.renderer.setSelection([x, y], y); window.app.ui.renderLayers(); }, [a, s]);
    await page.locator(`#layer-list [data-lvl-id="${s}"] .lvl-name`).click({ button: 'right' });
    const t = (await labels(page)).join('|');
    expect(t).toContain('Duplicate 2 layers');
    expect(t).toContain('Lock 2 layers');
    await page.keyboard.press('Escape');
    await page.evaluate((x) => { window.app.renderer.setSelection([x], x); window.app.ui.renderLayers(); }, a);
    await page.locator('#layer-list .l6-fxr').first().click({ button: 'right' });
    expect((await labels(page)).join('|')).toMatch(/Delete effectDel(\||$)/);
    await page.keyboard.press('Escape');
    const h = await page.evaluate(() => window.app.history.length);
    await page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).click();
    await page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).click();
    expect(await page.evaluate(() => window.app.history.length)).toBe(h);
  });
});

test.describe('W2b: touch', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 2 });

  const hold = async (page, loc, ms = 700) => {
    const b = await loc.boundingBox();
    const x = b.x + Math.min(b.width / 2, 60);
    const y = b.y + b.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
  };

  test('P1-3: long-press opens the right menu on effect rows, sub-row, badge and cards', async ({ page }) => {
    const { a } = await boot(page);
    expect(await page.evaluate(() => document.body.classList.contains('touch-ui'))).toBe(true);
    await hold(page, page.locator('#layer-list .l6-fxr').nth(1).locator('.nm'));
    await expect(menu(page)).toBeVisible();
    expect((await labels(page)).join('|')).toContain('Duplicate');
    await page.keyboard.press('Escape');
    await hold(page, page.locator('#layer-list [data-fx-subrow] .nm').first());
    await expect(menu(page)).toBeVisible();
    expect((await labels(page)).join('|')).toContain('Copy effects');
    await page.keyboard.press('Escape');
    await hold(page, page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`));
    await expect(menu(page)).toBeVisible();
    expect((await labels(page)).join('|')).toContain('Paste');
    expect(await page.evaluate((id) => !!window.app.engine.getLayerById(id).effectsCollapsed, a)).toBe(false);
    await page.keyboard.press('Escape');
    await page.locator('#left-tabs button:has-text("Effects")').first().click();
    await hold(page, page.locator('#left-section-effects .vx-row .vx-row-name').nth(1));
    await expect(menu(page)).toBeVisible();
    expect((await labels(page)).join('|')).toContain('Duplicate');
  });
});
