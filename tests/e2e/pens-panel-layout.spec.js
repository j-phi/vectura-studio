const { test, expect } = require('@playwright/test');

// Pens section (Pen / Paper tab), desktop: every pen card control is on screen and not covered
// by a sibling (the name field and the drag icon used to collapse to 0 px under the weight row),
// and the controls still change the pen. pen-menu-ipad.

const boot = async (page) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
  await page.locator('.right-pane-tab[data-tab="pens"]').click();
  await page.evaluate(() => {
    // Paper and Ink set collapsed so the first pen card sits inside the 720 px viewport.
    ['paper-global-section', 'ink-set-global-section'].forEach((id) => {
      const sec = document.getElementById(id);
      if (sec && !sec.classList.contains('collapsed')) sec.querySelector('.global-section-header').click();
    });
    const s = document.getElementById('pens-global-section');
    if (s && s.classList.contains('collapsed')) s.querySelector('.global-section-header').click();
  });
  await expect(page.locator('#pen-list .pen-item').first()).toBeVisible();
};

// Size of the control and whether a hit test at its centre lands on it (not on a neighbour).
const probe = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(`#pen-list .pen-item ${s}`);
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { w: r.width, h: r.height, owns: !!hit && (hit === el || el.contains(hit)) };
}, sel);

test('pens: every pen card control is visible and owns its own centre', async ({ page }) => {
  await boot(page);
  for (const sel of ['.pen-grip', '.pen-icon', '.pen-name-input', '.pen-remove', '.pen-color', '.pen-width', '.pen-width-value', '.pen-model-chip', '.pen-ink-btn']) {
    const p = await probe(page, sel);
    expect(p.w, `${sel} width`).toBeGreaterThanOrEqual(16);
    expect(p.owns, `${sel} is covered by a neighbour`).toBe(true);
  }
  // The name field has room for a name (it was 0 px wide).
  expect((await probe(page, '.pen-name-input')).w).toBeGreaterThanOrEqual(80);
  // The weight slider uses the parameter panel's slider (filled track).
  const fill = await page.evaluate(() => document.querySelector('#pen-list .pen-width').style.getPropertyValue('--fill'));
  expect(fill).toMatch(/%$/);
});

test('pens: name, weight field and weight slider still change the pen', async ({ page }) => {
  await boot(page);
  const name = page.locator('#pen-list .pen-item').first().locator('.pen-name-input');
  await name.fill('Fineliner');
  await name.press('Enter');
  await name.blur();
  await expect.poll(() => page.evaluate(() => window.Vectura.SETTINGS.pens[0].name)).toBe('Fineliner');

  const field = page.locator('#pen-list .pen-item').first().locator('.pen-width-value');
  await field.fill('0.7');
  await field.press('Enter');
  await expect.poll(() => page.evaluate(() => window.Vectura.SETTINGS.pens[0].width)).toBeCloseTo(0.7, 5);
  expect(await page.locator('#pen-list .pen-item').first().locator('.pen-width').inputValue()).toBe('0.7');

  // Drag the slider to its right end: the pen takes the maximum weight.
  const slider = page.locator('#pen-list .pen-item').first().locator('.pen-width');
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 40, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.Vectura.SETTINGS.pens[0].width)).toBeCloseTo(2, 5);
  expect(await page.locator('#pen-list .pen-item').first().locator('.pen-width-value').inputValue()).toBe('2.00');
});
