/*
 * Vectura Studio - EffectThumb (layer-effects 2A, spec 10.2).
 *
 * Live thumbnails for the effects stack rows and the type picker.
 *
 *   UI.EffectThumb.svg(stagePaths, bbox, { size = 28, color? }) -> '<svg ...>'
 *       The effect's captured stage output (layer._fxStages[i].paths, local space) drawn into a
 *       square viewBox that is framed on `bbox` (the layer's pre-effect bounds) with a margin, so
 *       displacement is visible against a stable frame. Strokes use currentColor.
 *   UI.EffectThumb.sample(type, subtype, { size }) -> svg string
 *       What an effect does to a small reference rosette with its default settings (type picker).
 *   UI.EffectThumb.forOwner(owner, effect, { size }) -> svg string | ''
 *       The stage thumbnail for one effect of a leaf layer, '' when no stage was captured.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const NS = 'http://www.w3.org/2000/svg';
  const f = (n) => (Math.round(n * 100) / 100).toString();

  const pathD = (path, map) => {
    if (!Array.isArray(path) || path.length < 2) return '';
    let d = '';
    for (let i = 0; i < path.length; i += 1) {
      const p = map(path[i]);
      d += `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`;
    }
    return d;
  };

  function svg(stagePaths, bbox, opts = {}) {
    const size = opts.size || 28;
    const paths = Array.isArray(stagePaths) ? stagePaths : [];
    let b = bbox && Number.isFinite(bbox.minX) ? bbox : null;
    if (!b) {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      paths.forEach((p) => (p || []).forEach((pt) => {
        minX = Math.min(minX, pt.x); minY = Math.min(minY, pt.y); maxX = Math.max(maxX, pt.x); maxY = Math.max(maxY, pt.y);
      }));
      if (!Number.isFinite(minX)) return '';
      b = { minX, minY, maxX, maxY };
    }
    const w = Math.max(1e-6, b.maxX - b.minX);
    const h = Math.max(1e-6, b.maxY - b.minY);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const pad = 0.18;
    const span = Math.max(w, h) * (1 + pad * 2);
    const k = size / span;
    const map = (pt) => ({ x: (pt.x - cx) * k + size / 2, y: (pt.y - cy) * k + size / 2 });
    const d = paths.map((p) => pathD(p, map)).filter(Boolean).join('');
    if (!d) return '';
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  }

  // Reference rosette: a closed 5-lobed curve with a small inner ring, in a 40 x 40 frame.
  let SAMPLE = null;
  function samplePaths() {
    if (SAMPLE) return SAMPLE;
    const ring = (r) => {
      const pts = [];
      for (let i = 0; i <= 72; i += 1) { const t = (i / 72) * Math.PI * 2; pts.push({ x: r * Math.cos(t), y: r * Math.sin(t) }); }
      return pts;
    };
    const line = (x0, y0, x1, y1) => {
      const pts = [];
      for (let i = 0; i <= 24; i += 1) pts.push({ x: x0 + ((x1 - x0) * i) / 24, y: y0 + ((y1 - y0) * i) / 24 });
      return pts;
    };
    const outer = [ring(6), ring(12), ring(18), line(-18, 0, 18, 0), line(0, -18, 0, 18)];
    const inner = [];
    SAMPLE = outer.concat(inner);
    return SAMPLE;
  }

  const SAMPLE_BOX = { minX: -20, minY: -20, maxX: 20, maxY: 20 };
  const SAMPLE_CTX = {
    space: 'local',
    anchor: { x: 0, y: 0 },
    bbox: { minX: -20, minY: -20, maxX: 20, maxY: 20, cx: 0, cy: 0, w: 40, h: 40 },
    R: 28.3,
    pageAnchor: { x: 0, y: 0 },
    docBounds: { width: 40, height: 40 },
    resampleMm: 0.5,
    hidden: false,
    captureStages: false,
    ownerId: 'fx-thumb',
  };
  const cache = new Map();

  function sample(type, subtype, opts = {}) {
    const key = `${type}:${subtype || ''}:${opts.size || 28}`;
    if (cache.has(key)) return cache.get(key);
    let out = '';
    try {
      const E = Vectura.Effects;
      if (E && E.create && E.applyList) {
        const effect = E.create(type, { subtype });
        effect.envelope = { strength: 100, falloffs: [] };
        const res = E.applyList(samplePaths(), [effect], { ...SAMPLE_CTX, effectsEnabled: true });
        out = svg(res.paths, SAMPLE_BOX, opts);
      }
    } catch (_err) { out = ''; }
    cache.set(key, out);
    return out;
  }

  // The stage a leaf captured for `effect`. Disabled effects have no stage of their own; they show
  // the nearest earlier stage (what the stack looks like at that point) or nothing.
  function forOwner(owner, effect, opts = {}) {
    if (!owner || !effect) return '';
    const stages = Array.isArray(owner._fxStages) ? owner._fxStages : [];
    const base = owner._fxBase && owner._fxBase.bbox;
    if (!stages.length || !base) return '';
    let stage = stages.find((s) => s.effectId === effect.id);
    if (!stage) {
      const list = owner.effects || [];
      for (let i = list.findIndex((e) => e.id === effect.id) - 1; i >= 0 && !stage; i -= 1) {
        stage = stages.find((s) => s.effectId === list[i].id);
      }
    }
    if (!stage) return '';
    return svg(stage.paths, base, opts);
  }

  UI.EffectThumb = Object.assign(UI.EffectThumb || {}, { svg, sample, forOwner, NS });
})();
