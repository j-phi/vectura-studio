const { test, expect } = require('@playwright/test');

// Layer Effects P3 polish: reduced-motion flash (2), noise summary casing (4), mixed-selection menu labels (5).
const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
};
const cmd = (scope, name) => scope.locator(`.menu-entry[data-cmd="${name}"]`);
const menu = (page) => page.locator('.menu-dropdown.open').first();

test.describe('Layer Effects P3 polish', () => {
  test('the Effects-tab flash animation is off under prefers-reduced-motion (item 2)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const { engine, ui, renderer } = window.app;
      engine.layers = [];
      const a = engine.addLayer('harmonograph');
      ui.effects.run('add', { type: 'ripple', ownerIds: [a], focus: false });
      renderer.setSelection([a], a); engine.activeLayerId = a; ui.renderLayers();
    });
    await page.locator('#fx-tab-effects').click();
    const row = page.locator('#left-section-effects .fx-tab .vx-stack-list .vx-row').first();
    await expect(row).toBeVisible();
    const anim = () => row.evaluate((r) => { r.classList.add('is-flash'); return getComputedStyle(r).animationName; });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await anim()).toBe('fx-row-flash');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await anim()).toBe('none');
  });

  test('noise rack row summaries are sentence case in the Source rack and the effect rack (item 4)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const { engine, ui, renderer } = window.app;
      engine.layers = [];
      const w = engine.addLayer('wavetable');
      ui.effects.run('add', { type: 'noise', ownerIds: [w], focus: false });
      renderer.setSelection([w], w); engine.activeLayerId = w; ui.renderLayers();
    });
    const source = page.locator('#left-pane .noise-card-summary').first();
    await expect(source).toBeVisible();
    expect(await source.evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
    await page.locator('#fx-tab-effects').click();
    const stackRow = page.locator('#left-section-effects .fx-tab .vx-stack-list .vx-row .vx-row-summary').first();
    await expect(stackRow).toBeVisible();
    expect(await stackRow.evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
  });

  test('a layer + group selection says "2 items"; two layers still say "2 layers" (item 5)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const { engine, ui, renderer } = window.app;
      engine.layers = [];
      const a = engine.addLayer('wavetable'); const b = engine.addLayer('wavetable'); const c = engine.addLayer('wavetable');
      renderer.setSelection([b, c], b); ui.groupSelection();
      const g = engine.layers.find((l) => l.isGroup);
      renderer.setSelection([a, g.id], a); engine.activeLayerId = a; ui.renderLayers();
      window.__ids = { a, b, c, g: g.id };
    });
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await expect(cmd(menu(page), 'delete')).toContainText('Delete 2 items');
    await expect(cmd(menu(page), 'duplicate')).toContainText('Duplicate 2 items');
    await expect(cmd(menu(page), 'toggle-visibility')).toContainText('2 items');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const { a, b } = window.__ids; window.app.renderer.setSelection([a, b], a); window.app.ui.renderLayers(); });
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await expect(cmd(menu(page), 'delete')).toContainText('Delete 2 layers');
  });
});
