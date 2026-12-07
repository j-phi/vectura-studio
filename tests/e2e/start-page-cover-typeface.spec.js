const { test, expect } = require('@playwright/test');
const { resetStorage, openSettings } = require('./helpers/start-page');

// Start Page settings > Typeface: the chosen face must reach the art-filled letters (the letter buttons once fell back to the
// UI font, so "Serif" still drew Space Grotesk), and the Type tool's web faces must load before the word is measured.
const boot = async (page) => {
  await page.goto('/?startPage=launch');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.startPage));
};

const pick = async (page, id) => {
  await openSettings(expect, page);
  await page.locator('#sp-settings select[data-pref="coverFont"]').selectOption(id);
};

// What the letters are set in, and the width of the word they make.
const letters = (page) => page.evaluate(() => {
  const vw = [...document.querySelectorAll('#start-page .sp-lt .sp-vw')];
  const row = document.querySelector('#start-page .sp-word-row');
  return {
    families: vw.map((e) => getComputedStyle(e.querySelector('.sp-word-text') || e).fontFamily),
    width: row ? Math.round(row.getBoundingClientRect().width / (parseFloat(getComputedStyle(row).fontSize) || 1) * 1000) : 0,
  };
});

test.describe('Start Page cover typeface', () => {
  test.beforeEach(async ({ page }) => {
    await boot(page);
    await resetStorage(page);
    await boot(page);
    await expect(page.locator('#start-page .sp-lt').first()).toBeVisible();
  });

  test('Serif sets every letter in a serif face, not the UI sans', async ({ page }) => {
    const before = await letters(page);
    expect(before.families.length).toBeGreaterThan(0);
    await pick(page, 'serif');
    await expect.poll(async () => (await letters(page)).families.every((f) => /^Georgia/.test(f))).toBe(true);
    const after = await letters(page);
    expect(after.width).not.toBe(before.width); // the word really re-set in different letterforms
  });

  test('a Type tool web face loads and sets the letters', async ({ page }) => {
    await pick(page, 'playfair');
    await expect.poll(async () => (await letters(page)).families.every((f) => /^"Playfair Display"/.test(f)), { timeout: 15000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => document.fonts.check('700 40px "Playfair Display"')), { timeout: 15000 }).toBe(true);
  });

  test('the picker lists the faces in groups', async ({ page }) => {
    await openSettings(expect, page);
    const groups = await page.locator('#sp-settings select[data-pref="coverFont"] optgroup').evaluateAll((g) => g.map((x) => x.label));
    expect(groups).toEqual(expect.arrayContaining(['Sans', 'Serif', 'Display', 'Mono']));
    expect(await page.locator('#sp-settings select[data-pref="coverFont"] option').count()).toBeGreaterThanOrEqual(18);
  });
});
