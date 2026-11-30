'use strict';
const T = require('./toolkit');
const { PI, se, oval, spline, J, rev, Ls, Cs, mirrorX, rot180, rbowl, r2 } = T;

// Style knobs:
//  n      bowl squareness (2 = ellipse)
//  sf     serif half-length (0 = none)
//  wd     width multiplier
//  pad    side bearing
//  xt     lowercase x-height top
//  fixed  forced body width (monospace faces) or 0
//  ext    bar extension (drafting hand) past the stem
//  lc     'lower' | 'caps' | 'small'
//  zero   'plain' | 'slash' | 'dot'
//  oneBase  digit 1 gets a base bar
const caps = {};
const lower = {};
const digits = {};
const punct = {};

// serif helper: short horizontal bar centred on x at y.
const sv = (x, y, h) => Ls([[x - h, y], [x + h, y]]);
// vertical tick at bar ends (serif style E/F/T/Z).
const tk = (x, y, dy, len) => Ls([[x, y], [x, y + dy * len]]);

// ---------------------------------------------------------------------------
// Uppercase. Each entry [baseBodyWidth, fn(st, bw) -> strokes]
// ---------------------------------------------------------------------------
caps.A = [10, (st, bw) => {
  const m = bw / 2; const by = st.aBar || 9.6;
  const apex = st.flatA ? [[m - 0.9, 0], [m + 0.9, 0]] : [[m, 0]];
  const lx = m - (m * by) / 14; const rx = m + (m * by) / 14;
  const s = [Ls(J([[0, 14]], apex, [[bw, 14]])), Ls([[lx, by], [rx, by]])];
  if (st.sf) { s.push(sv(0, 14, st.sf)); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
caps.B = [8.4, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]),
    Cs(rbowl(0, 0, 7.1, bw * 0.92, st.n)), Cs(rbowl(0, 7.1, 14, bw, st.n))];
  if (st.sf) { s.push(sv(0, 0, st.sf * 0.0001)); }
  if (st.sf) { s.pop(); s.push(Ls([[-st.sf, 0], [0, 0]])); s.push(Ls([[-st.sf, 14], [0, 14]])); }
  return s;
}];
caps.C = [9, (st, bw) => [Cs(se(bw / 2, 7, bw / 2, 7, 0.24 * PI, 1.76 * PI, st.n).reverse())]];
caps.D = [9, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Cs(rbowl(0, 0, 14, bw, st.n, 0.95))];
  if (st.sf) { s.push(Ls([[-st.sf, 0], [0, 0]])); s.push(Ls([[-st.sf, 14], [0, 14]])); }
  return s;
}];
caps.E = [7.6, (st, bw) => {
  const e = st.ext || 0;
  const s = [Ls([[bw, 0], [-e, 0]]), Ls([[0, -e * 0.6], [0, 14 + e * 0.6]]), Ls([[-e, 14], [bw, 14]]), Ls([[-e, 7], [bw * 0.84, 7]])];
  if (st.sf) { s.push(tk(bw, 0, 1, 2.2)); s.push(tk(bw, 14, -1, 2.2)); }
  return s;
}];
caps.F = [7.2, (st, bw) => {
  const e = st.ext || 0;
  const s = [Ls([[bw, 0], [-e, 0]]), Ls([[0, -e * 0.6], [0, 14 + e * 0.6]]), Ls([[-e, 7], [bw * 0.84, 7]])];
  if (st.sf) { s.push(tk(bw, 0, 1, 2.2)); s.push(sv(0, 14, st.sf)); }
  return s;
}];
caps.G = [9.8, (st, bw) => [
  Cs(se(bw / 2, 7, bw / 2, 7, -0.25 * PI, -2 * PI, st.n)),
  Ls([[bw, 7.4], [bw * 0.5, 7.4]])]];
