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

// Lissajous "Lissajous 01" with Ripple, Clip (disabled), Mirror (line, layer centre); Spirograph
// "Spirograph 02" with none, selected. Effects are added through the command layer (state setup);
// every behavior under test is then driven with real mouse, keyboard or touch input.
const boot = async (page, { spirographEffects = [] } = {}) => {
  await page.goto('/');
  await ready(page);
  return page.evaluate((extra) => {
    const e = window.app.engine;
    e.layers = [];
    const a = e.addLayer('lissajous');
    const s = e.addLayer('spirograph');
    e.getLayerById(a).name = 'Lissajous 01';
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

const menuEl = (page) => page.locator('.menu-dropdown.open').first();
const cmd = (scope, name) => scope.locator(`.menu-entry[data-cmd="${name}"]`);
const effectMenu = async (page, itemId, subId, sub) => {
  await page.click('#btn-menu-effect');
  if (itemId) await page.hover(itemId);
  if (subId) await page.click(`${subId} ${sub}`);
};

module.exports = {
  test, expect, VIEWPORTS, boot, types, sig, center, rowOf, badge, fxRow, dropLabel, histLen, blur,
  startDrag, menuEl, cmd, effectMenu, ready, isSandboxNoise,
};
