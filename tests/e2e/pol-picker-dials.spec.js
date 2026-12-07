const { test, expect } = require('@playwright/test');

// layer-effects W5 (POL), by real input:
//  - the type picker header (step label, title, Cancel) stays visible while the picker scrolls: Mirror Change
//    type, an effect's Change type, the Noise type picker;
//  - the last legacy angle dials (pendulum Phase, Petalis shading Hatch Angle) are the shared DialSlider:
//    a mouse drag turns them and commits one undoable value, and the face is at least 44 px.
test.use({ viewport: { width: 1300, height: 560 } });

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
};
const addLayer = (page, type, params = {}) => page.evaluate(({ type, params }) => {
  const e = window.app.engine;
  const id = e.addLayer(type);
  Object.assign(e.getLayerById(id).params, params);
  e.activeLayerId = id;
  window.app.renderer.setSelection([id], id);
  window.app.ui.renderLayers();
  window.app.ui.buildControls();
  return id;
}, { type, params });

// Wheel the left pane by 700 px and report where the picker header ended up relative to the sticky tab bar.
const headerAfterWheel = async (page, hdrSel) => {
  await page.locator(hdrSel).first().scrollIntoViewIfNeeded();
  const box = await page.locator('#left-panel-content').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(250);
  return page.evaluate((sel) => {
    const hdr = document.querySelector(sel);
    const tabs = document.querySelector('#left-tabs');
    const r = hdr.getBoundingClientRect();
    const t = tabs && !tabs.hidden ? tabs.getBoundingClientRect() : { bottom: document.querySelector('#left-panel-content').getBoundingClientRect().top };
    const hit = document.elementFromPoint(r.left + 8, r.top + r.height / 2);
    return { top: Math.round(r.top), tabsBottom: Math.round(t.bottom), hitInside: !!(hit && hdr.contains(hit)), hasCancel: !!hdr.querySelector('[data-act="picker-cancel"]'), hasStep: !!hdr.querySelector('.vx-step-tag') };
  }, hdrSel);
};
const expectPinned = (r) => {
  expect(Math.abs(r.top - r.tabsBottom)).toBeLessThanOrEqual(1);
  expect(r.hitInside).toBe(true);
  expect(r.hasCancel && r.hasStep).toBe(true);
};

test('Mirror Change type: the picker header stays pinned under the tab bar while scrolled', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const e = window.app.engine; const a = e.addLayer('wavetable'); e.activeLayerId = a; window.app.renderer.setSelection([a], a);
    window.app.ui.effects.run('add', { ownerIds: [a], type: 'mirror', subtype: 'line' });
    window.app.ui.renderLayers(); window.app.ui.buildControls();
  });
  await page.locator('.fx-mirror-panel [data-act="change-type"]').click();
  expectPinned(await headerAfterWheel(page, '.fx-mirror-panel .vx-editor-hdr.is-picker'));
});

test('an effect Change type picker header stays pinned', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const e = window.app.engine; const a = e.addLayer('wavetable'); e.activeLayerId = a; window.app.renderer.setSelection([a], a);
    const r = window.app.ui.effects.run('add', { ownerIds: [a], type: 'ripple' });
    window.app.ui.effects.focusEffect(a, r.added[0].effectId, { flash: false });
    window.app.ui.renderLayers(); window.app.ui.buildControls();
  });
  await page.locator('.fx-tab .fx-editor [data-act="change-type"]:visible').first().click();
  expectPinned(await headerAfterWheel(page, '.fx-tab .fx-editor .vx-editor-hdr.is-picker'));
});

test('the Noise type picker header stays pinned', async ({ page }) => {
  await boot(page);
  await addLayer(page, 'wavetable');
  await page.locator('[data-noise-type-trigger]:visible').first().click();
  expectPinned(await headerAfterWheel(page, '#dynamic-controls .fx-noise-picker .vx-editor-hdr.is-picker'));
});

const param = (page, id, fn) => page.evaluate(({ id, fn }) => new Function('l', `return ${fn}`)(window.app.engine.getLayerById(id)), { id, fn });
const turnDial = async (page, dial, [dx, dy] = [14, 0]) => {
  await dial.scrollIntoViewIfNeeded();
  const b = await dial.boundingBox();
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  const cx = b.x + b.width / 2; const cy = b.y + b.height / 2;
  await page.mouse.move(cx, cy - 14);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 5 });
  await page.mouse.up();
};

test('a pendulum Phase dial turns by mouse and commits one undoable value', async ({ page }) => {
  await boot(page);
  const id = await addLayer(page, 'harmonograph');
  await page.evaluate(() => { document.querySelectorAll('.pendulum-advanced').forEach((d) => { d.open = true; }); });
  const dial = page.locator('#dynamic-controls .pendulum-card .mp-dial[data-dial-param="phaseX"]').first();
  const before = await param(page, id, 'l.params.pendulums[0].phaseX');
  const hist = await page.evaluate(() => window.app.history.length);
  // Phase X starts at 90 (east); drag the pin from 12 o'clock to the 45 degree point, so the value must move off 90.
  await turnDial(page, dial, [10, -10]);
  await expect.poll(() => param(page, id, 'l.params.pendulums[0].phaseX')).not.toBe(before);
  const after = await param(page, id, 'l.params.pendulums[0].phaseX');
  expect(after).toBeGreaterThan(20); expect(after).toBeLessThan(70);
  expect(await page.evaluate(() => window.app.history.length)).toBe(hist + 1);
  await page.evaluate(() => window.app.undo());
  await expect.poll(() => param(page, id, 'l.params.pendulums[0].phaseX')).toBe(before);
});

test('a Petal Designer shading Hatch Angle dial turns by mouse (range gauge) and the value lands in the layer', async ({ page }) => {
  await boot(page);
  const id = await addLayer(page, 'petalisDesigner');
  await page.evaluate((id) => window.app.ui.openPetalDesigner({ layer: window.app.engine.getLayerById(id), fromInline: true }), id);
  await page.waitForSelector('#petal-designer-window');
  await page.waitForTimeout(400);
  await page.locator('#petal-designer-window [data-petal-shading-add]').click();
  const dial = page.locator('#petal-designer-window .mp-dial[data-dial-param="angle"]').first();
  await expect(dial).toBeVisible();
  const before = await dial.getAttribute('aria-valuenow');
  await turnDial(page, dial);
  await expect.poll(() => dial.getAttribute('aria-valuenow')).not.toBe(before);
  expect(Number(await dial.getAttribute('aria-valuenow'))).toBeGreaterThan(30);
  expect(Number(await dial.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(90);
});
