const { test, expect } = require('@playwright/test');
const { bootLayer, resetArrowCollisions, liveSwitchBox, noiseHeaderOrder } = require('../helpers/panel-chrome');

// Panel chrome (punchlist w4) on touch. Before: the Live <button> took the touch 44 px button floor and drew as a circle
// with its knob sliding inside, and each reset arrow's glyph sat on the last letters of its label.

test('Live is a pill toggle on touch and a tap switches it', async ({ page }) => {
  await page.goto('/');
  await bootLayer(page, 'flowfield');
  const box = await liveSwitchBox(page);
  expect(box.trackW).toBeGreaterThan(box.trackH * 1.5);
  expect(box.trackH).toBeLessThan(24);
  const sw = page.locator('.live-gate .live-gate-switch');
  await sw.tap();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.live-gate-hint')).toBeVisible();
});

test('reset arrows clear their label text on touch', async ({ page }) => {
  await page.goto('/');
  for (const type of ['flowfield', 'wavetable']) {
    await bootLayer(page, type);
    const res = await resetArrowCollisions(page, type);
    expect(res.arrows, type).toBeGreaterThan(3);
    expect(res.hits, `${type}: ${JSON.stringify(res.hits)}`).toEqual([]);
  }
});

test('noise card header order on touch: reset, random, eye, trash', async ({ page }) => {
  await page.goto('/');
  await bootLayer(page, 'wavetable');
  expect(await noiseHeaderOrder(page)).toEqual(['reset', 'random', 'eye', 'trash']);
});
