const { test, expect } = require('@playwright/test');

// Mirror as an effect (layer-effects 3A), real input. Spec section 8 behaviors 16, 17, 18, 21
// plus applying from the Effect menu and the context menu, editing axes on the canvas and in the
// panel, wallpaper cycling and undo.

const boot = async (page, layers = 1) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.ui.effects && window.app.engine));
  return page.evaluate((n) => {
    const { engine, renderer, ui } = window.app;
    engine.layers = [];
    const ids = [];
    for (let i = 0; i < n; i += 1) ids.push(engine.addLayer(i % 2 ? 'rings' : 'harmonograph'));
    // The canvas-handle drags below are tuned to a compact closed figure: the converted Lissajous Classic preset.
    const classic = (window.Vectura.PRESETS || []).find((p) => p.id === 'harmonograph-lissajous-classic');
    ids.forEach((id) => {
      const l = engine.getLayerById(id);
      if (l.type === 'harmonograph' && classic) { Object.assign(l.params, JSON.parse(JSON.stringify(classic.params))); engine.generate(id); }
    });
    engine.layers.forEach((l, i) => { l.name = `Layer ${i + 1}`; });
    engine.activeLayerId = ids[0];
    renderer.setSelection([ids[0]], ids[0]);
    renderer.setTool?.('select');
    ui.renderLayers();
    ui.buildControls?.();
    window.__ids = ids;
    return ids;
  }, layers);
};

const effects = (page, id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.map((e) => e.type), id);
const mirrorParams = (page, id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.find((e) => e.type === 'mirror').params, id);
// Every Mirror effect holds exactly one mirror; this lists their axis types in effect order.
const mirrorTypes = (page, id) => page.evaluate((i) => window.app.engine.getLayerById(i).effects.filter((e) => e.type === 'mirror').map((e) => e.params.mirrors.map((m) => m.type).join('+')), id);
const mirrorAxis = (page, id, n) => page.evaluate(({ i, n }) => window.app.engine.getLayerById(i).effects.filter((e) => e.type === 'mirror')[n].params.mirrors[0], { i: id, n });

const applyFromMenubar = async (page, label) => {
  await page.click('#btn-menu-effect');
  await page.hover('#btn-effect-mirror');
  await page.click(`#effect-sub-mirror >> text=${label}`);
};

// Share of 60 sampled output points whose mirror image across the layer's vertical axis lies on the output.
const symmetry = (page, id) => page.evaluate((i) => {
  const a = window.app;
  const layer = a.engine.getLayerById(i);
  const f = a.engine.getEffectFrame(layer);
  const cx = f.toDoc(f.ctx.anchor).x;
  const segs = [];
  const pts = [];
  (layer.paths || []).forEach((p) => {
    const arr = Array.isArray(p) ? p : [];
    for (let k = 0; k < arr.length; k += 1) {
      pts.push(arr[k]);
      if (k) segs.push([arr[k - 1], arr[k]]);
    }
  });
  const dSeg = (p, s) => {
    const [u, v] = s;
    const dx = v.x - u.x; const dy = v.y - u.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (u.x + t * dx), p.y - (u.y + t * dy));
  };
  let ok = 0;
  const n = 60;
  for (let s = 0; s < n; s += 1) {
    const p = pts[Math.floor((s * pts.length) / n)];
    const m = { x: 2 * cx - p.x, y: p.y };
    let best = Infinity;
    for (const sg of segs) { const d = dSeg(m, sg); if (d < best) best = d; if (best < 0.15) break; }
    if (best <= 0.15) ok += 1;
  }
  return ok / n;
}, id);

const screenOf = (page, id, local) => page.evaluate(({ id, local }) => {
  const a = window.app;
  const f = a.engine.getEffectFrame(id);
  const d = f.toDoc(local);
  const s = a.renderer.worldToScreen(d.x, d.y);
  const r = a.renderer.canvas.getBoundingClientRect();
  return { x: r.left + s.x, y: r.top + s.y };
}, { id, local });

