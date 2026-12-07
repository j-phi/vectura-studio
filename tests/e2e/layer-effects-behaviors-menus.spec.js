const {
  test, expect, VIEWPORTS, boot, types, rowOf, badge, fxRow, menuEl, cmd, blur, ready, histLen,
} = require('./helpers/layer-effects');

// Layer Effects behavior suite, menus area: spec section 8 behaviors 19, 20, 22, 23, 24, 29, 31.
// Real input: page.click({button:'right'}), page.keyboard (Shift+F10, Shift+Alt+KeyE, arrows, Enter),
// menubar clicks. Zero console errors or warnings.

const keysOf = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.menu-dropdown.open > .menu-entry[data-cmd]')).map((n) => n.dataset.cmd));
const rightClick = async (page, loc) => { await loc.click({ button: 'right' }); await expect(menuEl(page)).toBeVisible(); };
const closeMenus = async (page) => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await expect(page.locator('.menu-dropdown.open')).toHaveCount(0); };

for (const vp of VIEWPORTS) {
  test.describe(`Effect menus @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('19. nothing selected: every Effect item but Hide all effects is disabled; then Distort > Jitter adds a row and card; Shift+Alt+E adds a second', async ({ page }) => {
      const { s } = await boot(page);
      await page.evaluate(() => { window.app.renderer.setSelection([], null); window.app.engine.activeLayerId = null; window.app.ui.renderLayers(); });
      await page.locator('#btn-menu-effect').click();
      const items = page.locator('#btn-menu-effect ~ [data-top-menu-panel] > .top-menu-item[id]');
      const states = await items.evaluateAll((els) => els.map((e) => [e.id, e.hasAttribute('disabled') || e.getAttribute('aria-disabled') === 'true', e.getAttribute('title')]));
      expect(states.length).toBeGreaterThan(5);
      states.forEach(([id, disabled]) => expect(disabled, id).toBe(id !== 'btn-effect-hide-all'));
      await page.keyboard.press('Escape');
      await rowOf(page, s).locator('.lvl-name').click();
      await page.locator('#btn-menu-effect').click();
      await page.hover('#btn-effect-distort');
      await page.click('#effect-sub-distort >> text=Jitter');
      expect(await types(page, s)).toEqual(['jitter']);
      await expect(fxRow(page, s, 'jitter')).toHaveCount(1);
      await page.click('#fx-tab-effects');
      await expect(page.locator('#left-section-effects .vx-row[data-fx-type="jitter"]')).toHaveCount(1);
      await blur(page);
      await page.keyboard.press('Shift+Alt+KeyE');
      expect(await types(page, s)).toEqual(['jitter', 'jitter']);
      await expect(fxRow(page, s, 'jitter')).toHaveCount(2);
    });

    test('20. multi-select Harmonograph + Spirograph (Ctrl-click), Effect > Distort > Noise displace gives each one and the toast names 2 layers', async ({ page }) => {
      const { a, s } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      await rowOf(page, s).locator('.lvl-name').click({ modifiers: ['Control'] });
      // A toast lives 3 s; on a busy machine the effect regen can hold the page past that, so record every toast
      // the page shows instead of racing its removal.
      await page.evaluate(() => {
        window.__toasts = [];
        new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach((n) => {
          if (n.nodeType === 1 && n.matches('.vectura-toast')) window.__toasts.push(n.textContent);
        }))).observe(document.body, { childList: true, subtree: true });
      });
      await page.locator('#btn-menu-effect').click();
      await page.hover('#btn-effect-distort');
      await page.click('#effect-sub-distort >> text=Noise displace');
      expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror', 'noise']);
      expect(await types(page, s)).toEqual(['noise']);
      await expect.poll(() => page.evaluate(() => window.__toasts.join('|'))).toContain('2 layers');
    });

    test('22. right-click targets open the §1.2-1.5 menus (matched by data-cmd); an unselected row is selected first', async ({ page }) => {
      const { a, s } = await boot(page);
      await page.evaluate(({ a, s }) => {
        const e = window.app.engine;
        window.app.renderer.setSelection([a, s], a);
        window.app.ui.groupSelection();
        const g = e.layers.find((l) => l.isGroup);
        g.name = 'Group 1';
        window.app.renderer.setSelection([], null);
        e.activeLayerId = null;
        window.app.ui.renderLayers();
      }, { a, s });
      // (a) layer row: right-click an unselected row selects it alone.
      await rightClick(page, rowOf(page, a).locator('.lvl-name'));
      expect(await page.evaluate(() => [...window.app.renderer.selectedLayerIds])).toEqual([a]);
      const layerKeys = await keysOf(page);
      ['rename', 'duplicate', 'delete', 'toggle-visibility', 'toggle-lock', 'group', 'expand-into-group', 'fx-add-sub', 'fx-copy-list', 'fx-paste', 'fx-clear', 'fx-expand'].forEach((k) => expect(layerKeys, `layer row ${k}`).toContain(k));
      await closeMenus(page);
      // (b) fx badge and the Effects sub-row share the fx menu.
      for (const loc of [badge(page, a), page.locator(`#layer-list [data-fx-subrow][data-drop-layer="${a}"]`)]) {
        await rightClick(page, loc);
        const k = await keysOf(page);
        ['fx-options', 'fx-copy-list', 'fx-paste', 'fx-clear', 'fx-expand', 'fx-hide-all', 'fx-scale'].forEach((c) => expect(k, `fx badge ${c}`).toContain(c));
        expect(k).not.toContain('rename');
        await closeMenus(page);
      }
      // (c) effect row.
      await rightClick(page, fxRow(page, a, 'ripple'));
      const effKeys = await keysOf(page);
      ['fx-options', 'fx-toggle', 'fx-duplicate', 'fx-copy-one', 'fx-paste', 'fx-move-up', 'fx-move-down', 'fx-reset', 'fx-delete'].forEach((c) => expect(effKeys, `effect row ${c}`).toContain(c));
      await closeMenus(page);
      // (d) group row.
      const g = await page.evaluate(() => window.app.engine.layers.find((l) => l.isGroup).id);
      await rightClick(page, rowOf(page, g).locator('.lvl-grp-name'));
      const gk = await keysOf(page);
      ['rename', 'duplicate', 'delete', 'ungroup', 'isolate', 'toggle-visibility', 'toggle-lock', 'fx-add-sub', 'fx-copy-list', 'fx-paste', 'fx-clear'].forEach((c) => expect(gk, `group row ${c}`).toContain(c));
      expect(gk).not.toContain('group');
      await closeMenus(page);
      // (e) empty list space.
      const box = await page.locator('#layer-list').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6, { button: 'right' });
      await expect(menuEl(page)).toBeVisible();
      const ek = await keysOf(page);
      ['add-layer-sub', 'paste', 'select-all', 'fx-expand-rows', 'fx-collapse-rows', 'fx-hide-all'].forEach((c) => expect(ek, `empty ${c}`).toContain(c));
      await expect(cmd(menuEl(page), 'paste')).toHaveAttribute('aria-disabled', 'true');
      await closeMenus(page);
    });

    test('23. Copy effects on Harmonograph then Paste effects on Spirograph gives 3 effects; Copy effect Ripple then Paste "Ripple" appends 1 to Border', async ({ page }) => {
      const { a, s } = await boot(page);
      const border = await page.evaluate(() => {
        const e = window.app.engine;
        const b = e.addLayer('wavetable');
        e.getLayerById(b).name = 'Border';
        window.app.renderer.setSelection([window.app.engine.layers[0].id], null);
        window.app.ui.renderLayers();
        return b;
      });
      await rightClick(page, rowOf(page, a).locator('.lvl-name'));
      await cmd(menuEl(page), 'fx-copy-list').click();
      await rightClick(page, rowOf(page, s).locator('.lvl-name'));
      await expect(cmd(menuEl(page), 'fx-paste')).toContainText('Paste effects');
      await cmd(menuEl(page), 'fx-paste').click();
      expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror']);
      expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
      await rightClick(page, fxRow(page, a, 'ripple'));
      await cmd(menuEl(page), 'fx-copy-one').click();
      await rightClick(page, rowOf(page, border).locator('.lvl-name'));
      await expect(cmd(menuEl(page), 'fx-paste')).toContainText('Paste “Ripple”');
      await cmd(menuEl(page), 'fx-paste').click();
      expect(await types(page, border)).toEqual(['ripple']);
      // appended, not replaced: pasting the single effect again onto Spirograph keeps its 3 and adds a 4th.
      await rightClick(page, rowOf(page, s).locator('.lvl-name'));
      await cmd(menuEl(page), 'fx-paste').click();
      expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror', 'ripple']);
    });

    test('24. Duplicate effect, Move up/down, Reset to defaults and Delete effect each do what §1.4 says, and each Undo restores', async ({ page }) => {
      const { a } = await boot(page);
      const state = () => page.evaluate((i) => window.app.engine.getLayerById(i).effects.map((e) => `${e.type}:${e.params.amplitude ?? ''}`), a);
      const undo = async () => { await blur(page); await page.keyboard.press('Control+KeyZ'); };
      const act = async (type, name) => { await rightClick(page, fxRow(page, a, type).first()); await cmd(menuEl(page), name).click(); };
      const start = await state();
      await act('ripple', 'fx-duplicate');
      expect(await types(page, a)).toEqual(['ripple', 'ripple', 'clip', 'mirror']);
      await undo();
      expect(await state()).toEqual(start);
      await act('ripple', 'fx-move-down');
      expect(await types(page, a)).toEqual(['clip', 'ripple', 'mirror']);
      await undo();
      expect(await state()).toEqual(start);
      await act('mirror', 'fx-move-up');
      expect(await types(page, a)).toEqual(['ripple', 'mirror', 'clip']);
      await undo();
      expect(await state()).toEqual(start);
      // Reset needs non-default params: edit, record history, then reset.
      await page.evaluate((i) => { const l = window.app.engine.getLayerById(i); l.effects[0].params.amplitude = 2.5; window.app.engine.generate(i); window.app.pushHistory(); window.app.ui.renderLayers(); }, a);
      const edited = await state();
      expect(edited[0]).toBe('ripple:2.5');
      await act('ripple', 'fx-reset');
      expect((await state())[0]).toBe('ripple:1.1');
      await undo();
      expect(await state()).toEqual(edited);
      await act('clip', 'fx-delete');
      expect(await types(page, a)).toEqual(['ripple', 'mirror']);
      await undo();
      expect(await state()).toEqual(edited);
    });

    test('29. Shift+F10 on a focused layer row opens its menu with the first item focused; arrows, Right into Add effect, Enter adds', async ({ page }) => {
      const { s } = await boot(page);
      await rowOf(page, s).focus();
      await page.keyboard.press('Shift+F10');
      await expect(menuEl(page)).toBeVisible();
      const active = () => page.evaluate(() => (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.cmd : null));
      const first = await keysOf(page);
      await expect.poll(active).toBe(first[0]);
      for (let i = 0; i < 40 && (await active()) !== 'fx-add-sub'; i += 1) await page.keyboard.press('ArrowDown');
      expect(await active()).toBe('fx-add-sub');
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.menu-submenu')).toHaveCount(1);
      await page.keyboard.press('Enter');
      await expect(page.locator('.menu-dropdown.open')).toHaveCount(0);
      expect(await types(page, s)).toHaveLength(1);
    });

    test('31. Add Layer lists no Mirror Modifier Group; Insert lists only Morph Modifier; menubar order is File, Edit, Object, Effect, View, Insert, Help', async ({ page }) => {
      await boot(page);
      const names = await page.locator('#top-menubar .top-menu-trigger:visible').allTextContents();
      expect(names.map((n) => n.trim())).toEqual(['File', 'Edit', 'Object', 'Effect', 'View', 'Insert', 'Help']);
      await page.click('#btn-add-layer');
      await expect(page.locator('.lvl-add-item[data-add="morph"]')).toBeVisible();
      await expect(page.locator('.lvl-add-item[data-add="mirror"]')).toHaveCount(0);
      expect(await page.locator('.lvl-add-item, .lvl-add-menu').allTextContents().then((t) => t.join('|'))).not.toMatch(/Mirror Modifier/);
      await page.keyboard.press('Escape');
      await page.click('#btn-menu-insert');
      const items = await page.locator('#btn-menu-insert ~ [data-top-menu-panel] .top-menu-item:visible').allTextContents();
      // Morph is the only modifier entry; main's 3D entries sit after it, and no Mirror item is offered.
      expect(items.map((t) => t.trim())).toEqual(['Morph Modifier', '3D Scene', 'Object', 'Light', 'Boolean group', 'Import 3D Model…']);
      expect(items.join('|')).not.toMatch(/Mirror/);
    });
  });
}
