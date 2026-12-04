const { test, expect } = require('@playwright/test');

// gesture-card-fade: on touch, the left pane's "more below" scroll cue (a sticky ::after gradient) floated 72 px above the
// pane bottom, because sticky bottom: 0 resolves against the content box and the pane has 72 px of bottom scroll room.
// It faded the Radius and Rings value boxes of a Marbling gesture card that sat in plain view. The bottom inputs of a card that
// is fully inside the visible pane must be unmasked: no opacity or mask on the chain, and the scroll-cue pseudo-elements
// change no pixel over them.

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

test('Marbling gesture card bottom inputs are not faded by the pane scroll cue', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await expect(page.locator('body')).toHaveClass(/touch-ui/);
  await page.evaluate(() => {
    const e = window.app.engine;
    const id = e.addLayer('marbling');
    e.activeLayerId = id;
    window.app.renderer.setSelection([id], id);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  });
  const card = page.locator('#left-panel-content .w2gc-card').first();
  await expect(card).toBeVisible();
  const inputs = card.locator('.w2gc-field input.slider-val');
  await expect(inputs).toHaveCount(4);

  // Put the card's last row 40 px above the pane's visible bottom: fully on screen, clear of a 28 px edge fade.
  await page.evaluate(() => {
    const sc = document.getElementById('left-panel-content');
    const nums = document.querySelectorAll('#left-panel-content .w2gc-card')[0].querySelectorAll('.w2gc-field input.slider-val');
    const last = nums[nums.length - 1];
    sc.scrollTop += last.getBoundingClientRect().bottom - (sc.getBoundingClientRect().bottom - 40);
  });
  await expect(page.locator('#left-panel-content')).toHaveAttribute('data-scroll-cue', /below/);
  await page.waitForTimeout(300); // the cue fades in over 120 ms

  const chain = await page.evaluate(() => {
    const nums = [...document.querySelectorAll('#left-panel-content .w2gc-card')[0].querySelectorAll('.w2gc-field input.slider-val')];
    const bad = [];
    nums.slice(2).forEach((el) => {
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const mask = cs.maskImage || cs.webkitMaskImage || 'none';
        if (cs.opacity !== '1' || mask !== 'none') bad.push(`${n.tagName}.${n.className} opacity=${cs.opacity} mask=${mask}`);
      }
    });
    return bad;
  });
  expect(chain).toEqual([]);

  // Radius and Rings: the same pixels with and without the scroll-cue pseudo-elements.
  const bottomRow = await page.evaluate(() => {
    const nums = document.querySelectorAll('#left-panel-content .w2gc-card')[0].querySelectorAll('.w2gc-field input.slider-val');
    const a = nums[2].getBoundingClientRect();
    const b = nums[3].getBoundingClientRect();
    const sc = document.getElementById('left-panel-content').getBoundingClientRect();
    return { x: a.left, y: a.top, width: b.right - a.left, height: Math.max(a.bottom, b.bottom) - a.top, paneBottom: sc.bottom };
  });
  expect(bottomRow.y + bottomRow.height).toBeLessThanOrEqual(bottomRow.paneBottom - 30);
  const clip = { x: bottomRow.x, y: bottomRow.y, width: bottomRow.width, height: bottomRow.height };
  const withCue = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
  await page.addStyleTag({ content: '#left-panel-content::before, #left-panel-content::after { display: none !important; }' });
  const withoutCue = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
  expect(withCue.equals(withoutCue), 'scroll-cue gradient overlaps the Radius/Rings inputs').toBe(true);
});
