'use strict';
const T = require('./toolkit');
const { PI, se, oval, spline, J, Ls, Cs, r2 } = T;

const top = -2.8; const bot = 16.8; const W = 10;
const L = (...pts) => Ls(pts);
const box = {
  '─': [L([0, 7], [W, 7])],
  '│': [L([5, top], [5, bot])],
  '┌': [L([W, 7], [5, 7], [5, bot])],
  '┐': [L([0, 7], [5, 7], [5, bot])],
  '└': [L([W, 7], [5, 7], [5, top])],
  '┘': [L([0, 7], [5, 7], [5, top])],
  '├': [L([5, top], [5, bot]), L([5, 7], [W, 7])],
  '┤': [L([5, top], [5, bot]), L([0, 7], [5, 7])],
  '┬': [L([0, 7], [W, 7]), L([5, 7], [5, bot])],
  '┴': [L([0, 7], [W, 7]), L([5, top], [5, 7])],
  '┼': [L([0, 7], [W, 7]), L([5, top], [5, bot])],
};

// w2-lettering: light / heavy / double weights from one arm-based builder so every
// weight meets the same edge points (x = 0 / W, y = top / bot). Heavy is a tight
// double strike (offset 0.6), double is the wide pair (offset 1.5); light is one track.
const CX = 5; const CY = 7;
const END = { l: [0, CY], r: [W, CY], u: [CX, top], d: [CX, bot] };
const buildWeight = (arms, d) => {
  const has = (a) => arms.indexOf(a) >= 0;
  const hs = ['l', 'r'].filter(has); const vs = ['u', 'd'].filter(has);
  const hd = (a) => (a === 'r' ? 1 : -1); const vd = (a) => (a === 'd' ? 1 : -1);
  if (!d) { // single track
    if (hs.length && !vs.length) return [L(END.l, END.r)];
    if (vs.length && !hs.length) return [L(END.u, END.d)];
    if (hs.length === 1 && vs.length === 1) return [L(END[hs[0]], [CX, CY], END[vs[0]])];
    if (hs.length === 2 && vs.length === 2) return [L(END.l, END.r), L(END.u, END.d)];
    if (hs.length === 2) return [L(END.l, END.r), L([CX, CY], END[vs[0]])];
    return [L(END.u, END.d), L([CX, CY], END[hs[0]])];
  }
  const out = [];
  const hy = (sy) => CY + sy * d; const vx = (sx) => CX + sx * d;
  const hEnd = (a, sy) => [END[a][0], hy(sy)]; const vEnd = (a, sx) => [vx(sx), END[a][1]];
  const quad = (h, v, sx, sy) => L(hEnd(h, sy), [vx(sx), hy(sy)], vEnd(v, sx));
  if (hs.length && !vs.length) return [L(hEnd('l', -1), hEnd('r', -1)), L(hEnd('l', 1), hEnd('r', 1))];
  if (vs.length && !hs.length) return [L(vEnd('u', -1), vEnd('d', -1)), L(vEnd('u', 1), vEnd('d', 1))];
  if (hs.length === 1 && vs.length === 1) {
    const h = hs[0]; const v = vs[0];
    out.push(quad(h, v, -hd(h), -vd(v))); // outer corner
    out.push(quad(h, v, hd(h), vd(v))); // inner corner
    return out;
  }
  if (hs.length === 2 && vs.length === 2) { // cross: four inner corners
    hs.forEach((h) => vs.forEach((v) => out.push(quad(h, v, hd(h), vd(v)))));
    return out;
  }
  if (hs.length === 2) { // horizontal through-line with a stem
    const v = vs[0];
    out.push(L(hEnd('l', -vd(v)), hEnd('r', -vd(v))));
    hs.forEach((h) => out.push(quad(h, v, hd(h), vd(v))));
    return out;
  }
  const h = hs[0]; // vertical through-line with a stem
  out.push(L(vEnd('u', -hd(h)), vEnd('d', -hd(h))));
  vs.forEach((v) => out.push(quad(h, v, hd(h), vd(v))));
  return out;
};
const SHAPES = [['h', 'lr'], ['v', 'ud'], ['tl', 'rd'], ['tr', 'ld'], ['bl', 'ru'], ['br', 'lu'], ['tR', 'udr'], ['tL', 'udl'], ['tD', 'lrd'], ['tU', 'lru'], ['x', 'lrud']];
const WEIGHTS = [
  { chars: '─│┌┐└┘├┤┬┴┼', d: 0 },
  { chars: '━┃┏┓┗┛┣┫┳┻╋', d: 0.6 },
  { chars: '═║╔╗╚╝╠╣╦╩╬', d: 1.5 },
];
WEIGHTS.forEach((wt) => { SHAPES.forEach(([, arms], i) => { box[Array.from(wt.chars)[i]] = buildWeight(arms.split(''), wt.d); }); });
// rounded corners (smooth arcs)
const rc = 4.2;
box['╭'] = [Cs(J([[W, 7]], [[5 + rc, 7]], se(5 + rc, 7 + rc, rc, rc, -PI / 2, -PI), [[5, bot]]))];
box['╮'] = [Cs(J([[0, 7]], [[5 - rc, 7]], se(5 - rc, 7 + rc, rc, rc, -PI / 2, 0), [[5, bot]]))];
box['╰'] = [Cs(J([[W, 7]], [[5 + rc, 7]], se(5 + rc, 7 - rc, rc, rc, PI / 2, PI), [[5, top]]))];
box['╯'] = [Cs(J([[0, 7]], [[5 - rc, 7]], se(5 - rc, 7 - rc, rc, rc, PI / 2, 0), [[5, top]]))];

