/* Real-input drag benchmark for effect drags on dense layers (layer-effects F3).
 * node tests/perf/tools/effects-drag-bench.js <port> [label]
 * Scenarios: slider (Ripple Amplitude), handle (Ripple wavelength ring), mirror (Mirror group angle handle).
 * Reports per-frame times (rAF gap median/p95/max) during the drag and release-to-final (ms from
 * mouse up until the layer's point count stops changing and the main thread is quiet). */
const { chromium } = require('playwright');
const port = process.argv[2] || '4696';
const label = process.argv[3] || '';
const which = (process.argv[4] || 'slider,handle,mirror').split(',');

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

const setup = (kind) => `(() => {
  const a = window.app; a.engine.layers = [];
  const id = a.engine.addLayer('flowfield'); const L = a.engine.getLayerById(id); L.params.seed = 4242; a.engine.generate(id);
  a.engine.activeLayerId = id; a.renderer.setSelection([id], id); a.renderer.setTool && a.renderer.setTool('select');
  a.ui.renderLayers(); a.ui.buildControls();
  let owner = id;
  if (${JSON.stringify(kind)} === 'mirror') {
    const id2 = a.engine.addLayer('flowfield'); a.engine.getLayerById(id2).params.seed = 77; a.engine.generate(id2);
    const r = window.Vectura.EffectsOps.wrapInMirrorGroup(a.engine, [id, id2], 'line'); owner = r.groupId;
    a.engine.activeLayerId = owner; a.renderer.setSelection([owner], owner); a.ui.renderLayers(); a.ui.effects.select(owner, r.effectId);
  } else {
    ['ripple', 'noise', 'twist'].forEach((t) => a.ui.effects.run('add', { type: t }));
    const eff = a.engine.getLayerById(id).effects;
    a.ui.effects.select(id, eff.find((e) => e.type === 'ripple').id);
  }
  a.engine.computeAllDisplayGeometry(); a.renderer.draw();
  return { id, owner };
})()`;

const pts = (page, id) => page.evaluate((i) => {
  const a = window.app; const l = a.engine.getLayerById(i);
  return (a.engine.getRenderablePaths(l) || []).reduce((n, p) => n + (Array.isArray(p) ? p.length : 0), 0);
}, id);

