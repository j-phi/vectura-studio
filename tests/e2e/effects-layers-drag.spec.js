const { test, expect } = require('@playwright/test');

// Layer Effects: Layers-panel rows and the single drag controller (spec 5.3, behaviors 2-11, 15).
// Real input only: page.mouse with steps, page.keyboard Alt before / during / after the drag.

test.use({ viewport: { width: 1600, height: 900 } });

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  return page.evaluate(() => {
    const e = window.app.engine;
    const a = e.addLayer('harmonograph');
    const s = e.addLayer('spirograph');
    e.getLayerById(a).name = 'Harmonograph 01';
    e.getLayerById(s).name = 'Spirograph 02';
    const fx = window.app.ui.effects;
    ['ripple', 'jitter', 'twist'].forEach((t) => fx.run('add', { type: t, ownerIds: [a], focus: false }));
    e.activeLayerId = s;
    window.app.renderer.setSelection([s], s);
    window.app.ui.renderLayers();
    return { a, s };
  });
};

const center = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const names = (page, id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.map((e) => e.type), id);
const rowOf = (page, id) => page.locator(`#layer-list [data-lvl-id="${id}"]`);
const badge = (page, id) => page.locator(`#layer-list [data-lvl-id="${id}"] .l6-fx`);
const label = (page) => page.evaluate(() => { const n = document.querySelector('#layer-list [data-drop]'); return n ? n.getAttribute('data-drop') : null; });
const startDrag = async (page, from, to) => {
  const p = await center(from);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 6, p.y + 8, { steps: 3 });
  const q = await center(to);
  await page.mouse.move(q.x, q.y, { steps: 10 });
  return q;
};

test('alt held before pointerdown: badge onto a layer row copies', async ({ page }) => {
  const { a, s } = await boot(page);
  await page.keyboard.down('Alt');
  await startDrag(page, badge(page, a), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Copy effects');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await names(page, s)).toEqual(['ripple', 'jitter', 'twist']);
  expect(await names(page, a)).toEqual(['ripple', 'jitter', 'twist']);
});

test('alt-drag onto the hint row copies (spec 5.1 regression)', async ({ page }) => {
  const { a, s } = await boot(page);
  await page.keyboard.down('Alt');
  await startDrag(page, badge(page, a), page.locator('#layer-list [data-fx-hint]'));
  await expect.poll(() => label(page)).toBe('Copy effects');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await names(page, s)).toHaveLength(3);
  expect(await names(page, a)).toHaveLength(3);
});

