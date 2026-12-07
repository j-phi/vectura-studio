const { test, expect } = require('@playwright/test');

// Layer Effects 2D: real-mouse drags on the canvas handles, the Hide all chip.

const boot = async (page, type = 'clip') => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  return page.evaluate((t) => {
    const a = window.app;
    const id = a.engine.addLayer('harmonograph');
    a.engine.activeLayerId = id;
    a.renderer.setSelection([id], id);
    a.renderer.setTool?.('select');
    a.ui.effects.run('add', { type: t });
    const layer = a.engine.getLayerById(id);
    a.ui.effects.select(id, layer.effects[0].id);
    a.renderer.draw();
    return { id, effectId: layer.effects[0].id };
  }, type);
};

// Screen position of a polar point (in mm, or as a fraction of R) around the effect anchor, mapped through the
// layer's real frame and the current view. Serializable spec: { mm } or { R }, plus deg.
const screenAt = (page, id, spec) => page.evaluate(({ id, spec }) => {
  const a = window.app;
  const f = a.engine.getEffectFrame(id);
  const c = f.ctx;
  const r = spec.mm != null ? spec.mm : c.R * spec.R;
  const rad = (spec.deg * Math.PI) / 180;
  const d = f.toDoc({ x: c.anchor.x + r * Math.cos(rad), y: c.anchor.y + r * Math.sin(rad) });
  const s = a.renderer.worldToScreen(d.x, d.y);
  const box = a.renderer.canvas.getBoundingClientRect();
  return { x: box.left + s.x, y: box.top + s.y };
}, { id, spec });

test('dragging the clip radius handle changes the radius, one undo step', async ({ page }) => {
  const { id, effectId } = await boot(page, 'clip');
  const read = () => page.evaluate(({ id, effectId }) => window.app.engine.getLayerById(id).effects.find((e) => e.id === effectId).params.radius, { id, effectId });
  const r0 = await read();
  const h0 = await page.evaluate(() => window.app.history.length);
  const startPt = await page.evaluate(({ id }) => {
    const a = window.app; const f = a.engine.getEffectFrame(id); const c = f.ctx;
    const r0 = a.engine.getLayerById(id).effects[0].params.radius;
    const d = f.toDoc({ x: c.anchor.x + (c.R * r0) / 100, y: c.anchor.y });
    const s = a.renderer.worldToScreen(d.x, d.y); const r = a.renderer.canvas.getBoundingClientRect();
    return { x: r.left + s.x, y: r.top + s.y };
  }, { id });
  const endPt = await screenAt(page, id, { R: 0.35, deg: 0 });
  await page.mouse.move(startPt.x, startPt.y);
  await page.mouse.down();
  await page.mouse.move((startPt.x + endPt.x) / 2, (startPt.y + endPt.y) / 2, { steps: 4 });
  await page.mouse.move(endPt.x, endPt.y, { steps: 4 });
  await page.mouse.up();
  const r1 = await read();
  expect(r1).not.toBe(r0);
  expect(Math.abs(r1 - 35)).toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
  await page.evaluate(() => window.app.undo());
  expect(await read()).toBe(r0);
});

test('the ripple wavelength ring handle drags on a rotated, scaled, zoomed layer', async ({ page }) => {
  const { id, effectId } = await boot(page, 'ripple');
  await page.evaluate((id) => {
    const l = window.app.engine.getLayerById(id);
    Object.assign(l.params, { rotation: 25, scaleX: 1.3, scaleY: 0.9 });
    window.app.engine.generate(id);
    window.app.renderer.scale *= 1.6;
    window.app.renderer.draw();
  }, id);
  const wl = () => page.evaluate(({ id, effectId }) => window.app.engine.getLayerById(id).effects.find((e) => e.id === effectId).params.wavelength, { id, effectId });
  const w0 = await wl();
  const from = await page.evaluate(({ id, w0 }) => {
    const a = window.app; const f = a.engine.getEffectFrame(id); const c = f.ctx;
    const d = f.toDoc({ x: c.anchor.x + w0 * Math.cos(-Math.PI / 4), y: c.anchor.y + w0 * Math.sin(-Math.PI / 4) });
    const s = a.renderer.worldToScreen(d.x, d.y); const r = a.renderer.canvas.getBoundingClientRect();
    return { x: r.left + s.x, y: r.top + s.y };
  }, { id, w0 });
  const to = await screenAt(page, id, { mm: 15, deg: -45 });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const w1 = await wl();
  expect(Math.abs(w1 - 15)).toBeLessThanOrEqual(1.5);
});

test('Hide all effects shows the chip, restores base geometry; Show restores effects', async ({ page }) => {
  const { id } = await boot(page, 'ripple');
  const sig = () => page.evaluate((id) => JSON.stringify(window.app.engine.getLayerById(id).displayPaths || window.app.engine.getLayerById(id).paths), id);
  const fxSig = await sig();
  await page.evaluate(() => window.app.ui.effects.run('hide-all', { on: true }));
  const chip = page.locator('#fx-hidden-chip');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText('Effects hidden');
  const baseSig = await sig();
  expect(baseSig).not.toBe(fxSig);
  // the base equals the same layer with no effects at all
  const bare = await page.evaluate((id) => {
    const a = window.app; const l = a.engine.getLayerById(id);
    const saved = l.effects; l.effects = [];
    a.engine.setEffectsHidden(false); a.engine.generate(id); a.engine.computeAllDisplayGeometry();
    const out = JSON.stringify(l.displayPaths || l.paths);
    l.effects = saved; a.engine.setEffectsHidden(true);
    return out;
  }, id);
  expect(bare).toBe(baseSig);
  await chip.click();
  await expect(chip).toBeHidden();
  expect(await sig()).toBe(fxSig);
});
