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
    /* w3-effect-icons: drawings for the wave 2 types (they showed an empty picker card). */
    // A flat sheet of rows bent into an arch; its straight outline stays faint behind.
    warp: () => {
      const bendY = (x, y) => y - 9 * Math.sin(Math.PI * ((x - 8) / 48));
      const row = (y) => P(Array.from({ length: 33 }, (_, i) => { const x = 8 + (48 * i) / 32; return [x, bendY(x, y)]; }));
      const col = (x) => P(Array.from({ length: 13 }, (_, i) => { const y = 14 + (21 * i) / 12; return [x, bendY(x, y)]; }));
      return S(faint('M8 14H56V35H8Z')
        + [14, 21, 28, 35].map((y) => bold(row(y))).join('')
        + bold(col(8)) + bold(col(56)) + [20, 32, 44].map((x) => `<path d="${col(x)}" opacity=".55"/>`).join(''));
    },
    // A grid magnified inside a dashed lens ring: the middle grows, the rim stays put.
    lens: () => {
      const cx = 32; const cy = 20; const R0 = 15;
      const map = (x, y) => {
        const dx = x - cx; const dy = y - cy; const r = Math.hypot(dx, dy);
        if (r >= R0 || r < 1e-6) return [x, y];
        const t = r / R0;
        const k = (R0 * (t + 1.6 * t * (1 - t) * (1 - t))) / r;
        return [cx + dx * k, cy + dy * k];
      };
      const lineP = (x0, y0, x1, y1) => P(Array.from({ length: 49 }, (_, i) => map(x0 + ((x1 - x0) * i) / 48, y0 + ((y1 - y0) * i) / 48)));
      return S([8, 14, 20, 26, 32].map((y) => bold(lineP(6, y, 58, y))).join('')
        + [14, 23, 32, 41, 50].map((x) => `<path d="${lineP(x, 4, x, 36)}" opacity=".55"/>`).join('')
        + `<circle cx="${cx}" cy="${cy}" r="${R0}" stroke-dasharray="2.4 2.2" stroke-width="1.1" opacity=".8"/>`);
    },
    // A clean outline (faint) and the same outline with a rough, irregular edge.
    roughen: () => {
      const n = 120;
      const pts = [];
      for (let i = 0; i <= n; i += 1) {
        const t = (i / n) * Math.PI * 2;
        const r = 15 + 1 * Math.sin(t * 9 + 0.7) + 0.7 * Math.sin(t * 15 + 2.1) + 0.5 * Math.sin(t * 23 + 4);
        pts.push([32 + r * Math.cos(t), 20 + r * Math.sin(t)]);
      }
      return S(`<circle cx="32" cy="20" r="15" opacity=".28" stroke-width="1.1"/>` + bold(P(pts)));
    },
    // Rows in drawing order: only a window of them stays (strong), the rest drop out (faint); brackets mark the window.
    linefilter: () => {
      const rows = [5, 10, 15, 20, 25, 30, 35];
      return S(rows.map((y, i) => (i >= 2 && i <= 4 ? bold(`M10 ${y}H54`) : faint(`M10 ${y}H54`))).join('')
        + `<path d="M6.5 12.5H4.5V27.5H6.5M57.5 12.5H59.5V27.5H57.5" stroke-width="1.2" opacity=".85"/>`);
    },
    // Straight rows that wiggle only over a dark picture (the faint disc): the picture shows through the motion.
    imageoverlay: () => {
      const rows = [8, 14, 20, 26, 32];
      const d = rows.map((y) => P(Array.from({ length: 161 }, (_, i) => {
        const x = 6 + (52 * i) / 160;
        const r = Math.hypot(x - 32, (y - 20) * 1.15) / 15;
        const a = r < 1 ? 2.3 * (1 - r * r) : 0;
        return [x, y + a * Math.sin(x * 2.1)];
      }))).map(bold).join('');
      return S(`<circle cx="32" cy="20" r="15" opacity=".28" stroke-width="1.1"/>` + d);
    },
    // Rows cracked by rays and a ring around an impact point; the pieces drift outward.
    shatter: () => {
      const cx = 32; const cy = 20; const rays = 6; const ringR = 8;
      const cell = (x, y) => {
        const a = (Math.atan2(y - cy, x - cx) + Math.PI * 2 + 0.35) % (Math.PI * 2);
        return Math.hypot(x - cx, y - cy) < ringR ? `in${Math.floor((a / (Math.PI * 2)) * 3)}` : `out${Math.floor((a / (Math.PI * 2)) * rays)}`;
      };
      const shift = (id, x, y) => {
        const inner = id.startsWith('in');
        const k = Number(id.replace(/\D/g, ''));
        const sectors = inner ? 3 : rays;
        const am = ((k + 0.5) / sectors) * Math.PI * 2 - 0.35;
        const push = inner ? 1.2 : 4.2;
        const turn = (k % 2 ? 1 : -1) * (inner ? 0.05 : 0.08);
        const ox = cx + Math.cos(am) * (inner ? 4 : 16); const oy = cy + Math.sin(am) * (inner ? 4 : 16);
        const rx = ox + (x - ox) * Math.cos(turn) - (y - oy) * Math.sin(turn);
        const ry = oy + (x - ox) * Math.sin(turn) + (y - oy) * Math.cos(turn);
        return [rx + Math.cos(am) * push, ry + Math.sin(am) * push * 0.8];
      };
      let out = '';
      [8, 14, 20, 26, 32].forEach((y) => {
        let run = []; let id = null;
        for (let i = 0; i <= 96; i += 1) {
          const x = 8 + (48 * i) / 96;
          const c = cell(x, y);
          if (id !== null && c !== id) { if (run.length > 1) out += bold(P(run)); run = []; }
          id = c;
          run.push(shift(c, x, y));
        }
        if (run.length > 1) out += bold(P(run));
      });
      let cracks = `<circle cx="${cx}" cy="${cy}" r="${ringR}" stroke-width="1" opacity=".3"/>`;
      for (let k = 0; k < rays; k += 1) {
        const a = (k / rays) * Math.PI * 2 - 0.35;
        cracks += `<path d="M${f(cx + Math.cos(a) * ringR)} ${f(cy + Math.sin(a) * ringR)}L${f(cx + Math.cos(a) * 30)} ${f(cy + Math.sin(a) * 30)}" stroke-width="1" opacity=".3"/>`;
      }
      return S(cracks + out + `<circle cx="${cx}" cy="${cy}" r="1.5" fill="currentColor" stroke="none"/>`);
    },
    // Rows cut into a checkerboard of tiles that slide apart, neighbors in opposite directions.
    split: () => {
      const xs = [6, 19.5, 33, 46.5]; const tw = 11.5;
      const ys = [[8, 13.5], [26.5, 32]];
      let out = '';
      ys.forEach((rowYs, r) => xs.forEach((x0, c) => {
        const dy = ((r + c) % 2 ? 3 : -3);
        rowYs.forEach((y) => { out += bold(`M${f(x0)} ${f(y + dy)}h${tw}`); });
      }));
      return S([18.75, 32.25, 45.75].map((x) => `<path d="M${x} 3V37" stroke-dasharray="1.6 2" stroke-width="1" opacity=".3"/>`).join('')
        + `<path d="M5 20H59" stroke-dasharray="1.6 2" stroke-width="1" opacity=".3"/>` + out);
    },
    /* end w3-effect-icons */
    /* w3-effect-icons: wave 3 types (effects-a: linestyle, ribbon; effects-b: followpath, duplicator) */
    // Line style stack: one plain line (faint) and the same line in four stacked styles (squiggle, sawtooth, slashes, loops).
    linestyle: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const squig = P(range(96, (t) => { const x = 8 + 48 * t; return [x, 13 + 2.2 * Math.sin(x * 0.9)]; }));
      const saw = []; for (let x = 8; x <= 56; x += 6) { saw.push([x, 23]); saw.push([x + 6, 18.5]); saw.push([x + 6, 23]); }
      const slashes = range(11, (t) => 8 + 48 * t).map((x) => `M${f(x - 1.6)} 30.5L${f(x + 1.6)} 25.5`).join('');
      const loops = P(range(160, (t) => { const a = t * Math.PI * 2 * 5; return [8 + 48 * t + 2.6 * Math.cos(a + Math.PI), 34.5 - 2.6 * Math.sin(a)]; }));
      return S(faint('M8 5H56') + bold(squig) + bold(P(saw.filter((p) => p[0] <= 56))) + bold(slashes) + `<path d="${loops}" opacity=".85"/>`);
    },
    // Taper and ribbon: a centreline (faint) grown into a pointed ribbon, filled with parallel offset passes.
    ribbon: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const c = (t) => [8 + 48 * t, 20 + 8 * Math.sin(t * Math.PI * 1.6 - 0.6)];
      const side = (k) => range(64, (t) => {
        const [x, y] = c(t);
        const [x2, y2] = c(Math.min(1, t + 0.01)); const [x1, y1] = c(Math.max(0, t - 0.01));
        const dx = x2 - x1; const dy = y2 - y1; const L = Math.hypot(dx, dy) || 1;
        const w = 6.5 * Math.sin(Math.PI * t) * k;
        return [x - (dy / L) * w, y + (dx / L) * w];
      });
      return S(faint(P(range(64, c))) + bold(`${P([...side(1), ...side(-1).reverse()])}Z`)
        + `<path d="${P(side(0.5))}" opacity=".55" stroke-width="1.1"/><path d="${P(side(-0.5))}" opacity=".55" stroke-width="1.1"/>`);
    },
    // Follow path: one small motif repeated along a dashed guide curve, each turned to the curve.
    followpath: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const g = (t) => [6 + 52 * t, 30 - 18 * Math.sin(t * Math.PI) + 4 * Math.sin(t * Math.PI * 3)];
      let motifs = '';
      for (let i = 0; i < 6; i += 1) {
        const t = 0.08 + (i / 5) * 0.84;
        const [x, y] = g(t); const [xa, ya] = g(t + 0.01); const [xb, yb] = g(t - 0.01);
        const a = Math.atan2(ya - yb, xa - xb);
        const pt = (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
        motifs += bold(P([pt(-2.6, 3.2), pt(2.6, 0), pt(-2.6, -3.2)]));
      }
      return S(`<path d="${P(range(64, g))}" stroke-dasharray="2.4 2.2" stroke-width="1.1" opacity=".8"/>` + motifs);
    },
    // Duplicator: one shape, then copies that step right, turn and shrink, fading as they go.
    duplicator: () => {
      let out = '';
      for (let i = 0; i < 5; i += 1) {
        const cx = 12 + i * 10; const cy = 22 - i * 1.6; const s = 7.5 * (1 - i * 0.12); const a = (i * 14 * Math.PI) / 180;
        const pt = (u, v) => [cx + u * s * Math.cos(a) - v * s * Math.sin(a), cy + u * s * Math.sin(a) + v * s * Math.cos(a)];
        const d = `${P([pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)])}Z`;
        out += i === 0 ? bold(d) : `<path d="${d}" opacity="${f(1 - i * 0.16)}"/>`;
      }
      return S(out);
    },
    /* end w3-effect-icons */
    /* end w3-effect-icons wave 3 */
    /* w4-effect-icons: wave 4 types (kaleidoscope, sculpt) */
    // Kaleidoscope: faint wedge seams round a centre, one motif mirrored into every wedge.
    kaleidoscope: () => {
      const cx = 32; const cy = 20; const n = 6;
      let seams = ''; let out = '';
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2;
        seams += `M${f(cx)} ${f(cy)}L${f(cx + 18 * Math.cos(a))} ${f(cy + 18 * Math.sin(a))}`;
        const mid = a + Math.PI / n; const flip = i % 2 ? -1 : 1;
        const pt = (r, da) => [cx + r * Math.cos(mid + flip * da), cy + r * Math.sin(mid + flip * da)];
        out += bold(P([pt(4, -0.3), pt(11, 0.22), pt(16, -0.12)]));
      }
      return S(faint(seams) + out);
    },
    // Sculpt: parallel lines pushed aside by a brush ring, with the drag arrow.
    sculpt: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      let out = '';
      [9, 15, 21, 27, 33].forEach((y0) => {
        out += bold(P(range(64, (t) => {
          const x = 6 + 52 * t; const d = Math.exp(-(((x - 32) / 8) ** 2)) * Math.exp(-(((y0 - 21) / 10) ** 2));
          return [x + 4 * d, y0 - 7 * d];
        })));
      });
      return S(out + '<circle cx="32" cy="21" r="9" stroke-dasharray="1.6 1.4" stroke-width="0.8" opacity=".7"/>'
        + faint('M22 33L40 11M40 11l-4.5 .8M40 11l-.6 4.5'));
    },
    /* end w4-effect-icons */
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
