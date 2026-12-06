const { test, expect } = require('@playwright/test');

// Layer Effects F1 (review W4 P2-1, P2-2, P3-2..P3-5), real mouse input on the desktop app.

const boot = async (page, { skin } = {}) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  if (skin) await page.evaluate((s) => document.documentElement.setAttribute('data-ui-skin', s), skin);
  return page.evaluate(() => {
    const { engine, renderer, ui } = window.app;
    engine.layers = [];
    const id = engine.addLayer('harmonograph');
    engine.activeLayerId = id;
    renderer.setSelection([id], id);
    renderer.setTool?.('select');
    ui.renderLayers();
    ui.buildControls?.();
    return id;
  });
};

const addEffect = (page, id, type, params, subtype) => page.evaluate(({ id, type, params, subtype }) => {
  const a = window.app;
  a.ui.effects.run('add', { type, subtype, ownerIds: [id], focus: true });
  const layer = a.engine.getLayerById(id);
  const fx = layer.effects[layer.effects.length - 1];
  if (params) a.ui.effects.editParams(id, fx.id, (p) => { Object.assign(p, params); });
  a.ui.effects.select(id, fx.id);
  return fx.id;
}, { id, type, params, subtype });

const showEffectsTab = async (page) => {
  const open = await page.evaluate(() => { const r = document.getElementById('left-pane').getBoundingClientRect(); return r.width > 100 && r.right > 0; });
  if (!open) { await page.evaluate(() => document.getElementById('btn-pane-toggle-left')?.click()); await page.waitForTimeout(500); }
  await page.click('#fx-tab-effects');
  await page.waitForSelector('#left-section-effects .fx-editor');
};

const handleScreen = (page, id, match) => page.evaluate(({ id, match }) => {
  const a = window.app;
  a.renderer.draw();
  const guides = window.Vectura.EffectOverlays.collect(a.renderer);
  const hs = [];
  guides.forEach((g) => (g.handles || []).forEach((h) => { if (!h.hidden) hs.push(h); }));
  const h = hs.find((x) => new RegExp(match).test(x.id));
  if (!h) return { missing: true, ids: hs.map((x) => x.id) };
  const f = a.engine.getEffectFrame(id);
  const d = f.toDoc(h.at);
  const s = a.renderer.worldToScreen(d.x, d.y);
  const r = a.renderer.canvas.getBoundingClientRect();
  return { x: r.left + s.x, y: r.top + s.y, id: h.id };
}, { id, match });

const dragBy = async (page, from, dx, dy) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 6 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
};

const modelParam = (page, id, fid, key) => page.evaluate(({ id, fid, key }) => {
  const fx = window.app.engine.getLayerById(id).effects.find((e) => e.id === fid);
  return fx.params[key];
}, { id, fid, key });
const modelFalloff = (page, id, fid, key) => page.evaluate(({ id, fid, key }) => {
  const fx = window.app.engine.getLayerById(id).effects.find((e) => e.id === fid);
  return fx.envelope.falloffs[0][key];
}, { id, fid, key });
const panelValue = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(`#left-section-effects ${s}`);
  return el ? Number(el.value) : null;
}, sel);

const cases = [
  { type: 'ripple', match: 'wavelength|wave|lambda|λ', key: 'wavelength', dx: 40, dy: 0 },
  { type: 'clip', match: 'radius|r$', key: 'radius', dx: -30, dy: 0 },
  { type: 'taper', match: 'amount', key: 'amount', dx: -30, dy: 0 },
  { type: 'twist', match: 'angle|end', key: 'angle', dx: 0, dy: -40 },
];

