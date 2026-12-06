const { test, expect } = require('@playwright/test');

// "Start from algorithm" on the empty-sheet card opens the algorithm picker pane (src/ui/shell/algorithm-picker-pane.js):
// a near-full-window tile grid with a collapsible preview rail. Starting from it adds the layer through the same code
// as Layers > Add Layer > Algorithm Layer (ui.addAlgorithmLayer). Before this pane the card opened a small dropdown
// under the button (#lvl-algo-submenu); those assertions are replaced, not dropped.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-start-page');
    window.app.engine.layers.length = 0;
    window.app.engine.activeLayerId = null;
    window.app.ui.setActiveTool('select');
    window.Vectura.UI.CanvasOnboarding.refresh();
  });
};

const pane = (page) => page.locator('.algo-pane');
const startBtn = (page) => page.locator('#canvas-onboarding [data-onboarding-action="algorithm"]');
const tile = (page, type) => page.locator(`.algo-tile[data-type="${type}"]`).first();
const layerTypes = (page) => page.evaluate(() => window.app.engine.layers.map((l) => l.type));
const openPane = async (page) => {
  await startBtn(page).click();
  await expect(pane(page)).toBeVisible();
  await page.mouse.move(2, 2); // keep a resting mouse off the tiles so hover does not steer the rail
};
const columns = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.algo-grid')).gridTemplateColumns.split(' ').length);

test.use({ viewport: { width: 1440, height: 900 } });

test('Start from algorithm opens the pane with the real tile data', async ({ page }) => {
  await boot(page);
  await expect(startBtn(page)).toContainText('Start from algorithm');
  await openPane(page);
  await expect(page.locator('.algo-pane[role="dialog"]')).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('#algo-picker .algo-title')).toHaveText('Start from an algorithm');
  await expect(startBtn(page)).toHaveAttribute('aria-expanded', 'true');
  const info = await page.evaluate(() => {
    const V = window.Vectura;
    const visible = Object.keys(V.ALGO_DEFAULTS).filter((t) => !V.ALGO_DEFAULTS[t].hidden);
    const t = document.querySelector('.algo-tile[data-type="spiral"]');
    return {
      tiles: new Set([...document.querySelectorAll('.algo-section:not([data-recent]) .algo-tile')].map((x) => x.dataset.type)).size,
      visible: visible.length,
      color: t.style.getPropertyValue('--algo-color'),
      menuColor: V.UI.utils.getAlgoMenuColor('spiral'),
      desc: document.querySelector('.algo-rail-desc').textContent,
    };
  });
  expect(info.tiles).toBe(info.visible);
  expect(info.color).toBe(info.menuColor);
  expect(info.desc.length).toBeGreaterThan(10);
  // The old dropdown is not the picker any more.
  await expect(page.locator('#lvl-algo-submenu')).toBeHidden();
});

test('search filters by label and shows a way out when nothing matches', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await page.locator('.algo-search-input').fill('spir');
  const names = await page.locator('.algo-tile .algo-tile-label').allTextContents();
  expect(names.length).toBeGreaterThan(1);
  names.forEach((n) => expect(n.toLowerCase()).toContain('spir'));
  await page.locator('.algo-search-input').fill('zzzzzz');
  await expect(page.locator('.algo-empty')).toBeVisible();
  await page.locator('.algo-empty .algo-link').click();
  expect(await page.locator('.algo-tile').count()).toBeGreaterThan(40);
});

test('tag filter: OR within a group, AND across groups, removable chips', async ({ page }) => {
  await boot(page);
  await openPane(page);
  const total = async () => new Set(await page.locator('.algo-section:not([data-recent]) .algo-tile').evaluateAll((els) => els.map((e) => e.dataset.type))).size;
  const all = await total();
  const tagsBtn = page.locator('.algo-tags-btn');
  await expect(tagsBtn).toHaveAttribute('aria-expanded', 'false');
  await tagsBtn.click();
  await expect(tagsBtn).toHaveAttribute('aria-expanded', 'true');
  const chip = (name) => page.locator(`.algo-tchip[data-tag="${name}"]`);
  await chip('Organic').click();
  const organic = await total();
  await chip('Nature').click();
  const organicOrNature = await total();
  expect(organic).toBeLessThan(all);
  expect(organicOrNature).toBeGreaterThan(organic); // OR within Intent
  await chip('Tiles').click();
  const withTiles = await total();
  expect(withTiles).toBeLessThan(organicOrNature); // AND across groups
  await expect(page.locator('.algo-tags-badge')).toHaveText('3');
  await expect(page.locator('.algo-active-chip')).toHaveCount(3);
  // Esc closes the popover first and leaves the pane open.
  await page.keyboard.press('Escape');
  await expect(page.locator('.algo-popover')).toBeHidden();
  await expect(pane(page)).toBeVisible();
  await expect(tagsBtn).toBeFocused();
  // Remove a chip, then Clear all.
  await page.locator('.algo-active-chip[data-tag="Tiles"] .algo-active-x').click();
  expect(await total()).toBe(organicOrNature);
  await page.locator('.algo-active .algo-link').click();
  expect(await total()).toBe(all);
  await expect(page.locator('.algo-active')).toBeHidden();
});

