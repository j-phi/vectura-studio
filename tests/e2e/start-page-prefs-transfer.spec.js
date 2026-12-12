const { test, expect } = require('@playwright/test');
const { resetStorage, openSettings, closeSettings } = require('./helpers/start-page');

// Start Page settings > Backup: export the setup as a file, import it on another device.
const boot = async (page) => {
  await page.goto('/?startPage=launch');
  await page.waitForFunction(() => !!(window.app && window.app.startPage && window.app.engine));
};
const fresh = async (page) => { await boot(page); await resetStorage(page); await boot(page); };
const wrap = (startPage) => JSON.stringify({ format: 'vectura-start-page', version: 1, app: 'test', exportedAt: '2026-01-01T00:00:00.000Z', startPage });
const importFile = async (page, name, text) => {
  await openSettings(expect, page);
  await page.locator('#sp-settings input[type="file"]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
};
const pref = (page, k) => page.evaluate((key) => window.Vectura.SETTINGS.startPage[key], k);

test.describe('Start Page settings backup', () => {
  test('export downloads a JSON that holds the changed setting', async ({ page }) => {
    await fresh(page);
    await openSettings(expect, page);
    await page.locator('#sp-settings .sp-style[data-style="band"]').click();
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'band');
    const dl = page.waitForEvent('download');
    await page.locator('#sp-settings [data-act="export-prefs"]').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^vectura-start-page-\d{4}-\d{2}-\d{2}\.json$/);
    const json = JSON.parse(require('fs').readFileSync(await d.path(), 'utf8'));
    expect(json.format).toBe('vectura-start-page');
    expect(json.startPage.coverStyle).toBe('band');
  });

  test('import updates controls and cover, and Undo restores', async ({ page }) => {
    await fresh(page);
    await importFile(page, 'a.json', wrap({ coverStyle: 'word', colorMode: 'mono' }));
    const toast = page.locator('.vectura-toast', { hasText: 'Start Page settings imported.' });
    await expect(toast).toBeVisible();
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'word');
    await expect(page.locator('#sp-settings .sp-style[data-style="word"]')).toHaveAttribute('aria-checked', 'true');
    expect(await pref(page, 'colorMode')).toBe('mono');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'mosaic');
    expect(await pref(page, 'colorMode')).toBe('curated');
  });

  test('import and Undo keep Document Setup > Show Start Page on launch in step (cookie saving on), and survive a reload', async ({ page }) => {
    await fresh(page);
    await page.evaluate(() => { window.Vectura.SETTINGS.cookiePreferencesEnabled = true; window.app.persistPreferences({ force: true }); });
    const box = page.locator('#set-show-start-page');
    await importFile(page, 'a.json', wrap({ showOnLaunch: false, coverStyle: 'band' }));
    const toast = page.locator('.vectura-toast', { hasText: 'Start Page settings imported.' });
    await expect(toast).toBeVisible();
    await expect(box).not.toBeChecked();
    await boot(page);
    expect(await pref(page, 'coverStyle')).toBe('band');
    expect(await pref(page, 'showOnLaunch')).toBe(false);
    await page.evaluate(() => window.app.startPage.show());
    await importFile(page, 'b.json', wrap({ showOnLaunch: true }));
    const toast2 = page.locator('.vectura-toast', { hasText: 'Start Page settings imported.' });
    await expect(box).toBeChecked();
    await toast2.getByRole('button', { name: 'Undo' }).click();
    await expect(box).not.toBeChecked();
  });

  test('the same file can be imported twice', async ({ page }) => {
    await fresh(page);
    await importFile(page, 'a.json', wrap({ coverStyle: 'word' }));
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'word');
    await page.locator('#sp-settings .sp-style[data-style="band"]').click();
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'band');
    await importFile(page, 'a.json', wrap({ coverStyle: 'word' }));
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'word');
  });

  test('an invalid file shows an error toast and changes nothing', async ({ page }) => {
    await fresh(page);
    await importFile(page, 'bad.json', '{"hello":1}');
    await expect(page.locator('.vectura-toast', { hasText: /not a Vectura Start Page settings file/i })).toBeVisible();
    expect(await pref(page, 'coverStyle')).toBe('mosaic');
    await importFile(page, 'bad2.json', 'not json at all');
    await expect(page.locator('.vectura-toast', { hasText: /not valid JSON/i })).toBeVisible();
    expect(await pref(page, 'coverStyle')).toBe('mosaic');
  });

  test('an unknown cover art id still renders a cover', async ({ page }) => {
    await fresh(page);
    await importFile(page, 'a.json', wrap({ coverStyle: 'word', coverArt: { mosaic: [], word: 'work-does-not-exist', band: '' } }));
    await expect(page.locator('#sp-cover')).toHaveAttribute('data-style', 'word');
    await expect.poll(() => page.evaluate(() => { const s = window.app.startPage.cover.slots()[0]; return !!(s && s.art && s.art.id); })).toBe(true);
  });

  test('the Backup buttons are keyboard reachable', async ({ page }) => {
    await fresh(page);
    await openSettings(expect, page);
    for (const act of ['export-prefs', 'import-prefs']) {
      const b = page.locator(`#sp-settings [data-act="${act}"]`);
      await b.scrollIntoViewIfNeeded();
      await b.focus();
      await expect(b).toBeFocused();
    }
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await chooser;
    await closeSettings(expect, page);
  });
});
