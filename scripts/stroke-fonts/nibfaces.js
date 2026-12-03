'use strict';
// w4-lettering: nib-sized blackletter faces (Textura, Blackletter, Rotunda).
// Original glyph data, authored for a 2-unit broad nib held at 40 degrees:
//   nib width W = 2 units, cap height 14 units = 7 nib widths, x-height 10 units = 5.
// A stroke across the nib edge is a full-width stem, a stroke along the edge (rising to
// the right at 40 degrees) is a hairline, and a short stroke across the edge is a diamond.
// Every shape below is a centreline only; the nib preview draws the thick and thin parts.
// usage: node nibfaces.js [outDir]
const fs = require('fs');
const path = require('path');

const PI = Math.PI;
const NIB = 40; // degrees, counter-clockwise from horizontal
const XT = 4; // x-height top (y-down)
const B = 14; // baseline
const DS = 18.4; // descender bottom
const eu = [Math.cos((NIB * PI) / 180), -Math.sin((NIB * PI) / 180)]; // nib edge (hairline direction)
const pu = [-eu[1], eu[0]]; // across the edge: a stroke this way is full width
const r2 = (v) => Math.round(v * 100) / 100;

// closed or open Catmull-Rom through anchors, ~0.45 unit pitch
function cr(P, closed) {
  const n = P.length; const out = [];
  const at = (i) => (closed ? P[((i % n) + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1); const p1 = at(i); const p2 = at(i + 1); const p3 = at(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(3, Math.ceil(len / 0.45));
    for (let s = 0; s < k; s++) {
      const t = s / k; const t2 = t * t; const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(closed ? [P[0][0], P[0][1]] : [P[n - 1][0], P[n - 1][1]]);
  return out;
}
const L = (p) => ({ p, c: 0 });
const C = (p, closed) => ({ p: cr(p, closed), c: 1 });
const path_ = (sm, p, closed) => (sm ? C(p, closed) : L(closed ? p.concat([p[0]]) : p));
const diamond = (cx, cy, len = 2) => L([[cx - (pu[0] * len) / 2, cy - (pu[1] * len) / 2], [cx + (pu[0] * len) / 2, cy + (pu[1] * len) / 2]]);

// Style records. ch/cv = corner cut of a broken bowl (the cut that runs along the nib edge
// stays a hairline), sm = round bowls, archSm = round shoulders, foot = stem foot.
const STYLES = {
  'ss-textura': { label: 'Textura (Gothic)', pitch: 4.0, bw: 4.3, ch: 1.7, cv: 1.45, sm: false, archSm: false, foot: 'dia', flag: [1.15, 0.96], cw: 8.6, lsb: 0.9, rsb: 0.9, space: 3.2 },
  'ss-blackletter': { label: 'Blackletter', pitch: 4.3, bw: 4.7, ch: 1.9, cv: 1.6, sm: false, archSm: true, foot: 'dia', flag: [1.15, 0.96], cw: 9.4, lsb: 0.9, rsb: 0.9, space: 3.6 },
  'ss-rotunda': { label: 'Rotunda', pitch: 4.9, bw: 5.5, ch: 2.2, cv: 2.0, sm: true, archSm: true, foot: 'flick', flag: [0.95, 0.8], cw: 10.2, lsb: 1.0, rsb: 1.0, space: 4.2 },
};

// ---- primitives -------------------------------------------------------------
const stemS = (S, x, top, bot, o = {}) => {
  const flag = o.flag !== false; const foot = o.foot || S.foot;
  const head = flag ? [[x - S.flag[0], top + S.flag[1]]] : [];
  const out = [];
  if (foot === 'dia') { out.push(L(head.concat([[x, top], [x, bot - 0.9]]))); out.push(diamond(x, bot - 0.9)); }
  else if (foot === 'flick') {
    out.push(L(head.concat([[x, top], [x, bot - 2.0]])));
    out.push(C([[x, bot - 2.0], [x + 0.02, bot - 0.8], [x + 0.9, bot - 0.05], [x + 2.0, bot - 1.2]]));
  } else out.push(L(head.concat([[x, top], [x, bot]])));
  return out;
};
const oct = (xl, xr, yt, yb, S) => {
  const ch = Math.min(S.ch, (xr - xl) / 2 - 0.1); const cv = Math.min(S.cv, (yb - yt) / 2 - 0.1);
  return [[xl + ch, yt], [xl, yt + cv], [xl, yb - cv], [xl + ch, yb], [xr - ch, yb], [xr, yb - cv], [xr, yt + cv], [xr - ch, yt]];
};
const bowl = (S, xl, xr, yt, yb) => path_(S.sm, oct(xl, xr, yt, yb, S), true);
// bowl half hung off a stem at xs
const leftOpen = (S, xs, xl, yt, yb) => {
  const o = oct(xl, xs, yt, yb, S);
  return path_(S.sm, [[xs, yt]].concat(o.slice(0, 4), [[xs, yb]]));
};
const rightOpen = (S, xs, xr, yt, yb) => {
  const o = oct(xs, xr, yt, yb, S);
  return path_(S.sm, [[xs, yt], o[7], o[6], o[5], o[4], [xs, yb]]);
};
// shoulder from a stem at x0 to a stem at x1, ending at the foot of x1
const archStem = (S, x0, x1, yTop, yS, o = {}) => {
  const foot = o.foot || S.foot;
  const ex = foot === 'flick' ? B - 2.0 : (foot === 'dia' ? B - 0.9 : B);
  const pts = S.archSm
    ? [[x0, yS], [x0 + 0.9, yTop + 1.0], [x0 + (x1 - x0) * 0.5, yTop - 0.02], [x1 - 0.6, yTop + 0.35], [x1, yTop + 1.7], [x1, ex]]
    : [[x0, yS], [x0 + 1.3, yTop], [x1, yTop], [x1, ex]];
  const out = [S.archSm ? C(pts) : L(pts)];
  if (foot === 'dia') out.push(diamond(x1, B - 0.9));
  else if (foot === 'flick') out.push(C([[x1, B - 2.0], [x1 + 0.02, B - 0.8], [x1 + 0.9, B - 0.05], [x1 + 2.0, B - 1.2]]));
  return out;
};
const hook = (x, y0, dir = -1, len = 3.0) => C([[x, y0], [x, DS - 0.9], [x + dir * 1.4, DS], [x + dir * len, DS - 1.0]]);

// ---- lowercase --------------------------------------------------------------
function lowers(S) {
  const p = S.pitch; const bw = S.bw; const o = {};
  o.i = [...stemS(S, 0, XT, B), diamond(0, 1.5)];
  o.l = stemS(S, 0, 0, B);
  o.n = [...stemS(S, 0, XT, B), ...archStem(S, 0, p, XT, XT + 3.0)];
  o.m = [...stemS(S, 0, XT, B), ...archStem(S, 0, p, XT, XT + 3.0), ...archStem(S, p, 2 * p, XT, XT + 3.0)];
  o.h = [...stemS(S, 0, 0, B), ...archStem(S, 0, p, XT, XT + 3.6)];
  o.r = [...stemS(S, 0, XT, B), S.archSm ? C([[0, XT + 3.0], [0.9, XT + 1.0], [2.0, XT + 0.05], [p, XT + 0.5]]) : L([[0, XT + 3.0], [1.3, XT + 0.1], [p * 0.92, XT + 0.1]]), diamond(p * 0.95 + 0.4, XT + 1.0, 1.7)];
  o.u = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [0, B - 2.5]]), path_(S.archSm, [[0, B - 2.5], [0.9, B - 0.7], [2.3, B], [p, B - 2.3]]), ...stemS(S, p, XT, B)];
  const vw = p * 1.5;
  o.v = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [vw / 2, B], [vw, XT + 0.2]]), diamond(vw + 0.1, XT + 0.9, 1.5)];
  const a = p * 0.66;
  o.w = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [a, B], [2 * a, XT + 0.3], [3 * a, B], [4 * a, XT + 0.2]]), diamond(4 * a + 0.1, XT + 0.9, 1.5)];
  const xw = p * 1.15;
  o.x = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [xw, B]]), L([[0, B], [xw, XT]])];
  o.y = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [vw * 0.46, B - 1.0]]), L([[vw, XT], [vw * 0.46 - 0.3, B - 0.8], [0.4, DS - 0.5]])];
  o.z = [L([[0, XT + 1.2], [0, XT], [p * 1.1, XT], [0.1, B], [p * 1.1 + 0.2, B], [p * 1.1 + 0.2, B - 1.3]])];
  o.s = [S.archSm
    ? C([[p * 0.95, XT + 1.0], [p * 0.65, XT + 0.05], [p * 0.25, XT + 0.5], [p * 0.2, XT + 2.5], [p * 0.5, XT + 5.0], [p * 0.9, XT + 7.4], [p * 0.8, B - 0.7], [p * 0.4, B - 0.05], [0, B - 1.5]])
    : L([[p * 0.95, XT + 1.5], [p * 0.95 - 1.4, XT], [1.1, XT], [0, XT + 1.5], [p * 0.95, B - 1.5], [p * 0.95 - 1.1, B], [1.3, B], [0, B - 1.4]])];
  o.o = [bowl(S, 0, bw, XT, B)];
  o.a = [leftOpen(S, bw, 0, XT, B), ...stemS(S, bw, XT, B, { flag: false })];
  o.d = [leftOpen(S, bw, 0, XT, B), ...stemS(S, bw, 0, B)];
  o.b = [...stemS(S, 0, 0, B, { foot: 'none' }), rightOpen(S, 0, bw, XT, B)];
  o.p = [...stemS(S, 0, XT, DS), rightOpen(S, 0, bw, XT, B)];
  o.q = [leftOpen(S, bw, 0, XT, B), ...stemS(S, bw, XT, DS, { flag: false })];
  o.g = [leftOpen(S, bw, 0, XT, B), L([[bw, XT], [bw, DS - 2.6]]), hook(bw, DS - 2.6, -1, 3.2)];
  o.j = [L([[-S.flag[0], XT + S.flag[1]], [0, XT], [0, DS - 2.6]]), hook(0, DS - 2.6, -1, 2.6), diamond(0, 1.5)];
  o.e = [S.sm
    ? C([[0, XT + 3.6], [bw, XT + 3.6], [bw, XT + 1.7], [bw * 0.72, XT + 0.1], [bw * 0.28, XT + 0.1], [0, XT + 1.8], [0, B - 1.8], [bw * 0.3, B], [bw * 0.78, B - 0.2]])
    : L([[0, XT + 3.8], [bw, XT + 3.8], [bw, XT + S.cv], [bw - S.ch, XT], [S.ch, XT], [0, XT + S.cv], [0, B - S.cv], [S.ch, B], [bw - 0.6, B]])];
  o.c = [S.sm
    ? C([[bw * 0.9, XT + 1.2], [bw * 0.65, XT + 0.05], [bw * 0.28, XT + 0.1], [0, XT + 1.9], [0, B - 1.9], [bw * 0.3, B], [bw * 0.8, B - 0.3]])
    : L([[bw - 0.4, XT + 0.7], [bw - 1.0, XT], [S.ch, XT], [0, XT + S.cv], [0, B - S.cv], [S.ch, B], [bw - 0.6, B]]), diamond(bw - 0.1, XT + 0.9, 1.5)];
  o.t = [...stemS(S, 0, 1.8, B), L([[-1.5, XT], [2.5, XT]])];
  o.f = [S.archSm ? C([[2.9, 0.9], [1.9, 0.05], [0.7, 0.4], [0, 2.2], [0, B - 0.9]]) : L([[2.9, 1.0], [1.7, 0], [0.7, 0.2], [0, 1.9], [0, B - 0.9]]), diamond(0, B - 0.9), L([[-1.5, XT], [2.6, XT]])];
  o.k = [...stemS(S, 0, 0, B), L([[3.0, XT + 0.2], [0.2, 9.8], [3.4, B - 0.3]])];
  return o;
}

