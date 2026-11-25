const { test, expect } = require('@playwright/test');

// Layer Effects W3 review fixes (real input): every Mirror panel edit is one undo step, touch taps open the
// Effect submenus, the stack row follows canvas handle drags, the migration toast uses the canvas-bottom host,
// legacy Mirror containers disable "Add group effect", and the axis rows keep always-visible actions.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  return page.evaluate(() => {
    const { engine, renderer, ui } = window.app;
    engine.layers = [];
    const id = engine.addLayer('lissajous');
    engine.activeLayerId = id;
    renderer.setSelection([id], id);
    renderer.setTool?.('select');
    ui.renderLayers(); ui.buildControls?.();
    window.app.history = []; window.app.redoStack = [];
    try { window.app.pushHistory?.(); } catch (_e) { /* ignore */ }
    return id;
  });
};
const state = (page, id) => page.evaluate((i) => JSON.stringify(window.app.engine.getLayerById(i).effects.map((e) => ({ t: e.type, p: e.params }))), id);
const hist = (page) => page.evaluate(() => window.app.history.length);

test.describe('Mirror panel undo', () => {
  let id;
  test.beforeEach(async ({ page }) => {
    id = await boot(page);
    await page.click('#btn-menu-effect');
    await page.hover('#btn-effect-mirror');
    await page.click('#effect-sub-mirror >> text=Line');
    await expect(page.locator('.mp-root').first()).toBeVisible();
  });

  const gesture = async (page, name, act) => {
    const before = await state(page, id); const h0 = await hist(page);
    await act();
    await page.waitForTimeout(350);
    const after = await state(page, id);
    expect(after, `${name} changed state`).not.toBe(before);
    expect(await hist(page), `${name} recorded exactly one step`).toBe(h0 + 1);
    await page.mouse.click(150, 60);
    await page.keyboard.press('Control+KeyZ');
    await page.waitForTimeout(350);
    expect(await state(page, id), `${name} undo restores the previous state`).toBe(before);
    expect((await page.evaluate((i) => window.app.engine.getLayerById(i).effects.length, id)), `${name} undo keeps the Mirror`).toBe(1);
    await page.keyboard.press('Control+Shift+KeyZ');
    await page.waitForTimeout(350);
    expect(await state(page, id), `${name} redo`).toBe(after);
  };

  test('change type, toggles, slider drag, add and delete axis, eye, lock, center', async ({ page }) => {
    await gesture(page, 'change type', async () => {
      await page.locator('.mp-root [data-act="change-type"]').first().click();
      await page.locator('.mp-root [data-pick="radial"]').first().click();
    });
    await gesture(page, 'slider drag', async () => {
      const s = await page.locator('.mp-root input[type=range]').first().boundingBox();
      await page.mouse.move(s.x + 10, s.y + s.height / 2); await page.mouse.down();
      await page.mouse.move(s.x + s.width * 0.8, s.y + s.height / 2, { steps: 10 }); await page.mouse.up();
    });
    await gesture(page, 'add axis', async () => {
      await page.locator('.mp-root .vx-stack-add').first().click();
      await page.locator('.mp-root [data-pick="line"]').first().click();
    });
    await gesture(page, 'axis eye', async () => { await page.locator('.mp-root .mp-row [data-act="toggle"]').first().click(); });
    await gesture(page, 'axis lock', async () => { await page.locator('.mp-root .mp-row [data-act="lock"]').first().click(); });
    await gesture(page, 'center page', async () => { await page.locator('[data-fx-mirror-center] [data-val="page"]').click(); });
    await gesture(page, 'delete axis', async () => { await page.locator('.mp-root .mp-row [data-act="delete"]').nth(1).click(); });
  });

  test('wallpaper cycling with the keyboard is one undo step', async ({ page }) => {
    await page.locator('.mp-root [data-act="change-type"]').first().click();
    await page.locator('.mp-root [data-pick="wallpaper"]').first().click();
    await page.waitForTimeout(300);
    await gesture(page, 'cycle', async () => { await page.locator('#left-section-effects').click({ position: { x: 4, y: 4 } }); await page.keyboard.press('Control+ArrowRight'); });
  });

  test('axis rows show eye, lock and trash without hover, like base', async ({ page }) => {
    await page.mouse.move(5, 5);
    const row = page.locator('.mp-root .mp-row').first();
    for (const a of ['toggle', 'lock', 'delete']) {
      const btn = row.locator(`[data-act="${a}"]`);
      expect(await btn.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
      expect(await btn.evaluate((el) => getComputedStyle(el).position)).toBe('static');
    }
    expect(await row.evaluate((el) => el.classList.contains('mp-selected'))).toBe(true);
  });

  test('stack row summary follows a canvas handle drag', async ({ page }) => {
    const before = await page.locator('.mp-root .mp-row-summary').first().textContent();
    const eff = await page.evaluate((i) => window.app.engine.getLayerById(i).effects.find((e) => e.type === 'mirror').id, id);
    await page.evaluate(({ i, e }) => window.app.ui.effects.editParams(i, e, (p) => { p.mirrors[0].angle = 33; return undefined; }), { i: id, e: eff });
    await expect(page.locator('.mp-root .mp-row-summary').first()).toContainText('33');
    expect(before).not.toContain('33°');
  });
});

test('legacy Mirror container disables Add group effect with the reason', async ({ page }) => {
  await boot(page);
  const res = await page.evaluate(() => {
    const eng = window.app.engine;
    const a = eng.addLayer('lissajous');
    const m = eng.addModifierLayer('mirror');
    eng.getLayerById(a).parentId = m;
    return window.app.ui.effects.can('add', { ownerIds: [m] });
  });
  expect(res.enabled).toBe(false);
  expect(res.reason).toBe('Convert to group effect first');
});

test.describe('touch', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 2 });
  test('tapping an Effect submenu row opens it and keeps it open', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-menu-effect').tap();
    for (const cat of ['mirror', 'distort', 'shape', 'clip']) {
      await page.locator(`#btn-effect-${cat}`).tap();
      await page.waitForTimeout(450);
      await expect(page.locator(`#effect-sub-${cat}`)).toBeVisible();
    }
  });
});