test.describe('Mirror as an effect', () => {
  test('Effect > Mirror > Line mirrors the layer (symmetric), shows the editor, and Undo removes it (behavior 16)', async ({ page }) => {
    const [id] = await boot(page);
    const hist = await page.evaluate(() => window.app.history.length);
    await applyFromMenubar(page, 'Line');
    expect(await effects(page, id)).toEqual(['mirror']);
    expect((await mirrorParams(page, id)).center).toBe('layer');
    expect(await symmetry(page, id)).toBeGreaterThanOrEqual(0.95);
    await expect(page.locator('[data-testid="mirror-panel"]')).toBeVisible();
    await expect(page.locator('.mp-step-tag', { hasText: 'Editing mirror' })).toBeVisible();
    await expect(page.locator('[data-fx-mirror-caption]')).toContainText('Effects above Mirror are mirrored. Effects below it may not be.');
    expect(await page.evaluate(() => window.app.history.length)).toBe(hist + 1);
    await page.keyboard.press('Control+KeyZ');
    expect(await effects(page, id)).toEqual([]);
  });

  test('right-click a layer row > Add effect > Mirror > Line adds the effect', async ({ page }) => {
    const [id] = await boot(page);
    await page.locator('#layer-list [data-layer-id] .lvl-name').first().click({ button: 'right' });
    await page.locator('.menu-entry[data-cmd="fx-add-sub"]').hover();
    await page.locator('.menu-submenu .menu-entry[data-cmd="fx-add:mirror:line"]').click();
    expect(await effects(page, id)).toEqual(['mirror']);
  });

  test('Add Layer and Insert menus no longer offer Mirror; Morph stays', async ({ page }) => {
    await boot(page);
    await page.click('#btn-add-layer');
    await expect(page.locator('.lvl-add-item[data-add="mirror"]')).toHaveCount(0);
    await expect(page.locator('.lvl-add-item[data-add="morph"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.click('#btn-menu-insert');
    const items = await page.locator('#btn-menu-insert ~ [data-top-menu-panel] .top-menu-item:visible').allTextContents();
    // Morph is the only modifier entry; main's 3D entries sit after it, and no Mirror item is offered.
    expect(items.map((t) => t.trim())).toEqual(['Morph Modifier', '3D Scene', 'Object', 'Light', 'Boolean group', 'Import 3D Model…']);
    expect(items.join('|')).not.toMatch(/Mirror/);
  });

  test('canvas handles: drag the angle handle and the center puck edit the axis, one undo step each', async ({ page }) => {
    const [id] = await boot(page);
    await applyFromMenubar(page, 'Line');
    await page.evaluate(() => window.app.renderer.draw());
    const geo = await page.evaluate((i) => {
      const f = window.app.engine.getEffectFrame(i);
      return { a: f.ctx.anchor, R: f.ctx.R };
    }, id);
    // The rotate handle sits where the axis leaves the visible page (the true axis end is off-canvas, where
    // the canvas clips overlays): read its spot from the overlay and require it to be inside the page.
    const hAt = await page.evaluate(() => {
      const EO = window.Vectura.EffectOverlays; const r = window.app.renderer;
      const t = EO.resolveTarget(r);
      const h = EO.collect(r).flatMap((g) => g.handles || []).find((x) => /:angle$/.test(x.id));
      return { at: h.at, rotate: h.icon === 'rotate', page: window.app.engine.getBounds() };
    });
    expect(hAt.rotate).toBe(true);
    expect(hAt.at.y).toBeLessThanOrEqual(hAt.page.height - hAt.page.m);
    const from = await screenOf(page, id, hAt.at);
    const to = await screenOf(page, id, { x: geo.a.x + geo.R * 1.2, y: geo.a.y }); // swing to 0 degrees
    const h0 = await page.evaluate(() => window.app.history.length);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2 + 10, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    const ang = (await mirrorParams(page, id)).mirrors[0].angle;
    expect(Math.abs(ang)).toBeLessThan(6);
    // The panel follows the model in place after a canvas drag (no rebuild): angle slider and dial pin agree.
    const panelAngle = await page.locator('.fx-mirror-panel [data-mp-slider="angle"] input[type="range"]').inputValue();
    expect(Math.abs(Number(panelAngle) - ang)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Number(await page.locator('.fx-mirror-panel .mp-dial[data-dial-param="angle"]').getAttribute('aria-valuenow')) - ang)).toBeLessThanOrEqual(0.5);
    expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 1);
    // Center puck.
    const puck = await screenOf(page, id, { x: geo.a.x, y: geo.a.y });
    await page.mouse.move(puck.x, puck.y);
    await page.mouse.down();
    await page.mouse.move(puck.x + 20, puck.y + 15, { steps: 6 });
    await page.mouse.up();
    const m = (await mirrorParams(page, id)).mirrors[0];
    expect(Math.abs(m.xShift) + Math.abs(m.yShift)).toBeGreaterThan(1);
    expect(await page.evaluate(() => window.app.history.length)).toBe(h0 + 2);
    await page.keyboard.press('Control+KeyZ');
    const m2 = (await mirrorParams(page, id)).mirrors[0];
    expect(m2.xShift).toBe(0);
  });

  test('Effect > Mirror > Radial adds a second one-axis Mirror effect; Count 4 draws 8 dihedral spokes; Center Page changes the output (behavior 18)', async ({ page }) => {
    const [id] = await boot(page);
    await applyFromMenubar(page, 'Line');
    const before = await page.evaluate((i) => JSON.stringify(window.app.engine.getLayerById(i).paths), id);
    await expect(page.getByText('Add mirror')).toHaveCount(0);
    await applyFromMenubar(page, 'Radial');
    expect(await mirrorTypes(page, id)).toEqual(['line', 'radial']);
    const radial = page.locator('.mp-editor-body .vx-pic-tile[data-set="count"]');
    if (await radial.count()) await radial.filter({ hasText: '4' }).first().click();
    else {
      const sl = page.locator('[data-mp-slider="count"] input.ctrl-slider');
      await sl.fill('4');
    }
    expect((await mirrorAxis(page, id, 1)).count).toBe(4);
    const spokes = await page.evaluate(() => window.Vectura.EffectOverlays.collect(window.app.renderer).filter((g) => g.kind === 'line' && g.effectId).length);
    expect(spokes).toBeGreaterThanOrEqual(8); // the focused Radial's 8 dihedral spokes (the Line effect's axis may add one)
    const afterRadial = await page.evaluate((i) => JSON.stringify(window.app.engine.getLayerById(i).paths), id);
    expect(afterRadial).not.toBe(before);
    await page.locator('[data-fx-mirror-center] [data-val="page"]').click();
    const centers = await page.evaluate((i) => window.app.engine.getLayerById(i).effects.filter((e) => e.type === 'mirror').map((e) => e.params.center), id);
    expect(centers[1]).toBe('page');
    const afterPage = await page.evaluate((i) => JSON.stringify(window.app.engine.getLayerById(i).paths), id);
    expect(afterPage).not.toBe(afterRadial);
  });

  test('Effect > Mirror after editing a parameter (Center = Page, then a Count edit) still adds one-axis effects (18b)', async ({ page }) => {
    const [id] = await boot(page);
    await applyFromMenubar(page, 'Line');
    await page.locator('[data-fx-mirror-center] [data-val="page"]').click();
    expect((await mirrorParams(page, id)).center).toBe('page');
    await applyFromMenubar(page, 'Radial');
    expect(await mirrorTypes(page, id)).toEqual(['line', 'radial']);
    const tile = page.locator('.mp-editor-body .vx-pic-tile[data-set="count"]');
    if (await tile.count()) await tile.filter({ hasText: '4' }).first().click();
    else await page.locator('[data-mp-slider="count"] input.ctrl-slider').fill('4');
    expect((await mirrorAxis(page, id, 1)).count).toBe(4);
    await applyFromMenubar(page, 'Arc');
    expect(await mirrorTypes(page, id)).toEqual(['line', 'radial', 'arc']);
  });

  test('order demo: Twist below Mirror breaks the symmetry; Alt+Up above Mirror restores it (behavior 17)', async ({ page }) => {
    const [id] = await boot(page);
    await applyFromMenubar(page, 'Line');
    await page.click('#btn-menu-effect');
    await page.hover('#btn-effect-distort');
    await page.click('#effect-sub-distort >> text=Twist');
    expect(await effects(page, id)).toEqual(['mirror', 'twist']);
    expect(await symmetry(page, id)).toBeLessThan(0.8);
    const row = page.locator('#left-section-effects .vx-row[data-fx-type="twist"]');
    await row.focus();
    await page.keyboard.press('Alt+ArrowUp');
    expect(await effects(page, id)).toEqual(['twist', 'mirror']);
    expect(await symmetry(page, id)).toBeGreaterThanOrEqual(0.95);
  });

  test('multi-select wrap: Effect > Mirror > Line with two layers makes "Mirror group 1" (behavior 21), undo restores', async ({ page }) => {
    const ids = await boot(page, 2);
    await page.evaluate((ids) => { window.app.renderer.setSelection(ids, ids[1]); window.app.engine.activeLayerId = ids[1]; window.app.ui.renderLayers(); }, ids);
    await page.click('#btn-menu-effect');
    await page.hover('#btn-effect-mirror');
    await expect(page.locator('#effect-sub-mirror')).toContainText('Groups the 2 selected layers');
    await page.click('#effect-sub-mirror >> text=Line');
    const info = await page.evaluate((ids) => {
      const g = window.app.engine.layers.find((l) => l.name === 'Mirror group 1');
      return g ? { effects: g.effects.map((e) => e.type), kids: ids.map((i) => window.app.engine.getLayerById(i).parentId === g.id) } : null;
    }, ids);
    expect(info).toEqual({ effects: ['mirror'], kids: [true, true] });
    await page.keyboard.press('Control+KeyZ');
    expect(await page.evaluate(() => window.app.engine.layers.some((l) => l.name === 'Mirror group 1'))).toBe(false);
  });

  test('Cmd/Ctrl+Right cycles the wallpaper group of the focused Mirror effect', async ({ page }) => {
    const [id] = await boot(page);
    await applyFromMenubar(page, 'Wallpaper');
    const group = async () => (await mirrorParams(page, id)).mirrors[0].group;
    const g0 = await group();
    await page.locator('#left-section-effects').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Control+ArrowRight');
    expect(await group()).not.toBe(g0);
  });

  test('legacy mirror containers still render and edit with the old panel', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.engine));
    await page.evaluate(() => {
      const eng = window.app.engine;
      eng.activeLayerId = eng.addLayer('wavetable');
      eng.activeLayerId = eng.addModifierLayer('mirror');
      window.app.ui.renderLayers();
      window.app.ui.buildControls();
    });
    await expect(page.locator('.mp-root').first()).toBeVisible();
    expect(await page.evaluate(() => window.app.engine.getActiveLayer().modifier.mirrors.length)).toBe(1);
  });
});