test('dropping on a layer that has effects warns "replace N" and replaces', async ({ page }) => {
  const { a, s } = await boot(page);
  await page.evaluate((id) => window.app.ui.effects.run('add', { type: 'taper', ownerIds: [id], focus: false }), s);
  await page.keyboard.down('Alt');
  await startDrag(page, badge(page, a), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Copy · replace 1 effect');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await names(page, s)).toEqual(['ripple', 'jitter', 'twist']);
});

test('alt pressed mid-drag flips the label within 100 ms; release flips back; drop moves', async ({ page }) => {
  const { a, s } = await boot(page);
  await startDrag(page, badge(page, a), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Move effects');
  await page.keyboard.down('Alt');
  await page.waitForTimeout(100);
  expect(await label(page)).toBe('Copy effects');
  await page.keyboard.up('Alt');
  await page.waitForTimeout(100);
  expect(await label(page)).toBe('Move effects');
  await page.mouse.up();
  expect(await names(page, a)).toEqual([]);
  expect(await names(page, s)).toHaveLength(3);
  await expect(badge(page, a)).toHaveCount(0);
});

test('release outside the list cancels, and Esc cancels; the next drag works', async ({ page }) => {
  const { a, s } = await boot(page);
  const b = await center(badge(page, a));
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(700, 400, { steps: 12 });
  await page.mouse.up();
  expect(await names(page, a)).toHaveLength(3);
  expect(await page.locator('.fx-ghost-chip').count()).toBe(0);
  await startDrag(page, badge(page, a), rowOf(page, s));
  await page.keyboard.press('Escape');
  expect(await page.locator('.fx-ghost-chip').count()).toBe(0);
  await page.mouse.up();
  expect(await names(page, s)).toHaveLength(0);
  await startDrag(page, badge(page, a), rowOf(page, s));
  await page.mouse.up();
  expect(await names(page, s)).toHaveLength(3);
});

test('one effect row: move, alt copy, and Copy instead + one Undo', async ({ page }) => {
  const { a, s } = await boot(page);
  await startDrag(page, page.locator(`#layer-list [data-drop-layer="${a}"][data-type="ripple"]`), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Move Ripple');
  await page.mouse.up();
  expect(await names(page, s)).toEqual(['ripple']);
  expect(await names(page, a)).toEqual(['jitter', 'twist']);
  await page.locator('[data-toast-act="copy-instead"]').click();
  expect(await names(page, s)).toEqual(['ripple']);
  expect(await names(page, a)).toEqual(['ripple', 'jitter', 'twist']);
  await page.evaluate(() => window.app.undo());
  expect(await names(page, a)).toEqual(['ripple', 'jitter', 'twist']);
  expect(await names(page, s)).toEqual([]);
});

test('alt-drag of one effect row copies only that effect', async ({ page }) => {
  const { a, s } = await boot(page);
  await page.keyboard.down('Alt');
  await startDrag(page, page.locator(`#layer-list [data-drop-layer="${a}"][data-type="jitter"]`), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Copy Jitter');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await names(page, s)).toEqual(['jitter']);
  expect(await names(page, a)).toHaveLength(3);
});

test('effect row onto a group becomes a group effect', async ({ page }) => {
  const { a, s } = await boot(page);
  const g = await page.evaluate(({ a, s }) => {
    const r = window.app.renderer;
    r.setSelection([a, s], a);
    window.app.ui.groupSelection();
    const grp = window.app.engine.layers.find((l) => l.isGroup);
    window.app.engine.getLayerById(s).effects = [];
    return grp.id;
  }, { a, s });
  await page.evaluate(() => window.app.ui.renderLayers());
  await startDrag(page, page.locator(`#layer-list [data-drop-layer="${a}"][data-type="ripple"]`), rowOf(page, g));
  await page.mouse.up();
  expect(await names(page, g)).toEqual(['ripple']);
});

test('reorder within a layer by dragging a row onto another row', async ({ page }) => {
  const { a } = await boot(page);
  const row = (t) => page.locator(`#layer-list [data-drop-layer="${a}"][data-type="${t}"]`);
  const p = await center(row('twist'));
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y - 8, { steps: 3 });
  const r = await row('ripple').boundingBox();
  await page.mouse.move(r.x + 40, r.y + 3, { steps: 10 });
  await expect.poll(() => label(page)).toBe('Move here');
  await page.mouse.up();
  expect(await names(page, a)).toEqual(['twist', 'ripple', 'jitter']);
  await expect(page.locator(`#layer-list [data-drop-layer="${a}"].l6-fxr`).first()).toHaveAttribute('data-type', 'twist');
});

test('locked target shows "Layer is locked" and does nothing', async ({ page }) => {
  const { a, s } = await boot(page);
  await page.evaluate((id) => { window.app.ui.layerLockedIds.add(id); window.app.ui.renderLayers(); }, s);
  await startDrag(page, badge(page, a), rowOf(page, s));
  await expect.poll(() => label(page)).toBe('Layer is locked');
  await page.mouse.up();
  expect(await names(page, s)).toEqual([]);
  expect(await names(page, a)).toHaveLength(3);
});

test('badge click collapses, eye toggles, row click focuses the effect', async ({ page }) => {
  const { a } = await boot(page);
  const ev = await page.evaluate(() => { window.__ev = []; window.addEventListener('vectura:effect-focus', (e) => window.__ev.push(e.detail)); });
  await page.locator(`#layer-list [data-drop-layer="${a}"][data-type="jitter"] .l6-eye`).click();
  expect(await page.evaluate((i) => window.app.engine.getLayerById(i).effects[1].enabled, a)).toBe(false);
  await page.locator(`#layer-list [data-drop-layer="${a}"][data-type="twist"] .nm`).click();
  expect(await page.evaluate(() => window.__ev.length)).toBeGreaterThan(0);
  await badge(page, a).click();
  await expect(page.locator('#layer-list .l6-fxr')).toHaveCount(0);
  expect(await page.evaluate((i) => window.app.engine.getLayerById(i).effectsCollapsed, a)).toBe(true);
});

test('page not focused: iframe parent input focused, alt-drag still copies; plain drag after moves', async ({ page, baseURL }) => {
  await page.route('**/__parent.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<input id="p" /><iframe id="f" src="/" style="width:1600px;height:850px;border:0"></iframe>',
  }));
  await page.goto('/__parent.html');
  const frame = page.frameLocator('#f');
  const f = page.frame({ url: /\/$/ }) || page.frames()[1];
  await f.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  const { a, s } = await f.evaluate(() => {
    const e = window.app.engine;
    const a = e.addLayer('harmonograph');
    const s = e.addLayer('spirograph');
    ['ripple', 'jitter', 'twist'].forEach((t) => window.app.ui.effects.run('add', { type: t, ownerIds: [a], focus: false }));
    e.activeLayerId = s; window.app.renderer.setSelection([s], s); window.app.ui.renderLayers();
    return { a, s };
  });
  await page.locator('#p').focus();
  await page.keyboard.down('Alt');
  const bb = await frame.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).boundingBox();
  const rb = await frame.locator(`#layer-list [data-lvl-id="${s}"]`).boundingBox();
  await page.mouse.move(bb.x + 5, bb.y + 5);
  await page.mouse.down();
  await page.mouse.move(bb.x, bb.y + 12, { steps: 3 });
  await page.mouse.move(rb.x + 60, rb.y + 8, { steps: 10 });
  await expect.poll(() => f.evaluate(() => { const n = document.querySelector('#layer-list [data-drop]'); return n && n.getAttribute('data-drop'); })).toBe('Copy effects');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await f.evaluate((i) => window.app.engine.getLayerById(i).effects.length, s)).toBe(3);
  // a plain drag afterwards must MOVE (no sticky Alt)
  await f.evaluate((i) => { window.app.engine.getLayerById(i).effects = []; window.app.ui.renderLayers(); }, s);
  const bb2 = await frame.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`).boundingBox();
  const rb2 = await frame.locator(`#layer-list [data-lvl-id="${s}"]`).boundingBox();
  await page.mouse.move(bb2.x + 5, bb2.y + 5);
  await page.mouse.down();
  await page.mouse.move(bb2.x, bb2.y + 12, { steps: 3 });
  await page.mouse.move(rb2.x + 60, rb2.y + 8, { steps: 10 });
  await expect.poll(() => f.evaluate(() => { const n = document.querySelector('#layer-list [data-drop]'); return n && n.getAttribute('data-drop'); })).toBe('Move effects');
  await page.mouse.up();
  expect(await f.evaluate((i) => window.app.engine.getLayerById(i).effects.length, a)).toBe(0);
});

test('right-click on the badge, Effects row and an effect row opens the fx menus', async ({ page }) => {
  const { a } = await boot(page);
  const targets = [
    page.locator(`#layer-list [data-lvl-id="${a}"] .l6-fx`),
    page.locator(`#layer-list [data-fx-subrow][data-drop-layer="${a}"]`),
    page.locator(`#layer-list [data-drop-layer="${a}"][data-type="ripple"]`),
  ];
  for (const t of targets) {
    await t.click({ button: 'right' });
    await expect(page.locator('[role="menu"] [data-cmd]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="menu"] [data-cmd]').first()).toBeHidden();
  }
});