test('the Preview toggle collapses the rail: 5 columns become 7, one click then starts', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await expect(page.locator('.algo-mode')).toHaveText('Click to preview · double-click to start');
  expect(await columns(page)).toBe(5);
  await page.locator('.algo-toggle[aria-controls$="-rail"]').first().click();
  await expect(page.locator('.algo-pane')).toHaveClass(/is-rail-closed/);
  await expect(page.locator('.algo-mode')).toHaveText('Click to start');
  await page.waitForTimeout(400);
  expect(await columns(page)).toBe(7);
  const railW = await page.locator('.algo-rail').evaluate((el) => el.getBoundingClientRect().width);
  expect(railW).toBeLessThan(50);
  // Collapsed: a single click starts, through the same add path as the Add Layer menu.
  await tile(page, 'truchet').click();
  expect(await layerTypes(page)).toEqual(['truchet']);
  await expect(pane(page)).toBeHidden();
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeHidden();
  // One undo removes the added layer and brings the card back.
  await page.evaluate(() => { window.app.undo(); window.Vectura.UI.CanvasOnboarding.refresh(); });
  expect(await layerTypes(page)).toEqual([]);
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeVisible();
});

test('rail open: click selects and updates the rail, double-click starts', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'boids').click();
  expect(await layerTypes(page)).toEqual([]);
  await expect(page.locator('.algo-rail-name')).toHaveText(/Boids/);
  await expect(tile(page, 'boids')).toHaveAttribute('aria-pressed', 'true');
  await tile(page, 'spiral').dblclick();
  expect(await layerTypes(page)).toEqual(['spiral']);
  const after = await page.evaluate(() => ({
    selected: window.app.renderer.selectedLayerId || (window.app.renderer.selectedLayerIds && [...window.app.renderer.selectedLayerIds][0]),
    firstId: window.app.engine.layers[0] && window.app.engine.layers[0].id,
  }));
  expect(after.selected).toBe(after.firstId);
  await expect(pane(page)).toBeHidden();
});

test('the Start button and the keyboard start the selected algorithm', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'rings').click();
  await page.locator('.algo-start-btn').click();
  expect(await layerTypes(page)).toEqual(['rings']);

  await page.evaluate(() => { window.app.engine.layers.length = 0; window.app.engine.activeLayerId = null; window.Vectura.UI.CanvasOnboarding.refresh(); });
  await startBtn(page).focus();
  await page.keyboard.press('Enter');
  await expect(pane(page)).toBeVisible();
  const first = await page.evaluate(() => window.Vectura.UI.AlgorithmPickerPane._state.sel);
  await page.keyboard.press('ArrowDown'); // from the search box: moves the selection down one grid row
  const second = await page.evaluate(() => window.Vectura.UI.AlgorithmPickerPane._state.sel);
  expect(second).not.toBe(first);
  await page.keyboard.press('ArrowRight');
  const third = await page.evaluate(() => window.Vectura.UI.AlgorithmPickerPane._state.sel);
  expect(third).not.toBe(second);
  await page.keyboard.press('Enter');
  expect(await layerTypes(page)).toEqual([third]);
  await expect(pane(page)).toBeHidden();
});

