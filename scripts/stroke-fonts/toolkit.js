'use strict';
// Geometry toolkit for the single-stroke font generator. y-down font units:
// cap top 0, x-height top 6, baseline 14, descender bottom 19.
const PI = Math.PI;
const r2 = (v) => Math.round(v * 100) / 100;
const sgn = (v) => (v < 0 ? -1 : 1);

// Superellipse arc. n=2 is a true ellipse; larger n squares it off. Sampled at
// ~0.5 unit pitch so even large sizes never show facets (strokes are flagged
// curve, so the text layer also smooths them into cubic beziers).
const se = (cx, cy, rx, ry, a0, a1, n = 2) => {
  const len = Math.abs(a1 - a0) * Math.max(rx, ry, 0.5) * (n > 2 ? 1.12 : 1);
  const steps = Math.max(8, Math.ceil(len / 0.5));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const c = Math.cos(a); const s = Math.sin(a);
    pts.push([cx + rx * sgn(c) * Math.pow(Math.abs(c), 2 / n), cy + ry * sgn(s) * Math.pow(Math.abs(s), 2 / n)]);
  }
  return pts;
};
const oval = (cx, cy, rx, ry, n = 2) => se(cx, cy, rx, ry, -PI / 2, PI * 1.5, n);

// Catmull-Rom through anchors -> dense polyline (open curve, clamped ends).
const spline = (anchors, per = 10) => {
  const P = anchors; const n = P.length; const out = [];
  const at = (i) => P[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1); const p1 = at(i); const p2 = at(i + 1); const p3 = at(i + 2);
    // adaptive sampling by segment length
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(3, Math.ceil(segLen / 0.45));
    for (let s = 0; s < k; s++) {
      const t = s / k; const t2 = t * t; const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push([P[n - 1][0], P[n - 1][1]]);
  return out;
};

const J = (...parts) => {
  const out = [];
  parts.forEach((p) => p.forEach((q) => {
    const l = out[out.length - 1];
    if (!l || Math.abs(l[0] - q[0]) > 1e-6 || Math.abs(l[1] - q[1]) > 1e-6) out.push([q[0], q[1]]);
  }));
  return out;
};
const rev = (p) => p.slice().reverse();
const Ls = (pts) => ({ p: pts, c: 0 });
const Cs = (pts) => ({ p: pts, c: 1 });

const mapStroke = (s, f) => ({ p: s.p.map(f), c: s.c });
const mirrorX = (strokes, bw) => strokes.map((s) => mapStroke(s, ([x, y]) => [bw - x, y]));
const rot180 = (strokes, bw, cy = 7) => strokes.map((s) => mapStroke(s, ([x, y]) => [bw - x, 2 * cy - y]));
const flipY = (strokes, cy = 7) => strokes.map((s) => mapStroke(s, ([x, y]) => [x, 2 * cy - y]));

// Right-bulging bowl hanging off a stem at x0.
const rbowl = (x0, yTop, yBot, xMax, n = 2, k = 1.05) => {
  const ry = (yBot - yTop) / 2;
  const rx = Math.max(0.6, Math.min(ry * k, xMax - x0 - 0.2));
  const cx = xMax - rx;
  return J([[x0, yTop]], [[cx, yTop]], se(cx, (yTop + yBot) / 2, rx, ry, -PI / 2, PI / 2, n), [[x0, yBot]]);
};
module.exports = { PI, r2, se, oval, spline, J, rev, Ls, Cs, mapStroke, mirrorX, rot180, flipY, rbowl, sgn };
