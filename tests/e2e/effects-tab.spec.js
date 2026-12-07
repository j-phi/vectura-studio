const { test, expect } = require('@playwright/test');

// Layer Effects 2A: Effects tab reorder by real pointer and keyboard input (spec 4.2, 4.3, behaviors 12-14).

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('harmonograph');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  await page.click('#fx-tab-effects');
};
const add = async (page, label) => {
  await page.click('#left-section-effects .vx-stack-add');
  await page.click(`.fx-add-item:text-is("${label}")`);
};
const order = (page) => page.evaluate(() => window.app.engine.getActiveLayer().effects.map((e) => e.type).join(','));
const dom = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#left-section-effects .vx-row')).map((r) => r.dataset.fxType).join(','));
const meta = (page, i) => page.locator('#left-section-effects .vx-row').nth(i).locator('.vx-row-meta');
const mid = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

test.describe('Effects tab reorder', () => {
  test('slow drag by the row header moves the effect, with a placeholder while dragging', async ({ page }) => {
    await boot(page);
    for (const t of ['Ripple', 'Twist', 'Jitter']) await add(page, t);
    const a = await mid(meta(page, 2));
    const t = await mid(meta(page, 0));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (let i = 1; i <= 15; i += 1) await page.mouse.move(a.x, a.y + ((t.y - 20 - a.y) * i) / 15);
    await expect(page.locator('.fx-ghost')).toHaveCount(1);
    await expect(page.locator('.fx-ph')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => order(page)).toBe('jitter,ripple,twist');
    expect(await dom(page)).toBe('jitter,ripple,twist');
    await expect(page.locator('#fx-live')).toContainText('moved to position 1 of 3');
  });

  test('fast flick to the bottom, Escape cancels, a plain click only selects', async ({ page }) => {
    await boot(page);
    for (const t of ['Ripple', 'Twist', 'Jitter']) await add(page, t);
    let a = await mid(meta(page, 0));
    const t = await mid(meta(page, 2));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y + 6);
    await page.mouse.move(t.x, t.y + 30);
    await page.mouse.up();
    await expect.poll(() => order(page)).toBe('twist,jitter,ripple');
    a = await mid(meta(page, 0));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y + 70);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await order(page)).toBe('twist,jitter,ripple');
    await expect(page.locator('.fx-ghost')).toHaveCount(0);
    await page.mouse.click(a.x, a.y);
    expect(await order(page)).toBe('twist,jitter,ripple');
  });

  test('Alt+ArrowDown reorders, focus stays, the layer does not nudge', async ({ page }) => {
    await boot(page);
    for (const t of ['Ripple', 'Twist', 'Jitter']) await add(page, t);
    const posX = await page.evaluate(() => window.app.engine.getActiveLayer().params.posX);
    await page.locator('#left-section-effects .vx-row').nth(0).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(() => order(page)).toBe('twist,ripple,jitter');
    expect(await page.evaluate(() => document.activeElement.dataset.fxType)).toBe('ripple');
    expect(await page.evaluate(() => window.app.engine.getActiveLayer().params.posX)).toBe(posX);
    await page.keyboard.press('Backspace');
    await expect.poll(() => order(page)).toBe('twist,jitter');
  });

  test('auto-scroll while dragging the last of many effects to the top', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await boot(page);
    for (const t of ['Ripple', 'Twist', 'Jitter', 'Taper', 'Circle']) await add(page, t);
    const scroller = page.locator('#left-panel-content');
    await scroller.evaluate((el) => { el.scrollTop = 0; });
    const last = meta(page, 4);
    await last.scrollIntoViewIfNeeded();
    const a = await mid(last);
    const box = await scroller.boundingBox();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y - 10);
    await page.mouse.move(a.x, box.y + 4, { steps: 6 });
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect.poll(() => order(page)).toBe('clip,ripple,twist,jitter,taper');
  });
});
