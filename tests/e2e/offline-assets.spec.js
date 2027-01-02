const { test } = require('@playwright/test');
const { expectOfflineBoot } = require('./helpers/offline-assets');

test('a page load needs no third-party host', async ({ page }) => {
  await expectOfflineBoot(page);
});
