const { test, expect } = require('@playwright/test');

/*
 * e2e — B2: the tree object panel has Scale X/Y/Z rows, and the uniform Scale
 * slider keeps a per-axis shape (sx/sy/sz multiplied, not wiped).
 * The Scale sliders are log2 tracks (the factor 1x sits mid-travel), so the input
 * position for a factor f is log2(f); the stored value is still the real factor. The
 * range input snaps to its 0.01 step grid (which starts at log2(min)), so a set value
 * lands within ~0.7% of the factor rather than exactly on it.
 */
test('tree object panel: per-axis scale rows exist and the uniform slider preserves them', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.app && window.app.engine && window.app.renderer);
  const oid = await page.evaluate(() => {
    const app = window.app; const eng = app.engine; eng.layers = [];
    const gid = eng.addSceneTree();
    app.regen();
    const obj = eng.layers.find((l) => l.type === 'object3d' && l.parentId === gid);
    app.renderer.selectedLayerIds = new Set([obj.id]); app.renderer.selectedLayerId = obj.id;
    app.ui.renderLayers();
    window.__oid = obj.id;
    return obj.id;
  });
  await page.locator(`#layer-list [data-layer-id="${oid}"]`).first().click({ force: true });
  const row = (label) => page.locator(`input.ctrl-slider[aria-label="${label}"]`).first();
  for (const l of ['Position X (mm)', 'Yaw (degrees)', 'Uniform scale', 'Scale X', 'Scale Y', 'Scale Z']) {
    await expect(row(l)).toBeVisible();
  }
  const tr = () => page.evaluate(() => {
    const t = window.app.engine.getLayerById(window.__oid).params.transform;
    return { scale: t.scale, sx: t.sx, sy: t.sy, sz: t.sz };
  });
  const setPos = (label, pos) => row(label).evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, pos);
  await setPos('Scale Y', Math.log2(2));
  await expect.poll(async () => (await tr()).sy).toBeCloseTo(2, 1);
  const before = await tr();
  await setPos('Uniform scale', Math.log2(2));
  await expect.poll(async () => (await tr()).scale).toBeCloseTo(2, 1);
  const t = await tr();
  expect(t.sy / t.sx).toBeCloseTo(before.sy / before.sx, 5); // the per-axis shape survives the uniform change
  expect(t.sx).toBeGreaterThan(0);
});
