const { test, expect } = require('@playwright/test');

// Expand effects and Scale effects… (3D), real input: context menu, Effect menu, dialog keys, undo.
const { evidenceDir, shoot } = require('./helpers/evidence');
const SHOTS = evidenceDir('layer-effects-3d');
const setup = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const { engine, ui, renderer } = window.app;
    engine.layers = [];
    const id = engine.addLayer('harmonograph');
    engine.getLayerById(id).name = 'Spirograph 1';
    window.Vectura.EffectsOps.addEffect(engine, [id], 'ripple', { params: { amplitude: 3.2 } });
    engine.generate(id); engine.computeAllDisplayGeometry();
    renderer.setSelection([id], id);
    engine.activeLayerId = id;
    ui.renderLayers();
    window.app.pushHistory();
    window.__id = id;
  });
};
const state = (page) => page.evaluate(() => {
  const l = window.app.engine.getLayerById(window.__id);
  return { type: l.type, n: l.effects.length, amp: l.effects[0] && l.effects[0].params.amplitude, wl: l.effects[0] && l.effects[0].params.wavelength,
    sig: JSON.stringify((l.effectivePaths || []).slice(0, 3).map((p) => p.slice(0, 5).map((q) => [Math.round(q.x * 100), Math.round(q.y * 100)]))) };
});
const menu = (page) => page.locator('.menu-dropdown.open').first();
const cmd = (scope, name) => scope.locator(`.menu-entry[data-cmd="${name}"]`);

test.describe('Expand and Scale effects', () => {
  test('context menu: Expand effects bakes the layer, output unchanged, undo restores', async ({ page }) => {
    await setup(page);
    const before = await state(page);
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await expect(cmd(menu(page), 'fx-expand')).not.toHaveAttribute('aria-disabled', 'true');
    await shoot(page, { path: `${SHOTS}/context-menu.png` });
    await cmd(menu(page), 'fx-expand').click();
    const after = await state(page);
    expect(after.type).toBe('shape');
    expect(after.n).toBe(0);
    expect(after.sig).toBe(before.sig);
    // Shape layers open on their first tab (Path); the Effects tab is one click away.
    await page.locator('#fx-tab-effects').click();
    await expect(page.getByText('No effects yet')).toBeVisible();
    await shoot(page, { path: `${SHOTS}/after-expand.png` });
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+KeyZ');
    const undone = await state(page);
    expect(undone.type).toBe('harmonograph');
    expect(undone.n).toBe(1);
  });

  test('Effect menu: Scale effects… dialog, type 200, Enter scales (capped), Esc cancels, undo', async ({ page }) => {
    await setup(page);
    await page.locator('#btn-menu-effect').click();
    await page.locator('#btn-effect-scale').click();
    const input = page.locator('#fx-scale-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('100');
    await shoot(page, { path: `${SHOTS}/scale-dialog.png` });
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);
    expect(await state(page)).toMatchObject({ amp: 3.2, wl: 9 });
    await page.locator('#btn-menu-effect').click();
    await page.locator('#btn-effect-scale').click();
    await input.fill('200');
    await page.keyboard.press('Enter');
    await expect(input).toHaveCount(0);
    const s = await state(page);
    expect([s.amp, s.wl]).toEqual([6, 18]);
    await expect(page.locator('.vectura-toast').last()).toContainText('1 value capped');
    await shoot(page, { path: `${SHOTS}/after-scale.png` });
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+KeyZ');
    expect((await state(page)).amp).toBe(3.2);
  });

  test('Effect menu: Expand effects; menu items disabled without effects', async ({ page }) => {
    await setup(page);
    await page.locator('#btn-menu-effect').click();
    await page.locator('#btn-effect-expand').click();
    expect((await state(page)).type).toBe('shape');
    await page.locator('#btn-menu-effect').click();
    await expect(page.locator('#btn-effect-expand')).toBeDisabled();
    await expect(page.locator('#btn-effect-scale')).toBeDisabled();
    await page.keyboard.press('Escape');
  });
});