const closed = (pts) => L(...pts, pts[0]);
const orn = {};
const OW = 13; const OC = 6.5;
orn.diamond = [closed([[OC, 0.5], [OC + 5.2, 7], [OC, 13.5], [OC - 5.2, 7]])];
orn.circle = [Cs(oval(OC, 7, 5.6, 5.6))];
orn.square = [closed([[OC - 5, 2], [OC + 5, 2], [OC + 5, 12], [OC - 5, 12]])];
orn.triangle = [closed([[OC, 1], [OC + 5.6, 12.2], [OC - 5.6, 12.2]])];
orn.star4 = [closed([[OC, 0], [OC + 1.6, 5.4], [OC + 6.4, 7], [OC + 1.6, 8.6], [OC, 14], [OC - 1.6, 8.6], [OC - 6.4, 7], [OC - 1.6, 5.4]])];
orn.star5 = [(() => { const p = []; for (let k = 0; k <= 5; k++) { const a = -PI / 2 + (k * 4 * PI) / 5; p.push([OC + 6.4 * Math.cos(a), 7.6 + 6.4 * Math.sin(a)]); } return Ls(p); })()];
orn.cross = [L([OC, 1.5], [OC, 12.5]), L([OC - 5.5, 7], [OC + 5.5, 7])];
orn.heart = [(() => { const p = []; const n = 90; for (let i = 0; i <= n; i++) { const t = PI + (i / n) * 2 * PI; const x = 16 * Math.pow(Math.sin(t), 3); const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); p.push([OC + x * 0.37, 7.3 - y * 0.37 + 0.2]); } return Cs(p); })()];
orn.flower = [0, 1, 2, 3, 4].map((k) => { const a = -PI / 2 + (k * 2 * PI) / 5; return Cs(oval(OC + 3.3 * Math.cos(a), 7 + 3.3 * Math.sin(a), 2.3, 2.3)); }).concat([Cs(oval(OC, 7, 0.9, 0.9))]);
orn.spiral = [(() => { const p = []; const n = 160; for (let i = 0; i <= n; i++) { const a = (i / n) * 5.2 * PI; const r = 0.3 + (a / (5.2 * PI)) * 5.9; p.push([OC + r * Math.cos(a), 7 + r * Math.sin(a)]); } return Cs(p); })()];
orn.arrow = [L([0.5, 7], [12.5, 7]), L([8.2, 2.8], [12.5, 7], [8.2, 11.2])];
orn.check = [L([1, 7.6], [4.6, 12], [12, 1.8])];
orn.leaf = [Cs(spline([[0.6, 7], [3.2, 3.2], [7.6, 2.2], [12.4, 7], [7.6, 11.8], [3.2, 10.8], [0.6, 7]])), L([0.6, 7], [11.2, 7])];
orn.wave = [Cs(spline([[0, 8], [1.6, 4.6], [3.4, 4.6], [4.9, 8], [6.5, 9.8], [8.1, 8], [9.6, 4.6], [11.4, 4.6], [13, 8]]))];
orn.sun = [Cs(oval(OC, 7, 2.6, 2.6)), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k * PI) / 4; return L([OC + 3.9 * Math.cos(a), 7 + 3.9 * Math.sin(a)], [OC + 6.2 * Math.cos(a), 7 + 6.2 * Math.sin(a)]); })];
orn.asterisk = [0, 1, 2, 3].map((k) => { const a = (k * PI) / 4; return L([OC + 6 * Math.cos(a), 7 + 6 * Math.sin(a)], [OC - 6 * Math.cos(a), 7 - 6 * Math.sin(a)]); });