for (const c of cases) {
  test(`P2-1 ${c.type}: the panel follows a canvas handle drag live and after, no rebuild`, async ({ page }) => {
    const id = await boot(page);
    const fid = await addEffect(page, id, c.type);
    await showEffectsTab(page);
    const sel = `input[type=range][data-param="${c.key}"]`;
    const before = await panelValue(page, sel);
    expect(before).not.toBeNull();
    await page.evaluate(() => { document.querySelector('#left-section-effects .fx-editor').dataset.probe = '1'; });
    const probeMatch = await page.evaluate(() => (window.Vectura.EffectOverlays.collect(window.app.renderer).flatMap((g) => g.handles || []).map((h) => h.id)));
    let h = await handleScreen(page, id, c.match);
    expect(h.missing, `handles: ${probeMatch}`).toBeFalsy();
    const h0 = await page.evaluate(() => window.app.history.length);
    await dragBy(page, h, c.dx, c.dy);
    // Mid-drag (mouse still down): the panel box already follows the model.
    const midModel = await modelParam(page, id, fid, c.key);
    const midPanel = await panelValue(page, sel);
    expect(midModel).not.toBe(before);
    expect(midPanel).toBeCloseTo(midModel, 0);
    await page.mouse.up();
    const model = await modelParam(page, id, fid, c.key);
    const panel = await panelValue(page, sel);
    expect(panel).toBeCloseTo(model, 0);
    // Syncing the panel is silent: the whole drag is ONE undo step.
    expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
    // Not rebuilt: the probe attribute on the editor host survives.
    expect(await page.evaluate(() => document.querySelector('#left-section-effects .fx-editor').dataset.probe)).toBe('1');
  });
}

for (const f of [
  { mode: 'radial', match: ':to$', key: 'to', dx: -40, dy: 0 },
  { mode: 'radial', match: ':from$', key: 'from', dx: 40, dy: 0 },
  { mode: 'edges', match: ':start$', key: 'threshold', dx: 30, dy: 0 },
]) {
  test(`P2-1 falloff ${f.mode} ${f.key}: panel follows the handle`, async ({ page }) => {
    const id = await boot(page);
    const fid = await addEffect(page, id, 'jitter');
    await page.evaluate(({ id, fid, mode }) => {
      const a = window.app;
      a.ui.effects.editEnvelope(id, fid, (env) => { env.falloffs = [{ ...window.Vectura.Falloff.create(mode), id: 'fo_t1' }]; });
      a.ui.effects.select(id, fid);
    }, { id, fid, mode: f.mode });
    await showEffectsTab(page);
    const sel = `.vx-fo-card input[type=range][data-param="${f.key}"]`;
    await page.waitForSelector(`#left-section-effects ${sel}`);
    let h = await handleScreen(page, id, f.match);
    expect(h.missing, `${h.ids}`).toBeFalsy();
    await dragBy(page, h, f.dx, f.dy);
    const mid = await modelFalloff(page, id, fid, f.key);
    expect(await panelValue(page, sel)).toBeCloseTo(mid, 0);
    await page.mouse.up();
    const model = await modelFalloff(page, id, fid, f.key);
    expect(await panelValue(page, sel)).toBeCloseTo(model, 0);
  });
}

test('P2-1 falloff feather handle: panel follows', async ({ page }) => {
  const id = await boot(page);
  const fid = await addEffect(page, id, 'jitter');
  await page.evaluate(({ id, fid }) => {
    const a = window.app;
    a.ui.effects.editEnvelope(id, fid, (env) => { const f = { ...window.Vectura.Falloff.create('edges'), id: 'fo_t1' }; f.side = 'left'; f.threshold = 20; f.feather = 20; env.falloffs = [f]; });
    a.ui.effects.select(id, fid);
  }, { id, fid });
  await showEffectsTab(page);
  const h = await handleScreen(page, id, ':fstart$');
  expect(h.missing, `${h.ids}`).toBeFalsy();
  await dragBy(page, h, 30, 0);
  await page.mouse.up();
  const model = await modelFalloff(page, id, fid, 'feather');
  expect(model).not.toBe(20);
  expect(await panelValue(page, '.vx-fo-card input[type=range][data-param="feather"]')).toBeCloseTo(model, 0);
});

