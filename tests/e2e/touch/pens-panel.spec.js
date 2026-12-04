const { test, expect } = require('@playwright/test');
const touch = require('../helpers/touch');

// Pens section of the Pen / Paper tab on touch (pen-menu-ipad): every pen card control has a
// finger-sized hit area (>= 44 px, helpers/touch.js hitArea), the card never runs past the pane,
// and a finger still edits the pen: the weight field, and the per-pen plot speed in the Ink sheet.
// Pane toggles are DOM clicks (TUX-010 owns finger taps on them), as in paper.spec.js.

const MIN = 44;
const CARD = '#pen-list .pen-item';
const CONTROLS = ['.pen-grip', '.pen-name-input', '.pen-remove', '.pen-color', '.pen-width', '.pen-width-value', '.pen-model-chip', '.pen-ink-btn'];

const isOpen = (page, id) => page.evaluate((i) => {
  const r = document.getElementById(i).getBoundingClientRect();
  return r.width > 60 && r.right > 60 && r.left < innerWidth - 60;
}, id);

const showPens = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
  const click = async (id) => { await page.evaluate((i) => document.getElementById(i).click(), id); await page.waitForTimeout(700); };
  if (await isOpen(page, 'left-pane') && await page.evaluate(() => innerWidth < 700)) await click('btn-pane-toggle-left');
  if (!(await isOpen(page, 'right-pane'))) await click('btn-pane-toggle-right');
  await page.evaluate(() => {
    document.querySelector('#right-pane .right-pane-tab[data-tab="pens"]').click();
    // Paper and Ink set collapsed so the pens sit near the top of the pane.
    ['paper-global-section', 'ink-set-global-section'].forEach((id) => {
      const s = document.getElementById(id);
      if (s && !s.classList.contains('collapsed')) s.querySelector('.global-section-header').click();
    });
    const p = document.getElementById('pens-global-section');
    if (p && p.classList.contains('collapsed')) p.querySelector('.global-section-header').click();
  });
  await page.waitForTimeout(400);
};

test('touch: pen card controls are finger-sized and the card fits the pane', async ({ page }) => {
  await showPens(page);
  const card = page.locator(CARD).first();
  await card.scrollIntoViewIfNeeded();
  for (const sel of CONTROLS) {
    const hit = await touch.hitArea(page, card.locator(sel));
    expect(hit.w, `${sel} hit ${hit.w}x${hit.h}`).toBeGreaterThanOrEqual(MIN);
    expect(hit.h, `${sel} hit ${hit.w}x${hit.h}`).toBeGreaterThanOrEqual(MIN);
  }
  for (const sel of ['#palette-toggle', '#btn-add-pen', '#btn-pens-menu']) {
    await page.locator(sel).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const hit = await touch.hitArea(page, page.locator(sel));
    expect(Math.min(hit.w, hit.h), `${sel} hit ${hit.w}x${hit.h}`).toBeGreaterThanOrEqual(MIN);
  }
  // No control runs past its card, and the name field has room for a name.
  const fit = await page.evaluate((c) => {
    const el = document.querySelector(c);
    const r = el.getBoundingClientRect();
    const over = Array.from(el.querySelectorAll('button, input, select')).filter((x) => {
      const b = x.getBoundingClientRect();
      return b.width && (b.left < r.left - 0.5 || b.right > r.right + 0.5);
    }).map((x) => x.className);
    return { over, name: el.querySelector('.pen-name-input').getBoundingClientRect().width };
  }, CARD);
  expect(fit.over).toEqual([]);
  expect(fit.name).toBeGreaterThanOrEqual(90);
});

test('touch: pen cards use the parameter panel controls', async ({ page }) => {
  await showPens(page);
  const card = page.locator(CARD).first();
  await card.scrollIntoViewIfNeeded();
  const s = await page.evaluate((c) => {
    const el = document.querySelector(c);
    const box = (q) => { const r = el.querySelector(q).getBoundingClientRect(); return [r.width, r.height]; };
    return {
      // Weight: the parameter panel's slider row (filled .ctrl-slider in .sld-fx-wrap + .slider-val chip).
      slider: !!el.querySelector('.slider-row > .sld-fx-wrap > input.pen-width.ctrl-slider[type=range]'),
      chip: !!el.querySelector('.slider-row > input.pen-width-value.slider-val'),
      name: el.querySelector('.pen-name-input').classList.contains('ctrl-inp'),
      // Icon buttons are a visible finger-sized box, not an 18 px glyph with an invisible halo.
      remove: box('.pen-remove'),
      ink: box('.pen-ink-btn'),
      // Text is at least the parameter panel's small size (the palette picker was 10 px).
      paletteFont: parseFloat(getComputedStyle(document.getElementById('palette-toggle')).fontSize),
      modelFont: parseFloat(getComputedStyle(el.querySelector('.pen-model-chip')).fontSize),
    };
  }, CARD);
  expect(s.slider, 'weight slider is a .ctrl-slider in a .sld-fx-wrap').toBe(true);
  expect(s.chip, 'weight value is a .slider-val chip').toBe(true);
  expect(s.name, 'name field is a .ctrl-inp').toBe(true);
  expect(Math.min(...s.remove), `remove box ${s.remove}`).toBeGreaterThanOrEqual(MIN);
  expect(Math.min(...s.ink), `ink box ${s.ink}`).toBeGreaterThanOrEqual(MIN);
  expect(s.paletteFont).toBeGreaterThanOrEqual(11);
  expect(s.modelFont).toBeGreaterThanOrEqual(11);
});

test('touch: a finger edits the pen weight and the per-pen plot speed', async ({ page }) => {
  await showPens(page);
  const card = page.locator(CARD).first();
  await card.scrollIntoViewIfNeeded();
  const field = card.locator('.pen-width-value');
  await touch.tap(page, field);
  await field.fill('1.2');
  await field.press('Enter');
  await expect.poll(() => page.evaluate(() => window.Vectura.SETTINGS.pens[0].width)).toBeCloseTo(1.2, 5);
  expect(await card.locator('.pen-width').inputValue()).toBe('1.2');

  // Ink sheet: per-pen drawing speed (w4 output-b).
  await touch.tap(page, card.locator('.pen-ink-btn'));
  const draw = page.locator('.ink-pop #ink-drawSpeedPct');
  await expect(draw).toBeVisible();
  await draw.scrollIntoViewIfNeeded();
  const hit = await touch.hitArea(page, draw);
  expect(Math.min(hit.w, hit.h), `drawing speed hit ${hit.w}x${hit.h}`).toBeGreaterThanOrEqual(MIN);
  await draw.fill('40');
  await draw.press('Enter');
  await expect.poll(() => page.evaluate(() => window.Vectura.SETTINGS.pens[0].drawSpeedPct)).toBe(40);
});