caps.H = [9, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Ls([[bw, 0], [bw, 14]]), Ls([[0, 7], [bw, 7]])];
  if (st.sf) [0, bw].forEach((x) => { s.push(sv(x, 0, st.sf)); s.push(sv(x, 14, st.sf)); });
  return s;
}];
caps.I = [0, (st, bw) => {
  const x = bw / 2;
  const s = [Ls([[x, 0], [x, 14]])];
  if (st.sf || st.iBars) { const h = st.sf || 1.6; s.push(sv(x, 0, h)); s.push(sv(x, 14, h)); }
  return s;
}];
caps.J = [6.8, (st, bw) => {
  const r = Math.min(3.3, bw - 0.4);
  const s = [Cs(J([[bw, 0]], [[bw, 14 - r]], se(bw - r, 14 - r, r, r, 0, 0.92 * PI, st.n)))];
  if (st.sf) s.push(sv(bw, 0, st.sf));
  return s;
}];
caps.K = [8.8, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Ls([[bw, 0], [0, 8.4]]), Ls([[1.6, 6.9], [bw + 0.3, 14]])];
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(sv(0, 14, st.sf)); s.push(sv(bw, 0, st.sf)); s.push(sv(bw + 0.3, 14, st.sf)); }
  return s;
}];
caps.L = [7.4, (st, bw) => {
  const e = st.ext || 0;
  const s = [Ls([[0, -e * 0.6], [0, 14], [bw, 14]])];
  if (e) s[0] = Ls([[0, -e * 0.6], [0, 14 + e * 0.6]]), s.push(Ls([[-e, 14], [bw, 14]]));
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(tk(bw, 14, -1, 2.2)); }
  return s;
}];
caps.M = [11.2, (st, bw) => {
  const s = [Ls([[0, 14], [0, 0], [bw / 2, st.mDepth || 10], [bw, 0], [bw, 14]])];
  if (st.sf) { s.push(sv(0, 14, st.sf)); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
caps.N = [9.4, (st, bw) => {
  const s = [Ls([[0, 14], [0, 0], [bw, 14], [bw, 0]])];
  if (st.sf) { s.push(sv(0, 14, st.sf)); s.push(sv(bw, 0, st.sf)); }
  return s;
}];
caps.O = [10.4, (st, bw) => [Cs(oval(bw / 2, 7, bw / 2, 7, st.n))]];
caps.P = [8.2, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Cs(rbowl(0, 0, 8, bw, st.n))];
  if (st.sf) { s.push(sv(0, 0, 0.0001)); s.pop(); s.push(Ls([[-st.sf, 0], [0, 0]])); s.push(sv(0, 14, st.sf)); }
  return s;
}];
caps.Q = [10.4, (st, bw) => [Cs(oval(bw / 2, 7, bw / 2, 7, st.n)), Ls([[bw * 0.58, 10.4], [bw + 0.7, 15]])]];
caps.R = [8.8, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Cs(rbowl(0, 0, 7.8, bw * 0.95, st.n)), Ls([[bw * 0.42, 7.8], [bw, 14]])];
  if (st.sf) { s.push(Ls([[-st.sf, 0], [0, 0]])); s.push(sv(0, 14, st.sf)); s.push(sv(bw, 14, st.sf * 0.8)); }
  return s;
}];
caps.S = [8.4, (st, bw) => [Cs(spline([[0.9, 2.9], [0.8, 0.95], [0.52, 0], [0.2, 0.8], [0.07, 3.0], [0.22, 5.0], [0.52, 6.7], [0.85, 8.5], [0.96, 10.9], [0.8, 13.0], [0.48, 14.0], [0.15, 13.1], [0.02, 11.2]]
  .map(([fx, y]) => [fx * bw, y])))]];
