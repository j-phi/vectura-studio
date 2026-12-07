const { test, expect } = require('@playwright/test');

// Layer Effects 4B: real-input checks of the bespoke effect editors and the falloff canvas handles.

const boot = async (page, type) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  const ids = await page.evaluate((t) => {
    const a = window.app;
    const id = a.engine.addLayer('harmonograph');
    a.engine.activeLayerId = id;
    a.renderer.setSelection([id], id);
    a.ui.renderLayers();
    a.ui.buildControls();
    a.ui.effects.run('add', { type: t });
    const e = a.engine.getLayerById(id).effects[0];
    a.ui.effects.select(id, e.id);
    a.renderer.draw();
    return { id, effectId: e.id };
  }, type);
  await page.click('#fx-tab-effects');
  return ids;
};
const effectOf = (page, { id, effectId }) => page.evaluate(({ id, effectId }) => JSON.parse(JSON.stringify(window.app.engine.getLayerById(id).effects.find((e) => e.id === effectId))), { id, effectId });
const hist = (page) => page.evaluate(() => window.app.history.length);

// The page function cannot receive a function; build points from a small spec instead.
const pt = (page, id, spec) => page.evaluate(({ id, spec }) => {
  const a = window.app;
  const f = a.engine.getEffectFrame(id);
  const c = f.ctx;
  const b = c.bbox;
  const w = b.w || (b.maxX - b.minX);
  const h = b.h || (b.maxY - b.minY);
  const x = spec.ax != null ? c.anchor.x + c.R * spec.ax : b.minX + w * spec.fx;
  const y = spec.ay != null ? c.anchor.y + c.R * spec.ay : b.minY + h * spec.fy;
  const d = f.toDoc({ x, y });
  const s = a.renderer.worldToScreen(d.x, d.y);
  const r = a.renderer.canvas.getBoundingClientRect();
  return { x: r.left + s.x, y: r.top + s.y };
}, { id, spec });

const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
};

test('Twist: dragging the dial with the mouse changes the angle (one undo step)', async ({ page }) => {
  const ids = await boot(page, 'twist');
  const dial = page.locator('.fx-editor .mp-dial[data-dial-param="angle"]').first();
  await dial.scrollIntoViewIfNeeded();
  const b = await dial.boundingBox();
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const a0 = (await effectOf(page, ids)).params.angle;
  const h0 = await hist(page);
  await page.mouse.move(cx, cy - 18);
  await page.mouse.down();
  // The twist dial is a +-180 gauge: the top semicircle maps onto the range, so 45 degrees right of
  // 12 o'clock is half way to the maximum (90 degrees of twist).
  await page.mouse.move(cx + 6, cy - 12, { steps: 4 });
  await page.mouse.move(cx + 18 * Math.sin(Math.PI / 4), cy - 18 * Math.cos(Math.PI / 4), { steps: 6 });
  await page.mouse.up();
  const a1 = (await effectOf(page, ids)).params.angle;
  expect(a1).not.toBe(a0);
  expect(Math.abs(a1 - 90)).toBeLessThanOrEqual(8);
  expect(await hist(page)).toBe(h0 + 1);
  await page.evaluate(() => window.app.undo());
  expect((await effectOf(page, ids)).params.angle).toBe(a0);
});

test('Taper and Clip picture toggles write their params', async ({ page }) => {
  const ids = await boot(page, 'taper');
  await page.locator('.fx-editor [data-set="axis"][data-val="horizontal"]').click();
  expect((await effectOf(page, ids)).params.axis).toBe('horizontal');
  const clip = await boot(page, 'clip');
  await page.locator('.fx-editor [data-set="center"][data-val="page"]').click();
  expect((await effectOf(page, clip)).params.center).toBe('page');
});

test('Jitter: the dice re-rolls the seed and the seed row is first', async ({ page }) => {
  const ids = await boot(page, 'jitter');
  const first = await page.locator('.fx-type-controls .fx-ctl').first().getAttribute('data-fx-kind');
  expect(first).toBe('seed');
  await page.locator('.fx-editor [data-act="seed-random"]').click();
  expect((await effectOf(page, ids)).seed).toBeGreaterThanOrEqual(0);
  await page.locator('.fx-editor [data-act="seed-random"]').click();
  expect(await hist(page)).toBeGreaterThanOrEqual(2);
});

const addFalloff = (page, { id, effectId }, fo) => page.evaluate(({ id, effectId, fo }) => {
  const e = window.app.engine.getLayerById(id).effects.find((x) => x.id === effectId);
  e.envelope.falloffs.push({ id: 'fo_e2e', enabled: true, invert: false, amount: 100, threshold: 40, feather: 0, ...fo });
  window.app.pushHistory();
  window.app.engine.generate(id);
  window.app.renderer.draw();
}, { id, effectId, fo });
const falloff = async (page, ids) => (await effectOf(page, ids)).envelope.falloffs[0];

test('falloff ring: dragging the radial "to" ring edits the envelope, one undo step', async ({ page }) => {
  const ids = await boot(page, 'ripple');
  await addFalloff(page, ids, { mode: 'radial', from: 20, to: 80 });
  const h0 = await hist(page);
  await drag(page, await pt(page, ids.id, { ax: 0.8, ay: 0 }), await pt(page, ids.id, { ax: 0.55, ay: 0 }));
  expect(Math.abs((await falloff(page, ids)).to - 55)).toBeLessThanOrEqual(3);
  expect(await hist(page)).toBe(h0 + 1);
  await page.evaluate(() => window.app.undo());
  expect((await falloff(page, ids)).to).toBe(80);
});

test('falloff edge: dragging the edge line edits the threshold', async ({ page }) => {
  const ids = await boot(page, 'ripple');
  await addFalloff(page, ids, { mode: 'edges', side: 'left', threshold: 40 });
  await drag(page, await pt(page, ids.id, { fx: 0.4, fy: 0.5 }), await pt(page, ids.id, { fx: 0.2, fy: 0.5 }));
  expect(Math.abs((await falloff(page, ids)).threshold - 20)).toBeLessThanOrEqual(3);
});

test('falloff band: dragging a band edge edits the threshold', async ({ page }) => {
  const ids = await boot(page, 'ripple');
  await addFalloff(page, ids, { mode: 'band', axis: 'x', threshold: 30 });
  await drag(page, await pt(page, ids.id, { fx: 0.5 + 0.15, fy: 0.5 }), await pt(page, ids.id, { fx: 0.5 + 0.3, fy: 0.5 }));
  expect(Math.abs((await falloff(page, ids)).threshold - 60)).toBeLessThanOrEqual(4);
});