// ---- capitals ---------------------------------------------------------------
function capitals(S) {
  const cw = S.cw; const o = {};
  const sm = S.sm; const ex = S.foot === 'flick' ? B : B;
  const bigS = Object.assign({}, S, { ch: S.ch * 1.35, cv: S.cv * 1.5 });
  const h = cw / 2;
  o.A = [L([[0, B], [h, 0], [cw, B]]), L([[h * 0.5, 9.4], [h * 1.5, 9.4]]), diamond(0.1, B - 0.8), diamond(cw - 0.1, B - 0.8)];
  const d = Math.max(S.ch, 2.2);
  o.B = [...stemS(S, 0, 0, B, { foot: 'none' }),
    path_(sm, [[0, 0], [cw * 0.78 - d, 0], [cw * 0.78, 1.6], [cw * 0.78, 5.0], [cw * 0.78 - d, 6.9]]),
    path_(sm, [[0, 6.9], [cw - d, 6.9], [cw, 8.8], [cw, B - 1.8], [cw - d, B], [0, B]])];
  o.C = [path_(sm, [[cw, 2.4], [cw - 1.9, 0], [2.2, 0], [0, 2.4], [0, B - 2.4], [2.2, B], [cw - 1.9, B], [cw, B - 2.4]]), diamond(cw - 0.2, 4.0)];
  o.D = [...stemS(S, 0, 0, B, { foot: 'none' }), path_(sm, [[0, 0], [cw - 2.6, 0], [cw, 2.6], [cw, B - 2.6], [cw - 2.6, B], [0, B]])];
  o.E = [...stemS(S, 0, 0, B, { foot: 'none' }), L([[0, 0], [cw * 0.9, 0], [cw * 0.9, 1.8]]), L([[0, 7.0], [cw * 0.7, 7.0]]), L([[0, B], [cw * 0.9, B], [cw * 0.9, B - 1.8]])];
  o.F = [...stemS(S, 0, 0, B), L([[0, 0], [cw * 0.9, 0], [cw * 0.9, 1.8]]), L([[0, 7.0], [cw * 0.7, 7.0]])];
  o.G = [path_(sm, [[cw, 2.4], [cw - 1.9, 0], [2.2, 0], [0, 2.4], [0, B - 2.4], [2.2, B], [cw - 1.9, B], [cw, B - 2.4], [cw, 7.8]]), L([[cw, 7.8], [cw * 0.5, 7.8]]), diamond(cw - 0.2, 4.0)];
  o.H = [...stemS(S, 0, 0, B), ...stemS(S, cw, 0, B), L([[0, 9.6], [cw, 5.2]])];
  o.I = [...stemS(S, 0, 0, B), L([[-1.6, 0], [1.6, 0]])];
  o.J = [L([[cw * 0.55 - S.flag[0], S.flag[1]], [cw * 0.55, 0], [cw * 0.55, B - 3.4]]), C([[cw * 0.55, B - 3.4], [cw * 0.55 - 0.1, B - 1.0], [cw * 0.55 - 1.6, B], [cw * 0.55 - 3.4, B - 1.3]])];
  o.K = [...stemS(S, 0, 0, B), L([[cw, 0], [0.2, 7.8], [cw, B]])];
  o.L = [...stemS(S, 0, 0, B, { foot: 'none' }), L([[0, B], [cw * 0.9, B], [cw * 0.9, B - 2.0]])];
  o.M = [...stemS(S, 0, 0, B), ...stemS(S, cw, 0, B), L([[0, 0], [h, 8.6], [cw, 0]])];
  o.N = [...stemS(S, 0, 0, B), ...stemS(S, cw, 0, B), L([[0, 0], [cw, B]])];
  o.O = [bowl(bigS, 0, cw, 0, B)];
  o.P = [...stemS(S, 0, 0, B), rightOpen(bigS, 0, cw, 0, 8.6)];
  o.Q = [bowl(bigS, 0, cw, 0, B), L([[cw * 0.55, B - 3.6], [cw + 0.9, B + 1.8]])];
  o.R = [...stemS(S, 0, 0, B), rightOpen(bigS, 0, cw, 0, 8.4), L([[cw * 0.45, 8.4], [cw, B]])];
  o.S = [path_(sm, [[cw, 2.0], [cw - 1.7, 0], [1.9, 0], [0, 2.0], [0, 4.8], [cw, 9.2], [cw, 12.0], [cw - 1.9, B], [1.7, B], [0, 12.0]])];
  o.T = [L([[0, 1.8], [0, 0], [cw, 0], [cw, 1.8]]), ...stemS(S, h, 0, B, { flag: false })];
  o.U = [L([[-S.flag[0], S.flag[1]], [0, 0], [0, B - 3.2]]), path_(sm, [[0, B - 3.2], [1.0, B - 0.8], [2.6, B], [cw - 2.4, B - 1.0], [cw, B - 3.6]]), ...stemS(S, cw, 0, B)];
  o.V = [L([[-S.flag[0], S.flag[1]], [0, 0], [h, B], [cw, 0.3]]), diamond(cw + 0.1, 1.0, 1.6)];
  const a = cw * 0.3;
  o.W = [L([[-S.flag[0], S.flag[1]], [0, 0], [a, B], [2 * a, 0.4], [3 * a, B], [4 * a, 0.2]]), diamond(4 * a + 0.1, 1.0, 1.6)];
  o.X = [L([[-S.flag[0], S.flag[1]], [0, 0], [cw, B]]), L([[0, B], [cw, 0]])];
  o.Y = [L([[-S.flag[0], S.flag[1]], [0, 0], [h, 7.4]]), L([[cw, 0], [h, 7.4], [h, B - 0.9]]), diamond(h, B - 0.9)];
  o.Z = [L([[0, 1.8], [0, 0], [cw, 0], [0, B], [cw, B], [cw, B - 1.8]])];
  return o;
}

