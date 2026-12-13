const { test, expect } = require('@playwright/test');

// Isometric Voxel Field on-canvas dials: a turn dial and a light dial (src/render/iso-voxel-overlays.js).

const boot = async (page, type = 'isoVoxel') => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.Vectura.IsoVoxelOverlays));
  return page.evaluate((t) => {
    const a = window.app;
    const id = a.engine.addLayer(t);
    a.engine.activeLayerId = id;
    a.engine.generate(id);
    a.renderer.setSelection([id], id);
    a.renderer.setTool?.('select');
    a.renderer.draw();
    return id;
  }, type);
};

// Screen position (client px) of a handle of the dials.
const handlePos = (page, hid) => page.evaluate((hid) => {
  const a = window.app;
  const IV = window.Vectura.IsoVoxelOverlays;
  const layer = IV.target(a.renderer);
  if (!layer) return null;
  const h = IV.handlesOf(a.renderer, layer).handles.find((x) => x.id === hid);
  const s = a.renderer.worldToScreen(h.at.x, h.at.y);
  const box = a.renderer.canvas.getBoundingClientRect();
  return { x: box.left + s.x, y: box.top + s.y };
}, hid);
const centreOf = (page, which) => page.evaluate((which) => {
  const a = window.app;
  const IV = window.Vectura.IsoVoxelOverlays;
  const L = IV.layout(a.renderer, IV.target(a.renderer));
  const s = a.renderer.worldToScreen(L[which].x, L[which].y);
  const box = a.renderer.canvas.getBoundingClientRect();
  return { x: box.left + s.x, y: box.top + s.y };
}, which);
const param = (page, id, key) => page.evaluate(({ id, key }) => window.app.engine.getLayerById(id).params[key], { id, key });
const sig = (page, id) => page.evaluate((id) => JSON.stringify(window.app.engine.getLayerById(id).paths.slice(0, 40).map((p) => p.slice(0, 2).map((q) => [Math.round(q.x * 10), Math.round(q.y * 10)]))), id);

test('selecting an isoVoxel layer shows both dials; other layers show none', async ({ page }) => {
  const id = await boot(page);
  expect(await handlePos(page, 'iv:light')).not.toBeNull();
  expect(await handlePos(page, 'iv:turn-cw')).not.toBeNull();
  // Inside the visible canvas.
  const box = await page.evaluate(() => { const r = window.app.renderer.canvas.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  for (const hid of ['iv:light', 'iv:turn-cw', 'iv:turn-ccw']) {
    const p = await handlePos(page, hid);
    expect(p.x).toBeGreaterThan(box.l); expect(p.x).toBeLessThan(box.r);
    expect(p.y).toBeGreaterThan(box.t); expect(p.y).toBeLessThan(box.b);
  }
  // A different layer type: no dials.
  const other = await page.evaluate(() => {
    const a = window.app;
    const oid = a.engine.addLayer('harmonograph');
    a.engine.activeLayerId = oid;
    a.renderer.setSelection([oid], oid);
    a.renderer.draw();
    return !!window.Vectura.IsoVoxelOverlays.target(a.renderer);
  });
  expect(other).toBe(false);
  expect(id).toBeTruthy();
});

test('dragging the light dial changes lightAzimuth in 5 degree steps with exactly one undo entry', async ({ page }) => {
  const id = await boot(page);
  const a0 = await param(page, id, 'lightAzimuth');
  const h0 = await page.evaluate(() => window.app.history.length);
  const sun = await handlePos(page, 'iv:light');
  const c = await centreOf(page, 'light');
  const R = 60;
  const to = { x: c.x + R, y: c.y }; // bearing 90 (right)
  await page.mouse.move(sun.x, sun.y);
  await page.mouse.down();
  await page.mouse.move(c.x + R * 0.7, c.y - R * 0.7, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const a1 = await param(page, id, 'lightAzimuth');
  expect(a1).not.toBe(a0);
  expect(a1).toBe(90);
  expect(a1 % 5).toBe(0);
  expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
  await page.evaluate(() => window.app.undo());
  expect(await param(page, id, 'lightAzimuth')).toBe(a0);
});

test('Escape mid light drag restores the old value', async ({ page }) => {
  const id = await boot(page);
  const a0 = await param(page, id, 'lightAzimuth');
  const sun = await handlePos(page, 'iv:light');
  const c = await centreOf(page, 'light');
  await page.mouse.move(sun.x, sun.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y, { steps: 6 });
  expect(await param(page, id, 'lightAzimuth')).toBe(90);
  const h1 = await page.evaluate(() => [window.app.history.length, window.app.redoStack.length]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await param(page, id, 'lightAzimuth')).toBe(a0);
  // A cancel leaves no trace: the gesture's checkpoint is dropped and nothing goes to the redo stack.
  expect(await page.evaluate(() => [window.app.history.length, window.app.redoStack.length])).toEqual([h1[0] - 1, h1[1]]);
});

test('clicking the turn arrows steps fieldTurn by 90 and changes the drawing', async ({ page }) => {
  const id = await boot(page);
  expect(await param(page, id, 'fieldTurn')).toBe(0);
  const before = await sig(page, id);
  const cw = await handlePos(page, 'iv:turn-cw');
  await page.mouse.click(cw.x, cw.y);
  expect(await param(page, id, 'fieldTurn')).toBe(90);
  const after = await sig(page, id);
  expect(after).not.toBe(before);
  const ccw = await handlePos(page, 'iv:turn-ccw');
  await page.mouse.click(ccw.x, ccw.y);
  expect(await param(page, id, 'fieldTurn')).toBe(0);
  expect(await sig(page, id)).toBe(before);
  await page.mouse.click(ccw.x, ccw.y);
  expect(await param(page, id, 'fieldTurn')).toBe(270);
});

test('dragging the turn ring snaps to quarter turns in one undo step', async ({ page }) => {
  const id = await boot(page);
  const h0 = await page.evaluate(() => window.app.history.length);
  const c = await centreOf(page, 'turn');
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 20, c.y - 5, { steps: 3 });
  await page.mouse.move(c.x + 5, c.y + 40, { steps: 3 }); // bearing about 172: nearest stop 180
  await page.mouse.up();
  expect(await param(page, id, 'fieldTurn')).toBe(180);
  expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
});
