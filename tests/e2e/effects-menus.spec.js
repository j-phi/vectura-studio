const { test, expect } = require('@playwright/test');

// Layer Effects menus (2C), real input. Spec section 8 behaviors 19, 20, 22, 23, 24, 29 and 31.
const setup = async (page, { layers = 2 } = {}) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate((n) => {
    const { engine, ui, renderer } = window.app;
    engine.layers = [];
    const ids = [];
    for (let i = 0; i < n; i += 1) ids.push(engine.addLayer('wavetable'));
    engine.layers.forEach((l, i) => { l.name = `Layer ${i + 1}`; });
    renderer.setSelection([ids[0]], ids[0]);
    engine.activeLayerId = ids[0];
    ui.renderLayers();
    window.__ids = ids;
  }, layers);
};
const effects = (page, idx = 0) => page.evaluate((i) => window.app.engine.layers[i].effects.map((e) => e.type), idx);
const menu = (page) => page.locator('.menu-dropdown.open').first();
const cmd = (scope, name) => scope.locator(`.menu-entry[data-cmd="${name}"]`);

test.describe('Layer Effects menus', () => {
  test('menubar order is File, Edit, Object, Effect, View, Insert, Help (behavior 31)', async ({ page }) => {
    await setup(page);
    const names = await page.locator('#top-menubar .top-menu-trigger:visible').allTextContents();
    expect(names.map((n) => n.trim())).toEqual(['File', 'Edit', 'Object', 'Effect', 'View', 'Insert', 'Help']);
  });

  test('right-click a layer row: menu shows; Add effect > Distort > Ripple adds a Ripple (behavior 19)', async ({ page }) => {
    await setup(page);
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await cmd(menu(page), 'fx-add-sub').hover();
    const distort = page.locator('.menu-submenu [data-cmd="fx-cat:distort"]');
    await expect(distort).toBeVisible();
    await distort.hover();
    await page.locator('.menu-submenu .menu-entry[data-cmd="fx-add:ripple"]').click();
    expect(await effects(page)).toEqual(['ripple']);
    await expect(page.locator('.menu-dropdown.open')).toHaveCount(0);
  });

  test('right-click an unselected row selects it alone; a selected row keeps a multi-selection (behavior 20)', async ({ page }) => {
    await setup(page, { layers: 3 });
    await page.evaluate(() => { const [a, b] = window.__ids; window.app.renderer.setSelection([a, b], b); window.app.ui.renderLayers(); });
    const rows = page.locator('#layer-list [data-layer-id] .lvl-name');
    await rows.nth(2).click({ button: 'right' }); // unselected third row
    expect(await page.evaluate(() => [...window.app.renderer.selectedLayerIds].length)).toBe(1);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const [a, b] = window.__ids; window.app.renderer.setSelection([a, b], b); window.app.ui.renderLayers(); });
    await rows.nth(1).click({ button: 'right' }); // in the selection
    expect(await page.evaluate(() => [...window.app.renderer.selectedLayerIds].length)).toBe(2);
    await expect(cmd(menu(page), 'delete')).toContainText('Delete 2 layers');
    await expect(cmd(menu(page), 'rename')).toHaveAttribute('aria-disabled', 'true');
    await expect(cmd(menu(page), 'rename')).toHaveAttribute('title', 'Select one layer');
  });

  test('Effect menu: nothing selected disables everything but Hide all effects (behavior 22)', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => { window.app.renderer.setSelection([], null); window.app.engine.activeLayerId = null; });
    await page.locator('#btn-menu-effect').click();
    const items = page.locator('#btn-menu-effect ~ [data-top-menu-panel] > .top-menu-item[id]');
    const states = await items.evaluateAll((els) => els.map((e) => [e.id, e.hasAttribute('disabled')]));
    states.forEach(([id, disabled]) => expect(disabled, id).toBe(id !== 'btn-effect-hide-all'));
  });

  test('Effect > Mirror > Line adds a mirror; Apply last effect applies it again (behavior 23)', async ({ page }) => {
    await setup(page);
    await page.locator('#btn-menu-effect').click();
    await page.locator('#btn-effect-mirror').hover();
    await page.locator('#effect-sub-mirror .top-menu-item[data-cmd="fx-add:mirror:line"]').click();
    expect(await effects(page)).toEqual(['mirror']);
    await page.locator('#btn-menu-effect').click();
    await expect(page.locator('#btn-effect-apply-last')).toContainText('Apply “Mirror”');
    await page.keyboard.press('Escape');
  });

  test('Shift+Alt+E applies the last effect, via real key events (behavior 24)', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => window.app.ui.effects.run('add', { type: 'twist' }));
    expect(await effects(page)).toEqual(['twist']);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Shift+Alt+KeyE');
    expect(await effects(page)).toEqual(['twist', 'twist']);
    // ignored while typing in a field
    await page.locator('#layer-search-input').focus();
    await page.keyboard.press('Shift+Alt+KeyE');
    expect(await effects(page)).toEqual(['twist', 'twist']);
  });

  test('Ctrl+C / Ctrl+V copy and paste layers; ignored while typing (behavior 29)', async ({ page }) => {
    await setup(page);
    const count = () => page.evaluate(() => window.app.engine.layers.length);
    expect(await count()).toBe(2);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.evaluate(() => { const [a] = window.__ids; window.app.renderer.setSelection([a], a); });
    await page.keyboard.press('Control+KeyC');
    await page.keyboard.press('Control+KeyV');
    expect(await count()).toBe(3);
    await page.locator('#layer-search-input').focus();
    await page.keyboard.press('Control+KeyV');
    expect(await count()).toBe(3);
    // Edit menu items
    await page.locator('#btn-menu-edit').click();
    await expect(page.locator('#btn-menu-cut')).toBeVisible();
    await expect(page.locator('#btn-menu-paste')).toBeVisible();
  });

  test('right-click empty list space opens the empty menu; menus stay inside the viewport', async ({ page }) => {
    await setup(page);
    await page.setViewportSize({ width: 1100, height: 520 });
    const box = await page.locator('#layer-list').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6, { button: 'right' });
    await expect(cmd(menu(page), 'select-all')).toBeVisible();
    await expect(cmd(menu(page), 'paste')).toHaveAttribute('aria-disabled', 'true');
    await cmd(menu(page), 'add-layer-sub').hover();
    const sub = page.locator('.menu-submenu').first();
    await expect(sub).toBeVisible();
    for (const m of [await menu(page).boundingBox(), await sub.boundingBox()]) {
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.y).toBeGreaterThanOrEqual(0);
      expect(m.x + m.width).toBeLessThanOrEqual(1100);
      expect(m.y + m.height).toBeLessThanOrEqual(520);
    }
  });

  test('keyboard: ArrowRight opens a submenu, Esc closes one level', async ({ page }) => {
    await setup(page);
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await cmd(menu(page), 'fx-add-sub').hover();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.menu-submenu')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.menu-submenu')).toHaveCount(0);
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.menu-dropdown.open')).toHaveCount(0);
  });
});