// ---- digits -----------------------------------------------------------------
function digits(S) {
  const dw = S.cw * 0.74; const sm = S.sm; const o = {};
  o['0'] = [bowl(S, 0, dw, 0, B)];
  o['1'] = [L([[-1.8, 2.6], [0, 0], [0, B]]), L([[-1.5, B], [1.5, B]])];
  o['2'] = [path_(sm, [[0, 2.8], [1.6, 0.1], [dw - 1.4, 0.1], [dw, 2.6], [dw, 4.6], [0, B]]), L([[0, B], [dw, B]])];
  o['3'] = [path_(sm, [[0, 1.8], [1.6, 0], [dw - 1.6, 0], [dw, 1.8], [dw, 5.3], [dw * 0.42, 7.0]]), path_(sm, [[dw * 0.42, 7.0], [dw, 8.7], [dw, 12.2], [dw - 1.6, B], [1.6, B], [0, 12.2]])];
  o['4'] = [L([[dw * 0.72, B], [dw * 0.72, 0], [0, 9.4], [dw + 0.5, 9.4]])];
  o['5'] = [L([[dw, 0], [0.8, 0], [0.4, 6.2]]), path_(sm, [[0.4, 6.2], [2.2, 5.5], [dw - 1.4, 6.1], [dw, 8.6], [dw, 11.6], [dw - 1.6, B], [1.4, B], [0, 12.2]])];
  const six = [path_(sm, [[dw - 0.4, 0.8], [2.4, 0], [0, 3.4], [0, 8.2]]), bowl(S, 0, dw, 6.4, B)];
  o['6'] = six;
  o['9'] = six.map((s) => ({ p: s.p.map(([x, y]) => [r2(dw - x), r2(B - y)]), c: s.c }));
  o['7'] = [L([[0, 2.0], [0, 0], [dw, 0], [dw * 0.38, B]])];
  o['8'] = [bowl(S, 0.5, dw - 0.5, 0, 6.9),
    path_(sm, [[0.5 + S.ch, 6.9], [0, 6.9 + S.cv], [0, B - S.cv], [S.ch, B], [dw - S.ch, B], [dw, B - S.cv], [dw, 6.9 + S.cv], [dw - 0.5 - S.ch, 6.9]])];
  return o;
}

