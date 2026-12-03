const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

// w3-ink-b: gradient paper. The Paper panel makes a gradient, the sheet pixels change, and the
// on-sheet handles drag with a real mouse. Set W3_SHOTS=1 to save screenshots for the lane note.

const SHOTS = path.join(__dirname, '..', '..', 'docs', 'punchlist-w3', 'shots');
const shot = async (page, name) => {
  if (!process.env.W3_SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `ink-b-${name}.png`) });
};

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
};

// Sheet colour (r,g,b) at a fraction of the sheet, away from the art.
const sheetColor = (page, fx, fy) => page.evaluate(({ fx, fy }) => {
  const r = window.app.renderer;
  r.draw();
  const dpr = r.getBackingDpr();
  const p = window.app.engine.currentProfile;
  const x = Math.round((r.offsetX + p.width * r.scale * fx) * dpr);
  const y = Math.round((r.offsetY + p.height * r.scale * fy) * dpr);
  const d = r.ctx.getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, { fx, fy });

const screenOf = (page, fx, fy) => page.evaluate(({ fx, fy }) => {
  const r = window.app.renderer;
  const p = window.app.engine.currentProfile;
  const rect = r.canvas.getBoundingClientRect();
  return { x: rect.left + r.offsetX + p.width * r.scale * fx, y: rect.top + r.offsetY + p.height * r.scale * fy };
}, { fx, fy });

test('gradient paper: panel makes it, sheet pixels follow it, on-sheet handles drag', async ({ page }) => {
  await boot(page);
  const flat = await sheetColor(page, 0.05, 0.05);
  await page.evaluate(() => {
    const block = document.getElementById('paper-gradient-block');
    block.scrollIntoView();
    document.getElementById('paper-gradient-preset').value = 'dusk';
    document.getElementById('paper-gradient-preset').dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(150);
  const top = await sheetColor(page, 0.05, 0.05);
  const bottom = await sheetColor(page, 0.05, 0.95);
  expect(top).not.toEqual(flat);
  expect(top).not.toEqual(bottom); // dusk runs dark at the top to warm at the bottom
  expect(top[0] + top[1] + top[2]).toBeLessThan(bottom[0] + bottom[1] + bottom[2]);
  await shot(page, 'linear-dusk');

  // Edit on sheet: drag the end handle (bottom centre) to the right edge.
  await page.evaluate(() => document.getElementById('btn-paper-gradient-edit').click());
  await page.waitForTimeout(100);
  await shot(page, 'handles');
  const before = await page.evaluate(() => window.Vectura.Paper.effective().gradient);
  const from = await screenOf(page, before.x1, before.y1);
  const to = await screenOf(page, 0.9, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const after = await page.evaluate(() => window.Vectura.Paper.effective().gradient);
  expect(after.x1).toBeCloseTo(0.9, 1);
  expect(after.y1).toBeCloseTo(0.5, 1);
  await shot(page, 'handle-dragged');
  // No layer was selected or moved by the drag.
  expect(await page.evaluate(() => window.app.engine.layers.length)).toBe(0);

  // Radial preset.
  await page.evaluate(() => {
    const p = document.getElementById('paper-gradient-preset');
    p.value = 'warm-vignette';
    p.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(100);
  await shot(page, 'radial-vignette');
  await page.evaluate(() => document.getElementById('btn-paper-gradient-edit').click());
});