caps.T = [8.8, (st, bw) => {
  const e = st.ext || 0;
  const s = [Ls([[-e, 0], [bw + e, 0]]), Ls([[bw / 2, 0], [bw / 2, 14 + e * 0.6]])];
  if (st.sf) { s.push(tk(0, 0, 1, 2)); s.push(tk(bw, 0, 1, 2)); s.push(sv(bw / 2, 14, st.sf)); }
  return s;
}];
caps.U = [9, (st, bw) => {
  const r = Math.min(bw / 2, 4.6);
  const s = [Cs(J([[0, 0]], [[0, 14 - r]], se(bw / 2, 14 - r, bw / 2, r, PI, 0, st.n), [[bw, 0]]))];
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(sv(bw, 0, st.sf)); }
  return s;
}];
caps.V = [9.8, (st, bw) => {
  const s = [Ls([[0, 0], [bw / 2, 14], [bw, 0]])];
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(sv(bw, 0, st.sf)); }
  return s;
}];
caps.W = [14, (st, bw) => {
  const s = [Ls([[0, 0], [bw * 0.22, 14], [bw * 0.5, 3.6], [bw * 0.78, 14], [bw, 0]])];
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(sv(bw, 0, st.sf)); }
  return s;
}];
caps.X = [9.4, (st, bw) => {
  const s = [Ls([[0, 0], [bw, 14]]), Ls([[bw, 0], [0, 14]])];
  if (st.sf) [[0, 0], [bw, 0], [0, 14], [bw, 14]].forEach(([x, y]) => s.push(sv(x, y, st.sf)));
  return s;
}];
caps.Y = [9.4, (st, bw) => {
  const s = [Ls([[0, 0], [bw / 2, 7.4], [bw, 0]]), Ls([[bw / 2, 7.4], [bw / 2, 14]])];
  if (st.sf) { s.push(sv(0, 0, st.sf)); s.push(sv(bw, 0, st.sf)); s.push(sv(bw / 2, 14, st.sf)); }
  return s;
}];
caps.Z = [8.6, (st, bw) => {
  const e = st.ext || 0;
  const s = [Ls([[0, 0], [bw, 0], [0, 14], [bw, 14]])];
  if (e) s[0] = Ls([[-e, 0], [bw, 0], [0, 14], [bw + e, 14]]);
  if (st.sf) { s.push(tk(0, 0, 1, 2)); s.push(tk(bw, 14, -1, 2)); }
  return s;
}];

// ---------------------------------------------------------------------------
// Lowercase. xt = x-height top, mid = bowl vertical centre
// ---------------------------------------------------------------------------
const xinfo = (st) => { const xt = st.xt; const xh = 14 - xt; return { xt, xh, cy: (xt + 14) / 2 }; };
const bowl = (st, bw) => { const { xh, cy } = xinfo(st); return oval(bw / 2, cy, bw / 2, xh / 2, st.n); };
// arch (shoulder) for n/m/h: from the stem at (x0, xt+ry) up and over to (x1, xt+ry)
const arch = (st, x0, x1, ryMax = 3.6) => {
  const { xt } = xinfo(st);
  const rx = (x1 - x0) / 2; const ry = Math.min(ryMax, rx * 1.15);
  return se((x0 + x1) / 2, xt + ry, rx, ry, PI, 2 * PI, st.n);
};
// a leg of an arch continues down to the baseline
const archLeg = (st, x0, x1, base = 14) => { const a = arch(st, x0, x1); return J(a, [[x1, base]]); };

const lowFoot = (st, x, h) => (st.sf ? [sv(x, 14, h || st.sf)] : []);
const lowTop = (st, x, y, dir) => (st.sf ? [Ls([[x - st.sf, y + 0.9 * dir], [x, y]])] : []);

