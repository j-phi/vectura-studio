const { test, expect } = require('@playwright/test');

// fix-preset-switch: with Developer Mode on, every preset row also carries the curator
// controls (group select, Set as default, Delete). The group select sat in the middle
// of the row and swallowed the click, so picking a preset by its row did nothing on
// every algorithm. Roster loop: for each algorithm with 2+ presets, a plain mouse click
// on the row of a non-default preset must apply it (params change, trigger names it).
test('Developer Mode: clicking a preset row applies it on every algorithm with a preset library', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.Vectura.PresetLibraries));
  const types = await page.evaluate(() => {
    window.Vectura.SETTINGS.devMode = true;
    return Object.entries(window.Vectura.PresetLibraries)
      .filter(([t, lib]) => Array.isArray(lib) && lib.length >= 2 && window.Vectura.ALGO_DEFAULTS[t])
      .map(([t]) => t);
  });
  expect(types.length).toBeGreaterThan(30);
  expect(types).toContain('cellMosaic');

  const failures = [];
  let checked = 0;
  for (const type of types) {
    const st = await page.evaluate((t) => {
      const e = window.app.engine;
      e.layers.slice().forEach((l) => e.removeLayer(l.id));
      const id = e.addLayer(t);
      e.activeLayerId = id;
      window.app.renderer.setSelection([id], id);
      window.app.ui.renderLayers();
      window.app.ui.buildControls();
      const layer = e.getLayerById(id);
      const target = window.Vectura.PresetLibraries[t]
        .find((p) => p.id !== layer.params.preset && p.params && Object.keys(p.params).length);
      return { id, before: JSON.stringify(layer.params), target: target ? { id: target.id, name: target.name } : null };
    }, type);
    const trigger = page.locator('#dynamic-controls .hg-preset-trigger');
    // Algorithms with their own preset surface (Text, Scene 3D) mount no gallery.
    if (!st.target || !(await trigger.count())) continue;
    checked += 1;
    await trigger.first().click();
    await page.locator(`.hg-preset-popover:not([hidden]) .hg-preset-option[data-preset-id="${st.target.id}"]`).click();
    const after = await page.evaluate((id) => JSON.stringify(window.app.engine.getLayerById(id).params), st.id);
    const applied = JSON.parse(after).preset === st.target.id && after !== st.before;
    const label = await page.locator('#dynamic-controls .hg-preset-trigger-label').first().textContent();
    if (!applied || label !== st.target.name) failures.push(`${type}: ${st.target.id} applied=${applied} label=${label}`);
    // Close any popover/select the click left open before the next algorithm.
    await page.keyboard.press('Escape');
  }
  expect(checked).toBeGreaterThan(30);
  expect(failures).toEqual([]);
});
