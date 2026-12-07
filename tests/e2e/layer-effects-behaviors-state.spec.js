const {
  test, expect, VIEWPORTS, boot, types, sig, rowOf, badge, fxRow, menuEl, cmd, blur, histLen, center,
} = require('./helpers/layer-effects');

// Layer Effects behavior suite, document-state area: spec section 8 behaviors 25, 26, 27, 32 (Expand,
// Scale effects, Hide all effects, undo/redo exactness). Behavior 1 (new labels) is covered in the drag
// file; behavior 33 (the mockup page opening on Alt 6) is mockup-only and has no app counterpart.
// Deviations from the mockup (doc-deltas): Ripple defaults to amplitude 1.1 mm, so the clamp case sets
// 3.2 mm first; the left tab for an expanded layer reads "Path".
// Real input only (mouse, keyboard, menubar). Zero console errors or warnings.

const rightClick = async (page, loc) => { await loc.click({ button: 'right' }); await expect(menuEl(page)).toBeVisible(); };
const rowsState = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#layer-list .l6-fxr')).map((r) => [r.dataset.dropLayer, r.dataset.type, (r.querySelector('.l6-eye') || {}).className || '']));
const undo = async (page) => { await blur(page); await page.keyboard.press('Control+KeyZ'); };
const redo = async (page) => { await blur(page); await page.keyboard.press('Control+Shift+KeyZ'); };