lower.a = [7.6, (st, bw) => {
  const { xt, cy, xh } = xinfo(st);
  const s = [Cs(bowl(st, bw)), Ls([[bw, xt], [bw, 14]])];
  if (st.sf) s.push(sv(bw, 14, st.sf));
  return s;
}];
lower.b = [7.6, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Cs(bowl(st, bw))];
  if (st.sf) { s.push(Ls([[-st.sf, 1.0], [0, 0]])); s.push(sv(0, 14, st.sf)); }
  return s;
}];
lower.c = [6.8, (st, bw) => { const { xh, cy } = xinfo(st); return [Cs(se(bw / 2, cy, bw / 2, xh / 2, 0.24 * PI, 1.76 * PI, st.n).reverse())]; }];
lower.d = [7.6, (st, bw) => {
  const s = [Ls([[bw, 0], [bw, 14]]), Cs(bowl(st, bw))];
  if (st.sf) { s.push(Ls([[bw - st.sf, 1.0], [bw, 0]])); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
lower.e = [7.4, (st, bw) => {
  const { xh, cy } = xinfo(st);
  return [Cs(J([[0, cy], [bw, cy]], se(bw / 2, cy, bw / 2, xh / 2, 0, -1.72 * PI, st.n)))];
}];
lower.f = [5.8, (st, bw) => {
  const xs = bw * 0.38; const rh = 2.5; const { xt } = xinfo(st);
  const s = [Cs(J(se(xs + rh, rh + 0.1, rh, rh, 1.62 * PI, PI, st.n), [[xs, 14]])), Ls([[0, xt], [bw * 0.92, xt]])];
  if (st.sf) s.push(sv(xs, 14, st.sf));
  return s;
}];
lower.g = [7.6, (st, bw) => {
  const { xt } = xinfo(st); const rd = Math.min(3.4, bw * 0.46);
  return [Cs(bowl(st, bw)), Cs(J([[bw, xt], [bw, 19 - rd]], se(bw - rd, 19 - rd, rd, rd, 0, 0.88 * PI, st.n)))];
}];
lower.h = [7.6, (st, bw) => {
  const s = [Ls([[0, 0], [0, 14]]), Cs(archLeg(st, 0, bw))];
  if (st.sf) { s.push(Ls([[-st.sf, 1.0], [0, 0]])); s.push(sv(0, 14, st.sf)); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
lower.i = [0, (st, bw) => {
  const { xt } = xinfo(st); const x = bw / 2;
  const s = [Ls([[x, 2.0], [x, 3.1]]), Ls([[x, xt], [x, 14]])];
  if (st.sf) { s.push(sv(x, 14, st.sf)); s.push(Ls([[x - st.sf, xt + 0.9], [x, xt]])); }
  return s;
}];
lower.j = [2, (st, bw) => {
  const { xt } = xinfo(st); const x = bw * 0.7; const r = 2.4;
  return [Ls([[x, 2.0], [x, 3.1]]), Cs(J([[x, xt], [x, 19 - r]], se(x - r, 19 - r, r, r, 0, 0.85 * PI, st.n)))];
}];
lower.k = [7, (st, bw) => {
  const { xt } = xinfo(st);
  const s = [Ls([[0, 0], [0, 14]]), Ls([[bw, xt], [0, 10.4]]), Ls([[2.0, 9.0], [bw + 0.3, 14]])];
  if (st.sf) { s.push(Ls([[-st.sf, 1.0], [0, 0]])); s.push(sv(0, 14, st.sf)); }
  return s;
}];
lower.l = [0, (st, bw) => {
  const x = bw / 2; const s = [Ls([[x, 0], [x, 14]])];
  if (st.sf) { s.push(Ls([[x - st.sf, 1.0], [x, 0]])); s.push(sv(x, 14, st.sf)); }
  return s;
}];
lower.m = [11.4, (st, bw) => {
  const { xt } = xinfo(st); const h = bw / 2;
  const s = [Ls([[0, xt], [0, 14]]), Cs(archLeg(st, 0, h)), Cs(archLeg(st, h, bw))];
  if (st.sf) { s.push(sv(0, 14, st.sf)); s.push(sv(h, 14, st.sf)); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
lower.n = [7.6, (st, bw) => {
  const { xt } = xinfo(st);
  const s = [Ls([[0, xt], [0, 14]]), Cs(archLeg(st, 0, bw))];
  if (st.sf) { s.push(sv(0, 14, st.sf)); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
lower.o = [7.8, (st, bw) => [Cs(bowl(st, bw))]];
lower.p = [7.6, (st, bw) => {
  const { xt } = xinfo(st);
  const s = [Ls([[0, xt], [0, 19]]), Cs(bowl(st, bw))];
  if (st.sf) s.push(sv(0, 19, st.sf));
  return s;
}];
lower.q = [7.6, (st, bw) => {
  const { xt } = xinfo(st);
  const s = [Ls([[bw, xt], [bw, 19]]), Cs(bowl(st, bw))];
  if (st.sf) s.push(sv(bw, 19, st.sf));
  return s;
}];
lower.r = [5.4, (st, bw) => {
  const { xt } = xinfo(st); const rx = bw * 0.95; const ry = 2.8;
  const s = [Ls([[0, xt], [0, 14]]), Cs(se(rx * 0.5 + 0.0, xt + ry, rx * 0.5, ry, PI, 1.72 * PI, st.n))];
  if (st.sf) s.push(sv(0, 14, st.sf));
  return s;
}];
lower.s = [6.0, (st, bw) => { const { xt } = xinfo(st); const h = 14 - xt;
  return [Cs(spline([[0.88, 0.18], [0.7, 0.02], [0.4, 0.0], [0.1, 0.18], [0.1, 0.38], [0.5, 0.52], [0.9, 0.66], [0.94, 0.86], [0.66, 1.0], [0.34, 1.0], [0.06, 0.84]]
    .map(([fx, fy]) => [fx * bw, xt + fy * h])))]; }];
lower.t = [5.4, (st, bw) => {
  const { xt } = xinfo(st); const xs = bw * 0.4; const r = 2.6;
  return [Cs(J([[xs, 2.2], [xs, 14 - r]], se(xs + r, 14 - r, r, r, PI, 0.5 * PI, st.n), [[bw + 0.2, 14]])), Ls([[0, xt], [bw * 0.95, xt]])];
}];
lower.u = [7.6, (st, bw) => {
  const { xt } = xinfo(st); const r = Math.min(bw / 2, 3.6);
  const s = [Cs(J([[0, xt], [0, 14 - r]], se(bw / 2, 14 - r, bw / 2, r, PI, 0.5 * PI, st.n), se(bw / 2, 14 - r, bw / 2, r, 0.5 * PI, 0.0, st.n))), Ls([[bw, xt], [bw, 14]])];
  if (st.sf) { s.push(Ls([[-st.sf, xt], [0, xt]])); s.push(Ls([[bw - st.sf, xt], [bw, xt]])); s.push(sv(bw, 14, st.sf)); }
  return s;
}];
lower.v = [7, (st, bw) => {
  const { xt } = xinfo(st); const s = [Ls([[0, xt], [bw / 2, 14], [bw, xt]])];
  if (st.sf) { s.push(sv(0, xt, st.sf)); s.push(sv(bw, xt, st.sf)); }
  return s;
}];
lower.w = [10.6, (st, bw) => {
  const { xt } = xinfo(st); const s = [Ls([[0, xt], [bw * 0.22, 14], [bw * 0.5, xt + 2.4], [bw * 0.78, 14], [bw, xt]])];
  if (st.sf) { s.push(sv(0, xt, st.sf)); s.push(sv(bw, xt, st.sf)); }
  return s;
}];
lower.x = [7, (st, bw) => {
  const { xt } = xinfo(st); const s = [Ls([[0, xt], [bw, 14]]), Ls([[bw, xt], [0, 14]])];
  if (st.sf) [[0, xt], [bw, xt], [0, 14], [bw, 14]].forEach(([x, y]) => s.push(sv(x, y, st.sf)));
  return s;
}];
lower.y = [7, (st, bw) => {
  const { xt } = xinfo(st);
  return [Ls([[0, xt], [bw * 0.5, 14.2]]), Ls([[bw, xt], [bw * 0.5, 14.2], [bw * 0.28, 19]])];
}];
lower.z = [6.4, (st, bw) => {
  const { xt } = xinfo(st); const s = [Ls([[0, xt], [bw, xt], [0, 14], [bw, 14]])];
  return s;
}];

// ---------------------------------------------------------------------------
// Digits (cap height). rot180 trick: 9 is a half-turn of 6.
// ---------------------------------------------------------------------------
const sixAnch = [[0.88, 0.06], [0.62, 0.0], [0.3, 0.12], [0.12, 0.42], [0.06, 0.7], [0.1, 0.93]];
digits['0'] = [8.2, (st, bw) => {
  const s = [Cs(oval(bw / 2, 7, bw / 2, 7, st.n))];
  if (st.zero === 'slash') s.push(Ls([[bw * 0.2, 11.2], [bw * 0.8, 2.8]]));
  if (st.zero === 'dot') s.push(Ls([[bw / 2, 6.5], [bw / 2, 7.5]]));
  return s;
}];
digits['1'] = [5.4, (st, bw) => {
  const s = [Ls([[bw * 0.15, 3.0], [bw * 0.62, 0.0], [bw * 0.62, 14]])];
  if (st.oneBase) s.push(Ls([[bw * 0.1, 14], [bw * 1.05, 14]]));
  return s;
}];
digits['2'] = [8, (st, bw) => [Cs(spline([[0.1, 3.4], [0.2, 1.1], [0.5, 0.0], [0.82, 1.0], [0.88, 3.4], [0.62, 6.0], [0.22, 10.0], [0.0, 14]].map(([fx, y]) => [fx * bw, y]))),
  Ls([[0, 14], [bw, 14]])].map((x, i) => (i === 0 ? x : x))];
digits['3'] = [8, (st, bw) => [
  Cs(J(se(bw * 0.48, 3.5, bw * 0.42, 3.5, -0.78 * PI, 0.5 * PI, st.n))),
  Cs(se(bw * 0.5, 10.4, bw * 0.5, 3.6, -0.5 * PI, 0.8 * PI, st.n)),
]];
digits['4'] = [8.6, (st, bw) => [Ls([[bw * 0.72, 0], [0, 10], [bw, 10]]), Ls([[bw * 0.72, 3.6], [bw * 0.72, 14]])]];
digits['5'] = [8, (st, bw) => [Cs(J([[bw * 0.92, 0.2], [bw * 0.14, 0.2], [bw * 0.06, 6.4]], spline([[0.06, 6.4], [0.4, 5.3], [0.8, 6.6], [0.94, 9.6], [0.76, 13.0], [0.42, 14.0], [0.1, 12.8]].map(([fx, y]) => [fx * bw, y]))))]];
digits['6'] = [8, (st, bw) => [
  Cs(spline([[0.86, 1.6], [0.62, 0.1], [0.32, 0.5], [0.12, 3.6], [0.05, 8.4]].map(([fx, y]) => [fx * bw, y]))),
  Cs(oval(bw / 2, 9.9, bw / 2 - 0.0, 4.1, st.n).map(([x, y]) => [x, y]))]];
digits['7'] = [8, (st, bw) => [Ls([[0, 0], [bw, 0], [bw * 0.3, 14]])]];
digits['8'] = [8, (st, bw) => [Cs(oval(bw / 2, 3.7, bw * 0.4, 3.7, st.n)), Cs(oval(bw / 2, 10.3, bw * 0.5, 3.7, st.n))]];
digits['9'] = [8, (st, bw) => rot180(digits['6'][1](st, bw), bw)];

// ---------------------------------------------------------------------------
// Punctuation / symbols
// ---------------------------------------------------------------------------
const dot = (x, y) => Ls([[x, y - 0.25], [x, y + 0.25]]);
punct['.'] = [0, (st, bw) => [dot(bw / 2, 13.5)]];
punct[','] = [0, (st, bw) => [Cs(spline([[bw / 2, 13.2], [bw / 2 + 0.1, 14.6], [bw / 2 - 0.8, 16.4]]))]];
punct[':'] = [0, (st, bw) => [dot(bw / 2, 13.5), dot(bw / 2, st.xt + 1.8)]];
punct[';'] = [0, (st, bw) => [Cs(spline([[bw / 2, 13.2], [bw / 2 + 0.1, 14.6], [bw / 2 - 0.8, 16.4]])), dot(bw / 2, st.xt + 1.8)]];
punct['!'] = [0, (st, bw) => [Ls([[bw / 2, 0], [bw / 2, 9.6]]), dot(bw / 2, 13.5)]];
punct['?'] = [6.6, (st, bw) => [Cs(spline([[0.04, 3.2], [0.2, 0.9], [0.5, 0.0], [0.82, 0.9], [0.9, 3.0], [0.62, 5.6], [0.5, 7.4], [0.5, 9.2]].map(([fx, y]) => [fx * bw, y]))), dot(bw * 0.5, 13.5)]];
punct["'"] = [0, (st, bw) => [Ls([[bw / 2, 0], [bw / 2, 3.8]])]];
punct['"'] = [2, (st, bw) => [Ls([[bw / 2 - 1, 0], [bw / 2 - 1, 3.8]]), Ls([[bw / 2 + 1, 0], [bw / 2 + 1, 3.8]])]];
punct['`'] = [2, (st, bw) => [Ls([[bw / 2 - 1, 0], [bw / 2 + 0.8, 3]])]];
punct['-'] = [5, (st, bw) => [Ls([[0, 7.6], [bw, 7.6]])]];
punct['–'] = [7, (st, bw) => [Ls([[0, 7.6], [bw, 7.6]])]];
punct['_'] = [8, (st, bw) => [Ls([[-0.5, 15.4], [bw + 0.5, 15.4]])]];
punct['('] = [1.9, (st, bw) => [Cs(se(8, 7, 8, 12.4, 0.78 * PI, 1.22 * PI, 2))]];
punct[')'] = [1.9, (st, bw) => [Cs(se(bw - 8, 7, 8, 12.4, 0.22 * PI, -0.22 * PI, 2))]];
punct['['] = [3, (st, bw) => [Ls([[bw, 0], [0, 0], [0, 14], [bw, 14]])]];
punct[']'] = [3, (st, bw) => [Ls([[0, 0], [bw, 0], [bw, 14], [0, 14]])]];
punct['{'] = [3.6, (st, bw) => [Cs(spline([[bw, 0], [bw * 0.45, 0.9], [bw * 0.4, 3.2], [bw * 0.35, 5.6], [0, 7], [bw * 0.35, 8.4], [bw * 0.4, 10.8], [bw * 0.45, 13.1], [bw, 14]]))]];
punct['}'] = [3.6, (st, bw) => [Cs(spline([[0, 0], [bw * 0.55, 0.9], [bw * 0.6, 3.2], [bw * 0.65, 5.6], [bw, 7], [bw * 0.65, 8.4], [bw * 0.6, 10.8], [bw * 0.55, 13.1], [0, 14]]))]];
punct['/'] = [6.4, (st, bw) => [Ls([[0, 14.6], [bw, -0.6]])]];
punct['\\'] = [6.4, (st, bw) => [Ls([[0, -0.6], [bw, 14.6]])]];
punct['|'] = [0, (st, bw) => [Ls([[bw / 2, -0.8], [bw / 2, 16]])]];
punct['+'] = [6.4, (st, bw) => [Ls([[bw / 2, 3.8], [bw / 2, 11.2]]), Ls([[0, 7.5], [bw, 7.5]])]];
punct['='] = [6.4, (st, bw) => [Ls([[0, 5.6], [bw, 5.6]]), Ls([[0, 9.4], [bw, 9.4]])]];
punct['*'] = [6, (st, bw) => { const c = bw / 2; const s = []; for (let i = 0; i < 3; i++) { const a = -PI / 2 + (i * PI) / 3; s.push(Ls([[c + 3 * Math.cos(a), 3.4 + 3 * Math.sin(a)], [c - 3 * Math.cos(a), 3.4 - 3 * Math.sin(a)]])); } return s; }];
punct['<'] = [6.4, (st, bw) => [Ls([[bw, 3], [0, 7.5], [bw, 12]])]];
punct['>'] = [6.4, (st, bw) => [Ls([[0, 3], [bw, 7.5], [0, 12]])]];
punct['#'] = [8.4, (st, bw) => [Ls([[bw * 0.36, 1], [bw * 0.2, 13]]), Ls([[bw * 0.82, 1], [bw * 0.66, 13]]), Ls([[0, 5], [bw, 5]]), Ls([[-0.2, 9.4], [bw - 0.2, 9.4]])]];
punct['%'] = [10.6, (st, bw) => [Cs(oval(2.4, 2.9, 2.4, 2.9, 2)), Cs(oval(bw - 2.4, 11.1, 2.4, 2.9, 2)), Ls([[bw - 0.4, 0.4], [0.4, 13.6]])]];
punct['&'] = [9.4, (st, bw) => [Cs(spline([[0.98, 14], [0.7, 10.6], [0.34, 6.4], [0.2, 3.6], [0.4, 0.8], [0.72, 1.6], [0.7, 4.2], [0.3, 7.8], [0.06, 10.6], [0.2, 13.4], [0.5, 14.1], [0.8, 12.2], [0.98, 9.2]].map(([fx, y]) => [fx * bw, y])))]];
punct['@'] = [11.6, (st, bw) => [Cs(oval(bw * 0.5, 8, 2.8, 3, 2)), Cs(J(se(bw * 0.5, 8, 5.7, 6.4, 0.12, -1.6 * PI, 2).map(([x, y]) => [x, y]))), Ls([[bw * 0.5 + 2.8, 6], [bw * 0.5 + 2.8, 10.2]])]];
punct['$'] = [7.4, (st, bw) => [Cs(spline([[0.88, 3.4], [0.74, 1.6], [0.48, 0.9], [0.2, 1.6], [0.1, 3.6], [0.5, 6.0], [0.9, 8.4], [0.92, 10.8], [0.7, 12.8], [0.44, 13.2], [0.12, 12.4]].map(([fx, y]) => [fx * bw, y]))), Ls([[bw * 0.5, -0.6], [bw * 0.5, 14.8]])]];
punct['^'] = [6, (st, bw) => [Ls([[0, 4.2], [bw / 2, 0], [bw, 4.2]])]];
punct['~'] = [8, (st, bw) => [Cs(spline([[0, 8.4], [bw * 0.22, 6.5], [bw * 0.5, 7.4], [bw * 0.78, 8.6], [bw, 6.6]]))]];
punct['°'] = [3.6, (st, bw) => [Cs(oval(bw / 2, 2.4, 1.8, 1.8, 2))]];
punct[' '] = [5.2, () => []];

module.exports = { caps, lower, digits, punct };
