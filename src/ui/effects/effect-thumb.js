/*
 * Vectura Studio - EffectThumb (layer-effects 2A, spec 10.2).
 *
 * Live thumbnails for the effects stack rows and the type picker.
 *
 *   UI.EffectThumb.svg(stagePaths, bbox, { size = 28, color? }) -> '<svg ...>'
 *       The effect's captured stage output (layer._fxStages[i].paths, local space) drawn into a
 *       square viewBox that is framed on `bbox` (the layer's pre-effect bounds) with a margin, so
 *       displacement is visible against a stable frame. Strokes use currentColor.
 *   UI.EffectThumb.sample(type, subtype) -> svg string
 *       The fixed, explanatory drawing of a type for the type picker cards (a faint "before" and a
 *       strong "after"), in currentColor.
 *   UI.EffectThumb.render(effect, { size }) -> svg string
 *       The effect with its own settings applied to a fixed 5-line reference shape (stack rows).
 *   UI.EffectThumb.forOwner(owner, effect, { size }) -> svg string
 *       Same as render(effect); the owner is unused (kept for callers).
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
    const pad = opts.pad != null ? opts.pad : 0.1;
    const span = Math.max(w, h) * (1 + pad * 2);
    const k = size / span;
    const map = (pt) => ({ x: (pt.x - cx) * k + size / 2, y: (pt.y - cy) * k + size / 2 });
    const d = paths.map((p) => pathD(p, map)).filter(Boolean).join('');
    if (!d) return '';
    // `under`: a faint "before" drawn beneath (clip); `ring`: a dashed circle {cx, cy, r} in the same space.
    const under = (opts.under || []).map((p) => pathD(p, map)).filter(Boolean).join('');
    const ring = opts.ring ? (() => { const c = map({ x: opts.ring.cx, y: opts.ring.cy }); return `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(opts.ring.r * k)}" stroke-dasharray="1.6 1.4" stroke-width="0.7" opacity=".8"/>`; })() : '';
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${under ? `<path d="${under}" opacity=".28" stroke-width=".7"/>` : ''}<path d="${d}"/>${ring}</svg>`;
  }

  /* ---------- stack-row thumbnails: the effect applied to a fixed reference grid ----------
     Five horizontal lines in a 24 x 20 mm frame. It is drawn through the real kernel with the effect's own
     settings, so the thumbnail shows what THIS effect (and these settings) do to a simple shape, and
     it reads at row size instead of collapsing into a blob like the layer's dense output does. */
  const line = (x0, y0, x1, y1, n = 40) => {
    const pts = [];
    for (let i = 0; i <= n; i += 1) pts.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n });
    return pts;
  };
  const SAMPLES = {};
  // Lines for effects that move points around; a grid for the ones that cut, reshape or warp the outline.
  // The reference frame is sized per effect (in mm) so the effect's own scale reads at row size:
  // a 0.6 mm jitter on a 24 mm frame is invisible, on a 10 mm frame it is a visible wobble.
  function samplePaths(kind, w = 24) {
    const key = `${kind}:${w}`;
    if (SAMPLES[key]) return SAMPLES[key];
    const h = w * (20 / 24);
    const out = [];
    for (let i = 0; i < 5; i += 1) out.push(line(-w / 2, -h / 2 + (i * h) / 4, w / 2, -h / 2 + (i * h) / 4, 48));
    if (kind === 'grid') for (let i = 0; i < 5; i += 1) out.push(line(-w / 2 + (i * w) / 4, -h / 2, -w / 2 + (i * w) / 4, h / 2, 40));
    SAMPLES[key] = out;
    return out;
  }

  const frameWidth = (effect) => {
    const p = effect.params || {};
    if (effect.type === 'jitter') return 10;
    if (effect.type === 'ripple') return Math.min(36, Math.max(14, (Number(p.wavelength) || 9) * 2.8));
    if (effect.type === 'noise') {
      const z = Number(p.noises && p.noises[0] && p.noises[0].zoom) || Number(p.zoom) || 0.05;
      return Math.min(30, Math.max(10, 0.9 / z));
    }
    if (effect.type === 'vortex') return Math.min(90, Math.max(14, (Number(p.radius) || 60) * 1.4));
    if (effect.type === 'dashchop') return 30;
    return 24;
  };
  const ctxFor = (w) => {
    const h = w * (20 / 24);
    return {
      space: 'local',
      anchor: { x: 0, y: 0 },
      bbox: { minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2, cx: 0, cy: 0, w, h },
      R: Math.hypot(w, h) / 2 * 0.85,
      pageAnchor: { x: 0, y: 0 },
      docBounds: { width: w, height: h },
      resampleMm: Math.max(0.1, w / 60),
      hidden: false,
      captureStages: false,
      ownerId: 'fx-thumb',
    };
  };
  const cache = new Map();
  const remember = (key, val) => {
    if (cache.size > 160) cache.delete(cache.keys().next().value);
    cache.set(key, val);
    return val;
  };

  // Thumbnail for an effect's current settings. `effect` may be a bare { type, subtype, params }.
  function render(effect, opts = {}) {
    if (!effect || !effect.type) return '';
    if (effect.type === 'mirror') {
      const m0 = effect.params && Array.isArray(effect.params.mirrors) ? effect.params.mirrors[0] : null;
      return sample('mirror', effect.subtype || (m0 && m0.type) || 'line');
    }
    let params = '';
    try { params = JSON.stringify(effect.params || {}); } catch (_e) { params = ''; }
    const key = `r:${effect.type}:${effect.subtype || ''}:${opts.size || 28}:${params}`;
    if (cache.has(key)) return cache.get(key);
    let out = '';
    try {
      const E = Vectura.Effects;
      if (E && E.applyList) {
        const probe = {
          type: effect.type,
          subtype: effect.subtype,
          params: JSON.parse(params || '{}'),
          enabled: true,
          envelope: { strength: 100, falloffs: [] },
          id: 'fx-thumb',
        };
        const w = frameWidth(effect);
        const h = w * (20 / 24);
        const kind = (effect.type === 'taper' || effect.type === 'clip' || effect.type === 'noise') ? 'grid' : 'lines';
        const input = samplePaths(kind, w);
        const ctx = ctxFor(w);
        const res = E.applyList(input, [probe], { ...ctx, effectsEnabled: true });
        let box = { minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2 };
        if (effect.type === 'polarwrap') {
          // The wrapped ring is far bigger than the 24 mm reference frame: frame the ring itself.
          const ro = Math.max(1, Number(probe.params.outerRadius) || 60);
          box = { minX: -ro, minY: -ro, maxX: ro, maxY: ro };
        }
        const o2 = { ...opts };
        if (effect.type === 'clip') {
          const c = probe.params.center === 'page' ? ctx.pageAnchor : ctx.anchor;
          o2.under = input;
          o2.ring = { cx: c.x, cy: c.y, r: (ctx.R * (Number(probe.params.radius) || 0)) / 100 };
        }
        out = svg(res.paths, box, o2);
      }
    } catch (_err) { out = ''; }
    return remember(key, out);
  }

  /* ---------- picker cards: a fixed, explanatory drawing per type ---------- */
  // viewBox 64 x 40. A faint "before" and a strong "after" where it helps; strokes use currentColor.
  const W = 64;
  const H = 40;
  const P = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${f(q[0])} ${f(q[1])}`).join('');
  const ring = (cx, cy, r, amp, lobes, n = 90) => {
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      const rr = r + amp * Math.sin(t * lobes);
      pts.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]);
    }
    return P(pts);
  };
  const wob = (x, y) => Math.sin(x * 0.19 + y * 0.11 + 1.3) * 2.6 + Math.sin(x * 0.08 - y * 0.23) * 1.8;
  const wob2 = (x, y) => Math.cos(x * 0.15 - y * 0.17 + 0.4) * 2.6 + Math.sin(y * 0.2 + x * 0.06) * 1.6;
  const warped = (x0, y0, x1, y1, k = 1, n = 36) => {
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      pts.push([x + wob2(x, y) * k, y + wob(x, y) * k]);
    }
    return P(pts);
  };
  const twisted = (y, k) => {
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const x = -24 + (48 * i) / 40;
      const r = Math.hypot(x, y);
      const a = k * Math.exp(-(r * r) / 380) * (1 - r / 70);
      pts.push([32 + x * Math.cos(a) - y * Math.sin(a), 20 + x * Math.sin(a) + y * Math.cos(a)]);
    }
    return P(pts);
  };
  const S = (inner) => `<svg viewBox="0 0 ${W} ${H}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
  // A quadratic Bezier drawn as the equivalent cubic (control points 2/3 of the way to the quadratic control).
  const cubic = (x0, y0, cx, cy, x1, y1) => `M${f(x0)} ${f(y0)}C${f(x0 + (2 / 3) * (cx - x0))} ${f(y0 + (2 / 3) * (cy - y0))} ${f(x1 + (2 / 3) * (cx - x1))} ${f(y1 + (2 / 3) * (cy - y1))} ${f(x1)} ${f(y1)}`;
  const SM = (inner) => S(`<g transform="translate(32 20) scale(1.25) translate(-32 -20)" stroke-width="1.5">${inner}</g>`);
  const faint = (d) => `<path d="${d}" opacity=".28" stroke-width="1.1"/>`;
  const bold = (d) => `<path d="${d}"/>`;

  const ILLUSTRATIONS = {
    // Waves spreading outward from a center.
    ripple: () => S(`<circle cx="32" cy="20" r="1.6" fill="currentColor" stroke="none"/>`
      + [4, 8.5, 13, 17].map((r, i) => `<path d="${ring(32, 20, r, 0.8, 7)}" opacity="${[1, 0.8, 0.55, 0.32][i]}"/>`).join('')),
    // A grid pushed around by noise.
    noise: () => S([8, 16, 24, 32].map((y) => faint(`M6 ${y}H58`)).join('') + [10, 22, 34, 46].map((x) => faint(`M${x} 4V36`)).join('')
      + [8, 16, 24, 32].map((y) => bold(warped(6, y, 58, y, 0.6))).join('')
      + [10, 22, 34, 46].map((x) => `<path d="${warped(x, 4, x, 36, 0.6)}" opacity=".6"/>`).join('')),
    // A clean line next to a rough, hand-drawn copy.
    jitter: () => S(faint('M6 12H58')
      + bold(P([[6, 26], [11, 22.5], [15, 28.5], [20, 21.5], [25, 29], [30, 22], [35, 28.5], [40, 23], [45, 29.5], [50, 22.5], [54, 27.5], [58, 24]]))
      + `<path d="M6 34H58" opacity=".28" stroke-width="1.1" stroke-dasharray="2 3"/>`),
    // Lines bent into a spiral, more toward the edge.
    twist: () => S([-12, -6, 0, 6, 12].map((y) => `<path d="${twisted(y, 0)}" opacity=".2" stroke-width="1"/>`).join('')
      + [-12, -6, 0, 6, 12].map((y) => bold(twisted(y, 1.7))).join('')),
    // Vertical lines that close in toward one side.
    taper: () => S([0, 1, 2, 3, 4, 5].map((i) => {
      const xt = 8 + i * 9.6;
      const xb = 32 + (xt - 32) * 0.32;
      return `<path d="M${f(xt)} 5L${f(xb)} 35" opacity="${i === 0 || i === 5 ? 1 : 0.7}"/>`;
    }).join('') + `<path d="M8 5H56" opacity=".35" stroke-width="1.1"/><path d="M26 35H38" opacity=".35" stroke-width="1.1"/>`),
    // Lines swirled around a center that is ringed by the radius.
    vortex: () => S([-12, -6, 0, 6, 12].map((y) => `<path d="${twisted(y, 0)}" opacity=".2" stroke-width="1"/>`).join('')
      + [-12, -6, 0, 6, 12].map((y) => bold(twisted(y, 2.6))).join('')
      + `<circle cx="32" cy="20" r="16" stroke-dasharray="2.4 2.2" stroke-width="1.1" opacity=".8"/><circle cx="32" cy="20" r="1.5" fill="currentColor" stroke="none"/>`),
    // Straight rows become arcs of a ring.
    polarwrap: () => {
      const arcs = [8, 12.5, 17].map((r, i) => {
        const pts = [];
        for (let k = 0; k <= 36; k += 1) {
          const a = (-90 + (k / 36) * 270) * (Math.PI / 180);
          pts.push([32 + r * Math.cos(a), 20 + r * Math.sin(a)]);
        }
        return `<path d="${P(pts)}" opacity="${[0.6, 0.85, 1][i]}"/>`;
      }).join('');
      return S(arcs + `<path d="M6 7H20M6 13H20M6 19H20" opacity=".28" stroke-width="1.1"/><circle cx="32" cy="20" r="1.4" fill="currentColor" stroke="none"/>`);
    },
    // Rows broken into dashes of varied length, with varied ink.
    dashchop: () => {
      const rows = [10, 17, 24, 31];
      const runs = [[6, 9, 4, 7, 5, 8, 3], [4, 8, 5, 9, 4, 6, 7], [7, 4, 8, 6, 3, 9, 5], [5, 7, 9, 4, 8, 5, 6]];
      return S(rows.map((y, ri) => {
        let x = 5;
        return runs[ri].map((len, i) => {
          const d = `M${f(x)} ${y}h${len}`;
          x += len + 2 + ((i + ri) % 3);
          return x > 59 ? '' : `<path d="${d}" opacity="${[1, 0.55, 0.8][(i + ri) % 3]}" stroke-width="${[2.2, 1.6, 2.6][(i + ri) % 3]}"/>`;
        }).join('');
      }).join(''));
    },
    // Lines cut off by a circle: faint outside, strong inside.
    clip: () => {
      const rows = [8, 14, 20, 26, 32];
      const cut = rows.map((y) => {
        const dy = y - 20;
        const dx = Math.sqrt(Math.max(0, 13 * 13 - dy * dy));
        return { y, x0: 32 - dx, x1: 32 + dx, ok: Math.abs(dy) < 13 };
      });
      return S(rows.map((y) => faint(`M6 ${y}H58`)).join('')
        + cut.filter((c) => c.ok).map((c) => bold(`M${f(c.x0)} ${c.y}H${f(c.x1)}`)).join('')
        + `<circle cx="32" cy="20" r="13" stroke-dasharray="2.4 2.2" stroke-width="1.2"/>`);
    },
    // Mirror family. Heavier strokes and higher opacities than the rest: these glyphs are small and sparse,
    // and read as empty beside the other thumbnails on near-black skins.
    'mirror:line': () => SM(`<path d="M32 3V37" stroke-dasharray="2.4 2.4" opacity=".9" stroke-width="1.5"/>`
      + bold('M10 30L14 16L26 10') + `<path d="M54 30L50 16L38 10" opacity=".9"/>` + bold('M10 30H26') + `<path d="M54 30H38" opacity=".9"/>`),
    'mirror:radial': () => {
      let d = '';
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        d += `<path d="${cubic(32 + Math.cos(a) * 5, 20 + Math.sin(a) * 5, 32 + Math.cos(a + 0.5) * 12, 20 + Math.sin(a + 0.5) * 12, 32 + Math.cos(a) * 17, 20 + Math.sin(a) * 17)}" opacity="${i === 0 ? 1 : 0.9}"/>`;
      }
      return SM(d + `<circle cx="32" cy="20" r="1.5" fill="currentColor" stroke="none"/>`);
    },
    'mirror:arc': () => SM([10, 16, 22, 28].map((y) => `<path d="${cubic(6, y, 32, y < 20 ? y - 6 : y + 6, 58, y)}" opacity="${0.75 + (y % 3) * 0.1}"/>`).join('')
      + `<circle cx="32" cy="19" r="8" stroke-dasharray="2 2" stroke-width="1.3" opacity=".9"/>`),
    'mirror:wallpaper': () => SM([[14, 12], [26, 12], [38, 12], [50, 12], [14, 27], [26, 27], [38, 27], [50, 27]]
      .map(([x, y]) => `<path d="M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}"/>`).join('')),
  };

  function sample(type, subtype) {
    const key = subtype ? `${type}:${subtype}` : type;
    const make = ILLUSTRATIONS[key] || ILLUSTRATIONS[type];
    return make ? make() : '';
  }

  // The row thumbnail for one effect of a leaf layer: the effect with its own settings, on the
  // reference grid. Disabled or hidden effects keep theirs (the row dims it instead).
  function forOwner(owner, effect, opts = {}) {
    if (!effect) return '';
    return render(effect, opts);
  }

  UI.EffectThumb = Object.assign(UI.EffectThumb || {}, { svg, sample, render, forOwner, NS });
})();
