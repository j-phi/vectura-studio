/**
 * AlignmentSheet: a paper-alignment test sheet. Marks at the four corners, the four side midpoints and the
 * centre (the centre mark also has a ring), a title and an optional border. Pure geometry, no DOM.
 *
 *   build(options, fontFace) -> { width, height, marks, markPaths, titlePaths, borderPaths, warnings } | { error }
 *   toJson(sheet)  JSON path format (File > Import, or ui glue); one layer for marks, title and border
 *   toSvg(sheet)   plain SVG 1.1 in mm
 *
 * options: { width, height (mm), title, border, margin, markSize, borderInset, titleHeight }. Defaults live in
 * src/config/pen-speed.js (ALIGN_SHEET). Coordinates: mm, origin top-left, y down.
 * `fontFace` is a single-stroke face ({ metrics, glyphs: { ch: { w, s: [[x, y, ...]] } } }), e.g.
 * Vectura.StrokeFontData['ss-sans'].
 *
 * Exposes window.Vectura.AlignmentSheet (and module.exports for tests).
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const cfg = () => {
    let c = null;
    if (isNode) { try { c = require('../../config/pen-speed.js').ALIGN_SHEET; } catch (e) { c = null; } }
    else c = typeof window !== 'undefined' && window.Vectura && window.Vectura.ALIGN_SHEET;
    return c;
  };
  const num3 = (n) => String(Math.round(n * 1000) / 1000);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const pt = (x, y) => ({ x, y });
  const MARK_IDS = [
    ['top-left', 0, 0], ['top', 1, 0], ['top-right', 2, 0],
    ['left', 0, 1], ['centre', 1, 1], ['right', 2, 1],
    ['bottom-left', 0, 2], ['bottom', 1, 2], ['bottom-right', 2, 2],
  ];

  // Single-stroke title as polylines: left to right, cap height `capH`, top-left of the text box at (x, y).
  const layoutTitle = (text, face, capH, maxWidth) => {
    const cap = (face.metrics && face.metrics.cap) || 14;
    const gap = 1.6; // font units between letters
    const adv = (ch) => (face.glyphs[ch] && isNum(face.glyphs[ch].w) ? face.glyphs[ch].w : (face.glyphs[' '] ? face.glyphs[' '].w : 6));
    let units = 0;
    const chars = Array.from(text);
    chars.forEach((ch, i) => { units += adv(ch) + (i < chars.length - 1 ? gap : 0); });
    let k = capH / cap;
    if (units * k > maxWidth) k = maxWidth / units;
    const strokes = []; let penX = 0;
    chars.forEach((ch) => {
      const g = face.glyphs[ch];
      if (g && Array.isArray(g.s)) {
        g.s.forEach((flat) => {
          if (!Array.isArray(flat) || flat.length < 4) return;
          const poly = [];
          for (let i = 0; i + 1 < flat.length; i += 2) poly.push(pt((penX + flat[i]) * k, flat[i + 1] * k));
          strokes.push(poly);
        });
      }
      penX += adv(ch) + gap;
    });
    return { strokes, width: units * k, scale: k };
  };

  const build = (options, face) => {
    const C = cfg() || {};
    const o = options || {};
    const W = o.width; const H = o.height;
    if (!isNum(W) || !isNum(H)) return { error: 'The sheet size must be two numbers in millimetres. Check the paper width and height.' };
    const margin = isNum(o.margin) ? o.margin : C.margin;
    const markSize = isNum(o.markSize) ? o.markSize : C.markSize;
    const minSide = 2 * margin + 4 * markSize;
    const lim = C.sizeLimits || { min: 40, max: 2000 };
    if (W > lim.max || H > lim.max) return { error: `The sheet may be at most ${lim.max} mm on a side. Choose a smaller paper size.` };
    if (W < Math.max(lim.min, minSide) || H < Math.max(lim.min, minSide)) return { error: `The sheet must be at least ${Math.round(Math.max(lim.min, minSide))} mm wide and tall so the marks do not touch. Choose a larger paper size or a smaller mark size.` };
    const warnings = [];

    const marks = []; const markPaths = [];
    MARK_IDS.forEach(([id, cx, cy]) => {
      const x = cx === 0 ? margin : cx === 1 ? W / 2 : W - margin;
      const y = cy === 0 ? margin : cy === 1 ? H / 2 : H - margin;
      marks.push({ id, x, y });
      markPaths.push([pt(x - markSize, y), pt(x + markSize, y)]);
      markPaths.push([pt(x, y - markSize), pt(x, y + markSize)]);
      if (id === 'centre') {
        const ring = []; const r = markSize / 2; const n = 32;
        for (let i = 0; i <= n; i += 1) { const a = (i / n) * Math.PI * 2; ring.push(pt(x + r * Math.cos(a), y + r * Math.sin(a))); }
        markPaths.push(ring);
      }
    });

    const borderOn = o.border === undefined ? C.border !== false : o.border === true;
    const inset = isNum(o.borderInset) ? o.borderInset : C.borderInset;
    const borderPaths = borderOn ? [[pt(inset, inset), pt(W - inset, inset), pt(W - inset, H - inset), pt(inset, H - inset), pt(inset, inset)]] : [];

    let titlePaths = [];
    let title = typeof o.title === 'string' ? o.title.replace(/[\r\n\t]+/g, ' ').trim() : '';
    if (title.length > C.titleMaxChars) { title = title.slice(0, C.titleMaxChars); warnings.push(`The title was cut to ${C.titleMaxChars} characters.`); }
    if (title && face && face.glyphs) {
      const capH = isNum(o.titleHeight) ? o.titleHeight : C.titleHeight;
      const room = W - 2 * margin;
      const t = layoutTitle(title, face, capH, room);
      const top = margin + markSize + 8;
      const left = (W - t.width) / 2;
      titlePaths = t.strokes.map((s) => s.map((p) => pt(p.x + left, p.y + top)));
      if (top + capH > H / 2 - markSize) warnings.push('The title is close to the centre mark on this small sheet. Use a shorter title height.');
    } else if (title) {
      warnings.push('No single-stroke face is loaded, so the title was left out.');
    }
    return { width: W, height: H, title, marks, markPaths, titlePaths, borderPaths, warnings };
  };

  // JSON path format: x, y in mm, origin top-left; width and height keep the page box.
  const toJson = (sheet) => {
    const C = cfg() || { layerNames: {} };
    const conv = (paths, closed) => paths.map((p) => {
      const pts = p.map((q) => [Math.round(q.x * 1000) / 1000, Math.round(q.y * 1000) / 1000]);
      const isClosed = closed || (p.length > 3 && p[0].x === p[p.length - 1].x && p[0].y === p[p.length - 1].y);
      if (isClosed && pts.length > 3) pts.pop();
      return isClosed ? { points: pts, closed: true } : { points: pts };
    });
    const layers = [{ name: C.layerNames.marks, paths: conv(sheet.markPaths, false) }];
    if (sheet.titlePaths.length) layers.push({ name: C.layerNames.title, paths: conv(sheet.titlePaths, false) });
    if (sheet.borderPaths.length) layers.push({ name: C.layerNames.border, paths: conv(sheet.borderPaths, false) });
    return { units: 'mm', width: sheet.width, height: sheet.height, layers };
  };

  const toSvg = (sheet) => {
    const W = sheet.width; const H = sheet.height;
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    L.push('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">');
    L.push(`<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${num3(W)}mm" height="${num3(H)}mm" viewBox="0 0 ${num3(W)} ${num3(H)}">`);
    L.push(`<title>${esc(sheet.title || 'Paper alignment test')}</title>`);
    L.push('<g id="alignment" fill="none" stroke="#000000" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round">');
    [].concat(sheet.markPaths, sheet.titlePaths, sheet.borderPaths).forEach((p) => {
      if (p.length < 2) return;
      let d = `M ${num3(p[0].x)} ${num3(p[0].y)}`;
      for (let i = 1; i < p.length; i += 1) d += ` L ${num3(p[i].x)} ${num3(p[i].y)}`;
      L.push(`<path d="${d}"/>`);
    });
    L.push('</g>');
    L.push('</svg>');
    return L.join('\n') + '\n';
  };

  const api = { build, toJson, toSvg, layoutTitle };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.AlignmentSheet = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
