const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { extractElements, resample } = require('../helpers/svg-geometry-compare');

// Layer Effects W5/5C: File > Export SVG carries layer effects and group effects (Mirror groups
// included), and Hide all effects exports the base drawing with a warning in the export dialog.
// Real input only: menu clicks and the dialog's Export button; the download is the real file.
test.use({ viewport: { width: 1600, height: 900 } });

const boot = async (page) => {
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/cdn\.tailwindcss\.com should not be used in production/.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  return problems;
};

// Two harmonograph layers: A carries a layer Ripple, A + B sit in a Mirror group that also has a group Twist.
const build = (page) => page.evaluate(() => {
  const { engine, ui, renderer } = window.app;
  const a = engine.addLayer('harmonograph');
  const b = engine.addLayer('spirograph');
  ui.effects.run('add', { type: 'ripple', ownerIds: [a], focus: false });
  engine.activeLayerId = a;
  const res = ui.effects.run('add', { type: 'mirror', ownerIds: [a, b], focus: false });
  const gid = res && res.groupId;
  ui.effects.run('add', { type: 'twist', ownerIds: [gid], focus: false });
  renderer.setSelection([a], a);
  ui.renderLayers();
  return { a, b, gid, groupEffects: engine.getLayerById(gid).effects.map((e) => e.type) };
});

// File > Export SVG... > Export, returning the downloaded SVG and whether the dialog warned.
const exportSvg = async (page) => {
  await page.locator('#btn-menu-file').click();
  await page.locator('#btn-export').click();
  const warn = page.locator('#export-fx-warning');
  await expect(page.locator('#export-modal-submit')).toBeVisible();
  const warned = await warn.isVisible();
  const warnText = warned ? (await warn.textContent()) : '';
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-modal-submit').click()]);
  const svg = fs.readFileSync(await download.path(), 'utf8');
  await page.waitForFunction(() => !(window.app.ui.exportModalState && window.app.ui.exportModalState.isOpen));
  return { svg, warned, warnText };
};

const shapes = (svg) => [...svg.matchAll(/<path\b[^>]*?\bd="([^"]+)"/g)].map((m) => m[1]);
// Same drawing, ignoring vertex spelling: every element arc-length resampled, compared in draw order.
const drawing = (svg) => extractElements(svg).map((e) => resample(e.points, 32));
const worstGap = (a, b) => {
  const A = drawing(a); const B = drawing(b);
  if (A.length !== B.length) return Infinity;
  let worst = 0;
  A.forEach((pa, i) => pa.forEach((p, k) => { worst = Math.max(worst, Math.hypot(p.x - B[i][k].x, p.y - B[i][k].y)); }));
  return worst;
};
const num = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
const extent = (list) => {
  const v = list.flatMap(num);
  return { n: list.length, sum: v.reduce((s, x) => s + x, 0) };
};

test('SVG export includes layer effects, group effects and the Mirror group', async ({ page }) => {
  const problems = await boot(page);
  const ids = await build(page);
  expect(ids.groupEffects).toEqual(['mirror', 'twist']);
  const full = await exportSvg(page);
  expect(full.warned).toBe(false);

  // Oracle 1: the same document with the group's effects off. The Mirror doubles the ink and the Twist moves it.
  await page.evaluate(({ gid }) => { window.app.engine.getLayerById(gid).effectsEnabled = false; window.app.regen(); }, ids);
  const noGroup = await exportSvg(page);
  expect(shapes(full.svg).length).toBeGreaterThan(shapes(noGroup.svg).length);
  expect(shapes(full.svg).length).toBeGreaterThanOrEqual(2 * 2 - 1); // both layers drew, mirrored
  await page.evaluate(({ gid }) => { window.app.engine.getLayerById(gid).effectsEnabled = true; window.app.regen(); }, ids);

  // Oracle 2: the layer Ripple. Without it the (otherwise identical) export has different geometry.
  await page.evaluate(({ a }) => { window.app.engine.getLayerById(a).effectsEnabled = false; window.app.regen(); }, ids);
  const noRipple = await exportSvg(page);
  expect(extent(shapes(noRipple.svg))).not.toEqual(extent(shapes(full.svg)));
  await page.evaluate(({ a }) => { window.app.engine.getLayerById(a).effectsEnabled = true; window.app.regen(); }, ids);

  // The export is deterministic: exporting again gives the same drawing.
  const again = await exportSvg(page);
  expect(shapes(again.svg)).toEqual(shapes(full.svg));
  expect(problems).toEqual([]);
});

// layer: Ripple + Twist on one layer. group: the Mirror group + group Twist fixture above.
for (const scope of ['layer', 'group']) {
  test(`Hide all effects (${scope} effects): the export equals the no-effects export and the dialog says so`, async ({ page }) => {
    const problems = await boot(page);
    const ids = scope === 'group' ? await build(page) : await page.evaluate(() => {
      const { engine, ui } = window.app;
      const a = engine.addLayer('harmonograph');
      ['ripple', 'twist'].forEach((t) => ui.effects.run('add', { type: t, ownerIds: [a], focus: false }));
      window.app.ui.renderLayers();
      return { a, gid: null };
    });
    const withFx = await exportSvg(page);
    expect(withFx.warned).toBe(false);

    await page.evaluate(() => window.app.ui.effects.run('hide-all', { on: true }));
    await expect(page.locator('#fx-hidden-chip')).toBeVisible();
    const hidden = await exportSvg(page);
    expect(hidden.warned).toBe(true);
    expect(hidden.warnText).toContain('Effects are hidden');
    expect(shapes(hidden.svg)).not.toEqual(shapes(withFx.svg));

    // Remove every effect for real (not hidden): the export is the same document as the hidden one.
    await page.evaluate(({ a, gid }) => {
      const e = window.app.engine;
      e.getLayerById(a).effects = [];
      if (gid) e.getLayerById(gid).effects = [];
      e.setEffectsHidden(false);
      e.generate(a); e.computeAllDisplayGeometry();
      window.app.regen();
    }, ids);
    const bare = await exportSvg(page);
    expect(bare.warned).toBe(false);
    expect(shapes(bare.svg).length).toBeGreaterThan(0);
    expect(worstGap(hidden.svg, bare.svg)).toBeLessThanOrEqual(0.01);
    expect(problems).toEqual([]);
  });
}
