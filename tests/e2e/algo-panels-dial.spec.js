const { test, expect } = require('@playwright/test');

// layer-effects 4C: algorithm panels use the shared DialSlider and the wavetable Falloff blocks, by real input.
const boot = async (page, type, params = {}) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate(({ type, params }) => {
    const e = window.app.engine;
    const id = e.addLayer(type);
    Object.assign(e.getLayerById(id).params, params);
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    return id;
  }, { type, params });
};
const param = (page, id, key) => page.evaluate(({ id, key }) => window.app.engine.getLayerById(id).params[key], { id, key });

test('a mouse drag turns an algorithm dial and commits one undoable value', async ({ page }) => {
  const id = await boot(page, 'flowfield', { angleOffset: 0 });
  const dial = page.locator('#dynamic-controls .mp-dial[data-dial-param="angleOffset"]');
  await dial.scrollIntoViewIfNeeded();
  const b = await dial.boundingBox();
  const cx = b.x + b.width / 2; const cy = b.y + b.height / 2;
  await page.mouse.move(cx, cy - 14);
  await page.mouse.down();
  await page.mouse.move(cx + 14, cy, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => param(page, id, 'angleOffset')).toBeGreaterThan(60);
  expect(await param(page, id, 'angleOffset')).toBeLessThan(120);
  await page.evaluate(() => window.app.undo());
  await expect.poll(() => param(page, id, 'angleOffset')).toBe(0);
});

test('the dial is at least 44 px and double-click resets it', async ({ page }) => {
  const id = await boot(page, 'flowfield', { angleOffset: 120 });
  const dial = page.locator('#dynamic-controls .mp-dial[data-dial-param="angleOffset"]');
  await dial.scrollIntoViewIfNeeded();
  const b = await dial.boundingBox();
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  const def = await page.evaluate(() => window.Vectura.ALGO_DEFAULTS.flowfield.angleOffset);
  await dial.dblclick();
  await expect.poll(() => param(page, id, 'angleOffset')).toBe(def);
});

test('wavetable falloff blocks: side buttons and sliders write the unchanged keys', async ({ page }) => {
  const id = await boot(page, 'wavetable');
  const edges = page.locator('#dynamic-controls .algo-falloff-host').first();
  await edges.scrollIntoViewIfNeeded();
  await edges.locator('[data-set="side"][data-val="left"]').click();
  expect(await param(page, id, 'edgeFadeMode')).toBe('left');
  const amount = edges.locator('[data-vx-slider="amount"] input[type="range"]');
  await amount.focus();
  await page.keyboard.press('End');
  await expect.poll(() => param(page, id, 'edgeFade')).toBe(100);
  await edges.locator('[data-fo-remove]').click();
  expect(await param(page, id, 'edgeFadeMode')).toBe('none');
  await expect(page.locator('#dynamic-controls [data-fo-add]').first()).toBeVisible();
});