test('P2-2 light skin: Mirror Change type ink is dark and reads >= 4.5:1 on every mirror type', async ({ page }) => {
  const id = await boot(page);
  await page.evaluate(() => { window.app.applyTheme('light'); });
  const res = [];
  for (const sub of ['line', 'radial', 'arc', 'wallpaper']) {
    await page.evaluate(({ id, sub }) => {
      const a = window.app;
      const lid = a.engine.addLayer('harmonograph');
      a.engine.activeLayerId = lid;
      a.renderer.setSelection([lid], lid);
      a.ui.renderLayers();
      a.ui.buildControls();
      a.ui.effects.run('add', { type: 'mirror', subtype: sub, ownerIds: [lid], focus: true });
    }, { id, sub });
    await showEffectsTab(page);
    res.push(await page.evaluate(() => {
      const btn = document.querySelector('#left-section-effects .mp-root .mp-change-cta');
      if (!btn) return null;
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      const parse = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data).slice(0, 3); };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const cs = getComputedStyle(btn);
      const l1 = lum(parse(cs.color)); const l2 = lum(parse(cs.backgroundColor));
      return { color: cs.color, bg: cs.backgroundColor, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) };
    }));
  }
  res.forEach((r) => { expect(r, JSON.stringify(res)).not.toBeNull(); expect(r.color).toBe('rgb(20, 20, 23)'); expect(r.ratio).toBeGreaterThanOrEqual(4.5); });
});

test('P3-2/P3-3 falloff block: Invert is a switch, the mode row is one line of five, Feather pairs with Amount', async ({ page }) => {
  const id = await boot(page);
  const fid = await addEffect(page, id, 'jitter');
  await page.evaluate(({ id, fid }) => {
    window.app.ui.effects.editEnvelope(id, fid, (env) => { env.falloffs = [{ ...window.Vectura.Falloff.create('edges'), id: 'fo_t1' }]; });
    window.app.ui.effects.select(id, fid);
  }, { id, fid });
  await showEffectsTab(page);
  const card = page.locator('#left-section-effects .vx-fo-card').first();
  await expect(card.locator('.sw-toggle[role="switch"]')).toHaveCount(1);
  await expect(card.locator('label.vx-fo-invert')).toHaveCount(0);
  const modes = await card.locator('.vx-fo-mode').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), w: r.width, svg: !!e.querySelector('svg') }; }));
  expect(modes).toHaveLength(5);
  expect(new Set(modes.map((m) => m.top)).size).toBe(1);
  modes.forEach((m) => expect(m.svg).toBe(true));
  const rowOf = (p) => card.locator(`[data-param="${p}"]`).first().evaluate((e) => e.closest('.vx-paired, .mp-ctrl-row-2') ? e.closest('.vx-paired, .mp-ctrl-row-2').querySelectorAll('[data-vx-slider]').length : 0);
  expect(await rowOf('amount')).toBe(2);
  expect(await card.locator('.vx-paired:has([data-param="amount"]) [data-param="feather"]').count()).toBe(1);
  // The switch toggles the model with one undo step.
  const h0 = await page.evaluate(() => window.app.history.length);
  await card.locator('.sw-toggle').click();
  expect(await modelFalloff(page, id, fid, 'invert')).toBe(true);
  expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
});

test('P3-4 canvas labels do not overlap, falloff guides use the effect category color', async ({ page }) => {
  const id = await boot(page);
  const fid = await addEffect(page, id, 'ripple', { direction: 'radial' });
  await page.evaluate(({ id, fid }) => {
    window.app.ui.effects.editEnvelope(id, fid, (env) => { env.falloffs = [{ ...window.Vectura.Falloff.create('radial'), id: 'fo_t1' }]; });
    window.app.ui.effects.select(id, fid);
  }, { id, fid });
  await showEffectsTab(page);
  const out = await page.evaluate(() => {
    const a = window.app;
    a.renderer.draw();
    const EO = window.Vectura.EffectOverlays;
    const labels = EO.lastLabels;
    const pal = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return { labels, cat: pal('--fx-cat-distort') };
  });
  expect(out.labels.length).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < out.labels.length; i += 1) {
    for (let j = i + 1; j < out.labels.length; j += 1) {
      const a = out.labels[i]; const b = out.labels[j];
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlap, `${a.text} overlaps ${b.text}`).toBe(false);
    }
  }
  // Every guide stroke (ripple ring and the falloff rings) is in the Distort category color; the old lime "extra" is gone.
  const used = await page.evaluate(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'strokeStyle');
    const seen = new Set();
    Object.defineProperty(proto, 'strokeStyle', { configurable: true, get() { return desc.get.call(this); }, set(v) { seen.add(String(v)); desc.set.call(this, v); } });
    window.app.renderer.draw();
    Object.defineProperty(proto, 'strokeStyle', desc);
    const norm = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; return x.fillStyle; };
    const css = (n) => norm(getComputedStyle(document.documentElement).getPropertyValue(n).trim());
    return { seen: [...seen].map(norm), cat: css('--fx-cat-distort'), extra: css('--fx-cat-extra') };
  });
  expect(used.seen).toContain(used.cat);
  expect(used.seen).not.toContain(used.extra);
});