// ---- punctuation (own drawing; the straight-line symbols are plain geometry) ---
function punct(S) {
  const o = {}; const sm = S.sm;
  o['.'] = [diamond(0, B - 0.9)];
  o[','] = [diamond(0, B - 0.9), C([[0.7, B - 0.3], [0.6, B + 1.2], [-0.4, B + 2.6]])];
  o[':'] = [diamond(0, B - 0.9), diamond(0, XT + 2.6, 1.6)];
  o[';'] = [diamond(0, XT + 2.6, 1.6), diamond(0, B - 0.9), C([[0.7, B - 0.3], [0.6, B + 1.2], [-0.4, B + 2.6]])];
  o['!'] = [L([[-S.flag[0] * 0.6, 0.6], [0, 0], [0, 9.6]]), diamond(0, B - 0.9)];
  o['?'] = [path_(sm, [[0, 2.8], [1.6, 0.1], [S.cw * 0.5, 0.1], [S.cw * 0.58, 2.8], [S.cw * 0.4, 5.6], [S.cw * 0.28, 7.4], [S.cw * 0.28, 9.6]]), diamond(S.cw * 0.28, B - 0.9)];
  o['-'] = [L([[0, 6.4], [3.4, 8.2]])];
  o['–'] = [L([[0, 6.6], [5.4, 8.6]])];
  o["'"] = [L([[0, 0], [-0.5, 3.2]])];
  o['"'] = [L([[0, 0], [-0.5, 3.2]]), L([[2.2, 0], [1.7, 3.2]])];
  o['`'] = [L([[0, 0], [1.6, 2.6]])];
  o['('] = [C([[2.4, 0], [0.7, 3.4], [0, 7], [0.7, 10.6], [2.4, 14]])];
  o[')'] = [C([[0, 0], [1.7, 3.4], [2.4, 7], [1.7, 10.6], [0, 14]])];
  o['['] = [L([[2.4, 0], [0, 0], [0, 14], [2.4, 14]])];
  o[']'] = [L([[0, 0], [2.4, 0], [2.4, 14], [0, 14]])];
  o['{'] = [L([[2.6, 0], [1.2, 1.2], [1.2, 6.0], [0, 7.0], [1.2, 8.0], [1.2, 12.8], [2.6, 14]])];
  o['}'] = [L([[0, 0], [1.4, 1.2], [1.4, 6.0], [2.6, 7.0], [1.4, 8.0], [1.4, 12.8], [0, 14]])];
  o['/'] = [L([[0, 14.4], [4.6, -0.4]])];
  o['\\'] = [L([[0, -0.4], [4.6, 14.4]])];
  o['|'] = [L([[0, -0.4], [0, 18]])];
  o['+'] = [L([[2.8, 4.2], [2.8, 11.2]]), L([[0, 7.7], [5.6, 7.7]])];
  o['='] = [L([[0, 5.8], [5.6, 5.8]]), L([[0, 9.6], [5.6, 9.6]])];
  o['*'] = [L([[2.4, 0.6], [2.4, 6]]), L([[0, 2], [4.8, 4.6]]), L([[4.8, 2], [0, 4.6]])];
  o['<'] = [L([[5, 3.4], [0, 7.7], [5, 12]])];
  o['>'] = [L([[0, 3.4], [5, 7.7], [0, 12]])];
  o['#'] = [L([[3.2, 1], [1.8, 14]]), L([[6.8, 1], [5.4, 14]]), L([[0, 5], [8, 5]]), L([[0, 10], [8, 10]])];
  o['%'] = [bowl(Object.assign({}, S, { ch: 0.8, cv: 0.8 }), 0, 3.4, 0.6, 4.6), bowl(Object.assign({}, S, { ch: 0.8, cv: 0.8 }), 5.6, 9, 9.4, 13.4), L([[8.4, 0.4], [1.4, 14]])];
  o['&'] = [path_(false, [[8.6, B], [3.0, 6.6], [2.6, 3.0], [4.2, 0.4], [6.0, 2.0], [5.2, 4.8], [1.6, 8.8], [1.0, 11.6], [3.0, B], [6.0, B], [8.4, 10.4]])];
  o['@'] = [bowl(Object.assign({}, S, { ch: 1.2, cv: 1.2 }), 2.6, 6.8, 5.2, 11), C([[6.8, 6.2], [6.8, 11.6], [9.2, 10.8]]), C([[9.4, 9], [9.4, 3.6], [6, 1.2], [2.4, 3], [0.6, 7.4], [2.4, 12.6], [6.4, 14]])];
  o['$'] = [path_(false, [[5.6, 2.8], [4.8, 1.4], [1.6, 1.4], [0.6, 3.4], [5.6, 9.6], [4.4, 12.4], [1.4, 12.4], [0.4, 11]]), L([[3.0, -0.4], [3.0, 14.4]])];
  o['^'] = [L([[0, 3.4], [2.4, 0], [4.8, 3.4]])];
  o['~'] = [C([[0, 7.8], [1.4, 6.0], [3.2, 7.2], [4.8, 5.8], [6, 7.2]])];
  o['_'] = [L([[0, 16.2], [7, 16.2]])];
  o['°'] = [bowl(Object.assign({}, S, { ch: 0.8, cv: 0.8 }), 0, 3.2, 0, 3.2)];
  return o;
}