test('a starter look starts the layer from that saved preset', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'spiral').click();
  const look = await page.evaluate(() => {
    const p = window.Vectura.UI.AlgorithmPickerPane.helpers.starterLooks('spiral');
    return { ids: p.map((x) => x.id), first: p[0] };
  });
  expect(look.ids.length).toBe(3);
  await expect(page.locator('.algo-look')).toHaveCount(3);
  await page.locator(`.algo-look[data-preset="${look.ids[0]}"]`).click();
  const layer = await page.evaluate(() => {
    const l = window.app.engine.layers[0];
    return { type: l.type, params: l.params, preset: l.params.preset };
  });
  expect(layer.type).toBe('spiral');
  expect(layer.preset).toBe(look.ids[0]);
  // Every plain (number, string, boolean) preset value is on the layer; transform keys are kept by the applier.
  const skip = new Set(['posX', 'posY', 'scaleX', 'scaleY', 'rotation', 'smoothing', 'simplify', 'curves', 'seed']);
  const checked = Object.keys(look.first.params).filter((k) => !skip.has(k) && ['number', 'string', 'boolean'].includes(typeof look.first.params[k]));
  expect(checked.length).toBeGreaterThan(0);
  checked.forEach((k) => expect(layer.params[k], k).toBe(look.first.params[k]));
  // The layer takes the seed the thumbnail was drawn with (the renderer pins the preset's seed, or 1).
  const thumbSeed = Number.isFinite(Number(look.first.params.seed)) ? Number(look.first.params.seed) : 1;
  const seedOnLayer = await page.evaluate(() => window.app.engine.layers[0].params.seed);
  expect(seedOnLayer).toBe(thumbSeed);
  // The starter look is part of the same undo step as the layer.
  await page.evaluate(() => { window.app.undo(); window.Vectura.UI.CanvasOnboarding.refresh(); });
  expect(await layerTypes(page)).toEqual([]);
});

test('an algorithm with no saved presets shows no Starter looks section', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'pattern').click();
  await expect(page.locator('.algo-rail-name')).toHaveText('Pattern');
  await expect(page.locator('.algo-looks')).toHaveCount(0);
  await expect(page.locator('.algo-rail-looks')).toHaveCount(0);
});

test('recently used algorithms head the grid next time', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'truchet').dblclick();
  await page.evaluate(() => { window.app.engine.layers.length = 0; window.app.engine.activeLayerId = null; window.Vectura.UI.CanvasOnboarding.refresh(); });
  await startBtn(page).click();
  await expect(page.locator('.algo-section[data-recent] .algo-tile[data-type="truchet"]')).toBeVisible();
  expect(await page.evaluate(() => window.Vectura.SETTINGS.recentAlgorithms)).toEqual(['truchet']);
});

test('Esc closes the pane, adds nothing and returns focus to the card button; so does the close button and the scrim', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await page.keyboard.press('Escape');
  await expect(pane(page)).toBeHidden();
  await expect(startBtn(page)).toBeFocused();
  await expect(startBtn(page)).toHaveAttribute('aria-expanded', 'false');
  expect(await layerTypes(page)).toEqual([]);
  await expect(page.locator('#canvas-onboarding .canvas-onboarding-card')).toBeVisible();

  await openPane(page);
  await page.locator('.algo-close').click();
  await expect(pane(page)).toBeHidden();
  await expect(startBtn(page)).toBeFocused();

  await openPane(page);
  await page.mouse.click(10, 450); // the scrim outside the pane
  await expect(pane(page)).toBeHidden();
  expect(await layerTypes(page)).toEqual([]);
});

test('focus stays inside the pane while it is open', async ({ page }) => {
  await boot(page);
  await openPane(page);
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.algo-pane'))).toBe(true);
  }
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.algo-pane'))).toBe(true);
  }
});

test('geometry: the collapsed Preview label is centred in its strip, the Start text is centred in its button', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'spiral').click();
  const startGeo = await page.evaluate(() => {
    const btn = document.querySelector('.algo-start-btn');
    const text = btn.querySelector('.algo-start-label').firstChild;
    const range = document.createRange();
    range.selectNodeContents(text);
    const t = range.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    return { dx: (t.left + t.width / 2) - (b.left + b.width / 2), dy: (t.top + t.height / 2) - (b.top + b.height / 2), name: btn.textContent };
  });
  expect(startGeo.name).toContain('Start with Spiral');
  expect(Math.abs(startGeo.dx)).toBeLessThanOrEqual(2);
  expect(Math.abs(startGeo.dy)).toBeLessThanOrEqual(2);

  await page.locator('.algo-edge').click();
  await page.waitForTimeout(450);
  const stripGeo = await page.evaluate(() => {
    const rail = document.querySelector('.algo-rail').getBoundingClientRect();
    const label = document.querySelector('.algo-rail-strip-label');
    const l = label.getBoundingClientRect();
    return {
      text: label.textContent,
      dx: (l.left + l.width / 2) - (rail.left + rail.width / 2),
      dy: (l.top + l.height / 2) - (rail.top + rail.height / 2),
      visible: getComputedStyle(label).visibility,
    };
  });
  expect(stripGeo.text).toBe('Preview');
  expect(stripGeo.visible).toBe('visible');
  expect(Math.abs(stripGeo.dx)).toBeLessThanOrEqual(2);
  expect(Math.abs(stripGeo.dy)).toBeLessThanOrEqual(2);
});