test('P3-5 effect guides hide on the Algorithm tab unless an effect row has focus', async ({ page }) => {
  const id = await boot(page);
  const fid = await addEffect(page, id, 'ripple');
  await showEffectsTab(page);
  const wanted = () => page.evaluate(() => window.Vectura.EffectOverlays.guidesWanted(window.app.renderer));
  expect(await wanted()).toBe(true);
  await page.click('#fx-tab-algorithm');
  expect(await wanted()).toBe(false);
  // hit-testing is off too: the handle is not grabbable while hidden.
  const hit = await page.evaluate(() => {
    const a = window.app; const EO = window.Vectura.EffectOverlays;
    const g = EO.collect(a.renderer);
    return g.length;
  });
  expect(hit).toBeGreaterThan(0); // collect is the data; drawing and hit-testing are gated
  const gated = await page.evaluate(() => {
    const a = window.app; const EO = window.Vectura.EffectOverlays;
    const h = EO.collect(a.renderer).flatMap((g) => g.handles || [])[0];
    const f = a.engine.getEffectFrame(a.engine.activeLayerId); const d = f.toDoc(h.at);
    return EO.hitTest(a.renderer, d, 'mouse');
  });
  expect(gated).toBeNull();
  // Focus an effect row in the Layers panel: guides return.
  await page.evaluate(() => { const r = document.querySelector('#layer-list .l6-fxr'); if (r) { r.setAttribute('tabindex', '0'); r.focus(); } });
  expect(await wanted()).toBe(true);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  expect(await wanted()).toBe(false);
});

test('Expand effects via the layer context menu: the first tab reads Path', async ({ page }) => {
  const id = await boot(page);
  await addEffect(page, id, 'ripple');
  await showEffectsTab(page);
  await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
  await page.locator('.menu-entry[data-cmd="fx-expand"]').click();
  await expect(page.locator('#fx-tab-algorithm')).toHaveText('Path');
  expect(await page.evaluate((i) => window.app.engine.getLayerById(i).type, id)).toBe('shape');
});

test('Noise displace: Seed sits at the top (Jitter component) and is not repeated in the envelope', async ({ page }) => {
  const id = await boot(page);
  const fid = await addEffect(page, id, 'noise');
  await showEffectsTab(page);
  const order = await page.evaluate(() => {
    const ed = document.querySelector('#left-section-effects .fx-editor');
    const seed = ed.querySelector('.fx-seed-row');
    const rack = ed.querySelector('.fx-noise-host');
    return { seeds: ed.querySelectorAll('.fx-seed-row').length, seedFirst: !!(seed && rack && (seed.compareDocumentPosition(rack) & Node.DOCUMENT_POSITION_FOLLOWING)) };
  });
  expect(order).toEqual({ seeds: 1, seedFirst: true });
  const h0 = await page.evaluate(() => window.app.history.length);
  await page.click('#left-section-effects .fx-seed-dice');
  expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
  expect(await page.evaluate(({ id, fid }) => window.app.engine.getLayerById(id).effects.find((e) => e.id === fid).seed, { id, fid })).toBeGreaterThanOrEqual(0);
});
