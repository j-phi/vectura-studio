const { test, expect } = require('@playwright/test');

// Help > About opens from the real menu, shows the live version, and the wordmark easter egg toggles variants.
test.describe('Help > About panel', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.Vectura.UI.Modals.About));
  });

  test('opens from Help menu with version, link, tight wordmark and Shift+Click toggle', async ({ page }) => {
    await page.click('#btn-menu-help');
    await page.click('#btn-about');
    const panel = page.locator('.about-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-variant', 'native');
    const version = await page.evaluate(() => window.Vectura.APP_VERSION);
    await expect(panel).toContainText(version);
    await expect(panel.locator('a[href="https://github.com/j-phi/vectura-studio"]').first()).toBeVisible();

    // No visual gap between "VECTURA" and ".STUDIO".
    const gap = await page.evaluate(() => {
      const wm = document.querySelector('.about-panel [data-about-wordmark]');
      const tail = wm.querySelector('.about-wordmark-tail');
      const range = document.createRange();
      range.setStart(wm.firstChild, 0); range.setEnd(wm.firstChild, wm.firstChild.textContent.length);
      return tail.getBoundingClientRect().left - range.getBoundingClientRect().right;
    });
    expect(Math.abs(gap)).toBeLessThan(1.5);

    const wm = panel.locator('[data-about-wordmark]');
    await wm.click();
    await expect(panel).toHaveAttribute('data-variant', 'native');
    await wm.click({ modifiers: ['Shift'] });
    await expect(panel).toHaveAttribute('data-variant', 'retro');
    await expect(panel).toContainText(version);
    await panel.locator('[data-about-wordmark]').click({ modifiers: ['Shift'] });
    await expect(panel).toHaveAttribute('data-variant', 'native');

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });
});
