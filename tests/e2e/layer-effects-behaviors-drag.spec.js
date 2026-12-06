const {
  test, expect, VIEWPORTS, boot, types, sig, center, rowOf, badge, fxRow, dropLabel, blur, startDrag, histLen,
} = require('./helpers/layer-effects');

// Layer Effects behavior suite, drag area: spec section 8 behaviors 1-6 (Option-drag copy, the
// single drag controller, Alt before/during/after, focus elsewhere). Real input only: page.mouse with
// steps, page.keyboard Alt down before / during / after the drag. Zero console errors or warnings.

for (const vp of VIEWPORTS) {
  test.describe(`Layers effect drag @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('1. labels carry no ellipsis: the Add effect menu says "Ripple", the Layers row says "Ripple"', async ({ page }) => {
      const { a, s } = await boot(page);
      await rowOf(page, s).locator('.lvl-name').click({ button: 'right' });
      await page.locator('.menu-entry[data-cmd="fx-add-sub"]').hover();
      await expect(page.locator('.menu-submenu .menu-entry').first()).toBeVisible();
      const labels = await page.locator('.menu-submenu .menu-entry').allTextContents();
      expect(labels.map((t) => t.trim())).toContain('Ripple');
      expect(labels.join('|')).not.toMatch(/Ripple…|Ripple\.\.\./);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(fxRow(page, a, 'ripple').locator('.nm')).toHaveText('Ripple');
    });

    test('2. Alt held before pointerdown: badge onto a layer row copies, source keeps 3', async ({ page }) => {
      const { a, s } = await boot(page);
      await page.keyboard.down('Alt');
      await startDrag(page, badge(page, a), rowOf(page, s));
      await expect.poll(() => dropLabel(page)).toBe('Copy effects');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror']);
      expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
      await expect(page.locator(`#layer-list [data-drop-layer="${s}"].l6-fxr`)).toHaveCount(3);
    });

    test('3. Alt-drag dropped on the hint row copies (spec 5.1 regression)', async ({ page }) => {
      const { a, s } = await boot(page);
      await page.keyboard.down('Alt');
      await startDrag(page, badge(page, a), page.locator('#layer-list [data-fx-hint]'));
      await expect.poll(() => dropLabel(page)).toBe('Copy effects');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await types(page, s)).toHaveLength(3);
      expect(await types(page, a)).toHaveLength(3);
    });

    test('4. second Alt-drag onto an effect row warns "Copy · replace 3 effects" and replaces', async ({ page }) => {
      const { a, s } = await boot(page);
      await page.keyboard.down('Alt');
      await startDrag(page, badge(page, a), rowOf(page, s));
      await page.mouse.up();
      expect(await types(page, s)).toHaveLength(3);
      // Make the copy distinguishable, then replace it from Harmonograph.
      await page.evaluate((i) => window.app.ui.effects.run('add', { type: 'twist', ownerIds: [i], focus: false }), s);
      await startDrag(page, badge(page, a), fxRow(page, s, 'ripple'));
      await expect.poll(() => dropLabel(page)).toBe('Copy · replace 4 effects');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror']);
    });

    test('4b. dropped on an effect row whose layer has exactly 3 effects reads "Copy · replace 3 effects"', async ({ page }) => {
      const { a, s } = await boot(page, { spirographEffects: ['jitter', 'twist', 'taper'] });
      await page.keyboard.down('Alt');
      await startDrag(page, badge(page, a), fxRow(page, s, 'twist'));
      await expect.poll(() => dropLabel(page)).toBe('Copy · replace 3 effects');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror']);
    });

    test('5. Alt pressed mid-drag flips the label within 100 ms; release flips back; drop moves', async ({ page }) => {
      const { a, s } = await boot(page);
      await startDrag(page, badge(page, a), rowOf(page, s));
      await expect.poll(() => dropLabel(page)).toBe('Move effects');
      await page.keyboard.down('Alt');
      await page.waitForTimeout(100);
      expect(await dropLabel(page)).toBe('Copy effects');
      await page.keyboard.up('Alt');
      await page.waitForTimeout(100);
      expect(await dropLabel(page)).toBe('Move effects');
      await page.mouse.up();
      expect(await types(page, a)).toEqual([]);
      expect(await types(page, s)).toHaveLength(3);
      await expect(badge(page, a)).toHaveCount(0);
    });

    test('6. focus elsewhere (iframe in a parent page, parent input focused): Alt-drag copies, plain drag then moves', async ({ page }) => {
      await page.route('**/__parent.html', (route) => route.fulfill({
        contentType: 'text/html',
        body: `<input id="p" /><iframe id="f" src="/" style="width:${vp.width}px;height:${vp.height - 50}px;border:0"></iframe>`,
      }));
      await page.goto('/__parent.html');
      const frame = page.frameLocator('#f');
      const f = page.frames().find((fr) => fr !== page.mainFrame());
      await f.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
      const { a, s } = await f.evaluate(() => {
        const e = window.app.engine;
        e.layers = [];
        const a = e.addLayer('harmonograph');
        const s = e.addLayer('spirograph');
        ['ripple', 'clip', 'mirror'].forEach((t) => window.app.ui.effects.run('add', { type: t, ownerIds: [a], focus: false }));
        e.activeLayerId = s; window.app.renderer.setSelection([s], s); window.app.ui.renderLayers();
        return { a, s };
      });
      const label = () => f.evaluate(() => { const n = document.querySelector('#layer-list [data-drop]'); return n && n.getAttribute('data-drop'); });
      const count = (id) => f.evaluate((i) => window.app.engine.getLayerById(i).effects.length, id);
      const drag = async () => {
        const bb = await frame.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).boundingBox();
        const rb = await frame.locator(`#layer-list [data-lvl-id="${s}"]`).boundingBox();
        await page.mouse.move(bb.x + 5, bb.y + 5);
        await page.mouse.down();
        await page.mouse.move(bb.x, bb.y + 12, { steps: 3 });
        await page.mouse.move(rb.x + 60, rb.y + 8, { steps: 10 });
      };
      await page.locator('#p').focus();
      await page.keyboard.down('Alt');
      await drag();
      await expect.poll(label).toBe('Copy effects');
      await page.mouse.up();
      await page.keyboard.up('Alt');
      expect(await count(s)).toBe(3);
      expect(await count(a)).toBe(3);
      await f.evaluate((i) => { window.app.engine.getLayerById(i).effects = []; window.app.ui.renderLayers(); }, s);
      await page.locator('#p').focus();
      await drag();
      await expect.poll(label).toBe('Move effects');
      await page.mouse.up();
      expect(await count(a)).toBe(0);
      expect(await count(s)).toBe(3);
    });
  });
}
