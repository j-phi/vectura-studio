// Shared checks for the panel-chrome specs (desktop and touch): the Live switch shape, the reset-arrow clearance and
// the noise card header order. Real layout only; jsdom has none.

const bootLayer = async (page, type) => {
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate((type) => {
    const a = window.app;
    const id = a.engine.addLayer(type);
    a.engine.activeLayerId = id;
    a.renderer.setSelection([id], id);
    a.ui.renderLayers();
    a.ui.buildControls();
  }, type);
  const open = await page.evaluate(() => { const r = document.getElementById('left-pane').getBoundingClientRect(); return r.width > 100 && r.right > 0; });
  if (!open) { await page.evaluate(() => document.getElementById('btn-pane-toggle-left')?.click()); await page.waitForTimeout(600); }
};

// Moves every Algorithm Configuration control off its default (range +1 step, other select option, flipped checkbox,
// new colour) so each row type shows its reset arrow, then reports any arrow glyph that touches the row's text or
// controls (3 px clearance). The glyph is the arrow's ::before, centred in its hit box.
const resetArrowCollisions = (page, type) => page.evaluate((type) => {
  const a = window.app;
  const L = a.engine.getActiveLayer();
  (a.ui.controls[type] || []).forEach((d) => {
    if (!d || !d.id || !(d.id in L.params)) return;
    const v = L.params[d.id];
    if ((d.type === 'range' || d.type === 'angle') && typeof v === 'number') {
      const step = d.step || 1;
      L.params[d.id] = (d.max == null || v + step <= d.max) ? v + step : v - step;
    } else if (d.type === 'checkbox') L.params[d.id] = !v;
    else if (d.type === 'select' && Array.isArray(d.options)) {
      const o = d.options.find((x) => x.value !== v);
      if (o) L.params[d.id] = o.value;
    } else if (d.type === 'color') L.params[d.id] = '#123456';
  });
  a.ui.buildControls();
  const hits = [];
  let arrows = 0;
  const kinds = new Set();
  document.querySelectorAll('#dynamic-controls .control-modified').forEach((dot) => {
    if (!dot.offsetParent) return;
    arrows += 1;
    const r = dot.getBoundingClientRect();
    const cs = getComputedStyle(dot, '::before');
    const gw = parseFloat(cs.width) || r.width;
    const gh = parseFloat(cs.height) || r.height;
    const g = { left: r.left + (r.width - gw) / 2, right: r.left + (r.width + gw) / 2, top: r.top + (r.height - gh) / 2, bottom: r.top + (r.height + gh) / 2 };
    const label = dot.closest('.control-label');
    const row = label.closest('.is-modified') || label.parentElement;
    kinds.add(row.querySelector('select') ? 'select' : row.querySelector('.sw-toggle, input[type=checkbox]') ? 'toggle' : row.querySelector('input[type=range]') ? 'range' : 'other');
    const rects = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (!n.textContent.trim() || dot.contains(n) || n.parentElement.closest('option, select, .sr-only')) continue;
      range.selectNodeContents(n);
      Array.from(range.getClientRects()).forEach((b) => rects.push({ b, what: n.textContent.trim().slice(0, 24) }));
    }
    row.querySelectorAll('.info-btn, input, select, .sw-toggle, button:not(.control-modified)').forEach((el) => {
      if (el.offsetParent && !el.classList.contains('sr-only')) rects.push({ b: el.getBoundingClientRect(), what: el.className || el.tagName });
    });
    const pad = 3;
    rects.forEach(({ b, what }) => {
      if (!b.width || !b.height) return;
      const apart = b.right <= g.left - pad || b.left >= g.right + pad || b.bottom <= g.top || b.top >= g.bottom;
      if (!apart) hits.push({ label: label.textContent.trim(), what, gap: Math.round(g.left - b.right) });
    });
  });
  return { arrows, kinds: Array.from(kinds).sort(), hits };
}, type);

const liveSwitchBox = (page) => page.locator('.live-gate .live-gate-switch').first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  const track = el.querySelector('.sw-track');
  const t = track ? track.getBoundingClientRect() : r;
  return { w: r.width, h: r.height, trackW: t.width, trackH: t.height, checked: el.getAttribute('aria-checked') };
});

const noiseHeaderOrder = (page) => page.locator('#dynamic-controls .noise-card .noise-header').first().evaluate((row) => {
  const name = (b) => (b.classList.contains('noise-reset') ? 'reset' : b.classList.contains('noise-rand') ? 'random'
    : b.dataset.act === 'toggle' ? 'eye' : b.dataset.act === 'delete' ? 'trash' : 'other');
  return Array.from(row.querySelectorAll('.noise-actions > button'))
    .filter((b) => b.getBoundingClientRect().width > 0)
    .map((b) => ({ name: name(b), x: b.getBoundingClientRect().left }))
    .sort((p, q) => p.x - q.x)
    .map((p) => p.name);
});

module.exports = { bootLayer, resetArrowCollisions, liveSwitchBox, noiseHeaderOrder };
