const {
  test, expect, VIEWPORTS, boot, types, sig, center, rowOf, fxRow, blur,
} = require('./helpers/layer-effects');

// Layer Effects behavior suite, reorder area: spec section 8 behaviors 12-14 (Effects-tab card drag
// by the grip, auto-scroll, Option+Arrow keyboard reorder with no leak to nudge or delete).
// Real input only. Zero console errors or warnings.

const cards = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#left-section-effects .vx-row[data-fx-type]')).map((r) => r.dataset.fxType));
const layerRows = (page, id) => page.evaluate((i) => Array.from(document.querySelectorAll(`#layer-list [data-drop-layer="${i}"].l6-fxr`)).map((r) => r.dataset.type), id);
const meta = (page, i) => page.locator('#left-section-effects .vx-row[data-fx-type]').nth(i).locator('.vx-row-meta');

const openHarmonograph = async (page) => {
  const ids = await boot(page);
  await rowOf(page, ids.a).locator('.lvl-name').click();
  await page.click('#fx-tab-effects');
  await expect(page.locator('#left-section-effects .vx-row[data-fx-type]')).toHaveCount(3);
  return ids;
};

for (const vp of VIEWPORTS) {
  test.describe(`Effects tab reorder @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('12. drag the Clip card above Ripple: card order and Layers rows both read Clip, Ripple, Mirror; d changes only once Clip is enabled', async ({ page }) => {
      const { a } = await openHarmonograph(page);
      // Clip is off, so reordering it changes the order but not the output.
      const off = await sig(page, a);
      const g = await center(meta(page, 1));
      const t = await center(meta(page, 0));
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      for (let i = 1; i <= 15; i += 1) await page.mouse.move(g.x, g.y + ((t.y - 20 - g.y) * i) / 15);
      await expect(page.locator('.fx-ghost')).toHaveCount(1);
      await expect(page.locator('.fx-ph')).toHaveCount(1);
      await page.mouse.up();
      await expect.poll(() => cards(page)).toEqual(['clip', 'ripple', 'mirror']);
      expect(await types(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      expect(await layerRows(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      await expect(page.locator('#fx-live')).toContainText('moved to position 1 of 3');
      expect(await sig(page, a)).toBe(off);
      // Enable Clip with its eye on the card: now the output changes.
      await page.locator('#left-section-effects .vx-row[data-fx-type="clip"] [data-act="toggle"]').click();
      const on = await sig(page, a);
      expect(on).not.toBe(off);
      // Move Clip back below Ripple with a flick; the (enabled) order change changes d.
      const c0 = await center(meta(page, 0));
      const c1 = await center(meta(page, 1));
      await page.mouse.move(c0.x, c0.y);
      await page.mouse.down();
      await page.mouse.move(c0.x, c0.y + 6);
      await page.mouse.move(c1.x, c1.y + 30);
      await page.mouse.up();
      await expect.poll(() => cards(page)).toEqual(['ripple', 'clip', 'mirror']);
      expect(await sig(page, a)).not.toBe(on);
    });

    test('13. reorder while the pane scrolls: auto-scroll engages and the last card lands at index 0', async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: 560 });
      const { a } = await openHarmonograph(page);
      for (const label of ['Jitter', 'Twist', 'Taper', 'Noise displace']) {
        await page.click('#left-section-effects .vx-stack-add');
        await page.click(`.fx-add-item:text-is("${label}")`);
      }
      await expect(page.locator('#left-section-effects .vx-row[data-fx-type]')).toHaveCount(7);
      const scroller = page.locator('#left-panel-content');
      await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const startTop = await scroller.evaluate((el) => el.scrollTop);
      expect(startTop).toBeGreaterThan(0);
      const lastType = (await cards(page))[6];
      const last = meta(page, 6);
      await last.scrollIntoViewIfNeeded();
      const p = await center(last);
      const box = await scroller.boundingBox();
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x, p.y - 10);
      await page.mouse.move(p.x, box.y + 4, { steps: 6 });
      await page.waitForTimeout(900);
      expect(await scroller.evaluate((el) => el.scrollTop)).toBeLessThan(startTop);
      await page.mouse.up();
      await expect.poll(async () => (await cards(page))[0]).toBe(lastType);
      expect((await types(page, a))[0]).toBe(lastType);
      expect(await layerRows(page, a)).toHaveLength(7);
    });

    test('14. Alt+ArrowDown on the Ripple card: Ripple second, focus stays, no nudge; Backspace deletes the effect, not the layer', async ({ page }) => {
      const { a } = await openHarmonograph(page);
      const pos = await page.evaluate((i) => { const p = window.app.engine.getLayerById(i).params; return [p.posX, p.posY]; }, a);
      const n = await page.evaluate(() => window.app.engine.layers.length);
      await page.locator('#left-section-effects .vx-row[data-fx-type="ripple"]').focus();
      await page.keyboard.press('Alt+ArrowDown');
      await expect.poll(() => types(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      expect(await page.evaluate(() => document.activeElement.dataset.fxType)).toBe('ripple');
      expect(await page.evaluate((i) => { const p = window.app.engine.getLayerById(i).params; return [p.posX, p.posY]; }, a)).toEqual(pos);
      await page.keyboard.press('Alt+ArrowUp');
      await expect.poll(() => types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
      await page.keyboard.press('Backspace');
      await expect.poll(() => types(page, a)).toEqual(['clip', 'mirror']);
      expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(n);
      await blur(page);
    });

    test('14b. the same keyboard reorder works from a Layers effect row (Alt+ArrowDown), views stay synced', async ({ page }) => {
      const { a } = await openHarmonograph(page);
      await fxRow(page, a, 'ripple').focus();
      await page.keyboard.press('Alt+ArrowDown');
      await expect.poll(() => types(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      expect(await layerRows(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      expect(await cards(page)).toEqual(['clip', 'ripple', 'mirror']);
    });
  });
}
