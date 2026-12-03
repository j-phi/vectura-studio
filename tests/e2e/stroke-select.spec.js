const { test, expect } = require('@playwright/test');

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer && window.Vectura.UI.StrokeSelectTool && window.Vectura.UI.StrokeSelectTool._state.started));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    const e = window.app.engine;
    e.layers.length = 0;
    const w = e.currentProfile.width;
    const h = e.currentProfile.height;
    const rows = [0.3, 0.4, 0.5, 0.6, 0.7].map((f) => [{ x: w * 0.3, y: h * f }, { x: w * 0.7, y: h * f }]);
    e.addShapeLayer('Art', rows);
    window.app.pushHistory();
    window.app.ui.renderLayers();
    window.app.renderer.setSelection([], null);
    window.app.render();
    window.Vectura.UI.CanvasOnboarding?.refresh?.();
  });
};

// Screen position of a point on stroke `i` (x fraction along the stroke).
const strokeAt = (page, i, t = 0.5) => page.evaluate(([idx, f]) => {
  const r = window.app.renderer;
  const layer = window.app.engine.layers.find((l) => l.name === 'Art');
  const p = layer.sourcePaths[idx];
  const a = r.sourceToWorldPoint(layer, p[0]);
  const b = r.sourceToWorldPoint(layer, p[1]);
  const s = r.worldToScreen(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
  const box = r.canvas.getBoundingClientRect();
  return { x: box.left + s.x, y: box.top + s.y };
}, [i, t]);

const picked = (page) => page.evaluate(() => {
  const sel = window.Vectura.UI.StrokeSelectTool.selection();
  return Array.from(sel).flatMap(([id, set]) => Array.from(set).map((i) => i)).sort();
});

test('click, shift-click, marquee, separate and undo on strokes inside a layer', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => window.Vectura.UI.StrokeSelectTool.enter());
  await expect(page.locator('#stroke-select-options')).toBeVisible();

  const p1 = await strokeAt(page, 1);
  await page.mouse.click(p1.x, p1.y);
  expect(await picked(page)).toEqual([1]);

  const p3 = await strokeAt(page, 3);
  await page.keyboard.down('Shift');
  await page.mouse.click(p3.x, p3.y);
  await page.keyboard.up('Shift');
  expect(await picked(page)).toEqual([1, 3]);

  await page.keyboard.down('Shift');
  await page.mouse.click(p1.x, p1.y);
  await page.keyboard.up('Shift');
  expect(await picked(page)).toEqual([3]);

  // marquee across the two top strokes (replaces the selection)
  const a = await strokeAt(page, 0, 0.5);
  const b = await strokeAt(page, 1, 0.5);
  await page.mouse.move(a.x - 8, a.y - 12);
  await page.mouse.down();
  await page.mouse.move(b.x + 12, b.y + 12, { steps: 6 });
  await page.screenshot({ path: 'docs/punchlist-w3/shots/workflow-marquee.png' });
  await page.mouse.up();
  expect(await picked(page)).toEqual([0, 1]);
  await expect(page.locator('.stroke-select-count')).toContainText('2 strokes');
  await page.screenshot({ path: 'docs/punchlist-w3/shots/workflow-selected.png' });

  const before = await page.evaluate(() => window.app.engine.layers.length);
  await page.getByRole('button', { name: 'Separate to new layer' }).click();
  const after = await page.evaluate(() => {
    const L = window.app.engine.layers;
    return { n: L.length, src: L.find((l) => l.name === 'Art').sourcePaths.length, made: L.find((l) => /strokes/.test(l.name)).sourcePaths.length };
  });
  expect(after).toEqual({ n: before + 1, src: 3, made: 2 });
  await page.screenshot({ path: 'docs/punchlist-w3/shots/workflow-separated.png' });

  await page.evaluate(() => window.app.undo());
  const undone = await page.evaluate(() => ({ n: window.app.engine.layers.length, src: window.app.engine.layers.find((l) => l.name === 'Art').sourcePaths.length }));
  expect(undone).toEqual({ n: before, src: 5 });
});

test('with the mode off, a canvas click still selects the whole layer', async ({ page }) => {
  await boot(page);
  const p = await strokeAt(page, 2);
  await page.mouse.click(p.x, p.y);
  const state = await page.evaluate(() => ({ ids: window.app.renderer.selectedLayerIds.size, mode: window.Vectura.UI.StrokeSelectTool.isActive() }));
  expect(state).toEqual({ ids: 1, mode: false });
});
