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
  '═': [L([0, 5.5], [W, 5.5]), L([0, 8.5], [W, 8.5])],
  '║': [L([3.5, top], [3.5, bot]), L([6.5, top], [6.5, bot])],
  '╔': [L([W, 5.5], [3.5, 5.5], [3.5, bot]), L([W, 8.5], [6.5, 8.5], [6.5, bot])],
  '╗': [L([0, 5.5], [6.5, 5.5], [6.5, bot]), L([0, 8.5], [3.5, 8.5], [3.5, bot])],
  '╚': [L([W, 8.5], [3.5, 8.5], [3.5, top]), L([W, 5.5], [6.5, 5.5], [6.5, top])],
  '╝': [L([0, 8.5], [6.5, 8.5], [6.5, top]), L([0, 5.5], [3.5, 5.5], [3.5, top])],
};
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
  const map = { 7: '┌', 8: '┬', 9: '┐', 4: '├', 5: '┼', 6: '┤', 1: '└', 2: '┴', 3: '┘', 0: '─', '-': '─', '|': '│', '=': '═', '!': '║', '+': '┼', '[': '╔', ']': '╗', '{': '╚', '}': '╝', '(': '╭', ')': '╮', '<': '╰', '>': '╯' };
  Object.keys(map).forEach((k) => { alias[k] = map[k]; });
  return { glyphs, alias };
}
module.exports = { buildDingbats, ORN_ORDER };
