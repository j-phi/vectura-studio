const { test, expect, boot, types, rowOf, badge, fxRow, center, fingerDragInList } = require('../helpers/layer-effects');
const touch = require('../helpers/touch');
const appClock = require('../helpers/app-clock');

// Layer Effects behavior suite, touch: spec section 8 behavior 30. Finger-only input (CDP touch events in
// Chromium, synthetic pointer + touch events in WebKit): a 500 ms long-press on a row opens its menu, a
// touch drag of the fx badge ends in the Move here / Copy here / Cancel chooser, and Copy here copies.
// Zero console errors or warnings.

const openRightPane = async (page) => {
  const open = () => page.evaluate(() => {
    const r = document.getElementById('right-pane').getBoundingClientRect();
    return r.width > 100 && r.right > 0 && r.left < innerWidth;
  });
  if (!(await open())) {
    await page.evaluate(() => document.getElementById('btn-pane-toggle-right')?.click());
    await expect.poll(open).toBe(true);
  }
};
// Hold a finger on a layer card's name line (clear of its grip, buttons and the lock/eye icon row), then lift.
// The holds run on app time (frozen page clock): a loaded runner cannot lift before the 500 ms fire timer runs.
const holdOnLayer = async (page, loc) => {
  await loc.scrollIntoViewIfNeeded(); // a short phone shows about one row of the list
  const b = await loc.boundingBox();
  await appClock.frozen(page, () => appClock.frozenLongPress(page, { x: b.x + Math.min(b.width * 0.5, 120), y: b.y + 24 }));
};
const holdOn = async (page, loc) => {
  await loc.scrollIntoViewIfNeeded();
  const p = await center(loc);
  await appClock.frozen(page, () => appClock.frozenLongPress(page, p));
};
const menu = (page) => page.locator('.menu-dropdown.open').first();

test.describe('Layer Effects on touch', () => {
  test('30a. a 500 ms long-press on a layer row opens its menu; one on an effect row opens the effect menu', async ({ page }) => {
    await appClock.install(page);
    const { a, s } = await boot(page);
    await openRightPane(page);
    await holdOnLayer(page, rowOf(page, s));
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator('[data-cmd="fx-add-sub"]')).toBeVisible();
    await expect(menu(page).locator('[data-cmd="rename"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.menu-dropdown.open')).toHaveCount(0);
    await holdOn(page, fxRow(page, a, 'ripple').locator('.nm'));
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator('[data-cmd="fx-duplicate"]')).toBeVisible();
    await expect(menu(page).locator('[data-cmd="fx-delete"]')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
  });

  test('30b. a touch drag of the badge ends with the Move/Copy chooser, and Copy here copies', async ({ page }) => {
    await appClock.install(page);
    const { a, s } = await boot(page);
    await openRightPane(page);
    await fingerDragInList(page, touch, badge(page, a), rowOf(page, s));
    const chooser = page.locator('.fx-chooser');
    await expect(chooser).toBeVisible();
    await expect(chooser.locator('button')).toHaveText(['Move here', 'Copy here', 'Cancel']);
    await touch.tap(page, chooser.locator('[data-choice="copy"]'));
    expect(await types(page, s)).toEqual(['ripple', 'clip', 'mirror']);
    expect(await types(page, a)).toEqual(['ripple', 'clip', 'mirror']);
  });

  test('30c. a touch drag of one effect row by its grip, then Move here, moves just that effect', async ({ page }) => {
    await appClock.install(page);
    const { a, s } = await boot(page);
    await openRightPane(page);
    await fingerDragInList(page, touch, fxRow(page, a, 'ripple').locator('.l6-grip'), rowOf(page, s));
    const chooser = page.locator('.fx-chooser');
    await expect(chooser).toBeVisible();
    await touch.tap(page, chooser.locator('[data-choice="move"]'));
    expect(await types(page, s)).toEqual(['ripple']);
    expect(await types(page, a)).toEqual(['clip', 'mirror']);
  });

  test('30d. Cancel in the chooser leaves both layers untouched', async ({ page }) => {
    await appClock.install(page);
    const { a, s } = await boot(page);
    await openRightPane(page);
    await fingerDragInList(page, touch, badge(page, a), rowOf(page, s));
    await touch.tap(page, page.locator('.fx-chooser [data-choice="cancel"]'));
    await expect(page.locator('.fx-chooser')).toHaveCount(0);
    expect(await types(page, s)).toEqual([]);
    expect(await types(page, a)).toHaveLength(3);
  });
});
