// Shared helpers for the Layer Effects behavior suite (5B): spec section 8 ported to the real app.
// Real input only. A console guard fails every test that logs an error, a warning or a page error.
const base = require('@playwright/test');

const { expect } = base;

// The two viewports every behavior file runs at.
const VIEWPORTS = [
  { name: '1600x900', width: 1600, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
];

// The ONLY console noise ignored. The sandbox blocks Google Fonts and the Tailwind CDN, and the
// offline helper serves a local Tailwind that prints its own production-use warning.
const SANDBOX_HOSTS = /^https?:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.tailwindcss\.com)\//;
const TAILWIND_PROD_WARNING = /^cdn\.tailwindcss\.com should not be used in production\./;
const isSandboxNoise = (type, text, url) => {
  if (type === 'warning' && TAILWIND_PROD_WARNING.test(text)) return true;
  if (/^Failed to load resource/.test(text) && SANDBOX_HOSTS.test(url || '')) return true;
  return false;
};

const test = base.test.extend({
  page: async ({ page }, use) => {
    const problems = [];
    page.on('console', (m) => {
      const type = m.type();
      if (type !== 'error' && type !== 'warning') return;
      const url = (m.location() && m.location().url) || '';
      if (isSandboxNoise(type, m.text(), url)) return;
      problems.push(`${type}: ${m.text()} (${url})`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await use(page);
    expect(problems, 'console errors and warnings').toEqual([]);
  },
});

const ready = (page) => page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));

// Harmonograph "Harmonograph 01" with Ripple, Clip (disabled), Mirror (line, layer centre); Spirograph
// "Spirograph 02" with none, selected. Effects are added through the command layer (state setup);
// every behavior under test is then driven with real mouse, keyboard or touch input.
const boot = async (page, { spirographEffects = [] } = {}) => {
  await page.goto('/');
  await ready(page);
  return page.evaluate((extra) => {
    const e = window.app.engine;
    e.layers = [];
    const a = e.addLayer('harmonograph');
    const s = e.addLayer('spirograph');
    e.getLayerById(a).name = 'Harmonograph 01';
    e.getLayerById(s).name = 'Spirograph 02';
    const fingerprint = (id) => { const l = e.getLayerById(id); const src = (l.displayPaths && l.displayPaths.length ? l.displayPaths : l.paths) || []; return JSON.stringify(src.map((p) => (Array.isArray(p) ? p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)]) : p))); };
    const base = { a: fingerprint(a), s: fingerprint(s) };
    const fx = window.app.ui.effects;
    ['ripple', 'clip', 'mirror'].forEach((t) => fx.run('add', { type: t, ownerIds: [a], focus: false }));
    extra.forEach((t) => fx.run('add', { type: t, ownerIds: [s], focus: false }));
    const clip = e.getLayerById(a).effects.find((x) => x.type === 'clip');
    clip.enabled = false;
    e.generate(a);
    e.activeLayerId = s;
    window.app.renderer.setSelection([s], s);
    window.app.ui.renderLayers();
    return { a, s, base };
  }, spirographEffects);
};

const types = (page, id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.map((e) => e.type), id);
// sig = the rendered output of a layer (displayPaths, which includes group effects), rounded to 1 um.
const sig = (page, id) => page.evaluate((i) => {
  const l = window.app.engine.getLayerById(i);
  const src = (l.displayPaths && l.displayPaths.length ? l.displayPaths : l.paths) || [];
  return JSON.stringify(src.map((p) => (Array.isArray(p) ? p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)]) : p)));
}, id);
const center = async (loc) => {
  const b = await loc.boundingBox();
  if (!b) throw new Error('no bounding box');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const rowOf = (page, id) => page.locator(`#layer-list [data-lvl-id="${id}"]`);
const badge = (page, id) => page.locator(`#layer-list [data-lvl-id="${id}"] .l6-fx`);
const fxRow = (page, id, type) => page.locator(`#layer-list [data-drop-layer="${id}"][data-type="${type}"]`);
const dropLabel = (page) => page.evaluate(() => { const n = document.querySelector('#layer-list [data-drop]'); return n ? n.getAttribute('data-drop') : null; });
const histLen = (page) => page.evaluate(() => window.app.history.length);
const blur = (page) => page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());

// Press on `from`, wiggle past the drag threshold, then glide onto `to` (not released).
const startDrag = async (page, from, to, { dy = 3 } = {}) => {
  const p = await center(from);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 6, p.y + 8, { steps: 3 });
  const b = await to.boundingBox();
  const q = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, dy + 6) };
  await page.mouse.move(q.x, q.y, { steps: 10 });
  return q;
};

