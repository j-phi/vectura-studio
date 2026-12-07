const { test, expect } = require('@playwright/test');

// A quick click on a noise row's drag bar collapses / expands that noise; a real drag still reorders and never
// toggles. Real mouse, keyboard and touch input on a wavetable Source rack and on a Noise displace effect rack.

test.use({ viewport: { width: 1600, height: 2400 } });

const bootSource = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const eng = window.app.engine;
    eng.activeLayerId = eng.addLayer('wavetable');
    const l = eng.getActiveLayer();
    const n = l.params.noises;
    n.push({ ...JSON.parse(JSON.stringify(n[0])), id: 'noise-2' });
    window.app.ui.storeLayerParams(l);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  await page.waitForTimeout(400);
  return { root: '#left-panel-content', ids: () => page.evaluate(() => window.app.engine.getActiveLayer().params.noises.map((n) => n.id)) };
};

const bootEffect = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('harmonograph');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  await page.click('#fx-tab-effects');
  await page.click('#left-section-effects .vx-stack-add');
  await page.click('.fx-add-item:text-is("Noise displace")');
  await page.locator('#left-section-effects .noise-add').click();
  await expect(page.locator('#left-section-effects .fx-noise-rack .noise-card')).toHaveCount(2);
  return { root: '#left-section-effects .fx-noise-rack', ids: () => page.evaluate(() => window.app.engine.getActiveLayer().effects[0].params.noises.map((n) => n.id)) };
};

const CASES = [['wavetable Source rack', bootSource], ['Noise displace effect rack', bootEffect]];

const center = async (loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const collapsed = (page, root, i) => page.locator(`${root} .noise-card`).nth(i).evaluate((c) => c.classList.contains('is-collapsed'));

for (const [name, boot] of CASES) {
  test.describe(name, () => {
    test('quick click on the drag bar toggles that noise only; the state survives a rebuild', async ({ page }) => {
      const { root, ids } = await boot(page);
      const grip = (i) => page.locator(`${root} .noise-grip`).nth(i);
      const before = await ids();
      const wasCollapsed1 = await collapsed(page, root, 1);
      const was0 = await collapsed(page, root, 0);
      // Re-measure the bar before every press: expanding a noise scrolls it into view (block: 'nearest'), which moves the bar.
      const click = async () => {
        const p = await center(grip(0));
        await page.mouse.move(p.x, p.y);
        await page.mouse.down();
        await page.mouse.up();
      };
      await click();
      await expect.poll(() => collapsed(page, root, 0)).toBe(!was0);
      await expect(grip(0)).toHaveAttribute('aria-expanded', was0 ? 'true' : 'false');
      expect(await grip(0).getAttribute('aria-controls')).toBeTruthy();
      expect(await collapsed(page, root, 1)).toBe(wasCollapsed1); // the other row keeps its state
      expect(await ids()).toEqual(before); // no reorder
      // click again: back
      await click();
      await expect.poll(() => collapsed(page, root, 0)).toBe(was0);
      // collapse, rebuild, still collapsed
      await click();
      await expect.poll(() => collapsed(page, root, 0)).toBe(!was0);
      await page.evaluate(() => { window.app.ui.buildControls(); });
      await page.waitForTimeout(300);
      expect(await collapsed(page, root, 0)).toBe(!was0);
    });

    test('a slow press (over 300 ms) without moving does not toggle', async ({ page }) => {
      const { root } = await boot(page);
      const was0 = await collapsed(page, root, 0);
      const p = await center(page.locator(`${root} .noise-grip`).nth(0));
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.waitForTimeout(450);
      await page.mouse.up();
      expect(await collapsed(page, root, 0)).toBe(was0);
    });

    test('a drag past the threshold reorders and does not toggle', async ({ page }) => {
      const { root, ids } = await boot(page);
      const before = await ids();
      const states = [await collapsed(page, root, 0), await collapsed(page, root, 1)];
      const g = await center(page.locator(`${root} .noise-grip`).nth(1));
      const first = await page.locator(`${root} .noise-card`).first().boundingBox();
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      await page.mouse.move(g.x, g.y - 10, { steps: 4 });
      await page.mouse.move(g.x, first.y + 6, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => ids()).toEqual([before[1], before[0]]);
      await page.waitForTimeout(300);
      // each noise keeps its own collapse state through the reorder (state travels with the noise)
      expect([await collapsed(page, root, 0), await collapsed(page, root, 1)]).toEqual([states[1], states[0]]);
    });

    test('Enter and Space on the focused drag bar toggle', async ({ page }) => {
      const { root } = await boot(page);
      const was0 = await collapsed(page, root, 0);
      await page.locator(`${root} .noise-grip`).nth(0).focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => collapsed(page, root, 0)).toBe(!was0);
      await page.locator(`${root} .noise-grip`).nth(0).focus();
      await page.keyboard.press('Space');
      await expect.poll(() => collapsed(page, root, 0)).toBe(was0);
    });
  });
}

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: false });
  for (const [name, boot] of CASES) {
    test(`${name}: a tap on the drag bar toggles`, async ({ page }) => {
      const { root, ids } = await boot(page);
      const before = await ids();
      const was0 = await collapsed(page, root, 0);
      const p = await center(page.locator(`${root} .noise-grip`).nth(0));
      await page.touchscreen.tap(p.x, p.y);
      await expect.poll(() => collapsed(page, root, 0)).toBe(!was0);
      expect(await ids()).toEqual(before);
    });
  }
});
