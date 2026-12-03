/**
 * ToneStyles "letters" — letter mosaic from the single-stroke fonts.
 *
 *   ToneStyles.generate('letters', tone, { cellMm, mode: 'ranked'|'word', charset, word, font, variety, fill,
 *                                          minSize, penWidthMm, toneCutoff, maxGlyphs }, rng)
 *
 * The picture is cut into a square grid; each cell shows one single-stroke glyph (Vectura.StrokeFont, used read-only).
 *  - 'ranked': every character of `charset` is measured (total drawn stroke length at a fixed cap height) and sorted;
 *    a cell's mean tone picks the rank, so dark cells get the busiest letters and light cells the plainest.
 *  - 'word': `word` is spelled over and over in reading order, and each letter's SIZE follows the cell's tone.
 * Cells at or below `toneCutoff` stay empty. Glyph strokes keep the font's own curve flags: curve strokes carry no
 * `meta.straight`, stems and diagonals do, so the engine bezier-fits only what the font drew as curves.
 * Cell size is clamped so strokes inside a glyph keep the pen clearance, and `maxGlyphs` bounds the work
 * (the array then has `.capped`, `.message` and non-enumerable `.notes` naming Cell Size).
 * `ToneStyles.letterRank(chars, font)` exposes the ranking. DOM-free apart from the stroke font itself.
 */
