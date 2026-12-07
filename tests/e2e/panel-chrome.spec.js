const { test, expect } = require('@playwright/test');
const { bootLayer, resetArrowCollisions, liveSwitchBox, noiseHeaderOrder } = require('./helpers/panel-chrome');

// Panel chrome (punchlist w4), desktop: Live is a pill switch, reset arrows clear their labels on every row type and at
// a narrow pane, the noise header reads reset / random / eye / trash, and Change type is a shelving-unit icon button.

test.use({ viewport: { width: 1440, height: 1600 } });

test('Live is a pill toggle that switches by click and by keyboard', async ({ page }) => {
  await page.goto('/');
  await bootLayer(page, 'flowfield');
  const box = await liveSwitchBox(page);
  expect(box.trackW).toBeGreaterThan(box.trackH * 1.5);
  expect(box.checked).toBe('true');
  const sw = page.locator('.live-gate .live-gate-switch');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.live-gate-hint')).toHaveText('Paused until Generate');
  await expect(page.locator('.live-gate-hint')).toBeVisible();
  await sw.locator('input').focus();
  await page.keyboard.press('Space');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.live-gate-hint')).toBeHidden();
});

for (const width of [null, 240]) {
  test(`reset arrows never touch label text or controls${width ? ` (pane ${width} px)` : ''}`, async ({ page }) => {
    await page.goto('/');
    if (width) {
      await page.evaluate((w) => { const p = document.getElementById('left-pane'); p.style.width = `${w}px`; p.style.minWidth = `${w}px`; p.style.maxWidth = `${w}px`; }, width);
    }
    const seen = new Set();
    for (const type of ['flowfield', 'wavetable', 'petalisDesigner']) {
      await bootLayer(page, type);
      const res = await resetArrowCollisions(page, type);
      expect(res.arrows, type).toBeGreaterThan(3);
      expect(res.hits, `${type}: ${JSON.stringify(res.hits)}`).toEqual([]);
      res.kinds.forEach((k) => seen.add(k));
    }
    expect(Array.from(seen)).toEqual(expect.arrayContaining(['range', 'select', 'toggle']));
  });
}

test('noise card header: reset, random, eye, trash; Change is a shelving-unit icon that opens the picker', async ({ page }) => {
  await page.goto('/');
  await bootLayer(page, 'wavetable');
  expect(await noiseHeaderOrder(page)).toEqual(['reset', 'random', 'eye', 'trash']);
  const trigger = page.locator('#dynamic-controls [data-noise-type-trigger]').first();
  await expect(trigger.locator('.fx-type-change svg[data-icon="shelving-unit"]')).toBeVisible();
  await expect(trigger).toHaveAttribute('title', 'Change noise type');
  await trigger.click();
  await expect(page.locator('#dynamic-controls .fx-noise-picker')).toBeVisible();
});

test('effect card: Change type is a shelving-unit icon button that opens the type picker', async ({ page }) => {
  await page.goto('/');
  await bootLayer(page, 'harmonograph');
  await page.evaluate(() => {
    const a = window.app;
    a.ui.effects.run('add', { type: 'ripple', ownerIds: [a.engine.activeLayerId], focus: true });
  });
  await page.click('#fx-tab-effects');
  const btn = page.locator('#left-section-effects .fx-editor [data-act="change-type"]').first();
  await expect(btn).toHaveAttribute('aria-label', 'Change effect type');
  await expect(btn.locator('svg[data-icon="shelving-unit"]')).toBeVisible();
  expect((await btn.textContent()).trim()).toBe('');
  await btn.click();
  await expect(page.locator('#left-section-effects .fx-editor .vx-type-card').first()).toBeVisible();
});