async function run(page, kind) {
  await page.addInitScript(() => { window.__MARKS = true; });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.app && window.app.ui && window.app.ui.effects && window.app.engine);
  const { id, owner } = await page.evaluate(setup(kind === 'handle' ? 'layer' : kind));
  if (kind !== 'mirror') {
    const eid = await page.evaluate((i) => window.app.engine.getLayerById(i).effects.find((e) => e.type === 'ripple').id, id);
    await page.evaluate(({ i, e }) => window.app.ui.effects.select(i, e), { i: id, e: eid });
    await page.click('#fx-tab-effects');
  }
  if (kind !== 'slider') await page.evaluate(() => { const r = window.app.renderer; r.scale *= 0.55; r.draw(); });
  await page.waitForTimeout(500);
  // frame monitor + regen timer
  await page.evaluate((ownerId) => {
    window.__gaps = []; window.__regens = []; window.__long = [];
    let last = performance.now();
    const tick = (t) => { window.__gaps.push(t - last); last = t; window.__raf = requestAnimationFrame(tick); };
    window.__raf = requestAnimationFrame(tick);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push({ s: e.startTime, d: e.duration }))).observe({ entryTypes: ['longtask'] }); } catch (_) { /* */ }
    window.__marks = []; const wrap = (o, n) => { const f = o[n]; if (!f) return; o[n] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { window.__marks.push([n, Math.round(t), Math.round(performance.now() - t)]); } }; };
    if (new URLSearchParams(location.search).get('x') !== '1' && window.__MARKS) { wrap(window.app.engine, '_primeLayerEffects'); wrap(window.app, 'render'); wrap(window.app.ui, 'renderLayers'); wrap(window.app.engine, 'computeAllDisplayGeometry'); wrap(window.app.renderer, 'draw'); }
    const eng = window.app.engine; const orig = eng.regenerateEffects.bind(eng);
    eng.regenerateEffects = (ids, o) => { const t = performance.now(); const r = orig(ids, o); window.__regens.push({ preview: !!(o && o.preview), ms: performance.now() - t, at: t, stack: (o && o.preview) ? '' : new Error().stack.split('\n').slice(2,7).join('|') }); return r; };
  }, owner);
  const stat = await page.evaluate(() => window.__gaps.length);
  let from; let to; let moves = 40;
  if (kind === 'slider') {
    const s = page.locator('.fx-editor input[data-param="amplitude"]').first();
    await s.scrollIntoViewIfNeeded();
    const b = await s.boundingBox();
    from = { x: b.x + b.width * 0.15, y: b.y + b.height / 2 }; to = { x: b.x + b.width * 0.85, y: b.y + b.height / 2 };
  } else {
    const geo = await page.evaluate((o) => {
      const f = window.app.engine.getEffectFrame(o); const c = f.ctx;
      const sc = (x, y) => { const d = f.toDoc({ x, y }); const s = window.app.renderer.worldToScreen(d.x, d.y); const r = window.app.renderer.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; };
      return window.__kind === 'x' ? null : { a: c.anchor, R: c.R, mk: null };
    }, owner);
    const sc = (x, y) => page.evaluate(({ o, x, y }) => { const f = window.app.engine.getEffectFrame(o); const d = f.toDoc({ x, y }); const s = window.app.renderer.worldToScreen(d.x, d.y); const r = window.app.renderer.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, { o: owner, x, y });
    if (kind === 'mirror') {
      const hh = await page.evaluate((o) => {
        const EO = window.Vectura.EffectOverlays; const t = EO.resolveTarget(window.app.renderer);
        const hs = []; EO.guidesOf(t.effect, t.ctx).forEach((g) => (g.handles || []).forEach((h) => hs.push({ id: h.id, at: h.at })));
        return { hs, a: t.ctx.anchor };
      }, owner);
      const h = hh.hs.find((x) => /:angle$/.test(x.id)) || hh.hs[0];
      const rot = (pt, deg) => { const r = deg * Math.PI / 180; const dx = pt.x - hh.a.x; const dy = pt.y - hh.a.y; return { x: hh.a.x + dx * Math.cos(r) - dy * Math.sin(r), y: hh.a.y + dx * Math.sin(r) + dy * Math.cos(r) }; };
      from = await sc(h.at.x, h.at.y); const e = rot(h.at, 70); to = await sc(e.x, e.y);
    }
    else {
      const w0 = await page.evaluate((i) => window.app.engine.getLayerById(i).effects.find((e) => e.type === 'ripple').params.wavelength, id);
      from = await sc(geo.a.x + w0 * Math.cos(-Math.PI / 4), geo.a.y + w0 * Math.sin(-Math.PI / 4));
      to = await sc(geo.a.x + 22 * Math.cos(-Math.PI / 4), geo.a.y + 22 * Math.sin(-Math.PI / 4));
    }
  }
  if (process.env.DBG) console.log(JSON.stringify({ from, to }), await page.evaluate(({fx,fy}) => { const r=window.app.renderer; const rc=r.canvas.getBoundingClientRect(); const w=r.screenToWorld(fx-rc.left,fy-rc.top); return JSON.stringify({w, hit: !!window.Vectura.EffectOverlays.hitTest(r,w,'mouse'), tool:r.activeTool, sel: r.selectedLayerId, scale:r.scale}); }, {fx: from.x, fy: from.y}));
  const p0 = await pts(page, id);
  const h0 = await page.evaluate(() => window.app.history.length);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => { window.__gaps.length = 0; window.__regens.length = 0; window.__long.length = 0; window.__t0 = performance.now(); window.__marks && (window.__marks.length = 0); });
  let cdp = null;
  if (process.env.PROF) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); }
  for (let i = 1; i <= moves; i += 1) {
    const t = i / moves;
    await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
  }
  const drawMs = await page.evaluate(() => (window.__marks || []).filter((m) => m[0] === 'draw').map((m) => m[2]));
  const drag = await page.evaluate(() => ({ gaps: window.__gaps.slice(), regens: window.__regens.slice(), dur: performance.now() - window.__t0 }));
  await page.evaluate(() => { window.__gaps.length = 0; window.__long.length = 0; window.__regens.length = 0; });
  if (cdp && !process.env.PROFREL) { const { profile } = await cdp.send('Profiler.stop'); require('fs').writeFileSync(process.env.PROF + '.drag.' + kind + '.cpuprofile', JSON.stringify(profile)); cdp = null; }
  if (cdp && process.env.PROFREL) { await cdp.send('Profiler.stop'); await cdp.send('Profiler.start'); }
  const up0 = await page.evaluate(() => performance.now());
  await page.mouse.up();
  // settle: wait until count stops changing for 1.2 s
  let lastChange = 0; let prev = -1; const t0 = Date.now(); let pmid = null;
  while (Date.now() - t0 < 15000) {
    const n = await pts(page, id);
    if (n !== prev) { prev = n; lastChange = Date.now() - t0; }
    if (Date.now() - t0 - lastChange > 1200) break;
    await page.waitForTimeout(40);
  }
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); require('fs').writeFileSync(process.env.PROF + '.' + kind + '.cpuprofile', JSON.stringify(profile)); }
  const rel = await page.evaluate((u) => ({ gaps: window.__gaps.slice(), long: window.__long.map((l) => ({ at: l.s - u, d: l.d })), regens: window.__regens.map((r) => ({ ...r, at: r.at - u })) }), up0);
  const h1 = await page.evaluate(() => window.app.history.length);
  const dm = drag.regens.filter((r) => r.preview).map((r) => r.ms);
  const relLong = rel.long.reduce((m, l) => Math.max(m, l.d), 0);
  const relDone = rel.regens.length ? Math.max(...rel.regens.map((r) => r.at + r.ms)) : 0;
  const out = {
    kind, label, ptsStart: p0, ptsFinal: prev, hist: h1 - h0, dragMs: Math.round(drag.dur),
    frameMedian: +q(drag.gaps, 0.5).toFixed(1), frameP95: +q(drag.gaps, 0.95).toFixed(1), frameMax: +Math.max(0, ...drag.gaps).toFixed(1),
    drawCalls: drawMs.length, drawMedian: +q(drawMs, 0.5).toFixed(1), drawP95: +q(drawMs, 0.95).toFixed(1),
    previewRegens: dm.length, regenMedian: +q(dm, 0.5).toFixed(1), regenP95: +q(dm, 0.95).toFixed(1), regenMax: +Math.max(0, ...dm).toFixed(1),
    releaseToFinalMs: Math.round(Math.max(lastChange, relDone)), releaseRegenMs: rel.regens.map((r) => Math.round(r.ms)), relStack: process.env.DBG ? rel.regens.map((r) => r.stack) : undefined,
    postReleaseMaxFrameGap: +Math.max(0, ...rel.gaps).toFixed(0), postReleaseLongestTask: Math.round(relLong), marks: process.env.DBG ? await page.evaluate((u) => window.__marks.filter((m) => m[1] >= u).map((m) => [m[0], Math.round(m[1] - u), m[2]]), up0) : undefined, longs: process.env.DBG ? rel.long.map((l) => [Math.round(l.at), Math.round(l.d)]) : undefined, postReleaseGapsOver100: rel.gaps.filter((g) => g > 100).length,
  };
  return out;
}

(async () => {
  const b = await chromium.launch();
  const out = [];
  for (const k of which) {
    const page = await b.newPage({ viewport: { width: 1500, height: 900 } });
    out.push(await run(page, k));
    await page.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