(function registerLettersStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;
  const UNIT = 10; // cap height (mm) glyphs are measured at

  const mulberry32 = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const makeRand = (rng, params) => mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(params.seed, 1)));

  const DEFAULTS = {
    cellMm: 4, // grid pitch
    mode: 'ranked', // ranked | word
    charset: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', // ranked: letters to rank
    word: 'VECTURA', // word: text spelled repeatedly
    font: 'sans', // StrokeFont style id or single-stroke face id
    variety: 0.2, // ranked: random wobble of the rank (0..1)
    fill: 0.85, // share of the cell a glyph may fill
    minSize: 0.4, // word: size at the lightest inked tone (share of full size)
    toneCutoff: 0.06,
    penWidthMm: 0.3,
    maxGlyphs: 6000, // work cap: glyphs
  };

  const glyphCache = new Map(); // `${font}|${ch}` -> { strokes, length, w, h, cx } at cap height UNIT, or null
  const measure = (fontId, ch) => {
    const key = `${fontId}|${ch}`;
    if (glyphCache.has(key)) return glyphCache.get(key);
    let g = null;
    const SF = Vectura.StrokeFont;
    if (SF && typeof SF.layout === 'function' && ch.trim()) {
      let lay = null;
      try { lay = SF.layout(ch, { size: UNIT, font: fontId }); } catch (e) { lay = null; }
      if (lay && lay.paths && lay.paths.length) {
        let minX = Infinity; let maxX = -Infinity; let length = 0;
        const strokes = lay.paths.map((path, i) => {
          for (let k = 0; k < path.length; k++) {
            if (path[k].x < minX) minX = path[k].x; if (path[k].x > maxX) maxX = path[k].x;
            if (k) length += Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y);
          }
          return { pts: path.map((q) => [q.x, q.y]), curve: !!(lay.meta && lay.meta[i] && lay.meta[i].curve) };
        });
        if (length > 0) g = { strokes, length, w: Math.max(0.01, maxX - minX), cx: (minX + maxX) / 2 };
      }
    }
    glyphCache.set(key, g);
    if (glyphCache.size > 600) glyphCache.delete(glyphCache.keys().next().value);
    return g;
  };

  /** Distinct drawable characters of `chars`, sorted by drawn length ascending (ties keep charset order). */
  const letterRank = (chars, fontId) => {
    const seen = new Set(); const list = [];
    Array.from(String(chars == null ? '' : chars)).forEach((ch, order) => {
      if (seen.has(ch)) return; seen.add(ch);
      const g = measure(fontId || 'sans', ch);
      if (g) list.push({ ch, length: g.length, order });
    });
    list.sort((a, b) => a.length - b.length || a.order - b.order);
    return list.map(({ ch, length }) => ({ ch, length }));
  };

  const style = {
    label: 'Letter Mosaic',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const out = [];
      const notes = [];
      Object.defineProperty(out, 'notes', { value: notes, enumerable: false });
      out.capped = false; out.message = ''; out.stats = { glyphs: 0, cellMm: 0 };
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      if (W <= 0 || H <= 0) return out;
      const SF = Vectura.StrokeFont;
      if (!SF) {
        notes.push({ control: 'Font', message: 'The stroke font is not loaded, so Letter Mosaic has nothing to draw.' });
        return out;
      }
      const fontId = String(p.font || 'sans');
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const fill = clamp(num(p.fill, DEFAULTS.fill), 0.3, 1);
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.95);
      const maxGlyphs = Math.max(1, Math.floor(num(p.maxGlyphs, DEFAULTS.maxGlyphs)));
      const word = String(p.mode) === 'word';
      const minSize = clamp(num(p.minSize, DEFAULTS.minSize), 0.1, 1);
      const variety = clamp(num(p.variety, DEFAULTS.variety), 0, 1);

      let cell = Math.max(num(p.cellMm, DEFAULTS.cellMm), 6 * gap);
      let capped = false;
      while (Math.ceil(W / cell) * Math.ceil(H / cell) > maxGlyphs) { cell *= 1.1; capped = true; }
      const nc = Math.max(1, Math.floor(W / cell + 1e-9)); const nr = Math.max(1, Math.floor(H / cell + 1e-9));
      const offX = toneMap.x0 + (W - nc * cell) / 2; const offY = toneMap.y0 + (H - nr * cell) / 2;

      let ranked = [];
      let letters = [];
      if (word) {
        letters = Array.from(String(p.word == null ? '' : p.word)).filter((ch) => measure(fontId, ch));
        if (!letters.length) { notes.push({ control: 'Word', message: 'Type a word with at least one drawable letter.' }); return out; }
      } else {
        ranked = letterRank(p.charset, fontId);
        if (!ranked.length) { notes.push({ control: 'Letters', message: 'Add at least one drawable character to Letters.' }); return out; }
      }

      let seq = 0;
      for (let j = 0; j < nr; j++) {
        for (let i = 0; i < nc; i++) {
          const cx = offX + (i + 0.5) * cell; const cy = offY + (j + 0.5) * cell;
          let t = 0;
          for (let sy = -1; sy <= 1; sy++) for (let sx = -1; sx <= 1; sx++) t += toneMap.sample(cx + sx * cell * 0.3, cy + sy * cell * 0.3);
          t /= 9;
          const idxWord = seq++;
          if (t <= cutoff) continue;
          const u = clamp((t - cutoff) / Math.max(1e-6, 1 - cutoff), 0, 1);
          let ch; let size = cell * fill;
          if (word) {
            ch = letters[idxWord % letters.length];
            size *= minSize + (1 - minSize) * u;
          } else {
            let r = Math.floor(u * ranked.length);
            if (variety > 0) r += Math.round((rand() - 0.5) * 2 * variety * ranked.length * 0.15);
            ch = ranked[clamp(r, 0, ranked.length - 1)].ch;
          }
          const g = measure(fontId, ch); if (!g) continue;
          const s = Math.min(size / UNIT, size / g.w); // cap height = size unless the glyph is too wide
          g.strokes.forEach((st) => {
            const pts = st.pts.map(([x, y]) => ({ x: cx + (x - g.cx) * s, y: cy + (y - UNIT / 2) * s }));
            pts.meta = { algorithm: 'tone-letters', char: ch };
            if (!st.curve) pts.meta.straight = true;
            out.push(pts);
          });
          out.stats.glyphs++;
        }
      }
      out.stats.cellMm = cell;
      if (capped) {
        out.capped = true;
        out.message = `Letter Mosaic raised Cell Size to ${cell.toFixed(2)} mm to stay within ${maxGlyphs} letters. Raise Cell Size or Max Glyphs to change this.`;
        notes.push({ control: 'Cell Size', message: out.message });
      }
      return out;
    },
  };
  ToneStyles.register('letters', style);
  ToneStyles.letterRank = letterRank;
}(typeof window !== 'undefined' ? window : globalThis));
