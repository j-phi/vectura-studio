const { test, expect } = require('@playwright/test');
const touch = require('../helpers/touch');
const h = require('../helpers/text-panel-setup');
const { PROJECTS } = require('./viewports');

// ipad-number-keyboard: a finger tap on a number field opens the keyboard, and the field must keep
// focus while the keyboard is up. Bug: on iPad landscape the keyboard shrank the window under the
// 500 px phone threshold, the shell re-classified as a phone, the drawer closed, the pane went inert,
// the field blurred and the keyboard closed again at once.
// The keyboard here is the fake visualViewport (helpers/text-panel-setup.js) plus a window shrunk by
// the same height, as iPadOS does in the modes where the window resizes. Real iOS keyboard focus
// cannot be emulated; a real-iPad check is still required.

const IPAD_SIZED = (name) => {
  const p = PROJECTS[name];
  return !!p && Math.min(p.width, p.height) >= 700;
};

const boot = async (page, type) => {
  await page.addInitScript(h.installKeyboardStub);
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  // SETUP (not the journey): add a layer through the engine so its controls render.
  await page.evaluate((t) => {
    const id = window.app.engine.addLayer(t);
    window.app.engine.activeLayerId = id;
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
    window.Vectura.UI.Workspace.paneState.open('left');
  }, type);
  await page.waitForTimeout(500);
};

// Mark the first visible match so the test can find the same node again.
const markField = (page, selector) => page.evaluate((sel) => {
  document.querySelectorAll('[data-kb-probe]').forEach((n) => n.removeAttribute('data-kb-probe'));
  const el = [...document.querySelectorAll(sel)].find((x) => {
    const r = x.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !x.disabled && !x.closest('[inert]');
  });
  if (!el) return null;
  el.setAttribute('data-kb-probe', '1');
  return el.value;
}, selector);

// Tap the field with a finger, open the keyboard (visual viewport + window height), type, and
// report whether the same node kept focus.
const tapOpenKeyboardAndType = async (page, testInfo, text) => {
  const field = page.locator('[data-kb-probe="1"]');
  await field.scrollIntoViewIfNeeded();
  await touch.tap(page, field);
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.__kbNode = document.querySelector('[data-kb-probe="1"]'); });
  const focusedAfterTap = await page.evaluate(() => document.activeElement === window.__kbNode);
  const K = h.keyboardFor(testInfo);
  const vp = page.viewportSize();
  await page.evaluate((k) => window.__kb(k), K);
  await page.setViewportSize({ width: vp.width, height: vp.height - K });
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => ({
    focused: document.activeElement === window.__kbNode,
    connected: window.__kbNode.isConnected,
    layout: document.body.dataset.layout,
  }));
  if (before.focused) await page.keyboard.type(text);
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => ({
    focused: document.activeElement === window.__kbNode,
    connected: window.__kbNode.isConnected,
    value: window.__kbNode.value,
  }));
  await page.setViewportSize(vp);
  await page.evaluate(() => window.__kb(0));
  return { focusedAfterTap, before, after };
};

const expectKept = (r, label, original) => {
  expect(r.focusedAfterTap, `${label}: the tap focuses the field`).toBe(true);
  expect(r.before.connected, `${label}: the field stays in the DOM when the keyboard opens (${JSON.stringify(r.before)})`).toBe(true);
  expect(r.before.focused, `${label}: the field keeps focus when the keyboard opens (${JSON.stringify(r.before)})`).toBe(true);
  expect(r.after.focused, `${label}: the field keeps focus while typing`).toBe(true);
  expect(r.after.value, `${label}: typing changes the value`).not.toBe(original);
  expect(r.after.value, `${label}: the typed digits are in the field`).toContain('37');
};

test.describe('ipad-number-keyboard: a number field keeps focus when the keyboard opens', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!IPAD_SIZED(testInfo.project.name), 'iPad-sized projects only: a phone is a phone layout with or without the keyboard');
  });

  test('algorithm slider value box and noise rack value box', async ({ page }, testInfo) => {
    await boot(page, 'flowfield');
    const sliders = [
      ['algorithm slider value box', '#dynamic-controls .slider-val[inputmode="decimal"]'],
      ['noise rack value box', '[id^="noise-body-"] .slider-val[inputmode="decimal"]'],
    ];
    for (const [label, sel] of sliders) {
      const original = await markField(page, sel);
      expect(original, `${label}: a visible field exists (${sel})`).not.toBeNull();
      const r = await tapOpenKeyboardAndType(page, testInfo, '37');
      expectKept(r, label, original);
      await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
      await page.waitForTimeout(250);
    }
  });

  test('Marbling gesture number field', async ({ page }, testInfo) => {
    await boot(page, 'marbling');
    await page.evaluate(() => {
      const card = document.querySelector('[data-w2gc="marbling-gestures"] .w2gc-card');
      if (!card) document.querySelector('[data-w2gc="add-gesture"]').click();
    });
    await page.waitForTimeout(300);
    const original = await markField(page, '[data-w2gc="marbling-gestures"] .w2gc-card input.slider-val');
    expect(original, 'a visible gesture field exists').not.toBeNull();
    const r = await tapOpenKeyboardAndType(page, testInfo, '37');
    expectKept(r, 'Marbling gesture field', original);
  });

  test('Document Setup margin field', async ({ page }, testInfo) => {
    await boot(page, 'flowfield');
    // SETUP: open Document Setup through the app (the finger path is covered by document-setup.spec.js).
    await page.evaluate(() => document.getElementById('btn-settings').click());
    await page.waitForSelector('#settings-panel.open', { timeout: 5000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const hdr = document.querySelector('#settings-panel .sect--color-margins [data-sect-toggle]');
      if (hdr && hdr.getAttribute('aria-expanded') !== 'true') hdr.click();
    });
    await page.waitForTimeout(400);
    const original = await markField(page, '#settings-panel input#set-margin');
    expect(original, 'the margin field is visible').not.toBeNull();
    const r = await tapOpenKeyboardAndType(page, testInfo, '37');
    expectKept(r, 'Document Setup margin', original);
  });
});
