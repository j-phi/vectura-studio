const { test, expect } = require('@playwright/test');

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer
    && window.Vectura.UI.PenPaintTool && window.Vectura.UI.PenPaintTool._state.started));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    const e = window.app.engine;
    e.layers.length = 0;
    const w = e.currentProfile.width;
    const h = e.currentProfile.height;
    const rows = [0.4, 0.6].map((f) => [{ x: w * 0.3, y: h * f }, { x: w * 0.7, y: h * f }]);
    e.addShapeLayer('Art', rows);
    window.app.pushHistory();
    window.app.ui.renderLayers();
    window.app.renderer.setSelection([], null);
    window.app.render();
    window.Vectura.UI.CanvasOnboarding?.refresh?.();
  });
};

// Screen position of a world point.
const screenOf = (page, wx, wy) => page.evaluate(([x, y]) => {
  const r = window.app.renderer;
  const s = r.worldToScreen(x, y);
  const box = r.canvas.getBoundingClientRect();
  return { x: box.left + s.x, y: box.top + s.y };
}, [wx, wy]);

const dims = (page) => page.evaluate(() => ({ w: window.app.engine.currentProfile.width, h: window.app.engine.currentProfile.height }));

// Is any pixel near (sx, sy) tinted like the given rgb (within tol)? Reads the main canvas.
const hasColor = (page, sx, sy, rgb, tol = 24) => page.evaluate(([x, y, c, t]) => {
  const cv = window.app.renderer.canvas;
  const box = cv.getBoundingClientRect();
  const k = cv.width / box.width;
  const cx = Math.round((x - box.left) * k);
  const cy = Math.round((y - box.top) * k);
  const R = 6;
  const data = cv.getContext('2d').getImageData(cx - R, cy - R, 2 * R + 1, 2 * R + 1).data;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.abs(data[i] - c[0]) <= t && Math.abs(data[i + 1] - c[1]) <= t && Math.abs(data[i + 2] - c[2]) <= t) return true;
  }
  return false;
}, [sx, sy, rgb, tol]);

