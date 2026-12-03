const { test, expect } = require('@playwright/test');

const sample = {
  units: 'mm', width: 200, height: 140,
  layers: [
    { name: 'Frame', color: '#4aa3ff', paths: [{ points: [[10, 10], [190, 10], [190, 130], [10, 130]], closed: true }] },
    { name: 'Wave', color: '#ff7a59', paths: [{ points: Array.from({ length: 60 }, (_, i) => [15 + i * 3, 70 + Math.sin(i / 4) * 30]) }] },
    { name: 'Dots', color: '#ffffff', paths: [[40, 40], [80, 100], [120, 40], [160, 100]].map((p) => ({ points: [p] })) },
  ],
};

test('File > Import loads a JSON path file as layers with taps drawn as dots', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.app && window.app.ui && window.Vectura.UI.PathFileImport && window.Vectura.UI.PathFileImport._state.installed);
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
  });
  await page.setInputFiles('#file-import-svg', { name: 'sketch.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sample)) });
  await expect.poll(() => page.evaluate(() => window.app.engine.layers.length)).toBe(3);
  const names = await page.evaluate(() => window.app.engine.layers.map((l) => l.name));
  expect(names).toEqual(['Frame', 'Wave', 'Dots']);
  await page.evaluate(() => window.app.renderer.setSelection([], null));
  await page.waitForTimeout(500);
  await expect(page.locator('#canvas-onboarding')).toBeHidden();
  await page.screenshot({ path: 'tmp-screens/w2-workflow/json-import.png' });
});
