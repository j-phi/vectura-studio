/**
 * Scene3D.Sheet (w3-scene3d) — multiview and turntable sheets, and the vector legend cartouche.
 *
 * Both are post-compose features of a scene GROUP. Neither is a compose input of the generator: the engine strips
 * `params.sheet` / `params.legend` from the assembled scene (so the compose key ignores them) and then
 *   - composes the scene once per view (sheet) at a camera override, scaled to one common scale and placed in a grid cell,
 *   - appends the legend cartouche (single-line lettering) to the finished ink.
 * A scene with neither key is untouched (the same array by reference). No SCENE_VERSION change.
 *
 * Sheet modes
 *   ortho4     plan, front elevation, side profile, true isometric (orthographic)
 *   ortho3     plan, front elevation, side profile
 *   turntable  2..12 views of one orbit: the scene camera, stepped in yaw by 360 / N
 *
 * DOM-free. Registers `Vectura.Scene3D.Sheet`.
 */
(function registerScene3DSheet() {
  'use strict';

  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});
  const Scene3D = (Vectura.Scene3D = Vectura.Scene3D || {});

  const MODES = Object.freeze([
    { id: 'off', label: 'Off (one view)' },
    { id: 'ortho4', label: 'Plan, elevation, profile, iso' },
    { id: 'ortho3', label: 'Plan, elevation, profile' },
    { id: 'turntable', label: 'Turntable' },
  ]);
  const MODE_IDS = MODES.map((m) => m.id);
  const TURNTABLE_MIN = 2;
  const TURNTABLE_MAX = 12;
  const CORNERS = Object.freeze([
    { id: 'br', label: 'Bottom right' },
    { id: 'bl', label: 'Bottom left' },
    { id: 'tr', label: 'Top right' },
    { id: 'tl', label: 'Top left' },
  ]);
  const CORNER_IDS = CORNERS.map((c) => c.id);
  const RAMP_MAX = 6;
  const LABEL_SIZE = 3; // mm cap height of a view label
  const LEGEND_W = 66; // mm, fixed so the sheet can reserve room before the scale is known
  const GAP_DEFAULT = 6;

  const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

  // ── Sheet spec ─────────────────────────────────────────────────────────────────────────────────────────────
  // null when the scene has no sheet (the single-view scene).
  const normalizeSheet = (raw) => {
    if (!isObject(raw) || !MODE_IDS.includes(raw.mode) || raw.mode === 'off') return null;
    return {
      mode: raw.mode,
      views: Math.round(clamp(finite(raw.views, 6), TURNTABLE_MIN, TURNTABLE_MAX)),
      labels: raw.labels !== false,
      gap: clamp(finite(raw.gap, GAP_DEFAULT), 0, 30),
    };
  };

  const ORTHO_VIEWS = Object.freeze([
    { id: 'plan', label: 'PLAN', camera: { yaw: 0, pitch: 90, roll: 0 } },
    { id: 'front', label: 'FRONT', camera: { yaw: 0, pitch: 0, roll: 0 } },
    { id: 'side', label: 'SIDE', camera: { yaw: 90, pitch: 0, roll: 0 } },
    { id: 'iso', label: 'ISO', camera: { yaw: -45, pitch: 35.264, roll: 0 } },
  ]);

  // [{ id, label, camera }] — camera = the override merged over the scene camera.
  const viewList = (sheet, camera) => {
    if (!sheet) return [];
    const base = isObject(camera) ? camera : {};
    if (sheet.mode === 'turntable') {
      const n = sheet.views;
      const yaw0 = finite(base.yaw, -30);
      const out = [];
      for (let i = 0; i < n; i += 1) {
        const off = (360 / n) * i;
        const yaw = ((yaw0 + off + 540) % 360) - 180;
        out.push({ id: `turn-${i}`, label: `${Math.round(off)} DEG`, camera: { ...base, yaw: Math.round(yaw * 1000) / 1000 } });
      }
      return out;
    }
    const picks = sheet.mode === 'ortho3' ? ORTHO_VIEWS.slice(0, 3) : ORTHO_VIEWS;
    return picks.map((v) => ({ id: v.id, label: v.label, camera: { ...base, ...v.camera, projection: 'orthographic' } }));
  };

  // ── Layout ─────────────────────────────────────────────────────────────────────────────────────────────────
  // n equal cells inside `area` {x,y,w,h}; the column count that gives the largest cell. Each cell reserves `labelH`
  // under the picture. Returns [{ x, y, w, h, picture:{x,y,w,h}, labelY }].
  const layoutCells = (n, area, gap, labelH) => {
    if (!(n > 0) || !area || !(area.w > 0) || !(area.h > 0)) return [];
    let best = null;
    for (let cols = 1; cols <= n; cols += 1) {
      const rows = Math.ceil(n / cols);
      const cw = (area.w - (cols - 1) * gap) / cols;
      const ch = (area.h - (rows - 1) * gap) / rows;
      if (!(cw > 0) || !(ch - labelH > 0)) continue;
      const size = Math.min(cw, ch - labelH);
      if (!best || size > best.size + 1e-9) best = { cols, rows, cw, ch, size };
    }
    if (!best) return [];
    const cells = [];
    // a short last row is centred, so three views read as a figure rather than a table with a hole
    for (let i = 0; i < n; i += 1) {
      const r = Math.floor(i / best.cols);
      const inRow = r === best.rows - 1 ? n - r * best.cols : best.cols;
      const c = i - r * best.cols;
      const rowW = inRow * best.cw + (inRow - 1) * gap;
      const x = area.x + (area.w - rowW) / 2 + c * (best.cw + gap);
      const y = area.y + r * (best.ch + gap);
      cells.push({
        x, y, w: best.cw, h: best.ch,
        picture: { x, y, w: best.cw, h: best.ch - labelH },
        labelY: y + best.ch - labelH,
      });
    }
    return cells;
  };

  // The largest uniform scale that fits every view's bbox into its picture box (0 when nothing measures).
  const commonScale = (boxes, cells, pad) => {
    let s = Infinity;
    boxes.forEach((b, i) => {
      const cell = cells[i];
      if (!b || !cell || !(b.w > 1e-6) || !(b.h > 1e-6)) return;
      const p = Math.max(0, pad || 0);
      s = Math.min(s, Math.max(0.001, (cell.picture.w - 2 * p)) / b.w, Math.max(0.001, (cell.picture.h - 2 * p)) / b.h);
    });
    return Number.isFinite(s) ? s : 0;
  };

  const bboxOf = (paths, skip) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    (paths || []).forEach((p) => {
      if (!Array.isArray(p) || (skip && skip(p))) return;
      for (let i = 0; i < p.length; i += 1) {
        const q = p[i];
        if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
        if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x;
        if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
      }
    });
    return x1 >= x0 ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : null;
  };

  // ── Rectangle clip (ground and cast shadow stay inside their cell) ────────────────────────────────────────
  const COPY_DROP = ['anchors', 'closed', 'forceCurves', 'straight'];
  const isIndexKey = (k) => /^\d+$/.test(k);
  const cloneShell = (src, pts) => {
    const q = pts;
    Object.keys(src).forEach((k) => { if (!isIndexKey(k) && k !== 'meta') q[k] = src[k]; });
    if (src.meta) {
      const meta = { ...src.meta };
      COPY_DROP.forEach((k) => { delete meta[k]; });
      q.meta = meta;
    }
    return q;
  };
  // Liang-Barsky per segment; consecutive pieces re-join.
  const clipPolyline = (path, r) => {
    const out = [];
    let cur = null;
    const flush = () => { if (cur && cur.length >= 2) out.push(cloneShell(path, cur)); cur = null; };
    for (let i = 0; i + 1 < path.length; i += 1) {
      const a = path[i]; const b = path[i + 1];
      const dx = b.x - a.x; const dy = b.y - a.y;
      let t0 = 0; let t1 = 1;
      const edges = [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]];
      let inside = true;
      for (let e = 0; e < 4; e += 1) {
        const p = edges[e][0]; const q = edges[e][1];
        if (p === 0) { if (q < 0) { inside = false; break; } continue; }
        const t = q / p;
        if (p < 0) { if (t > t1) { inside = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { inside = false; break; } if (t < t1) t1 = t; }
      }
      if (!inside) { flush(); continue; }
      const pa = { ...a, x: a.x + t0 * dx, y: a.y + t0 * dy };
      const pb = { ...b, x: a.x + t1 * dx, y: a.y + t1 * dy };
      if (!cur) cur = [pa];
      else if (t0 > 0) { flush(); cur = [pa]; }
      cur.push(pb);
      if (t1 < 1) flush();
    }
    flush();
    return out;
  };
  const clipPathsToRect = (paths, r) => {
    const out = [];
    paths.forEach((p) => {
      if (!Array.isArray(p) || p.length < 2) return;
      const b = bboxOf([p]);
      if (b && b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1) { out.push(p); return; }
      clipPolyline(p, r).forEach((q) => out.push(q));
    });
    return out;
  };

  // ── Single-line lettering ──────────────────────────────────────────────────────────────────────────────────
  // Paths (document mm) of `text` with its top-left at (x, y). Empty when no stroke font is loaded.
  const lettering = (text, x, y, size, meta) => {
    const SF = Vectura.StrokeFont;
    if (!SF || typeof SF.layout !== 'function' || !text) return { paths: [], width: 0, height: 0 };
    let res = null;
    try { res = SF.layout(String(text).toUpperCase(), { size, align: 'left' }); } catch (err) { res = null; }
    if (!res || !Array.isArray(res.paths)) return { paths: [], width: 0, height: 0 };
    const paths = [];
    res.paths.forEach((p) => {
      if (!Array.isArray(p) || p.length < 2) return;
      const q = p.map((pt) => ({ x: x + (pt.x ?? pt[0]), y: y + (pt.y ?? pt[1]), z: 0 }));
      q.meta = { ...meta };
      paths.push(q);
    });
    return { paths, width: res.width || 0, height: res.height || size };
  };
  const mkLine = (pts, meta) => { const q = pts.map(([x, y]) => ({ x, y, z: 0 })); q.meta = { ...meta }; return q; };

  // ── Legend cartouche ───────────────────────────────────────────────────────────────────────────────────────
  const normalizeLegend = (raw) => {
    if (!isObject(raw) || raw.enabled !== true) return null;
    const ramp = Array.isArray(raw.ramp) ? raw.ramp.filter((id) => typeof id === 'string' && id).slice(0, RAMP_MAX) : [];
    return {
      corner: CORNER_IDS.includes(raw.corner) ? raw.corner : 'br',
      title: typeof raw.title === 'string' ? raw.title.slice(0, 32) : '',
      ramp,
      scaleBar: raw.scaleBar !== false,
      angles: raw.angles !== false,
      pen: typeof raw.pen === 'string' && raw.pen ? raw.pen : null,
    };
  };

  const ROW = 6; // mm per legend row
  const PAD = 3;
  const legendHeight = (legend) => {
    let h = PAD;
    if (legend.title) h += ROW;
    h += ROW + 5; // ink ramp swatches + caption
    if (legend.scaleBar) h += ROW + 1;
    if (legend.angles) h += ROW * 2;
    return h + PAD - 1;
  };
  const legendSize = (legend) => (legend ? { w: LEGEND_W, h: legendHeight(legend) } : null);

  // The nice scene length (mm) whose drawn length fits `maxMm` at `mmPerUnit` document mm per scene unit.
  const niceLength = (maxUnits) => {
    if (!(maxUnits > 0)) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(maxUnits)));
    let best = mag;
    [1, 2, 5, 10].forEach((m) => { if (m * mag <= maxUnits + 1e-9) best = m * mag; });
    return best;
  };

  // ctx: { width, height, margin, camera, lights, mmPerUnit, hasStroke }
  // Paths carry meta { kind: 'sceneLegend', legend: <part> } and the legend pen when set.
  const legendPaths = (legend, ctx) => {
    if (!legend || !ctx) return [];
    const size = legendSize(legend);
    const m = finite(ctx.margin, 10);
    const W = finite(ctx.width, 200); const H = finite(ctx.height, 200);
    const x0 = legend.corner.endsWith('l') ? m : W - m - size.w;
    const y0 = legend.corner.startsWith('t') ? m : H - m - size.h;
    const baseMeta = (part) => ({ algorithm: 'scene3d', kind: 'sceneLegend', legend: part, ...(legend.pen ? { penId: legend.pen } : {}) });
    const out = [];
    out.push(mkLine([[x0, y0], [x0 + size.w, y0], [x0 + size.w, y0 + size.h], [x0, y0 + size.h], [x0, y0]], baseMeta('frame')));
    let y = y0 + PAD;
    const text = (s, x, yy, sz, part) => { lettering(s, x, yy, sz, baseMeta(part)).paths.forEach((p) => out.push(p)); };
    if (legend.title) { text(legend.title, x0 + PAD, y, 3.4, 'title'); y += ROW; }
    // Ink ramp: one swatch per ramp pen, or five tone steps of the scene's own ink.
    const steps = legend.ramp.length || 5;
    const gapSw = 1.5;
    const swW = Math.min(9, (size.w - 2 * PAD - (steps - 1) * gapSw) / steps);
    const swH = ROW - 1;
    for (let i = 0; i < steps; i += 1) {
      const sx = x0 + PAD + i * (swW + gapSw);
      const density = legend.ramp.length ? 4 : [1, 2, 3, 4, 6][i] || 6;
      out.push(mkLine([[sx, y], [sx + swW, y], [sx + swW, y + swH], [sx, y + swH], [sx, y]], { ...baseMeta('ramp'), ...(legend.ramp.length ? { penId: legend.ramp[i] } : {}) }));
      for (let j = 0; j < density; j += 1) {
        const yy = y + ((j + 0.5) * swH) / density;
        out.push(mkLine([[sx, yy], [sx + swW, yy]], { ...baseMeta('ramp'), ...(legend.ramp.length ? { penId: legend.ramp[i] } : {}) }));
      }
    }
    y += ROW;
    text('INK RAMP', x0 + PAD, y, 2.2, 'caption');
    y += 5;
    if (legend.scaleBar) {
      const mmPer = finite(ctx.mmPerUnit, 1);
      const maxMm = size.w - 2 * PAD - 18;
      const units = niceLength(maxMm / Math.max(1e-6, mmPer));
      const len = units * mmPer;
      const by = y + 3;
      out.push(mkLine([[x0 + PAD, by], [x0 + PAD + len, by]], baseMeta('scale')));
      [0, 0.5, 1].forEach((f) => out.push(mkLine([[x0 + PAD + len * f, by - (f === 0.5 ? 1 : 2)], [x0 + PAD + len * f, by + (f === 0.5 ? 1 : 2)]], baseMeta('scale'))));
      text(`${units} MM`, x0 + PAD + len + 2, by - 1.6, 2.6, 'scale');
      y += ROW + 1;
    }
    if (legend.angles) {
      const cam = isObject(ctx.camera) ? ctx.camera : {};
      const round = (v) => Math.round(finite(v, 0) * 10) / 10;
      text(`CAM YAW ${round(cam.yaw)} PITCH ${round(cam.pitch)}`, x0 + PAD, y, 2.6, 'camera');
      y += ROW;
      const light = (Array.isArray(ctx.lights) ? ctx.lights : []).find((l) => l && l.type !== 'ambient');
      text(light ? `LIGHT AZ ${round(light.azimuth)} EL ${round(light.elevation)}` : 'LIGHT NONE', x0 + PAD, y, 2.6, 'light');
    }
    return out;
  };

  // True when a scene group carries either feature (the engine's cheap gate).
  const active = (params) => Boolean(params) && (normalizeSheet(params.sheet) !== null || normalizeLegend(params.legend) !== null);

  Scene3D.Sheet = {
    MODES, CORNERS, TURNTABLE_MIN, TURNTABLE_MAX, RAMP_MAX, LABEL_SIZE, LEGEND_W,
    normalizeSheet, normalizeLegend, viewList, layoutCells, commonScale, bboxOf, clipPathsToRect, clipPolyline,
    lettering, legendSize, legendPaths, niceLength, active,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Scene3D.Sheet;
})();