// ---- assembly ---------------------------------------------------------------
function bbox(strokes) {
  let mnx = Infinity; let mxx = -Infinity; let mny = Infinity; let mxy = -Infinity;
  strokes.forEach((s) => s.p.forEach(([x, y]) => { if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; }));
  return { mnx, mxx, mny, mxy };
}
function buildFace(id) {
  const S = STYLES[id];
  const all = Object.assign({}, lowers(S), capitals(S), digits(S), punct(S));
  const glyphs = {};
  glyphs[' '] = { w: r2(S.space), s: [] };
  Object.keys(all).forEach((ch) => {
    const strokes = all[ch];
    const bb = bbox(strokes);
    const wide = /[.,:;!'"`|]/.test(ch);
    const lsb = wide ? 0.9 : S.lsb;
    const dx = lsb - bb.mnx;
    glyphs[ch] = {
      w: r2(bb.mxx + dx + (wide ? 1.0 : S.rsb)),
      s: strokes.map((s) => s.p.map(([x, y]) => [r2(x + dx), r2(y)]).reduce((a, [x, y]) => { a.push(x, y); return a; }, [])),
      c: strokes.map((s) => s.c),
    };
  });
  return { id, label: S.label, glyphs, S };
}

const esc = (s) => s.replace(/[\u007f-￿]/g, (c) => '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4));
function emit(face, outDir) {
  let yMin = Infinity; let yMax = -Infinity;
  Object.values(face.glyphs).forEach((g) => g.s.forEach((flat) => { for (let i = 1; i < flat.length; i += 2) { yMin = Math.min(yMin, flat[i]); yMax = Math.max(yMax, flat[i]); } }));
  const ws = Object.values(face.glyphs).map((g) => g.w).sort((a, b) => a - b);
  const metrics = { cap: 14, xTop: XT, baseline: 14, descent: 19, yMin: Math.floor((yMin - 0.01) * 10) / 10, yMax: Math.ceil((yMax + 0.01) * 10) / 10, mono: r2(ws[ws.length >> 1] + 2) };
  // nib: the pen the face is drawn for (see docs/punchlist-w4/lettering.md)
  const nib = { angle: NIB, capNibs: 7, xNibs: 5, widthUnits: 2 };
  const head = esc(JSON.stringify({ id: face.id, label: face.label, group: 'Single-stroke', metrics, nib }));
  const lines = Object.keys(face.glyphs).map((ch) => '    ' + esc(JSON.stringify(ch)) + ': ' + JSON.stringify(face.glyphs[ch]).replace(/"c":\[\]/, '"c":[]'));
  const src = `/* Vectura single-stroke nib face: ${face.label}. Original glyph data, MIT (see LICENSE).\n * Generated by scripts/stroke-fonts/nibfaces.js - edit the generator, not this file.\n * Drawn for a broad nib 2 units wide at ${NIB} degrees: cap height 14 = 7 nib widths, x-height 10 = 5.\n * y-down font units: cap top 0, baseline 14, descender 19. Each glyph: w = advance,\n * s = polylines as flat [x,y,...], c = per-stroke curve flag (1 = smooth bezier stroke). */\n(function () {\n  var V = (window.Vectura = window.Vectura || {});\n  var face = ${head.slice(0, -1)},\n  glyphs: {\n${lines.join(',\n')}\n  } };\n  (V.StrokeFontData = V.StrokeFontData || {})[face.id] = face;\n})();\n`;
  fs.writeFileSync(path.join(outDir, face.id.replace('ss-', '') + '.js'), src);
  return metrics;
}

module.exports = { STYLES, buildFace, emit };
if (require.main === module) {
  const outDir = process.argv[2] || path.join(__dirname, '..', '..', 'src', 'core', 'text', 'fonts');
  Object.keys(STYLES).forEach((id) => { const f = buildFace(id); console.log(id, JSON.stringify(emit(f, outDir)), Object.keys(f.glyphs).length + ' glyphs'); });
}
