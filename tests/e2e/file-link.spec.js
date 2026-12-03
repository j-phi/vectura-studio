const { test, expect } = require('@playwright/test');

const doc = (shift = 0, layers) => JSON.stringify({
  units: 'mm', width: 200, height: 140,
  layers: layers || [
    { name: 'Frame', color: '#4aa3ff', paths: [{ points: [[10, 10], [190, 10], [190, 130], [10, 130]], closed: true }] },
    { name: 'Wave', color: '#ff7a59', paths: [{ points: Array.from({ length: 50 }, (_, i) => [15 + i * 3.4, 70 + Math.sin(i / 4 + shift) * 30]) }] },
  ],
});

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => window.app && window.app.ui && window.Vectura.UI.FileLinkUI && window.Vectura.UI.FileLinkUI._state.installed);
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
  });
};

// A real File System Access handle (origin private file system) so getFile() / lastModified are genuine.
const makeOpfsFile = (page, name, text) => page.evaluate(async ([n, t]) => {
  const root = await navigator.storage.getDirectory();
  const h = await root.getFileHandle(n, { create: true });
  const w = await h.createWritable(); await w.write(t); await w.close();
  window.__linkHandle = h;
  window.showOpenFilePicker = async () => [h];
}, [name, text]);

const writeOpfs = (page, text) => page.evaluate(async (t) => {
  const w = await window.__linkHandle.createWritable(); await w.write(t); await w.close();
  window.__wroteAt = performance.now();
}, text);

test('File > Link File watches a real file handle and reloads within a second, keeping Vectura settings', async ({ page }) => {
  await boot(page);
  await makeOpfsFile(page, 'live.json', doc(0));
  await page.locator('#btn-link-file').evaluate((b) => b.click());
  await expect.poll(() => page.evaluate(() => window.app.engine.layers.length)).toBe(2);
  await expect(page.locator('.file-link-chip')).toContainText('live.json');
  await expect(page.locator('.file-link-chip')).toContainText('Watching');

  // Vectura-side settings.
  await page.evaluate(() => {
    const l = window.app.engine.layers[1];
    l.strokeWidth = 1.4; l.params.posY += 6; l.color = '#00e0a0'; l.penId = null;
    window.app.render();
  });
  const before = await page.evaluate(() => window.app.engine.layers[1].sourcePaths[0][10].y);

  await writeOpfs(page, doc(2));
  // Poll for the geometry to change and measure how long it took.
  const elapsed = await page.evaluate(async (prevY) => {
    const start = window.__wroteAt;
    for (let i = 0; i < 60; i++) {
      if (Math.abs(window.app.engine.layers[1].sourcePaths[0][10].y - prevY) > 0.01) return performance.now() - start;
      await new Promise((r) => setTimeout(r, 50));
    }
    return -1;
  }, before);
  expect(elapsed).toBeGreaterThanOrEqual(0);
  expect(elapsed).toBeLessThan(1000);

  const kept = await page.evaluate(() => {
    const l = window.app.engine.layers[1];
    return { w: l.strokeWidth, c: l.color, name: l.name };
  });
  expect(kept).toEqual({ w: 1.4, c: '#00e0a0', name: 'Wave' });
  await expect(page.locator('.file-link-chip')).toContainText('Reloaded');
  await page.evaluate(() => window.app.renderer.setSelection([], null));
  await page.waitForTimeout(450);
  await page.screenshot({ path: 'tmp-screens/w2-workflow/file-link-live.png' });

  // A broken save keeps the last good version and says so.
  const good = await page.evaluate(() => JSON.stringify(window.app.engine.layers[1].sourcePaths));
  await writeOpfs(page, '{ "layers": [ { "paths": [');
  await expect(page.locator('.file-link-chip')).toContainText('Keeping the last good one', { timeout: 3000 });
  expect(await page.evaluate(() => JSON.stringify(window.app.engine.layers[1].sourcePaths))).toBe(good);
  await page.screenshot({ path: 'tmp-screens/w2-workflow/file-link-error.png' });

  // Fixing the file recovers on its own.
  await writeOpfs(page, doc(4));
  await expect(page.locator('.file-link-chip')).toContainText('Reloaded', { timeout: 3000 });

  await page.locator('.file-link-btn[data-link-action="unlink"]').click();
  await expect(page.locator('.file-link-chip')).toHaveCount(0);
});

test('where the browser cannot watch, a Reload button re-reads the file the user picks', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined; });
  const first = page.waitForEvent('filechooser');
  await page.locator('#btn-link-file').evaluate((b) => b.click());
  (await first).setFiles({ name: 'manual.json', mimeType: 'application/json', buffer: Buffer.from(doc(0)) });
  await expect.poll(() => page.evaluate(() => window.app.engine.layers.length)).toBe(2);
  await expect(page.locator('.file-link-chip')).toContainText('Use Reload');
  const before = await page.evaluate(() => window.app.engine.layers[1].sourcePaths[0][10].y);

  const second = page.waitForEvent('filechooser');
  await page.locator('.file-link-btn[data-link-action="reload"]').click();
  (await second).setFiles({ name: 'manual.json', mimeType: 'application/json', buffer: Buffer.from(doc(2)) });
  await expect.poll(() => page.evaluate(() => window.app.engine.layers[1].sourcePaths[0][10].y)).not.toBe(before);
  await expect(page.locator('.file-link-chip')).toContainText('Reloaded');
});

test('an SVG can be linked too: edits to the file reload the paths and keep the layer settings', async ({ page }) => {
  await boot(page);
  const svg = (d) => `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="60mm" viewBox="0 0 100 60"><path d="${d}" fill="none" stroke="#123456" stroke-width="0.4"/></svg>`;
  await makeOpfsFile(page, 'art.svg', svg('M10 10 L90 10 L90 50 L10 50 Z'));
  await page.locator('#btn-link-file').evaluate((b) => b.click());
  await expect.poll(() => page.evaluate(() => window.app.engine.layers.length)).toBeGreaterThan(0);
  const id = await page.evaluate(() => { const l = window.app.engine.layers[0]; l.strokeWidth = 2.2; return l.id; });
  const before = await page.evaluate(() => JSON.stringify(window.app.engine.layers[0].sourcePaths));
  await writeOpfs(page, svg('M10 10 L50 30 L90 10'));
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.app.engine.layers[0].sourcePaths)), { timeout: 3000 }).not.toBe(before);
  const after = await page.evaluate(() => ({ id: window.app.engine.layers[0].id, w: window.app.engine.layers[0].strokeWidth, n: window.app.engine.layers.length }));
  expect(after).toEqual({ id, w: 2.2, n: 1 });
});
