const {
  test, expect, VIEWPORTS, boot, types, sig, center, rowOf, badge, fxRow, dropLabel, blur, startDrag, histLen,
} = require('./helpers/layer-effects');

// Layer Effects behavior suite, drag area: spec section 8 behaviors 7-11, 15 and 28 (release outside, Esc,
// single-effect move/copy, group drop, Copy instead + Undo, in-layer reorder, locked target). Real input only: page.mouse with
// steps, page.keyboard Alt down before / during / after the drag. Zero console errors or warnings.

for (const vp of VIEWPORTS) {
  test.describe(`Layers effect drag @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('7. release outside the list cancels: no ghost, no state change, next drag works', async ({ page }) => {
      const { a, s } = await boot(page);
      const before = await sig(page, a);
      const b = await center(badge(page, a));
      await page.mouse.move(b.x, b.y);
      await page.mouse.down();
      await page.mouse.move(vp.width / 2 - 100, 400, { steps: 12 });
      await expect(page.locator('.fx-ghost-chip')).toHaveCount(1);
      await page.mouse.up();
      await expect(page.locator('.fx-ghost-chip')).toHaveCount(0);
      expect(await types(page, a)).toHaveLength(3);
      expect(await types(page, s)).toHaveLength(0);
      expect(await sig(page, a)).toBe(before);
      await startDrag(page, badge(page, a), rowOf(page, s));
      await page.mouse.up();
      expect(await types(page, s)).toHaveLength(3);
    });

    test('8. Esc during a drag cancels it', async ({ page }) => {
      const { a, s } = await boot(page);
      await startDrag(page, badge(page, a), rowOf(page, s));
      await expect(page.locator('.fx-ghost-chip')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.locator('.fx-ghost-chip')).toHaveCount(0);
      await page.mouse.up();
      expect(await types(page, s)).toHaveLength(0);
      expect(await types(page, a)).toHaveLength(3);
    });

    test('9. an effect row onto Spirograph moves only Ripple; with Alt it copies only Ripple', async ({ page }) => {
      const { a, s } = await boot(page);
      await startDrag(page, fxRow(page, a, 'ripple'), rowOf(page, s));
      await expect.poll(() => dropLabel(page)).toBe('Move Ripple');
      await page.mouse.up();
      expect(await types(page, s)).toEqual(['ripple']);
      expect(await types(page, a)).toEqual(['clip', 'mirror']);
      await page.keyboard.down('Alt');
      await startDrag(page, fxRow(page, a, 'mirror'), rowOf(page, s));
      await expect.poll(() => dropLabel(page)).toBe('Copy Mirror');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await types(page, s)).toEqual(['ripple', 'mirror']);
      expect(await types(page, a)).toEqual(['clip', 'mirror']);
    });

    test('10. an effect row onto Group 1 becomes a group effect; both children change', async ({ page }) => {
      const { a, s } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      await rowOf(page, s).locator('.lvl-name').click({ modifiers: ['Control'] });
      await rowOf(page, s).locator('.lvl-name').click({ button: 'right' }); // keeps the 2-layer selection
      await page.locator('.menu-entry[data-cmd="group"]').click();
      const g = await page.evaluate(() => (window.app.engine.layers.find((l) => l.isGroup) || {}).id);
      expect(g).toBeTruthy();
      await expect(rowOf(page, g)).toBeVisible();
      const [da, ds] = [await sig(page, a), await sig(page, s)];
      await startDrag(page, fxRow(page, a, 'ripple'), rowOf(page, g));
      await expect.poll(() => dropLabel(page)).toBe('Move Ripple');
      await page.mouse.up();
      expect(await types(page, g)).toEqual(['ripple']);
      expect(await types(page, a)).toEqual(['clip', 'mirror']);
      expect(await sig(page, a)).not.toBe(da);
      expect(await sig(page, s)).not.toBe(ds);
    });

    test('11. toast "Copy instead" after a move gives both layers the effects; one Undo restores the pre-drag state', async ({ page }) => {
      const { a, s } = await boot(page);
      const [da, ds] = [await sig(page, a), await sig(page, s)];
      const h0 = await histLen(page);
      await startDrag(page, fxRow(page, a, 'ripple'), rowOf(page, s));
      await page.mouse.up();
      expect(await types(page, a)).toEqual(['clip', 'mirror']);
      await page.locator('[data-toast-act="copy-instead"]').click();
      expect(await types(page, s)).toEqual(['ripple']);
      expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
      await blur(page);
      await page.keyboard.press('Control+KeyZ');
      expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
      expect(await types(page, s)).toEqual([]);
      expect(await sig(page, a)).toBe(da);
      expect(await sig(page, s)).toBe(ds);
      expect(await histLen(page)).toBe(h0);
    });

    test('15. drag an effect row within the same layer: reorder, Layers rows and Effects cards stay synced', async ({ page }) => {
      const { a } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      await page.click('#fx-tab-effects');
      const cards = () => page.evaluate(() => Array.from(document.querySelectorAll('#left-section-effects .vx-row')).map((r) => r.dataset.fxType));
      const rows = () => page.evaluate((i) => Array.from(document.querySelectorAll(`#layer-list [data-drop-layer="${i}"].l6-fxr`)).map((r) => r.dataset.type), a);
      expect(await cards()).toEqual(['ripple', 'clip', 'mirror']);
      const from = fxRow(page, a, 'mirror');
      const p = await center(from);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x, p.y - 8, { steps: 3 });
      const r = await fxRow(page, a, 'ripple').boundingBox();
      await page.mouse.move(r.x + 40, r.y + 3, { steps: 10 });
      await expect.poll(() => dropLabel(page)).toBe('Move here');
      await page.mouse.up();
      expect(await types(page, a)).toEqual(['mirror', 'ripple', 'clip']);
      expect(await rows()).toEqual(['mirror', 'ripple', 'clip']);
      expect(await cards()).toEqual(['mirror', 'ripple', 'clip']);
    });

    test('28. locked target: drop shows "Layer is locked" and does nothing; effect commands are disabled', async ({ page }) => {
      const { a, s } = await boot(page);
      await rowOf(page, s).locator('.lvl-name').click({ button: 'right' });
      await page.locator('.menu-entry[data-cmd="toggle-lock"]').click();
      await startDrag(page, badge(page, a), rowOf(page, s));
      await expect.poll(() => dropLabel(page)).toBe('Layer is locked');
      await page.mouse.up();
      expect(await types(page, s)).toEqual([]);
      expect(await types(page, a)).toHaveLength(3);
      await rowOf(page, s).locator('.lvl-name').click({ button: 'right' });
      await expect(page.locator('.menu-entry[data-cmd="fx-add-sub"]')).toHaveAttribute('aria-disabled', 'true');
      await page.keyboard.press('Escape');
      await page.click('#btn-menu-effect');
      await expect(page.locator('#btn-effect-distort')).toBeDisabled();
      await page.keyboard.press('Escape');
    });
  });
}
