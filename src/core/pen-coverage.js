/**
 * Pen coverage compensation — window.Vectura.PenCoverage (w3 ink-a). Pure maths plus a small calibration store.
 *
 * A pen lays a line of width w (mm). Parallel lines at spacing s cover min(1, w / s) of the paper. A tone style
 * that picks spacing from a pen of design width d lands darker or lighter when the real laid width differs, and
 * dark tones clog when s falls below about the laid width. This module predicts that and corrects it.
 *
 *   effectiveWidth(pen, paperType)       -> { laidMm, gain, effMm }   laid width x calibrated gain
 *   coverage(effMm, spacingMm)           -> 0..1 predicted coverage
 *   maxCoverage(effMm)                   -> highest coverage that does not clog (1 / minGapFactor)
 *   spacingFor(coverage, effMm)          -> { spacingMm, clamped }    spacing for a target coverage, never clogged
 *   compensateSpacing(spacing, designMm, effMm) -> spacing that keeps the designed coverage on the real pen
 *   toneStrip(opts)                      -> { paths, rows, patches, widthMm, heightMm }  printable strip geometry
 *   calibrateFromStrip(laidMm, spacings, solidIndex) -> gain
 *   getGain / setGain / clearGain        calibration per pen and paper (localStorage, outside any document)
 *   addToneStripLayer(app, pen, paperType) adds the strip to the document as a shape layer
 *
 * Calibration never changes a document: with compensation off nothing here is called.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const CFG = () => Vectura.PEN_COVERAGE || {};
  const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (v, n = 4) => { const k = 10 ** n; return Math.round(v * k) / k; };

  // ---- calibration store ------------------------------------------------------

  let storageOverride = null;
  const storage = () => {
    if (storageOverride) return storageOverride;
    try { return G.localStorage || null; } catch (_e) { return null; }
  };
  const setStorage = (s) => { storageOverride = s || null; cache = null; };

  let cache = null;
  const readAll = () => {
    if (cache) return cache;
    cache = {};
    const st = storage();
    if (!st) return cache;
    try {
      const raw = JSON.parse(st.getItem(CFG().storageKey) || 'null');
      if (raw && typeof raw === 'object' && raw.gains && typeof raw.gains === 'object') {
        Object.keys(raw.gains).forEach((k) => { const g = Number(raw.gains[k]); if (Number.isFinite(g)) cache[k] = g; });
      }
    } catch (_e) { cache = {}; }
    return cache;
  };
  const writeAll = () => {
    const st = storage();
    if (!st) return false;
    try { st.setItem(CFG().storageKey, JSON.stringify({ schema: 'vectura-pen-coverage', version: 1, gains: readAll() })); return true; } catch (_e) { return false; }
  };

  const penKey = (pen, paperType) => `${(pen && pen.model) || 'plain'}|${(pen && (pen.size || pen.width)) || ''}|${paperType || 'none'}`;
  const clampGain = (g) => { const r = CFG().gainRange || [0.5, 3]; return clamp(fin(g, 1), r[0], r[1]); };
  const getGain = (pen, paperType) => {
    const g = readAll()[penKey(pen, paperType)];
    return Number.isFinite(g) ? clampGain(g) : 1;
  };
  const hasGain = (pen, paperType) => Number.isFinite(readAll()[penKey(pen, paperType)]);
  const setGain = (pen, paperType, gain) => {
    const all = readAll();
    const key = penKey(pen, paperType);
    if (!(key in all) && Object.keys(all).length >= fin(CFG().maxEntries, 200)) return false;
    all[key] = round(clampGain(gain));
    return writeAll();
  };
  const clearGain = (pen, paperType) => { delete readAll()[penKey(pen, paperType)]; return writeAll(); };

  // ---- coverage maths ----------------------------------------------------------

  const laidWidthOf = (pen, paperType) => {
    const PM = Vectura.PenModel;
    const base = Math.max(0.01, fin(pen && pen.width, 0.3));
    if (!PM || !PM.resolveTraits || !Vectura.Paper) return base;
    try {
      const paper = Vectura.Paper.forType(paperType);
      const info = (Vectura.PAPERS && Vectura.PAPERS.TYPES && Vectura.PAPERS.TYPES[paperType]) || {};
      const t = PM.resolveTraits(pen, paper, info);
      return t && Number.isFinite(t.laidW) && t.laidW > 0 ? t.laidW : base;
    } catch (_e) { return base; }
  };

  const effectiveWidth = (pen, paperType) => {
    const laidMm = laidWidthOf(pen, paperType);
    const gain = getGain(pen, paperType);
    return { laidMm, gain, effMm: laidMm * gain };
  };

  const minGap = () => Math.max(1, fin(CFG().minGapFactor, 1.45));
  const coverage = (effMm, spacingMm) => (spacingMm > 0 ? clamp(effMm / spacingMm, 0, 1) : 1);
  const maxCoverage = () => 1 / minGap();
  const minSpacing = (effMm) => Math.max(minGap() * effMm, fin(CFG().minSpacingMm, 0.12));

  const spacingFor = (cov, effMm) => {
    const c = clamp(fin(cov, 0), 0.001, 1);
    const want = effMm / c;
    const floor = minSpacing(effMm);
    return { spacingMm: Math.max(want, floor), clamped: want < floor - 1e-9 };
  };

  // Spacing that keeps the coverage a design made for a pen of designMm when the pen really lays effMm.
  const compensateSpacing = (spacingMm, designMm, effMm) => {
    const ratio = designMm > 0 ? effMm / designMm : 1;
    return Math.max(spacingMm * ratio, minSpacing(effMm));
  };

  // ---- tone strip ---------------------------------------------------------------

  const lerp = (a, b, t) => a + (b - a) * t;

  // Spacings of the tune row, loosest first: geometric from 2.2 x laid down to 0.55 x laid.
  const tuneSpacings = (laidMm, steps) => {
    const n = Math.max(2, steps);
    const hi = 2.2 * laidMm; const lo = 0.55 * laidMm;
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(round(hi * Math.pow(lo / hi, i / (n - 1))));
    return out;
  };

  const patchLines = (x0, y0, w, h, spacing, angleDeg) => {
    const out = [];
    const a = (angleDeg * Math.PI) / 180;
    const ca = Math.cos(a); const sa = Math.sin(a);
    if (Math.abs(sa) < 1e-9) {
      const n = Math.min(400, Math.floor((h - 1e-9) / spacing) + 1);
      const used = (n - 1) * spacing;
      const off = (h - used) / 2;
      for (let i = 0; i < n; i += 1) {
        const y = y0 + off + i * spacing;
        out.push([{ x: x0, y }, { x: x0 + w, y }]);
      }
      return out;
    }
    // general angle: clip the infinite lines to the rect with a rotated sweep
    const cx = x0 + w / 2; const cy = y0 + h / 2;
    const R = Math.hypot(w, h) / 2;
    const n = Math.min(400, Math.floor(R / spacing));
    for (let i = -n; i <= n; i += 1) {
      const d = i * spacing;
      const px = cx - sa * d; const py = cy + ca * d;
      let t0 = -R; let t1 = R;
      const clip = (p, dir, lo, hi) => {
        if (Math.abs(dir) < 1e-12) return p >= lo && p <= hi;
        let a0 = (lo - p) / dir; let a1 = (hi - p) / dir;
        if (a0 > a1) [a0, a1] = [a1, a0];
        t0 = Math.max(t0, a0); t1 = Math.min(t1, a1);
        return t0 <= t1;
      };
      if (clip(px, ca, x0, x0 + w) && clip(py, sa, y0, y0 + h) && t1 - t0 > 1e-6) {
        out.push([{ x: px + ca * t0, y: py + sa * t0 }, { x: px + ca * t1, y: py + sa * t1 }]);
      }
    }
    return out;
  };

  /**
   * Printable strip: three rows of patches (left to right = step 1..n).
   *   tune         spacing falls from 2.2 x to 0.55 x the laid width: where the lines merge tells the real width
   *   designed     coverage ramp 10..95 % with spacing = design width / coverage (what an uncompensated style draws)
   *   compensated  the same ramp with the effective width and the clog floor
   * Step 1..n marks (counting ticks) sit above each tune patch. Paths carry meta {algorithm:'penToneStrip', row, step}.
   * opts: { pen, paperType, steps, originMm:{x,y}, maxWidthMm }
   */
  const toneStrip = (opts = {}) => {
    const S = CFG().strip || {};
    const pen = opts.pen || {};
    const steps = Math.max(2, Math.min(24, Math.round(fin(opts.steps, S.steps || 10))));
    const eff = effectiveWidth(pen, opts.paperType);
    const designMm = Math.max(0.01, fin(pen.width, 0.3));
    let pw = fin(S.patchMm && S.patchMm.w, 16); const ph = fin(S.patchMm && S.patchMm.h, 12);
    const gap = fin(S.gapMm, 3); const rowGap = fin(S.rowGapMm, 8);
    const maxW = fin(opts.maxWidthMm, 0);
    if (maxW > 0 && steps * pw + (steps - 1) * gap > maxW) pw = Math.max(4, (maxW - (steps - 1) * gap) / steps);
    const ox = fin(opts.originMm && opts.originMm.x, 0); const oy = fin(opts.originMm && opts.originMm.y, 0);
    const tickH = 2.2;
    const cMin = fin(S.coverageMin, 0.1); const cMax = fin(S.coverageMax, 0.95);
    const angle = fin(S.angleDeg, 0);
    const tune = tuneSpacings(eff.laidMm, steps);
    const paths = [];
    const patches = [];
    const addPatch = (row, step, x, y, spacing, target) => {
      const lines = patchLines(x, y, pw, ph, spacing, angle);
      lines.forEach((pts) => { pts.meta = { algorithm: 'penToneStrip', row, step, spacingMm: round(spacing) }; paths.push(pts); });
      patches.push({ row, step, spacingMm: round(spacing), coverage: round(coverage(eff.effMm, spacing), 3), target: target == null ? null : round(target, 3), x, y });
    };
    const rowY = (r) => oy + tickH + 1 + r * (ph + rowGap);
    for (let i = 0; i < steps; i += 1) {
      const x = ox + i * (pw + gap);
      // counting ticks (step i + 1 ticks, 1 mm apart)
      for (let k = 0; k <= i; k += 1) {
        const tx = x + 0.5 + k * Math.min(1.2, (pw - 1) / Math.max(1, steps));
        const t = [{ x: tx, y: oy }, { x: tx, y: oy + tickH }];
        t.meta = { algorithm: 'penToneStrip', row: 'tick', step: i + 1 };
        paths.push(t);
      }
      addPatch('tune', i + 1, x, rowY(0), tune[i]);
      const cov = lerp(cMin, cMax, i / (steps - 1));
      addPatch('designed', i + 1, x, rowY(1), Math.max(fin(CFG().minSpacingMm, 0.12), designMm / cov), cov);
      const sp = spacingFor(cov, eff.effMm);
      addPatch('compensated', i + 1, x, rowY(2), sp.spacingMm, cov);
    }
    return {
      paths, patches, steps, tuneSpacings: tune, laidMm: eff.laidMm, effMm: eff.effMm, gain: eff.gain,
      widthMm: steps * pw + (steps - 1) * gap, heightMm: tickH + 1 + 3 * ph + 2 * rowGap,
    };
  };

  // The first solid patch k (1-based) of the tune row: lines merge when spacing <= the real width, so the real
  // width sits between that patch's spacing and the previous one (geometric mean). Returns the width gain.
  const calibrateFromStrip = (laidMm, spacings, solidIndex) => {
    const list = Array.isArray(spacings) ? spacings : [];
    if (!list.length || !(laidMm > 0)) return 1;
    const k = clamp(Math.round(fin(solidIndex, 1)), 1, list.length);
    const here = list[k - 1];
    const eff = k > 1 ? Math.sqrt(here * list[k - 2]) : here;
    return clampGain(eff / laidMm);
  };

  const addToneStripLayer = (app, pen, paperType, opts = {}) => {
    const engine = app && app.engine;
    if (!engine || typeof engine.addShapeLayer !== 'function' || !pen) return { ok: false, reason: 'no-engine' };
    const SET = Vectura.SETTINGS || {};
    const m = fin(SET.margin, 20);
    const strip = toneStrip({ pen, paperType, steps: opts.steps, originMm: { x: m, y: m }, maxWidthMm: Math.max(40, fin(SET.width, 297) - 2 * m) });
    if (typeof app.pushHistory === 'function') app.pushHistory();
    const id = engine.addShapeLayer((CFG().strip || {}).layerName || 'Tone strip test', strip.paths);
    const layer = engine.layers && engine.layers.find((l) => l.id === id);
    if (layer && pen.id) { layer.penId = pen.id; if (pen.color) layer.color = pen.color; }
    if (typeof engine.generate === 'function') engine.generate(id);
    if (app.render) app.render();
    if (app.ui && app.ui.renderLayers) app.ui.renderLayers();
    return { ok: true, id, strip };
  };

  Vectura.PenCoverage = {
    effectiveWidth, coverage, maxCoverage, minSpacing, spacingFor, compensateSpacing,
    toneStrip, tuneSpacings, calibrateFromStrip, addToneStripLayer,
    getGain, setGain, clearGain, hasGain, penKey, setStorage,
  };
})();