for (const vp of VIEWPORTS) {
  test.describe(`Document-state behaviors @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    // Expand effects bakes the effects and, like Expand layer, splits a multi-line result into a group of
    // line layers (v1.5.67). The layer keeps its id and becomes that group; the ink is compared over the
    // group's children (order-independent), and Undo restores the original layer exactly.
    const inkOf = (page, id) => page.evaluate((i) => {
      const eng = window.app.engine;
      const l = eng.getLayerById(i);
      const leaves = l && l.isGroup ? eng.layers.filter((c) => c.parentId === i) : [l];
      const out = [];
      leaves.forEach((c) => ((c.displayPaths && c.displayPaths.length ? c.displayPaths : c.paths) || [])
        .forEach((pth) => Array.isArray(pth) && out.push(JSON.stringify(pth.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])))));
      return out.sort();
    }, id);
    const pointsOf = (page, id) => page.evaluate((i) => {
      const eng = window.app.engine;
      const l = eng.getLayerById(i);
      const leaves = l && l.isGroup ? eng.layers.filter((c) => c.parentId === i) : [l];
      const out = new Set();
      leaves.forEach((c) => ((c.displayPaths && c.displayPaths.length ? c.displayPaths : c.paths) || [])
        .forEach((pth) => pth.forEach((q) => out.add(`${Math.round(q.x * 1000)},${Math.round(q.y * 1000)}`))));
      return [...out].sort();
    }, id);
    const childCount = (page, id) => page.evaluate((i) => window.app.engine.layers.filter((c) => c.parentId === i).length, id);

    test('25. Expand effects on Harmonograph (Ripple + Clip): no badge, no effects, the ink is unchanged (split into line layers); Undo restores', async ({ page }) => {
      const { a } = await boot(page);
      await page.evaluate((i) => {
        const l = window.app.engine.getLayerById(i);
        window.app.ui.effects.run('remove', { ownerId: i, effectId: l.effects.find((e) => e.type === 'mirror').id });
        l.effects.find((e) => e.type === 'clip').enabled = true;
        window.app.engine.generate(i);
        window.app.pushHistory();
        window.app.ui.renderLayers();
      }, a);
      await rowOf(page, a).locator('.lvl-name').click();
      const before = await sig(page, a);
      const ink0 = await inkOf(page, a);
      await expect(badge(page, a)).toHaveCount(1);
      await rightClick(page, badge(page, a));
      await cmd(menuEl(page), 'fx-expand').click();
      await expect(badge(page, a)).toHaveCount(0);
      expect(await types(page, a)).toEqual([]);
      expect(await inkOf(page, a)).toEqual(ink0);
      if (ink0.length > 1) expect(await childCount(page, a)).toBe(ink0.length);
      await undo(page);
      expect(await types(page, a)).toEqual(['ripple', 'clip']);
      expect(await sig(page, a)).toBe(before);
      await expect(badge(page, a)).toHaveCount(1);
    });

    // Deviation from the mockup (doc-deltas 3D): expanding a Mirror re-joins the mirrored halves at the axis
    // (joinLayersAtMirrorAxes), so the stroke count halves. The ink itself must be unchanged: same point set.
    test('25a. Expand with a Mirror: same ink (point set), halves joined at the axis; Undo restores the exact d', async ({ page }) => {
      const { a } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      const [before, d0, n0] = [await pointsOf(page, a), await sig(page, a), await page.evaluate((i) => window.app.engine.getLayerById(i).paths.length, a)];
      await rightClick(page, badge(page, a));
      await cmd(menuEl(page), 'fx-expand').click();
      await expect(badge(page, a)).toHaveCount(0);
      expect(await pointsOf(page, a)).toEqual(before);
      const strokes = await page.evaluate((i) => {
        const eng = window.app.engine; const l = eng.getLayerById(i);
        return l.isGroup ? eng.layers.filter((c) => c.parentId === i).reduce((n, c) => n + (c.paths || []).length, 0) : l.paths.length;
      }, a);
      expect(strokes).toBeLessThan(n0);
      await undo(page);
      expect(await sig(page, a)).toBe(d0);
    });

    test('25b. after Expand effects the expanded geometry reads as "Path" in the left tab', async ({ page }) => {
      const { a } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      await rightClick(page, badge(page, a));
      await cmd(menuEl(page), 'fx-expand').click();
      const leaf = await page.evaluate((i) => {
        const eng = window.app.engine; const l = eng.getLayerById(i);
        return l.isGroup ? (eng.layers.find((c) => c.parentId === i) || {}).id : i;
      }, a);
      if (leaf !== a) await rowOf(page, leaf).locator('.lvl-name').click();
      await expect(page.locator('#fx-tab-algorithm')).toHaveText('Path', { timeout: 1500 });
    });

    test('26. Effect > Scale effects… 200%: Ripple Amplitude clamps to 6, Wavelength 18, d changes; Undo restores', async ({ page }) => {
      const { a } = await boot(page);
      await rowOf(page, a).locator('.lvl-name').click();
      await page.click('#fx-tab-effects');
      // Mirror's Ripple defaults to 1.1 mm; use the spec's 3.2 mm so doubling exceeds the slider range (clamp).
      await page.evaluate((i) => { const r = window.app.engine.getLayerById(i).effects[0]; r.params.amplitude = 3.2; window.app.engine.generate(i); window.app.pushHistory(); }, a);
      const before = await sig(page, a);
      const h0 = await histLen(page);
      await page.click('#btn-menu-effect');
      await page.click('#btn-effect-scale');
      const input = page.locator('#fx-scale-input');
      await expect(input).toHaveValue('100');
      await input.fill('200');
      await page.keyboard.press('Enter');
      await expect(input).toHaveCount(0);
      const rip = await page.evaluate((i) => window.app.engine.getLayerById(i).effects[0].params, a);
      expect([rip.amplitude, rip.wavelength]).toEqual([6, 18]);
      expect(await sig(page, a)).not.toBe(before);
      expect(await histLen(page)).toBe(h0 + 1);
      await expect(page.locator('.vectura-toast').last()).toContainText('capped');
      await undo(page);
      const back = await page.evaluate((i) => window.app.engine.getLayerById(i).effects[0].params, a);
      expect([back.amplitude, back.wavelength]).toEqual([3.2, 9]);
      expect(await sig(page, a)).toBe(before);
    });

    test('27. Hide all effects: every layer d equals its base, the chip shows, the checkmark is on; Show restores', async ({ page }) => {
      const { a, s, base } = await boot(page, { spirographEffects: ['jitter'] });
      const [ea, es] = [await sig(page, a), await sig(page, s)];
      expect(ea).not.toBe(base.a);
      expect(es).not.toBe(base.s);
      await page.click('#btn-menu-effect');
      await page.click('#btn-effect-hide-all');
      await expect(page.locator('#fx-hidden-chip')).toBeVisible();
      await expect(page.locator('#fx-hidden-chip')).toContainText('Effects hidden');
      expect(await sig(page, a)).toBe(base.a);
      expect(await sig(page, s)).toBe(base.s);
      await page.click('#btn-menu-effect');
      await expect(page.locator('#btn-effect-hide-all')).toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('Escape');
      await page.locator('#fx-hidden-chip').click(); // "Effects hidden · Show"
      await expect(page.locator('#fx-hidden-chip')).toBeHidden();
      expect(await sig(page, a)).toBe(ea);
      expect(await sig(page, s)).toBe(es);
      await page.click('#btn-menu-effect');
      await expect(page.locator('#btn-effect-hide-all')).toHaveAttribute('aria-checked', 'false');
      await page.keyboard.press('Escape');
    });

    test('32. Undo and redo after an eye toggle, a paste and a reorder each restore the exact d strings and row DOM', async ({ page }) => {
      const { a, s } = await boot(page);
      const snap = async () => ({ a: await sig(page, a), s: await sig(page, s), rows: await rowsState(page) });
      const s0 = await snap();
      // 1. eye toggle on the Ripple row
      await fxRow(page, a, 'ripple').locator('.l6-eye').click();
      const s1 = await snap();
      expect(s1.a).not.toBe(s0.a);
      expect(s1.rows).not.toEqual(s0.rows);
      // 2. paste: Copy effects on Harmonograph, Paste effects on Spirograph
      await rightClick(page, rowOf(page, a).locator('.lvl-name'));
      await cmd(menuEl(page), 'fx-copy-list').click();
      await rightClick(page, rowOf(page, s).locator('.lvl-name'));
      await cmd(menuEl(page), 'fx-paste').click();
      const s2 = await snap();
      expect(s2.s).not.toBe(s1.s);
      expect(s2.rows.length).toBe(6);
      // 3. reorder: drag the Mirror row above Clip within Harmonograph
      const p = await center(fxRow(page, a, 'mirror'));
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x, p.y - 8, { steps: 3 });
      const r = await fxRow(page, a, 'clip').boundingBox();
      await page.mouse.move(r.x + 40, r.y + 3, { steps: 10 });
      await page.mouse.up();
      expect(await types(page, a)).toEqual(['ripple', 'mirror', 'clip']);
      const s3 = await snap();
      expect(s3.rows).not.toEqual(s2.rows);
      for (const [target] of [[s2], [s1], [s0]]) {
        await undo(page);
        expect(await snap()).toEqual(target);
      }
      for (const target of [s1, s2, s3]) {
        await redo(page);
        expect(await snap()).toEqual(target);
      }
    });
  });
}
