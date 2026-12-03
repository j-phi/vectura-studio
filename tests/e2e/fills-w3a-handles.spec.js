const { test, expect } = require('@playwright/test');

// w3-fills-a: dragging the fill centre and the fade axis on the canvas moves the fill geometry.
const setup = async (page, over) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.renderer && window.app.engine && window.Vectura.FillHandles));
  return page.evaluate((o) => {
    const app = window.app; const e = app.engine; const r = app.renderer;
    e.layers.slice().forEach((l) => { try { e.removeLayer(l.id); } catch (_) { /* noop */ } });
    const id = e.addLayer('shape');
    const layer = e.layers.find((l) => l.id === id);
    const prof = e.currentProfile;
    const cx = prof.width / 2; const cy = prof.height / 2;
    const rect = [{ x: cx - 50, y: cy - 35 }, { x: cx + 50, y: cy - 35 }, { x: cx + 50, y: cy + 35 }, { x: cx - 50, y: cy + 35 }, { x: cx - 50, y: cy - 35 }];
    const rec = window.Vectura.PaintBucketOps.buildFillRecord({ polygon: rect, innerPolygon: null, loopId: 'l1', isDocBounds: false }, o);
    layer.fills = [rec];
    e.computeAllDisplayGeometry();
    r.setTool('fill');
    r.lastPaintedFillRefs = [{ layerId: id, fillId: rec.id }];
    r.draw();
    const box = document.querySelector('#main-canvas').getBoundingClientRect();
    const toScreen = (x, y) => ({ x: box.left + r.offsetX + x * r.scale, y: box.top + r.offsetY + y * r.scale });
    return { id, recId: rec.id, cx, cy, start: toScreen(cx, cy), scale: r.scale, box: { left: box.left, top: box.top, ox: r.offsetX, oy: r.offsetY } };
  }, over);
};

const recOf = (page, ids) => page.evaluate(({ id, recId }) => {
  const l = window.app.engine.layers.find((x) => x.id === id);
  const f = l.fills.find((x) => x.id === recId);
  return { centerX: f.centerX, centerY: f.centerY, fadeAx: f.fadeAx, fadeBx: f.fadeBx, fadeBy: f.fadeBy, paths: (l.displayPaths || l.paths || []).length };
}, ids);

test('dragging the fill centre on the canvas moves it (outside the shape too)', async ({ page }) => {
  const s = await setup(page, { fillMode: 'concentric', fillDensity: 3 });
  const before = await recOf(page, s);
  expect(before.centerX == null).toBe(true);
  await page.mouse.move(s.start.x, s.start.y);
  await page.mouse.down();
  await page.mouse.move(s.start.x + 40, s.start.y + 20, { steps: 4 });
  // the cursor goes outside the shape: left of it
  const outX = s.box.left + s.box.ox + (s.cx - 80) * s.scale;
  await page.mouse.move(outX, s.start.y, { steps: 6 });
  await page.mouse.up();
  const after = await recOf(page, s);
  expect(after.centerX).toBeLessThan(s.cx - 70);
  expect(after.centerY).toBeCloseTo(s.cy, 0);
  expect(after.paths).toBeGreaterThan(3);
  await page.evaluate(() => window.app.undo && window.app.undo());
});

test('dragging a fade axis end changes the axis', async ({ page }) => {
  const s = await setup(page, { fillMode: 'hatch', fillDensity: 4, fillFadeOn: 'on' });
  // default axis runs along the middle of the shape, left end at cx - 50
  const a = { x: s.box.left + s.box.ox + (s.cx - 50) * s.scale, y: s.box.top + s.box.oy + s.cy * s.scale };
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y - 30, { steps: 5 });
  await page.mouse.up();
  const after = await recOf(page, s);
  expect(after.fadeAx).toBeGreaterThan(s.cx - 50 + 5);
  expect(after.fadeBx).toBeCloseTo(s.cx + 50, 0);
});
