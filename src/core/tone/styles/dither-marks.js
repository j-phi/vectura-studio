/**
 * ToneStyle "dithermarks" - a pattern-filled halftone: one mark per cell on a square grid, plotted row by row.
 *
 * Mode picks which cells get a mark:
 *   ordered   - Bayer 8x8 threshold: a cell is marked when the tone is above its threshold (fixed mark size)
 *   diffusion - Floyd-Steinberg error diffusion in serpentine order (fixed mark size)
 *   sized     - every cell above Blank Below Tone gets a mark whose size follows the tone
 * Mark picks the glyph: circle, square, dot (one pen tap: a single zero-length stroke), angled line, x or plus.
 * Mark Angle turns the line and the square; the x and plus keep their shape.
 * Rows run left to right, then right to left, so the pen does not travel back across the sheet.
 * Marks stay at least the pen clamp apart: the mark size is capped to the cell size less the clamp.
 * Budget: Max Marks coarsens the cell; the note names Cell Size.
 */
(function registerDitherMarksStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;
  const TAU = Math.PI * 2;
  const DOT_MM = 0.1;

  const bayer = (n) => {
    if (n === 1) return [[0]];
    const m = bayer(n / 2); const out = [];
    for (let y = 0; y < n; y++) { out.push([]); for (let x = 0; x < n; x++) { const q = m[y % (n / 2)][x % (n / 2)]; out[y].push(4 * q + [[0, 2], [3, 1]][y >= n / 2 ? 1 : 0][x >= n / 2 ? 1 : 0]); } }
    return out;
  };
  const BAYER = bayer(8);

  const glyph = (kind, cx, cy, size, angle) => {
    const r = size / 2;
    const rot = (x, y) => ({ x: cx + x * Math.cos(angle) - y * Math.sin(angle), y: cy + x * Math.sin(angle) + y * Math.cos(angle) });
    let out;
    let strokes = null;
    if (kind === 'dot') {
      // a pen tap: a 0.1 mm tick, so exports and drivers that drop zero-length strokes keep it
      out = [{ x: cx - DOT_MM / 2, y: cy }, { x: cx + DOT_MM / 2, y: cy }];
    } else if (kind === 'square') {
      out = [rot(-r, -r), rot(r, -r), rot(r, r), rot(-r, r), rot(-r, -r)];
    } else if (kind === 'line') {
      out = [rot(-r, 0), rot(r, 0)];
    } else if (kind === 'x') {
      out = [rot(-r, -r), rot(r, r)]; strokes = [[rot(-r, r), rot(r, -r)]];
    } else if (kind === 'plus') {
      out = [rot(-r, 0), rot(r, 0)]; strokes = [[rot(0, -r), rot(0, r)]];
    } else {
      const n = Math.max(10, Math.min(28, Math.round(size * 8)));
      out = [];
      for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    }
    return [out].concat(strokes || []);
  };

  ToneStyles.register('dithermarks', {
    label: 'Dither Marks',
    defaults: {
      mode: 'ordered', mark: 'circle', cellMm: 2.4, markMm: 1.8, minMarkMm: 0.5, markAngleDeg: 45,
      lightCut: 0.06, maxMarks: 40000, penWidthMm: 0.3,
    },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const R = U.rectOf(tone);
      const paths = [];
      const mode = ['ordered', 'diffusion', 'sized'].includes(p.mode) ? p.mode : 'ordered';
      const kind = ['circle', 'square', 'dot', 'line', 'x', 'plus'].includes(p.mark) ? p.mark : 'circle';
      let cell = Math.max(num(p.cellMm, 2.4), minGap, 0.3);
      const maxMarks = Math.max(100, Math.floor(num(p.maxMarks, 40000)));
      if ((tone.widthMm * tone.heightMm) / (cell * cell) > maxMarks * 1.6) {
        cell = Math.sqrt((tone.widthMm * tone.heightMm) / (maxMarks * 1.6));
        U.addNote(paths, 'Cell Size', 'Mark budget reached: raise Cell Size to keep the whole picture.');
      }
      // marks never come closer than the pen clamp; a dot has no size
      const cap = Math.max(0.05, cell - minGap);
      const big = clamp(num(p.markMm, 1.8), 0.05, cap);
      const small = clamp(num(p.minMarkMm, 0.5), 0.05, big);
      const ang = (num(p.markAngleDeg, 45) * Math.PI) / 180;
      const lightCut = clamp(num(p.lightCut, 0.06), 0, 0.95);
      const nx = Math.max(1, Math.floor(tone.widthMm / cell)); const ny = Math.max(1, Math.floor(tone.heightMm / cell));
      const ox = R.x0 + (tone.widthMm - nx * cell) / 2; const oy = R.y0 + (tone.heightMm - ny * cell) / 2;
      const T = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = tone.sample(ox + (i + 0.5) * cell, oy + (j + 0.5) * cell);

      let marks = 0; let capped = false;
      const emit = (i, j, size) => {
        if (marks >= maxMarks) { capped = true; return; }
        const cx = ox + (i + 0.5) * cell; const cy = oy + (j + 0.5) * cell;
        const parts = glyph(kind, cx, cy, kind === 'dot' ? 0 : size, kind === 'line' || kind === 'square' ? ang : 0);
        parts.forEach((pts, n) => {
          // a circle carries its radius: meta.kind 'circle' is a circle primitive downstream (transform, export)
          pts.meta = { algorithm: 'tone-dithermark', kind: kind === 'circle' && n === 0 ? 'circle' : kind, closed: kind === 'circle' || kind === 'square', cx, cy };
          if (kind === 'circle') pts.meta.r = size / 2;
          paths.push(pts);
        });
        marks += 1;
      };

      if (mode === 'diffusion') {
        const E = Float32Array.from(T);
        for (let j = 0; j < ny; j++) {
          const rev = j & 1;
          for (let s = 0; s < nx; s++) {
            const i = rev ? nx - 1 - s : s; const k = j * nx + i;
            const v = E[k]; const on = v >= 0.5 && T[k] >= lightCut;
            const err = v - (on ? 1 : 0);
            const dir = rev ? -1 : 1;
            const add = (ii, jj, w) => { if (ii >= 0 && ii < nx && jj < ny) E[jj * nx + ii] += err * w; };
            add(i + dir, j, 7 / 16); add(i - dir, j + 1, 3 / 16); add(i, j + 1, 5 / 16); add(i + dir, j + 1, 1 / 16);
            if (on) emit(i, j, big);
          }
        }
      } else {
        for (let j = 0; j < ny; j++) {
          const rev = j & 1;
          for (let s = 0; s < nx; s++) {
            const i = rev ? nx - 1 - s : s; const t = T[j * nx + i];
            if (t < lightCut) continue;
            if (mode === 'ordered') { if (t > (BAYER[j & 7][i & 7] + 0.5) / 64) emit(i, j, big); } else emit(i, j, small + (big - small) * Math.sqrt(clamp(t, 0, 1)));
          }
        }
      }
      if (capped) U.addNote(paths, 'Cell Size', 'Mark cap reached: raise Cell Size.');
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
