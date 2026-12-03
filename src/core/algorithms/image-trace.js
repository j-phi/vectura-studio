/**
 * imageTrace algorithm — "Image Trace".
 *
 * Turns a picture into pen strokes through the tone engine: the photo becomes a Vectura.ToneMap
 * (gamma / contrast / levels / blur / invert) and up to three stacked Vectura.ToneStyles styles
 * (hatch, cross-hatch, waves, contour, + whatever else is registered) are generated from it. Each
 * stacked style has a tonal mask (all / light / mid / shadow / custom range) that clips its strokes
 * to those tones, and its own pen. Line spacing never drops below 1.45 x the assigned pen width.
 * Ink length (metres) and any budget messages are reported through Vectura.ImageTrace.reports.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

  const CONFIG = Object.freeze({
    minGapPenFactor: 1.45, // spacing never below this x the pen width
    maxStack: 3,
    inkWarnM: 40,
    inkStrongM: 80,
    maxPaths: 100000,
    maskStepMm: 0.3,
    masks: Object.freeze({
      all: [0, 1], light: [0, 0.35], mid: [0.35, 0.65], shadow: [0.65, 1],
    }),
  });

  const weakReports = new WeakMap();
  const polyLength = (path) => {
    let s = 0;
    for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return s;
  };

  const minSpacingMm = (penWidthMm) => CONFIG.minGapPenFactor * penWidthMm;
  const inkLevel = (metres) => (metres > CONFIG.inkStrongM ? 'strong' : metres > CONFIG.inkWarnM ? 'warn' : 'ok');

  const maskRange = (entry) => {
    const mode = entry && entry.mask;
    if (mode === 'custom') {
      const lo = clamp(finite(entry.maskLo, 0.3), 0, 1);
      const hi = clamp(finite(entry.maskHi, 1), 0, 1);
      return lo <= hi ? [lo, hi] : [hi, lo];
    }
    return CONFIG.masks[mode] || CONFIG.masks.all;
  };

  // w2-image-b: params a style wants on a NEW entry (kept out of style.defaults so older saved layers behave as before).
  const newEntryParams = (style) => ({ ...((Vectura.TONE_CONFIG && Vectura.TONE_CONFIG.newEntryParams && Vectura.TONE_CONFIG.newEntryParams[style]) || {}) });
  const newEntry = (style = 'hatch', extra = {}) => ({
    id: `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    style, visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params: newEntryParams(style), ...extra,
  });

  const defaultStack = () => [{
    id: 's1', style: 'hatch', visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params: {},
  }];

  const normalizeStack = (raw, limit = CONFIG.maxStack /* w4-image-a: regions allow up to 6 entries */) => {
    const list = Array.isArray(raw) ? raw : [];
    const out = list.filter((e) => e && typeof e === 'object').slice(0, limit).map((e, i) => ({
      id: String(e.id || `s${i + 1}`),
      style: String(e.style || 'hatch'),
      visible: e.visible !== false,
      mask: ['all', 'light', 'mid', 'shadow', 'custom'].includes(e.mask) ? e.mask : 'all',
      maskLo: finite(e.maskLo, 0.3),
      maskHi: finite(e.maskHi, 1),
      penId: typeof e.penId === 'string' ? e.penId : '',
      role: typeof e.role === 'string' ? e.role : '', // w2-ink-a
      usage: clamp(finite(e.usage, 1), 0.05, 1), // w3-image-a: share of the darkness this style consumes (residual stack)
      params: e.params && typeof e.params === 'object' ? e.params : {},
    }));
    return out;
  };

  // Keep only the stretches of a path where `inMask(x, y)` holds. Works on straight 2-point lines
  // (stays straight) and on dense polylines; boundaries are bisected so cuts are exact to ~0.002 mm.
  const clipPathToMask = (path, inMask, stepMm) => {
    const out = [];
    let run = [];
    const push = (x, y) => {
      const last = run[run.length - 1];
      if (!last || Math.abs(last.x - x) > 1e-9 || Math.abs(last.y - y) > 1e-9) run.push({ x, y });
    };
    const flush = () => {
      if (run.length > 1 && polyLength(run) > 1e-6) { run.meta = { ...(path.meta || {}) }; out.push(run); }
      run = [];
    };
    let prev = path[0];
    let prevIn = inMask(prev.x, prev.y);
    if (prevIn) push(prev.x, prev.y);
    for (let i = 1; i < path.length; i++) {
      const b = path[i];
      const dx = b.x - prev.x; const dy = b.y - prev.y;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / stepMm));
      const at = (t) => [prev.x + dx * t, prev.y + dy * t];
      let ta = 0; let sa = prevIn;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const pt = at(t);
        const s = inMask(pt[0], pt[1]);
        if (s !== sa) {
          let lo = ta; let hi = t;
          for (let it = 0; it < 8; it++) {
            const mid = (lo + hi) / 2; const mp = at(mid);
            if (inMask(mp[0], mp[1]) === sa) lo = mid; else hi = mid;
          }
          if (sa) { const q = at(lo); push(q[0], q[1]); flush(); } else { const q = at(hi); push(q[0], q[1]); }
          sa = s;
        }
        ta = t;
      }
      if (sa) push(b.x, b.y); else flush();
      prev = b; prevIn = sa;
    }
    flush();
    return out;
  };

  let builtinRaster = null;
  const builtinImage = (IS) => {
    if (builtinRaster) return builtinRaster;
    const w = 160; const h = 160;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = Math.round(IS.builtin(x / (w - 1), y / (h - 1)) * 255);
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
      }
    }
    builtinRaster = { width: w, height: h, data };
    return builtinRaster;
  };

  const luminanceOfColor = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    return (((n >> 16) & 255) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722) / 255;
  };

  const separationCache = new Map(); // w3-image-a
  const toneCache = new Map(); // w3-image-a: a few entries, so per-ink tones do not evict each other
  const buildTone = (img, imageKey, rect, p) => {
    const S = Vectura.SETTINGS || {};
    const paperColor = (S.paper && S.paper.color) || S.bgColor;
    /* w4-image-a: paper-aware inversion (paperInvert auto / normal / invert); a missing key keeps the old checkbox */
    // w4-image-a: Auto only reacts to a paper the user chose; the dark-theme document background is not a paper
    const paperLum = (Vectura.RegionMap && p.paperInvert === 'auto' && !Vectura.RegionMap.paperChosen(S)) ? 1 : luminanceOfColor(paperColor);
    const pf = Vectura.RegionMap ? Vectura.RegionMap.paperFlags(p, paperLum) : { invert: !!p.invert, autoInvert: !!p.autoInvert };
    const adj = {
      brightness: finite(p.brightness, 0) / 100,
      contrast: finite(p.contrast, 0) / 100,
      gamma: Math.max(0.05, finite(p.gamma, 1)),
      blackPoint: clamp(finite(p.blackPoint, 0) / 100, 0, 0.98),
      whitePoint: clamp(finite(p.whitePoint, 100) / 100, 0.02, 1),
      blurMm: Math.max(0, finite(p.blurMm, 0)),
      invert: pf.invert,
      autoInvert: pf.autoInvert,
      paperLuminance: paperLum, // w4-image-a
    };
    const cell = Math.max(0.25, Math.max(rect.w, rect.h) / 600);
    const key = JSON.stringify([imageKey, img.width, img.height, rect.w, rect.h, cell, adj]);
    if (toneCache.has(key)) return toneCache.get(key);
    const tone = Vectura.ToneMap.fromImageData(img, {
      x0: rect.x0, y0: rect.y0, widthMm: rect.w, heightMm: rect.h, cellSizeMm: cell, ...adj,
    });
    if (toneCache.size >= 8) toneCache.delete(toneCache.keys().next().value);
    toneCache.set(key, tone);
    return tone;
  };

  const resolvePens = (bounds) => {
    const pens = Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    const layerWidth = finite(bounds && bounds.penWidth, 0.35);
    return {
      layerWidth,
      widthOf: (penId) => {
        const pen = penId && pens.find((pn) => pn && pn.id === penId);
        const w = pen ? Number(pen.width) : NaN;
        return Number.isFinite(w) && w > 0 ? w : layerWidth;
      },
      has: (penId) => Boolean(penId && pens.some((pn) => pn && pn.id === penId)),
    };
  };

  /* w2-ink-a */
  // Pen id for an ink role (Key, Shadow, Accent, Tint, Paper) at the entry's pen count, or null.
  const inkRolePen = (role, entry) => {
    const M = Vectura.InkMix;
    if (!role || !M) return null;
    const own = entry && entry.params && Number(entry.params.pens) > 0 ? Number(entry.params.pens) : null;
    return M.resolvePenId(role, { count: own != null ? own : M.sheetCount() });
  };
  // Widest pen among the roles an entry will use: line pitch clamps against it.
  const roleWidthMm = (entry, fallbackMm) => {
    const M = Vectura.InkMix;
    const pensList = Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    if (!M || !entry) return fallbackMm;
    let roles = [];
    if (entry.role) roles = [entry.role];
    else if (entry.style === 'opticalmix') {
      const own = entry.params && Number(entry.params.pens) > 0 ? Number(entry.params.pens) : M.sheetCount();
      roles = M.activeRoles(own);
    }
    const widths = roles.map((r) => { const pen = M.resolvePen(r, { pens: pensList, count: entry.params && Number(entry.params.pens) > 0 ? Number(entry.params.pens) : M.sheetCount() }); return pen && Number(pen.width) > 0 ? Number(pen.width) : fallbackMm; });
    return widths.length ? Math.max(...widths) : fallbackMm;
  };
  /* end w2-ink-a */

  // Generates one stack entry's strokes (already clipped by its mask). Exposed for tests and thumbnails.
  const generateEntry = (tone, entry, penWidthMm, rng, maskTone, compCtx /* w3-ink-a */) => {
    const TS = Vectura.ToneStyles;
    const style = TS.get(entry.style);
    const notes = [];
    if (!style) return { paths: [], notes: [{ control: 'Style', message: `Style "${entry.style}" is not available.` }] };
    const factor = finite(Vectura.TONE_CONFIG && Vectura.TONE_CONFIG.minGapPenFactor, 1.5);
    const params = { ...style.defaults, ...entry.params };
    // ToneStyles clamp at factor x penWidthMm; scale the width so the effective clamp is 1.45 x the real pen.
    params.penWidthMm = (penWidthMm * CONFIG.minGapPenFactor) / factor;
    if ('spacingMm' in params) params.spacingMm = Math.max(finite(params.spacingMm, 0.8), minSpacingMm(penWidthMm));
    /* w3-ink-a: pen-coverage compensation (off unless the layer asks): spacing follows the pen's real laid width
       so the designed coverage holds, and the clog floor uses that width (see Vectura.PenCoverage). */
    if (compCtx && compCtx.effMm > 0) {
      const PC = Vectura.PenCoverage;
      params.penWidthMm = (compCtx.effMm * CONFIG.minGapPenFactor) / factor;
      if ('spacingMm' in params) {
        const designed = Math.max(finite(entry.params && entry.params.spacingMm, finite(style.defaults && style.defaults.spacingMm, 0.8)), minSpacingMm(penWidthMm));
        params.spacingMm = Math.max(PC.compensateSpacing(designed, penWidthMm, compCtx.effMm), CONFIG.minGapPenFactor * compCtx.effMm);
      }
    }
    /* end w3-ink-a */
    let paths;
    try {
      paths = TS.generate(entry.style, tone, params, rng) || [];
    } catch (err) {
      return { paths: [], notes: [{ control: 'Style', message: `${style.label} failed: ${err && err.message ? err.message : err}` }] };
    }
    if (paths.notes) notes.push(...paths.notes);
    const [lo, hi] = maskRange(entry);
    if (entry.mask && entry.mask !== 'all') {
      const inMask = (x, y) => { const c = (maskTone || tone).sample(x, y); return c >= lo - 1e-9 && c <= hi + 1e-9; };
      const clipped = [];
      for (const path of paths) if (path.length > 1) clipped.push(...clipPathToMask(path, inMask, CONFIG.maskStepMm));
      paths = clipped;
    }
    return { paths, notes };
  };

  window.Vectura.AlgorithmRegistry.imageTrace = {
    generate: (p, rng, noise, bounds) => {
      const IS = Vectura.ImageSource;
      if (!IS || !Vectura.ToneMap || !Vectura.ToneStyles) return [];
      IS.ensure(p, () => { try { Vectura.appInstance && Vectura.appInstance.regen && Vectura.appInstance.regen(); } catch (e) { /* ignore */ } });
      const stored = IS.get(p);
      const img = stored || builtinImage(IS);
      const imageKey = stored ? p.imageId : 'builtin';

      const { m, dW, dH } = bounds;
      const aspect = img.height ? img.width / img.height : 1;
      /* w3-image-a: registration marks take the four corners of the drawable area; the picture fits inside them */
      const marksOn = Boolean(p.registrationMarks && Vectura.InkSeparation);
      const area = { x0: m, y0: m, w: dW, h: dH };
      const inset = marksOn ? Vectura.InkSeparation.markInsetMm() : 0;
      const fitW = Math.max(1, dW - 2 * inset); const fitH = Math.max(1, dH - 2 * inset);
      let w = fitW; let h = fitW / aspect;
      if (h > fitH) { h = fitH; w = fitH * aspect; }
      /* end w3-image-a */
      const rect = { x0: m + (dW - w) / 2, y0: m + (dH - h) / 2, w, h };
      const tone = buildTone(img, imageKey, rect, p);
      const pens = resolvePens(bounds);

      /* w4-image-a: painted regions (tone bands or a flat-colour map); each region = the stack entry of the same index */
      const RM = Vectura.RegionMap;
      const regionOn = Boolean(RM && p.regionMode && p.regionMode !== 'off');
      if (regionOn && p.regionMode === 'map' && p.regionMapSrc) RM.ensureMap(p, IS, () => { try { Vectura.appInstance && Vectura.appInstance.regen && Vectura.appInstance.regen(); } catch (e) { /* ignore */ } });
      const regionCtx = regionOn ? RM.build(p, rect, tone, IS) : null;
      const stack = normalizeStack(Array.isArray(p.stack) ? p.stack : defaultStack(), regionOn ? RM.MAX_REGIONS : CONFIG.maxStack);
      const report = { inkMm: 0, entries: [], messages: [], pathCount: 0 };
      const all = [];
      let budgetLeft = CONFIG.maxPaths;
      /* w3-image-a: ink separation (each ink = own tone + own pen) and the residual stack. Both off = the loop runs once on `tone`. */
      const IX = Vectura.InkSeparation;
      const sepMode = IX ? IX.modeOf(p.inkSeparation) : 'off';
      const residualOn = Boolean(IX && p.residualStack);
      const docPens = Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
      let inkPasses = [null];
      if (sepMode !== 'off') {
        const sepKey = `${imageKey}|${sepMode}|${img.width}x${img.height}`;
        if (!separationCache.has(sepKey)) {
          if (separationCache.size >= 3) separationCache.delete(separationCache.keys().next().value);
          separationCache.set(sepKey, IX.separate(img, sepMode));
        }
        inkPasses = separationCache.get(sepKey).map((ink, k) => ({
          ...ink, pen: IX.penForInk(k, docPens),
          tone: buildTone(ink.raster, `${imageKey}|ink:${sepMode}:${ink.id}`, rect, p),
        }));
        report.inks = inkPasses.map((ink) => ({ id: ink.id, label: ink.label, color: ink.color, penId: ink.pen ? ink.pen.id : '', inkMm: 0 }));
        if (docPens.length < inkPasses.length) {
          report.messages.push({ control: 'Ink separation', message: `${IX.MODES[sepMode].label} uses ${inkPasses.length} inks but the document has ${docPens.length} pen${docPens.length === 1 ? '' : 's'}: add pens in the Pens tab so each ink gets its own.` });
        }
      }
      if (regionCtx) {
        report.region = { mode: regionCtx.mode, count: regionCtx.count, colors: regionCtx.colors, pending: !!regionCtx.pending };
        if (regionCtx.mode === 'map' && !regionCtx.count) {
          report.messages.push({ control: 'Region map', message: p.regionMapSrc ? 'The region map picture is still loading.' : 'Choose a Region Map picture (flat colours, up to six) or switch Regions to Tone bands.' });
        }
        if (regionCtx.count > stack.length) {
          report.messages.push({ control: 'Styles', message: `The map has ${regionCtx.count} regions but only ${stack.length} style${stack.length === 1 ? '' : 's'}: add styles so every region is drawn.` });
        }
      }
      /* end w4-image-a */
      stack.forEach((entry) => {
        report.entries.push({ id: entry.id, style: entry.style, inkMm: 0, notes: [], visible: entry.visible, penWidthMm: roleWidthMm(entry, pens.widthOf(entry.penId)) /* w2-ink-a */, usage: entry.usage });
      });
      inkPasses.forEach((ink, inkIdx) => {
        let work = ink ? ink.tone : tone;
        let residual = residualOn ? Float32Array.from(work.coverage) : null;
        stack.forEach((entry0, idx) => {
          const info = report.entries[idx];
          if (!entry0.visible) return;
          if (regionCtx && idx >= regionCtx.count) return; // w4-image-a: no region for this entry
          let entry = entry0;
          if (ink && ink.angleDeg) {
            const st = Vectura.ToneStyles.get(entry.style);
            if (st && st.defaults && 'angleDeg' in st.defaults) {
              const base = finite(entry.params && entry.params.angleDeg, st.defaults.angleDeg);
              entry = { ...entry, params: { ...entry.params, angleDeg: base + ink.angleDeg } };
            }
          }
          const penWidthMm = ink && ink.pen ? pens.widthOf(ink.pen.id) : info.penWidthMm;
          if (ink) info.penWidthMm = Math.max(info.penWidthMm, penWidthMm);
          /* w3-ink-a: pen-coverage compensation (off by default) */
          let compCtx = null;
          if (p.coverageComp === true && Vectura.PenCoverage) {
            const pensList = docPens;
            const wantId = ink && ink.pen ? ink.pen.id : entry.penId;
            const pen = pensList.find((pn) => pn && pn.id === wantId) || pensList[0] || { width: penWidthMm };
            const paperType = Vectura.Paper && Vectura.Paper.effective ? (Vectura.Paper.effective() || {}).type : 'none';
            const eff = Vectura.PenCoverage.effectiveWidth(pen, paperType || 'none');
            compCtx = { effMm: eff.effMm * (penWidthMm / Math.max(0.01, Number(pen.width) || penWidthMm)) };
            info.coverageEffMm = compCtx.effMm;
          }
          /* end w3-ink-a */
          let { paths, notes } = generateEntry(work, entry, penWidthMm, rng, ink ? ink.tone : tone, compCtx);
          /* w4-image-a: clip this style to its own region */
          if (regionCtx) {
            const inRegion = (x, y) => regionCtx.at(x, y) === idx;
            const clipped = [];
            for (const path of paths) if (path.length > 1) clipped.push(...clipPathToMask(path, inRegion, CONFIG.maskStepMm));
            paths = clipped;
          }
          /* end w4-image-a */
          notes.forEach((n) => { info.notes.push(n); report.messages.push({ ...n, entry: idx }); });
          const penId = ink ? (ink.pen ? ink.pen.id : null) : (pens.has(entry.penId) ? entry.penId : null);
          for (const path of paths) {
            if (budgetLeft <= 0) break;
            path.meta = { ...(path.meta || {}), algorithm: 'imageTrace', style: entry.style, stackIndex: idx };
            if (regionCtx) path.meta.region = idx; // w4-image-a
            if (ink) path.meta.ink = ink.id;
            if (penId) path.meta.penId = penId;
            /* w2-ink-a: a stroke that names an ink role gets that role's pen (strokes keep the role, so a palette
               change recolors them without regenerating; see Vectura.InkMix) */
            const roleId = ink ? null : inkRolePen(path.meta.role || entry.role, entry);
            if (roleId) path.meta.penId = roleId;
            /* end w2-ink-a */
            const len = polyLength(path);
            info.inkMm += len;
            if (ink) report.inks[inkIdx].inkMm += len;
            all.push(path); budgetLeft -= 1;
          }
          if (budgetLeft <= 0 && paths.length) {
            const msg = { control: 'Spacing', message: `Stroke budget reached (${CONFIG.maxPaths.toLocaleString('en-US')} strokes): raise Spacing on the ${entry.style} style or hide a style.`, entry: idx };
            report.messages.push(msg); info.notes.push(msg);
          }
          if (residualOn && paths.length) {
            const dep = IX.depositGrid(work, paths, penWidthMm, CONFIG.minGapPenFactor);
            residual = IX.consume(residual, dep, entry.usage);
            work = IX.toneWithCoverage(ink ? ink.tone : tone, residual);
          }
        });
        if (ink && p.registrationMarks && ink.pen) {
          for (const mark of IX.registrationMarks(area)) {
            mark.meta = { ...mark.meta, algorithm: 'imageTrace', ink: ink.id, penId: ink.pen.id };
            all.push(mark);
          }
        }
      });
      if (sepMode === 'off' && p.registrationMarks && IX) {
        for (const mark of IX.registrationMarks(area)) {
          mark.meta = { ...mark.meta, algorithm: 'imageTrace' };
          all.push(mark);
        }
      }
      /* end w3-image-a */
      report.inkMm = report.entries.reduce((s, e) => s + e.inkMm, 0);
      report.pathCount = all.length;
      report.inkMetres = report.inkMm / 1000;
      report.level = inkLevel(report.inkMetres);
      weakReports.set(p, report);
      return all;
    },
    formula: () => 'tone(picture) -> stacked ToneStyles strokes, masked by tone',
  };

  Vectura.ImageTrace = {
    CONFIG,
    minSpacingMm,
    inkLevel,
    maskRange,
    normalizeStack,
    newEntry,
    newEntryParams,
    defaultStack,
    clipPathToMask,
    generateEntry,
    buildTone,
    builtinImage,
    reportFor: (params) => weakReports.get(params) || null,
  };
})();