test('lazy previews: a tile shows its icon at once and a real render when it scrolls in; the pane never waits on renders', async ({ page }) => {
  await boot(page);
  const t0 = Date.now();
  await openPane(page);
  expect(Date.now() - t0).toBeLessThan(3000);
  await expect(page.locator('.algo-tile[data-type="aperiodic"] .algo-tile-art-ico')).toBeAttached();
  await expect(page.locator('.algo-tile[data-type="aperiodic"] img')).toBeAttached({ timeout: 15000 });
});

test.describe('narrow window', () => {
  test.use({ viewport: { width: 820, height: 900 } });
  test('the rail starts collapsed under 1000px and one click starts', async ({ page }) => {
    await boot(page);
    await openPane(page);
    await expect(page.locator('.algo-pane')).toHaveClass(/is-rail-closed/);
    await tile(page, 'flowfield').click();
    expect(await layerTypes(page)).toEqual(['flowfield']);
  });
});

test('rail Start uses the seed of the default thumbnail (1)', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await tile(page, 'rings').click();
  await page.locator('.algo-start-btn').click();
  expect(await page.evaluate(() => window.app.engine.layers[0].params.seed)).toBe(1);
});

test('previews are drawn in the algorithm colour on the dark ground; heavy and dot-style algorithms get a picture too', async ({ page }) => {
  await boot(page);
  await openPane(page);
  const art = (type) => page.locator(`.algo-tile[data-type="${type}"] .algo-tile-art`);
  await expect(art('aperiodic')).toHaveAttribute('data-preview', 'ready', { timeout: 20000 });
  const check = await page.evaluate(async () => {
    const img = document.querySelector('.algo-tile[data-type="aperiodic"] .algo-tile-art img');
    const text = await (await fetch(img.src)).text();
    const color = Vectura.UI.utils.getAlgoMenuColor('aperiodic');
    return { hasInk: text.toLowerCase().includes(color.toLowerCase()), pen: /#111111/i.test(text), ground: /<svg\b[^>]*>\s*<rect/.test(text), bg: getComputedStyle(document.querySelector('.algo-tile[data-type="aperiodic"] .algo-tile-art')).backgroundColor,
      uiBg: getComputedStyle(document.querySelector('.algo-pane')).getPropertyValue('--ui-bg') };
  });
  expect(check.hasInk).toBe(true);
  expect(check.pen).toBe(false);
  expect(check.ground).toBe(false);
  // Heavy (Flowfield has a shipped picture) and Phylla (its default draws only zero-length dots, so a saved look stands in).
  await expect(art('flowfield')).toHaveAttribute('data-preview', 'ready', { timeout: 60000 });
  await page.locator('.algo-scroll').evaluate((el) => { el.scrollTop = 600; });
  await expect(art('phylla')).toHaveAttribute('data-preview', 'ready', { timeout: 60000 });
});

test('open and close five times leaves one pane at most, and Esc after close does nothing', async ({ page }) => {
  await boot(page);
  for (let i = 0; i < 5; i += 1) {
    await startBtn(page).click();
    await expect(pane(page)).toBeVisible();
    expect(await page.locator('.algo-pane').count()).toBe(1);
    await page.keyboard.press('Escape');
    await expect(pane(page)).toHaveCount(0);
  }
  expect(await page.locator('#algo-picker').count()).toBe(0);
  expect(await page.evaluate(() => document.querySelectorAll('[inert]').length)).toBe(0);
  await startBtn(page).focus();
  await page.keyboard.press('Escape');
  await expect(startBtn(page)).toBeFocused();
  expect(await layerTypes(page)).toEqual([]);
});

test('the page behind the pane is inert while it is open', async ({ page }) => {
  await boot(page);
  await openPane(page);
  expect(await page.evaluate(() => document.querySelectorAll('body > [inert]').length)).toBeGreaterThan(0);
  await expect(page.locator('#algo-picker')).not.toHaveAttribute('inert', /.*/);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.querySelectorAll('[inert]').length)).toBe(0);
});

test('category buttons are toggle buttons (aria-pressed) and Tags announces a dialog', async ({ page }) => {
  await boot(page);
  await openPane(page);
  await expect(page.locator('.algo-tab[data-category="All"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.algo-tab[data-category="3D"]').click();
  await expect(page.locator('.algo-tab[data-category="3D"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.algo-tab[data-category="All"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.algo-tags-btn')).toHaveAttribute('aria-haspopup', 'dialog');
  await page.locator('.algo-tags-btn').click();
  await page.locator('.algo-search-input').focus(); // focus leaves the popover
  await expect(page.locator('.algo-popover')).toBeHidden();
});