// w2-lettering: more geometric dingbats (unicode keys, advance 14 like the ornaments).
const GEO = {};
const sq = (r) => [[OC - r, 7 - r], [OC + r, 7 - r], [OC + r, 7 + r], [OC - r, 7 + r], [OC - r, 7 - r]];
const tri = (r, up) => { const k = up ? 1 : -1; return [[OC, 7 - k * (r + 0.6)], [OC + r * 1.1, 7 + k * (r - 0.4)], [OC - r * 1.1, 7 + k * (r - 0.4)], [OC, 7 - k * (r + 0.6)]]; };
const dia = (r) => [[OC, 7 - r], [OC + r, 7], [OC, 7 + r], [OC - r, 7], [OC, 7 - r]];
GEO['\u25a1'] = [L(...sq(5))];
GEO['\u25a0'] = [L(...sq(5)), L(...sq(3.4)), L(...sq(1.8))];
GEO['\u25b3'] = [L(...tri(5.2, true))];
GEO['\u25b2'] = [L(...tri(5.2, true)), L(...tri(3.2, true).map(([x, y]) => [x, y + 1.1]))];
GEO['\u25bd'] = [L(...tri(5.2, false))];
GEO['\u25bc'] = [L(...tri(5.2, false)), L(...tri(3.2, false).map(([x, y]) => [x, y - 1.1]))];
GEO['\u25c7'] = [L(...dia(5.8))];
GEO['\u25c6'] = [L(...dia(5.8)), L(...dia(3.8)), L(...dia(1.8))];
GEO['\u25cb'] = [Cs(oval(OC, 7, 5.2, 5.2))];
GEO['\u25cf'] = [Cs(oval(OC, 7, 5.2, 5.2)), Cs(oval(OC, 7, 3.4, 3.4)), Cs(oval(OC, 7, 1.6, 1.6))];
GEO['\u2606'] = 'star5';
GEO['\u2605'] = 'star5fill';
GEO['\u2713'] = 'check';
GEO['\u2717'] = [L([OC - 4.6, 7 - 5], [OC + 4.6, 7 + 5]), L([OC + 4.6, 7 - 5], [OC - 4.6, 7 + 5])];
GEO['\u2190'] = [L([12.5, 7], [0.5, 7]), L([4.8, 2.8], [0.5, 7], [4.8, 11.2])];
GEO['\u2192'] = 'arrow';
GEO['\u2191'] = [L([OC, 13], [OC, 1]), L([OC - 4.2, 5.3], [OC, 1], [OC + 4.2, 5.3])];
GEO['\u2193'] = [L([OC, 1], [OC, 13]), L([OC - 4.2, 8.7], [OC, 13], [OC + 4.2, 8.7])];
orn.star5fill = [orn.star5[0], (() => { const p = []; for (let k = 0; k <= 5; k++) { const a = -PI / 2 + (k * 4 * PI) / 5; p.push([OC + 3.2 * Math.cos(a), 7.6 + 3.2 * Math.sin(a)]); } return Ls(p); })()];

const ORN_ORDER = ['diamond', 'circle', 'square', 'triangle', 'star4', 'star5', 'cross', 'heart', 'flower', 'spiral', 'arrow', 'check', 'leaf', 'wave', 'sun', 'asterisk'];

function buildDingbats() {
  const glyphs = {}; const alias = {};
  glyphs[' '] = { w: 6, s: [] };
  Object.keys(box).forEach((ch) => { glyphs[ch] = { w: W, s: box[ch].map((s) => ({ p: s.p.map(([x, y]) => [r2(x), r2(y)]), c: s.c })) }; });
  ORN_ORDER.forEach((name, i) => {
    const key = 'orn-' + name;
    glyphs[key] = { w: OW + 1, s: orn[name].map((s) => ({ p: s.p.map(([x, y]) => [r2(x + 0.5), r2(y)]), c: s.c })) };
    const lo = String.fromCharCode(97 + i); alias[lo] = key; alias[lo.toUpperCase()] = key;
  });
  Object.keys(GEO).forEach((ch) => {
    const v = GEO[ch];
    if (typeof v === 'string') { alias[ch] = 'orn-' + (v === 'star5fill' ? 'star5fill' : v); return; }
    glyphs[ch] = { w: OW + 1, s: v.map((s) => ({ p: s.p.map(([x, y]) => [r2(x + 0.5), r2(y)]), c: s.c })) };
  });
  glyphs['orn-star5fill'] = { w: OW + 1, s: orn.star5fill.map((s) => ({ p: s.p.map(([x, y]) => [r2(x + 0.5), r2(y)]), c: s.c })) };
  const map = { 7: '┌', 8: '┬', 9: '┐', 4: '├', 5: '┼', 6: '┤', 1: '└', 2: '┴', 3: '┘', 0: '─', '-': '─', '|': '│', '=': '═', '!': '║', '+': '┼', '[': '╔', ']': '╗', '{': '╚', '}': '╝', '(': '╭', ')': '╮', '<': '╰', '>': '╯' };
  Object.keys(map).forEach((k) => { alias[k] = map[k]; });
  return { glyphs, alias };
}
module.exports = { buildDingbats, ORN_ORDER };
