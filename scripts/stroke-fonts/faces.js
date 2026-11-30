'use strict';
const G = require('./generic');
const { r2 } = require('./toolkit');

const ASCII = []; for (let c = 32; c <= 126; c++) ASCII.push(String.fromCharCode(c));
const EXTRA = ['–', '°'];

const table = (ch) => G.caps[ch] || G.lower[ch] || G.digits[ch] || G.punct[ch] || null;

const shift = (strokes, dx, sx = 1, sy = 1, ybase = 14) => strokes.map((s) => ({
  p: s.p.map(([x, y]) => [x * sx + dx, ybase - (ybase - y) * sy]), c: s.c,
}));

function buildFace(st) {
  const glyphs = {};
  const pad = st.pad;
  const make = (ch, entry, o = {}) => {
    const [base, fn] = entry;
    let sT = st;
    if (st.serifGlyphs && st.serifGlyphs.indexOf(ch) >= 0) sT = Object.assign({}, st, { sf: st.serifSf || 1.2 });
    const natural = base * (o.wd != null ? o.wd : st.wd);
    let strokes = fn(sT, natural);
    let bw = natural;
    if (o.sy != null) strokes = shift(strokes, 0, 1, o.sy);
    if (st.fixed) {
      const cell = st.fixed;
      if (bw > cell) { const k = cell / bw; strokes = shift(strokes, 0, k); bw = cell; }
      strokes = shift(strokes, (cell - bw) / 2);
      bw = cell;
    }
    let mnx = Infinity; let mxx = -Infinity;
    strokes.forEach((s) => s.p.forEach(([x]) => { if (x < mnx) mnx = x; if (x > mxx) mxx = x; }));
    let left = pad; let right = pad;
    if (strokes.length) {
      if (mnx < 0) left = pad - mnx;
      if (mxx > bw) right = pad + (mxx - bw);
    }
    let w = bw + left + right;
    if (!st.fixed && strokes.length && w < 4.2) { const extra = (4.2 - w) / 2; left += extra; w = 4.2; }
    if (st.fixed) { w = st.fixed + 2 * pad; left = pad; }
    const out = strokes.map((s) => ({ p: s.p.map(([x, y]) => [r2(x + left), r2(y)]), c: s.c }));
    glyphs[ch] = { w: r2(w), s: out };
  };
  ASCII.concat(EXTRA).forEach((ch) => {
    const isLower = ch >= 'a' && ch <= 'z';
    if (isLower && st.lc === 'caps') { make(ch, G.caps[ch.toUpperCase()]); return; }
    if (isLower && st.lc === 'small') { make(ch, G.caps[ch.toUpperCase()], { wd: st.wd * 0.86, sy: st.scY || 0.72 }); return; }
    const e = table(ch);
    if (e) make(ch, e);
  });
  return glyphs;
}

const FACES = {
  'ss-sans': { label: 'Sans', style: { n: 2.15, sf: 0, wd: 1, pad: 1.7, xt: 6, lc: 'lower', zero: 'plain' } },
  'ss-smallcaps': { label: 'Small Caps', style: { n: 2.15, sf: 0, wd: 1, pad: 1.7, xt: 6, lc: 'small', scY: 0.7, zero: 'plain' } },
  'ss-serif': { label: 'Serif', style: { n: 2.05, sf: 1.6, wd: 1.02, pad: 2.5, xt: 6, lc: 'lower', zero: 'plain', oneBase: true } },
  'ss-comic': { label: 'Comic Block', style: { n: 3.5, sf: 0, wd: 1.22, pad: 1.8, xt: 6, lc: 'caps', zero: 'plain', mDepth: 8.6 } },
  'ss-arch': { label: 'Architectural Hand', style: { n: 2.0, sf: 0, wd: 0.84, pad: 1.9, xt: 6, lc: 'caps', zero: 'slash', flatA: true, aBar: 10.4, ext: 0.7, mDepth: 7 } },
  'ss-ocr': { label: 'OCR', style: { n: 3.1, sf: 0, wd: 0.92, pad: 1.6, fixed: 8.2, xt: 5.4, lc: 'lower', zero: 'slash', serifGlyphs: 'iIljtf1', serifSf: 1.5, oneBase: true } },
};
module.exports = { buildFace, FACES, ASCII };