// Finger drag from `from` onto `to` inside the scrolling #layer-list. On a short phone (iPhone landscape: the list is
// about 100 px tall) the target row starts outside the list, so the finger rests at the list edge, as a user does, until
// the list's edge auto-scroll brings the target under it, then moves onto it and lifts.
// The gesture runs on the frozen page clock (helpers/app-clock.js; the caller must appClock.install(page) before
// page.goto): a loaded runner can stretch the gap between touchstart and the first move past the 500 ms touch hold,
// which opens the effect menu and re-renders the list under the finger. Every wait is app time (advance), so wall time
// never counts, and the edge auto-scroll still runs because the page's timers/rAF fire as the clock advances.
const fingerDragInList = async (page, touch, from, to, { steps = 12, stepDelayMs = 16, maxMs = 8000, settleMs = 60 } = {}) => {
  const appClock = require('./app-clock');
  await from.scrollIntoViewIfNeeded();
  const list = await page.locator('#layer-list').boundingBox();
  const zone = 28;
  const safe = async () => {
    const b = await to.boundingBox();
    if (!b) return null;
    const top = Math.max(b.y, list.y + zone);
    const bottom = Math.min(b.y + b.height, list.y + list.height - zone);
    return bottom - top >= 10 ? { x: b.x + b.width / 2, y: (top + bottom) / 2 } : null;
  };
  const a = await center(from);
  let dest = await safe();
  await appClock.freeze(page);
  try {
    if (dest) {
      await touch.drag(page, a, dest, { steps, stepDelayMs, frozenClock: true });
    } else {
      const b = await to.boundingBox();
      const edge = { x: a.x, y: b.y > list.y ? list.y + list.height - 6 : list.y + 6 };
      await touch.touchPhase(page, 'start', [{ ...a, id: 0 }]);
      // Break away past the drag threshold (5 px) in ONE move, as a real finger does.
      await touch.touchPhase(page, 'move', [{ x: a.x - 6, y: a.y + (edge.y > a.y ? 8 : -8), id: 0 }]);
      await appClock.advance(page, stepDelayMs || 16);
      for (let i = 1; i <= steps; i += 1) {
        await touch.touchPhase(page, 'move', [{ x: a.x + (edge.x - a.x) * i / steps, y: a.y + (edge.y - a.y) * i / steps, id: 0 }]);
        await appClock.advance(page, stepDelayMs || 16);
      }
      // The finger rests (no touchmove: that is what the app's edge auto-scroll serves). Each poll advances app time
      // only, so the wait is bounded by app ms (maxMs), not by how fast the runner is.
      for (let t = 0; t < maxMs; t += 50) {
        dest = await safe();
        if (dest) break;
        await appClock.advance(page, 50);
      }
      if (!dest) throw new Error('the list never scrolled the drop target under the finger');
      for (let i = 1; i <= 4; i += 1) {
        await touch.touchPhase(page, 'move', [{ x: edge.x + (dest.x - edge.x) * i / 4, y: edge.y + (dest.y - edge.y) * i / 4, id: 0 }]);
        await appClock.advance(page, stepDelayMs || 16);
      }
      await touch.touchPhase(page, 'end', [{ ...dest, id: 0 }]);
    }
    await appClock.advance(page, settleMs);
  } finally {
    await appClock.thaw(page);
  }
  // A user needs a moment to read the chooser. Chromium also turns a second tap that lands within its ~300 ms
  // double-tap window of the finger-up into a double-tap gesture and drops the click, which is what the first tap on
  // the chooser did now that the frozen clock removed the runner's own latency. Wall time, on purpose.
  await page.waitForTimeout(350);
};

const menuEl = (page) => page.locator('.menu-dropdown.open').first();
const cmd = (scope, name) => scope.locator(`.menu-entry[data-cmd="${name}"]`);
const effectMenu = async (page, itemId, subId, sub) => {
  await page.click('#btn-menu-effect');
  if (itemId) await page.hover(itemId);
  if (subId) await page.click(`${subId} ${sub}`);
};

module.exports = {
  test, expect, VIEWPORTS, boot, types, sig, center, rowOf, badge, fxRow, dropLabel, histLen, blur,
  startDrag, fingerDragInList, menuEl, cmd, effectMenu, ready, isSandboxNoise,
};
