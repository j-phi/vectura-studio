/**
 * smartTrace algorithm — "Smart Trace".
 *
 * Bitmaps (logos, line drawings) become editable vector output. Kept as its own layer type rather than an
 * Image Trace mode: Image Trace is tone -> hatch strokes with a style stack, while Smart Trace emits closed
 * bezier outlines (one pen per colour) or centre-line strokes, with a different control set and a worker
 * pipeline. The pure pipeline lives in src/core/trace/smart-trace-core.js (also run by smart-trace-worker.js).
 *
 * Heavy tracing goes through Vectura.PreviewScheduler's worker adapter: generate() returns a quick low-res
 * draft at once, a worker computes the full trace (latest request wins, superseded jobs are terminated),
 * and the result is cached and the app regenerates. Without Worker support (file://, tests) it runs sync.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  const cfg = () => Vectura.SMART_TRACE_CONFIG || {};
  const requestRegen = () => {
    try { const app = Vectura.app || window.app; if (app && app.regen) app.regen(); } catch (e) { /* ignore */ }
  };

  /* ---------------------------------------------------------- built-in sample */
  // A logo-like sample (ring, disc with a plus-shaped hole) so the layer shows something before a picture is chosen.
  let logoRaster = null;
  const builtinLogo = () => {
    if (logoRaster) return logoRaster;
    const w = 220; const h = 220; const data = new Uint8ClampedArray(w * h * 4);
    const SS = 3;
    const colorAt = (u, v) => {
      const dx = u - 0.5; const dy = v - 0.5; const r = Math.hypot(dx, dy);
      if (r > 0.34 && r < 0.45) return [28, 48, 112];
      if (r < 0.23) {
        const plus = (Math.abs(dx) < 0.04 && Math.abs(dy) < 0.15) || (Math.abs(dy) < 0.04 && Math.abs(dx) < 0.15);
        return plus ? [255, 255, 255] : [236, 112, 38];
      }
      return [255, 255, 255];
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0; let g = 0; let b = 0;
        for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
          const c = colorAt((x + (sx + 0.5) / SS) / w, (y + (sy + 0.5) / SS) / h); r += c[0]; g += c[1]; b += c[2];
        }
        const i = (y * w + x) * 4; const n = SS * SS;
        data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n; data[i + 3] = 255;
      }
    }
    logoRaster = { width: w, height: h, data };
    return logoRaster;
  };

  /* ------------------------------------------------------------------ caches */
  const results = new Map(); // key -> core result
  const remember = (key, value) => {
    results.delete(key); results.set(key, value);
    while (results.size > 8) results.delete(results.keys().next().value);
  };
  const reports = new WeakMap();
  const listeners = new Set();
  const notify = (p) => { listeners.forEach((fn) => { try { fn(p); } catch (e) { /* a dead panel must not break generation */ } }); };

  /* ------------------------------------------------------------------ worker */
  let scheduler = null; let workerBroken = false; let supported = null;
  const workerUrl = () => {
    if (typeof document === 'undefined') return null;
    const tag = Array.prototype.slice.call(document.querySelectorAll('script[src]'))
      .find((t) => /src\/core\/trace\/smart-trace-core\.js/.test(t.getAttribute('src') || ''));
    return tag ? tag.src.replace('smart-trace-core.js', 'smart-trace-worker.js').replace(/\?.*$/, '') : null;
  };
  const workerSupported = () => {
    if (workerBroken || typeof Worker !== 'function' || typeof location === 'undefined' || location.protocol === 'file:') return false;
    if (!Vectura.PreviewScheduler) return false;
    if (supported === null) supported = !!workerUrl();
    return supported;
  };
  const getScheduler = () => {
    if (scheduler) return scheduler;
    scheduler = Vectura.PreviewScheduler.create({
      adapter: 'worker',
      terminateOnSupersede: true,
      createWorker: () => new Worker(workerUrl()),
    });
    return scheduler;
  };
  const layerKeys = new WeakMap(); let keySeq = 0;
  const keyFor = (p) => { if (!layerKeys.has(p)) layerKeys.set(p, `smart-trace-${++keySeq}`); return layerKeys.get(p); };

  /* ---------------------------------------------------------- param handling */
  const resolvePens = (bounds) => {
    const pens = Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens.filter((pn) => pn && pn.id) : [];
    return { pens, layerWidth: finite(bounds && bounds.penWidth, 0.35) };
  };

  const coreParams = (p, pxPerMm) => ({
    mode: p.mode === 'centerline' ? 'centerline' : 'shapes',
    colors: clamp(Math.round(finite(p.colors, 4)), 2, 16),
    dropBackground: p.dropBackground !== false,
    threshold: clamp(finite(p.threshold, 50), 0, 100),
    invert: !!p.invert,
    speckleMm2: Math.max(0, finite(p.speckle, 0.3)),
    pruneMm: Math.max(0, finite(p.pruneLength, 2)),
    cornerDeg: clamp(finite(p.cornerThreshold, 55), 5, 175),
    smoothing: clamp(finite(p.traceSmoothing, 40), 0, 100) / 100,
    pxPerMm,
  });

  /* ------------------------------------------------------------ result -> paths */
  const buildPaths = (result, rect, pens, p) => {
    const sx = rect.w / result.width; const sy = rect.h / result.height;
    const stepPx = 1.2 / Math.min(sx, sy); // ~1.2 mm flattening step along the control polygon
    const mapPt = (q) => (q ? { x: rect.x0 + q.x * sx, y: rect.y0 + q.y * sy } : null);
    const paths = [];
    const emit = (item, meta) => {
      const anchors = item.anchors.map((a) => {
        const m = mapPt(a); return { x: m.x, y: m.y, in: mapPt(a.in), out: mapPt(a.out) };
      });
      const hasHandles = anchors.some((a) => a.in || a.out);
      const pts = Vectura.SmartTraceCore.flatten(item.anchors, item.closed, stepPx).map(mapPt);
      if (pts.length < 2) return;
      pts.meta = { algorithm: 'smartTrace', closed: !!item.closed, straight: !hasHandles, ...(hasHandles ? { forceCurves: true } : {}), anchors, ...meta };
      paths.push(pts);
    };
    if (result.mode === 'centerline') {
      result.strokes.forEach((s) => emit(s, { traceMode: 'centerline' }));
    } else {
      const perColor = p.penPerColor !== false && pens.length > 1;
      result.layers.forEach((layer, i) => {
        const penId = perColor ? pens[i % pens.length].id : null;
        layer.shapes.forEach((s) => emit(s, { traceMode: 'shapes', color: layer.color, colorIndex: i, hole: !!s.hole, shapeId: s.shapeId, ...(penId ? { penId } : {}) }));
      });
    }
    return paths;
  };

  const summarize = (result, pens, p, pending) => {
    const perColor = p.penPerColor !== false && pens.length > 1;
    const colors = (result.layers || []).map((layer, i) => ({
      color: layer.color, pixels: layer.pixels, shapes: layer.shapes.length, background: layer.background,
      penId: perColor ? pens[i % pens.length].id : null,
    }));
    return {
      mode: result.mode, pending: !!pending, ms: result.ms || 0, colors, notes: result.notes || [], stats: result.stats || {},
      nodes: (result.stats && result.stats.nodes) || 0,
    };
  };

  window.Vectura.AlgorithmRegistry.smartTrace = {
    generate: (p, rng, noise, bounds) => {
      const IS = Vectura.ImageSource; const Core = Vectura.SmartTraceCore;
      if (!IS || !Core) return [];
      IS.ensure(p, () => { requestRegen(); });
      const stored = IS.get(p);
      const img = stored || builtinLogo();
      const imageKey = stored ? p.imageId : 'builtin-logo';
      const { m, dW, dH } = bounds;
      const aspect = img.height ? img.width / img.height : 1;
      let w = dW; let h = dW / aspect;
      if (h > dH) { h = dH; w = dH * aspect; }
      const rect = { x0: m + (dW - w) / 2, y0: m + (dH - h) / 2, w, h };
      const pxPerMm = img.width / rect.w;
      const params = coreParams(p, pxPerMm);
      const key = JSON.stringify([imageKey, img.width, img.height, +rect.w.toFixed(3), params]);
      const { pens } = resolvePens(bounds);

      let result = results.get(key);
      let pending = false;
      if (!result) {
        if (workerSupported() && !p.syncTrace) {
          pending = true;
          const draftKey = `${key}|draft`;
          let draft = results.get(draftKey);
          if (!draft) { draft = Core.trace(img, { ...params, maxSide: cfg().draftSide || 128 }); remember(draftKey, draft); }
          result = draft;
          try {
            getScheduler().request(keyFor(p), {
              delayMs: cfg().previewDelayMs || 90,
              payload: { raster: { width: img.width, height: img.height, data: img.data }, params },
              onResult: (full) => {
                remember(key, full);
                requestRegen();
              },
              onError: () => { workerBroken = true; requestRegen(); },
            });
          } catch (e) { workerBroken = true; pending = false; result = Core.trace(img, params); remember(key, result); }
        } else {
          result = Core.trace(img, params);
          remember(key, result);
        }
      }
      const paths = buildPaths(result, rect, pens, p);
      reports.set(p, summarize(result, pens, p, pending));
      notify(p);
      return paths;
    },
    formula: () => 'bitmap -> k-means colours / skeleton -> bezier outlines or centre-lines',
  };

  Vectura.SmartTrace = {
    builtinLogo,
    workerSupported,
    reportFor: (p) => reports.get(p) || null,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    clearCache: () => results.clear(),
    _cacheSize: () => results.size,
  };
})();
