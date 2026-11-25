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
    const pad = 0.18;
    const span = Math.max(w, h) * (1 + pad * 2);
    const k = size / span;
    const map = (pt) => ({ x: (pt.x - cx) * k + size / 2, y: (pt.y - cy) * k + size / 2 });
    const d = paths.map((p) => pathD(p, map)).filter(Boolean).join('');
    if (!d) return '';
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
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
  // Lines for effects that move points around; a grid for the ones that cut or reshape the outline.
  function samplePaths(kind) {
    if (SAMPLES[kind]) return SAMPLES[kind];
    const out = [];
    for (let i = 0; i < 5; i += 1) out.push(line(-12, -10 + i * 5, 12, -10 + i * 5, 48));
    if (kind === 'grid') for (let i = 0; i < 5; i += 1) out.push(line(-12 + i * 6, -10, -12 + i * 6, 10, 40));
    SAMPLES[kind] = out;
    return out;
  }

  const SAMPLE_BOX = { minX: -14, minY: -12, maxX: 14, maxY: 12 };
  const SAMPLE_CTX = {
    space: 'local',
    anchor: { x: 0, y: 0 },
    bbox: { minX: -12, minY: -10, maxX: 12, maxY: 10, cx: 0, cy: 0, w: 24, h: 20 },
    R: 13,
    pageAnchor: { x: 0, y: 0 },
    docBounds: { width: 24, height: 20 },
    resampleMm: 0.4,
    hidden: false,
    captureStages: false,
    ownerId: 'fx-thumb',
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
        const res = E.applyList(samplePaths(effect.type === 'taper' || effect.type === 'clip' ? 'grid' : 'lines'), [probe], { ...SAMPLE_CTX, effectsEnabled: true });
        out = svg(res.paths, SAMPLE_BOX, opts);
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
    // Mirror family.
    'mirror:line': () => S(`<path d="M32 3V37" stroke-dasharray="2.4 2.4" opacity=".6" stroke-width="1.2"/>`
      + bold('M10 30L14 16L26 10') + `<path d="M54 30L50 16L38 10" opacity=".7"/>` + bold('M10 30H26') + `<path d="M54 30H38" opacity=".7"/>`),
    'mirror:radial': () => {
      let d = '';
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        d += `<path d="M${f(32 + Math.cos(a) * 5)} ${f(20 + Math.sin(a) * 5)}Q${f(32 + Math.cos(a + 0.5) * 12)} ${f(20 + Math.sin(a + 0.5) * 12)} ${f(32 + Math.cos(a) * 17)} ${f(20 + Math.sin(a) * 17)}" opacity="${i === 0 ? 1 : 0.7}"/>`;
      }
      return S(d + `<circle cx="32" cy="20" r="1.5" fill="currentColor" stroke="none"/>`);
    },
    'mirror:arc': () => S([10, 16, 22, 28].map((y) => `<path d="M6 ${y}Q32 ${y < 20 ? y - 6 : y + 6} 58 ${y}" opacity="${0.5 + (y % 3) * 0.2}"/>`).join('')
      + `<circle cx="32" cy="19" r="8" stroke-dasharray="2 2" stroke-width="1.1" opacity=".7"/>`),
    'mirror:wallpaper': () => S([[14, 12], [26, 12], [38, 12], [50, 12], [14, 27], [26, 27], [38, 27], [50, 27]]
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