test('dragging the brush across two lines splits them and repens the crossed pieces', async ({ page }) => {
  await boot(page);
  const { w, h } = await dims(page);
  const pen = await page.evaluate(() => {
    const pens = window.Vectura.SETTINGS.pens;
    return { base: pens[0], paint: pens[2] };
  });
  // Pen 3 is light blue (#93c5fd); pen 1 is white. Distinguish them by colour.
  expect(pen.paint.color.toLowerCase()).toBe('#93c5fd');

  await page.keyboard.press('b');
  await expect(page.locator('#pen-paint-options')).toBeVisible();
  expect(await page.evaluate(() => window.app.renderer.activeTool)).toBe('pen-paint');
  await page.keyboard.press('3');
  expect(await page.evaluate(() => window.Vectura.UI.PenPaintTool.getPenId())).toBe(pen.paint.id);
  await page.evaluate(() => window.Vectura.UI.PenPaintTool.setBrushSize(30));

  const mid1 = await screenOf(page, w * 0.5, h * 0.4);
  const mid2 = await screenOf(page, w * 0.5, h * 0.6);
  const left1 = await screenOf(page, w * 0.32, h * 0.4);
  const top = await screenOf(page, w * 0.5, h * 0.33);
  const bottom = await screenOf(page, w * 0.5, h * 0.67);

  await page.mouse.move(left1.x, left1.y);
  await page.screenshot({ path: 'screenshots/pen-paint/before.png' });
  const blue = [147, 197, 253];
  expect(await hasColor(page, mid1.x, mid1.y, blue)).toBe(false);

  await page.mouse.move(top.x, top.y);
  await page.mouse.down();
  await page.mouse.move(mid1.x, mid1.y, { steps: 6 });
  await page.mouse.move(mid2.x, mid2.y, { steps: 6 });
  await page.mouse.move(bottom.x, bottom.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(() => window.app.engine.layers.find((l) => l.name === 'Art').sourcePaths.length > 2);
  await page.mouse.move(left1.x, left1.y - 80); // park the brush cursor away from the art
  await page.screenshot({ path: 'screenshots/pen-paint/after.png' });

  const state = await page.evaluate(() => {
    const layer = window.app.engine.layers.find((l) => l.name === 'Art');
    const set = new Set(window.Vectura.SETTINGS.pens.map((p) => p.id));
    return layer.sourcePaths.map((p) => ({
      pen: window.Vectura.PenValidate.resolveEffectivePenId(p.meta, layer.penId, set),
      minX: Math.min(...p.map((q) => q.x)),
      maxX: Math.max(...p.map((q) => q.x)),
    }));
  });
  expect(state.length).toBe(6); // 2 lines x (left, painted middle, right)
  expect(state.filter((s) => s.pen === pen.paint.id).length).toBe(2);
  expect(state.filter((s) => s.pen === pen.base.id).length).toBe(4);

  // Rendered colour: the crossed middle is blue, the untouched end is still white.
  expect(await hasColor(page, mid1.x, mid1.y, blue)).toBe(true);
  expect(await hasColor(page, mid2.x, mid2.y, blue)).toBe(true);
  // The untouched end keeps the base pen (never blue); the pen state above proves it is still drawn.
  expect(await hasColor(page, left1.x, left1.y, blue)).toBe(false);

  // One undo restores the single-colour lines.
  await page.evaluate(() => window.app.undo());
  expect(await page.evaluate(() => window.app.engine.layers.find((l) => l.name === 'Art').sourcePaths.length)).toBe(2);
});

test('hold W opens the pen menu in the select tool and a slice picks the brush pen', async ({ page }) => {
  await boot(page);
  await page.mouse.move(500, 400);
  await page.keyboard.down('w');
  await expect(page.locator('.radial-menu')).toBeVisible();
  const c = await page.evaluate(() => {
    const m = document.querySelector('.radial-menu');
    return { x: Number(m.dataset.cx), y: Number(m.dataset.cy) };
  });
  // Slice 1 (second pen) sits 120 degrees clockwise from up.
  const a = (120 * Math.PI) / 180;
  await page.mouse.move(c.x + 80 * Math.sin(a), c.y - 80 * Math.cos(a), { steps: 4 });
  await page.keyboard.up('w');
  await expect(page.locator('.radial-menu')).toHaveCount(0);
  const picked = await page.evaluate(() => ({
    id: window.Vectura.UI.PenPaintTool.getPenId(),
    second: window.Vectura.SETTINGS.pens[1].id,
    tool: window.app.renderer.activeTool,
  }));
  expect(picked.id).toBe(picked.second);
  expect(picked.tool).not.toBe('pen-paint');
});

// Layout guard: the options strip stays on one line and the radial menu shows readable pen swatches.
// Fails on v1.5.91 (strip wrapped to 56 px, labels on two lines, 0 px swatch lines, 10 px labels, centre read "Pen").
test('options strip stays single-line and radial menu shows the current pen with readable swatches', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('b');
  await expect(page.locator('#pen-paint-options')).toBeVisible();
  const strip = await page.evaluate(() => {
    const s = document.querySelector('#pen-paint-options');
    const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; };
    return {
      height: s.getBoundingClientRect().height,
      penName: lines(s.querySelector('.pen-paint-pen-name')),
      autoLabel: lines(s.querySelector('.pen-paint-auto-label')),
    };
  });
  expect(strip.height).toBeLessThanOrEqual(44);
  expect(strip.penName).toBe(1);
  expect(strip.autoLabel).toBe(1);

  await page.mouse.move(700, 450);
  await page.keyboard.down('w');
  await expect(page.locator('.radial-menu')).toBeVisible();
  // The menu pops in with a scale(0.85) -> 1 animation and counts as visible from the first frame, so a measurement
  // taken then reads the 16 px swatch as 13.6 px. Measure the settled menu.
  await page.locator('.radial-menu').evaluate((m) => Promise.all(m.getAnimations().map((a) => a.finished)));
  const radial = await page.evaluate(() => {
    const m = document.querySelector('.radial-menu');
    const swatches = [...m.querySelectorAll('.radial-menu__swatch')].map((n) => {
      const r = n.getBoundingClientRect();
      return Math.min(r.width, r.height);
    });
    const labels = [...m.querySelectorAll('.radial-menu__label')].map((n) => n.getBoundingClientRect());
    const sws = [...m.querySelectorAll('.radial-menu__swatch')].map((n) => n.getBoundingClientRect());
    const overlap = sws.some((a, i) => {
      const b = labels[i];
      return b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
    const pen = window.Vectura.SETTINGS.pens.find((p) => p.id === window.Vectura.UI.PenPaintTool.getPenId());
    return {
      swatchMin: Math.min(...swatches),
      labelPx: parseFloat(getComputedStyle(m.querySelector('.radial-menu__label')).fontSize),
      centre: m.querySelector('.radial-menu__center-label').textContent,
      penName: pen ? pen.name : null,
      overlap,
    };
  });
  await page.keyboard.up('w');
  expect(radial.swatchMin).toBeGreaterThanOrEqual(14);
  expect(radial.labelPx).toBeGreaterThanOrEqual(11);
  expect(radial.overlap).toBe(false);
  expect(radial.centre).toBe(radial.penName);
});
