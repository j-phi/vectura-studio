const { test, expect } = require('@playwright/test');

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer && window.Vectura.UI.FreehandTool && window.Vectura.UI.FreehandTool._state.timer));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
    window.app.ui.setActiveTool('pen');
    window.app.ui.setPenMode('freehand');
    window.Vectura.UI.FreehandTool.refresh();
    window.Vectura.UI.CanvasOnboarding.refresh(); // the starting card must not sit under the pointer
  });
};

const jitterCircle = (cx, cy, r, n, sweep = Math.PI * 2) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i / n) * sweep;
  const j = Math.sin(i * 12.9898) * 3;
  return { x: cx + Math.cos(a) * (r + j), y: cy + Math.sin(a) * (r + j) };
});

const drawStroke = async (page, pts, { release = true } = {}) => {
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y);
  if (release) await page.mouse.up();
};

const lastPath = (page) => page.evaluate(() => {
  const layers = window.app.engine.layers;
  const l = layers[layers.length - 1];
  const p = l && l.sourcePaths && l.sourcePaths[0];
  return p ? { count: layers.length, anchors: p.meta.anchors.length, closed: Boolean(p.meta.closed), handles: p.meta.anchors.some((a) => a.in || a.out) } : { count: layers.length };
});

test('a jittery loop in Freehand mode becomes a closed bezier path layer', async ({ page }) => {
  await boot(page);
  const box = await page.locator('#main-canvas').boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  await drawStroke(page, jitterCircle(cx, cy, 90, 90), { release: false });
  await expect(page.locator('#freehand-options')).toBeVisible();
  await page.screenshot({ path: 'tmp-screens/w2-workflow/freehand-live.png' });
  await page.mouse.up();
  const res = await lastPath(page);
  expect(res.count).toBe(1);
  expect(res.closed).toBe(true);
  expect(res.handles).toBe(true);
  expect(res.anchors).toBeLessThanOrEqual(10);
  await page.screenshot({ path: 'tmp-screens/w2-workflow/freehand-done.png' });
});

test('auto-close off keeps the path open; the smoothing slider changes the anchor count', async ({ page }) => {
  await boot(page);
  const box = await page.locator('#main-canvas').boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  await page.evaluate(() => window.Vectura.UI.FreehandTool.setAutoClose(false));
  await page.evaluate(() => window.Vectura.UI.FreehandTool.setSmoothing(0));
  await drawStroke(page, jitterCircle(cx, cy, 100, 120));
  const fine = await lastPath(page);
  expect(fine.closed).toBe(false);
  await page.evaluate(() => window.app.engine.layers.length = 0);
  await page.locator('[data-freehand="smoothing"]').fill('100');
  await drawStroke(page, jitterCircle(cx, cy, 100, 120));
  const coarse = await lastPath(page);
  expect(coarse.anchors).toBeLessThan(fine.anchors);
});

test('a tap draws nothing and other tools are unaffected', async ({ page }) => {
  await boot(page);
  const box = await page.locator('#main-canvas').boundingBox();
  await page.mouse.click(box.x + 200, box.y + 200);
  expect((await lastPath(page)).count).toBe(0);
  await page.evaluate(() => window.app.ui.setPenMode('draw'));
  await expect(page.locator('#freehand-options')).toBeHidden();
});
