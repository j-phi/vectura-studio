/*
 * Vectura Studio - Kaleidoscope effect (wave 4, lane effects). Registers into Vectura.Effects.
 *
 * One wedge of the art is sampled and copied around a centre. Three modes:
 *   mirror   - every second wedge is a mirror image, so the seams match (needs an even wedge count);
 *   rotate   - the wedge is copied round unchanged;
 *   pinwheel - the wedge edges curl into spiral blades (Twist), copied round by rotation.
 * "Squeeze" bends the whole artwork into the wedge (every angle of the art is divided by the wedge count)
 * instead of cutting the wedge out of it. Squeeze splits paths where they cross the cut at the wedge start.
 * "Weld" cleans the seams: collinear points go, duplicate segments are dropped so every line plots once, and
 * paths that meet end to end across a seam are joined into one stroke.
 * Pure and deterministic. Angles are degrees, y down (the same convention as the other round effects).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).kaleidoscope || {};
  const R = (CFG.ranges || {}).kaleidoscope || {};
  const T = CFG.kaleidoscope || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const EPS_DEG = 1e-6; // angular slack so art that lies on an edge stays inside the closed wedge
  const TWIST_REF_MM = 100; // Twist is the turn (deg) the wedge edge gains over this radius

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');
  const setNotice = (id, msg) => { if (!id) return; if (msg) notices.set(id, msg); else notices.delete(id); };

  const centerOf = (p, ctx) => {
    const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
    return { x: base.x + num(p.cx), y: base.y + num(p.cy) };
  };
  const wedgeCount = (p) => {
    let n = Math.max(num(R.segments && R.segments.min, 2), Math.min(num(R.segments && R.segments.max, 24), Math.round(num(p.segments, D.segments))));
    if (p.mode !== 'rotate' && p.mode !== 'pinwheel' && n % 2) n += 1; // mirror closes only on an even count
    return n;
  };
  const mod360 = (a) => ((a % 360) + 360) % 360;

  // Geometry of the wedge: polar helpers about c, twist (pinwheel blades) and the start angle.
  const frame = (p, c, N) => {
    const tw = p.mode === 'pinwheel' ? num(p.twist, 0) : 0;
    const a0 = num(p.startAngle, 0);
    const W = 360 / N;
    // Untwisted polar angle (deg) of a point, measured from the wedge start: 0..360.
    const rel = (x, y) => {
      const dx = x - c.x; const dy = y - c.y;
      const r = Math.hypot(dx, dy);
      const th = Math.atan2(dy, dx) / DEG;
      return { r, rel: mod360(th - tw * (r / TWIST_REF_MM) - a0) };
    };
    return { tw, a0, W, rel };
  };

  // Subdivide so neither the length nor the swept angle of a piece is large.
  const densify = (path, c, step) => {
    const out = [path[0]];
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let ang = 0;
      const ra = Math.hypot(a.x - c.x, a.y - c.y); const rb = Math.hypot(b.x - c.x, b.y - c.y);
      if (ra > 1e-9 && rb > 1e-9) {
        const da = Math.atan2(b.y - c.y, b.x - c.x) - Math.atan2(a.y - c.y, a.x - c.x);
        ang = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) / DEG;
      } else ang = 90;
      const n = Math.max(1, Math.ceil(Math.max(len / step, ang / 2)));
      for (let k = 1; k < n; k += 1) {
        const t = k / n;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
      out.push(b);
    }
    return out;
  };
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  // The pieces of one path that lie inside wedge 0 (closed wedge). Boundary crossings are found by bisection.
  const clipToWedge = (pts, fr) => {
    const inside = (pt) => {
      const q = fr.rel(pt.x, pt.y);
      return q.r < 1e-9 || q.rel <= fr.W + EPS_DEG || q.rel >= 360 - EPS_DEG;
    };
    const flags = pts.map(inside);
    const pieces = [];
    let cur = null;
    const cross = (a, b) => { // a inside, b outside (or the reverse): the inside end of the crossing
      let lo = 0; let hi = 1;
      for (let it = 0; it < 30; it += 1) {
        const mid = (lo + hi) / 2;
        if (inside(lerp(a, b, mid))) lo = mid; else hi = mid;
      }
      return lerp(a, b, lo);
    };
    for (let i = 0; i < pts.length; i += 1) {
      if (flags[i]) {
        if (!cur) {
          cur = [];
          if (i > 0) cur.push(cross(pts[i], pts[i - 1]));
        }
        cur.push(pts[i]);
      } else if (cur) {
        cur.push(cross(pts[i - 1], pts[i]));
        pieces.push(cur);
        cur = null;
      }
    }
    if (cur) pieces.push(cur);
    return { pieces, flags };
  };

  // Squeeze: every angle of the art becomes angle / N inside the wedge. Splits at the cut (angle = start).
  const squeezePath = (pts, fr, c, N) => {
    const mapPt = (pt, forced) => {
      const q = fr.rel(pt.x, pt.y);
      if (q.r < 1e-9) return { x: pt.x, y: pt.y };
      const phi = forced == null ? q.rel : forced;
      const a = (fr.a0 + phi / N + fr.tw * (q.r / TWIST_REF_MM)) * DEG;
      return { x: c.x + q.r * Math.cos(a), y: c.y + q.r * Math.sin(a) };
    };
    const phi = pts.map((pt) => fr.rel(pt.x, pt.y).rel);
    const pieces = [];
    let cur = [mapPt(pts[0])];
    for (let i = 1; i < pts.length; i += 1) {
      if (Math.abs(phi[i] - phi[i - 1]) > 180) {
        let lo = 0; let hi = 1;
        const pa = phi[i - 1];
        for (let it = 0; it < 30; it += 1) {
          const mid = (lo + hi) / 2;
          const m = lerp(pts[i - 1], pts[i], mid);
          if (Math.abs(fr.rel(m.x, m.y).rel - pa) < 180) lo = mid; else hi = mid;
        }
        const a = lerp(pts[i - 1], pts[i], lo); const b = lerp(pts[i - 1], pts[i], hi);
        const goingUp = pa > phi[i]; // phi runs 360 -> 0
        cur.push(mapPt(a, goingUp ? 360 : 0));
        pieces.push(cur);
        cur = [mapPt(b, goingUp ? 0 : 360), mapPt(pts[i])];
      } else cur.push(mapPt(pts[i]));
    }
    pieces.push(cur);
    return pieces;
  };

  // Greedy removal of vertices within tol of the chord through their kept neighbours (collinear runs).
  const dropCollinear = (p, tol) => {
    if (p.length < 3) return p;
    const out = [p[0]];
    let a = 0;
    while (a < p.length - 1) {
      let best = a + 1;
      for (let j = a + 2; j < p.length; j += 1) {
        const dx = p[j].x - p[a].x; const dy = p[j].y - p[a].y;
        const l2 = dx * dx + dy * dy;
        let ok = l2 > 1e-18;
        for (let k = a + 1; ok && k < j; k += 1) {
          const px = p[k].x - p[a].x; const py = p[k].y - p[a].y;
          const t = (px * dx + py * dy) / l2;
          if (t < -1e-9 || t > 1 + 1e-9) { ok = false; break; }
          const ex = px - t * dx; const ey = py - t * dy;
          if (ex * ex + ey * ey > tol * tol) ok = false;
        }
        if (!ok) break;
        best = j;
      }
      out.push(p[best]);
      a = best;
    }
    return out;
  };

  // Copy k of a wedge piece: rotation by k wedges, or (mirror, odd k) a reflection across the k-th seam.
  const copyFn = (c, a0, W, k, mirror) => {
    if (mirror && k % 2 === 1) {
      const t2 = (2 * a0 + (k + 1) * W) * DEG;
      const cs = Math.cos(t2); const sn = Math.sin(t2);
      return (pt) => { const dx = pt.x - c.x; const dy = pt.y - c.y; return { x: c.x + dx * cs + dy * sn, y: c.y + dx * sn - dy * cs }; };
    }
    const t = k * W * DEG;
    const cs = Math.cos(t); const sn = Math.sin(t);
    return (pt) => { const dx = pt.x - c.x; const dy = pt.y - c.y; return { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs }; };
  };

  const snapKey = (pt, tol) => `${Math.round(pt.x / tol)},${Math.round(pt.y / tol)}`;

  // Drop segments already drawn (either direction). A repeated segment ends the current run of its path.
  const dedupeSegments = (paths, tol) => {
    const seen = new Set();
    const out = [];
    paths.forEach((path) => {
      let run = null;
      for (let i = 1; i < path.length; i += 1) {
        const a = path[i - 1]; const b = path[i];
        const ka = snapKey(a, tol); const kb = snapKey(b, tol);
        if (ka === kb) continue;
        const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        if (seen.has(key)) {
          if (run) { out.push(run); run = null; }
          continue;
        }
        seen.add(key);
        if (!run) { run = [a]; if (path.meta) run.meta = path.meta; }
        run.push(b);
      }
      if (run) out.push(run);
    });
    return out;
  };

  // Join paths that meet end to end where exactly two path ends share a point.
  const joinEnds = (paths, tol) => {
    const nodes = new Map();
    const put = (key, n) => { const l = nodes.get(key); if (l) l.push(n); else nodes.set(key, [n]); };
    paths.forEach((p, i) => {
      if (p.length < 2) return;
      put(snapKey(p[0], tol), { i, end: 0 });
      put(snapKey(p[p.length - 1], tol), { i, end: 1 });
    });
    const used = new Array(paths.length).fill(false);
    const takeAt = (key) => {
      const list = nodes.get(key);
      if (!list || list.length !== 2) return null;
      const cand = list.filter((n) => !used[n.i]);
      return cand.length === 1 ? cand[0] : null;
    };
    const out = [];
    for (let i = 0; i < paths.length; i += 1) {
      if (used[i] || paths[i].length < 2) continue;
      used[i] = true;
      let chain = paths[i].slice();
      const meta = paths[i].meta;
      [true, false].forEach((atEnd) => {
        for (let guard = 0; guard < paths.length; guard += 1) {
          const n = takeAt(snapKey(atEnd ? chain[chain.length - 1] : chain[0], tol));
          if (!n) return;
          used[n.i] = true;
          let add = paths[n.i];
          if (atEnd) { if (n.end === 1) add = add.slice().reverse(); chain = chain.concat(add.slice(1)); }
          else { if (n.end === 0) add = add.slice().reverse(); chain = add.slice(0, -1).concat(chain); }
        }
      });
      if (meta) chain.meta = meta;
      out.push(chain);
    }
    return out;
  };

  E.register('kaleidoscope', {
    label: L.kaleidoscope || 'Kaleidoscope',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Mode', type: 'seg', options: [{ value: 'mirror', label: 'Mirror' }, { value: 'rotate', label: 'Rotate' }, { value: 'pinwheel', label: 'Pinwheel' }] },
      { key: 'segments', label: 'Segments', type: 'range', ...R.segments },
      { key: 'startAngle', label: 'Start angle', type: 'angle', ...R.startAngle },
      { key: 'center', label: 'Center', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'cx', label: 'Center X', type: 'range', ...R.cx },
      { key: 'cy', label: 'Center Y', type: 'range', ...R.cy },
      { key: 'twist', label: 'Twist', type: 'range', ...R.twist },
      { key: 'squeeze', label: 'Squeeze it all in', type: 'checkbox' },
      { key: 'weld', label: 'Weld seams', type: 'checkbox' },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    needsResample: false,
    apply(paths, p, ctx) {
      const id = ctx.effect && ctx.effect.id;
      const list = (Array.isArray(paths) ? paths : []).filter((pa) => Array.isArray(pa) && pa.length > 1);
      setNotice(id, '');
      if (!list.length) return Array.isArray(paths) ? paths : [];
      const c = centerOf(p, ctx);
      const budget = Math.max(1000, num(ctx.preview ? T.previewMaxPointsTotal : T.maxPointsTotal, 800000));
      const step = Math.max(0.2, num(T.stepMm, 1));
      const mirror = p.mode !== 'rotate' && p.mode !== 'pinwheel';
      const squeeze = Boolean(p.squeeze);
      const straight = !squeeze && !(p.mode === 'pinwheel' && Math.abs(num(p.twist)) > 1e-9);

      // Densified once; every re-cut for a new wedge count reuses it.
      const dense = list.map((pa) => { const d = densify(pa, c, step); if (pa.meta) d.meta = pa.meta; return d; });

      const cut = (N) => {
        const fr = frame(p, c, N);
        const wedge = [];
        dense.forEach((pa) => {
          if (squeeze) {
            squeezePath(pa, fr, c, N).forEach((pc) => { if (pc.length > 1) { if (pa.meta) pc.meta = pa.meta; wedge.push(pc); } });
          } else {
            const { pieces } = clipToWedge(pa, fr);
            // A closed path that starts and ends inside the wedge is one piece, not two.
            const closed = pa.length > 2 && Math.hypot(pa[0].x - pa[pa.length - 1].x, pa[0].y - pa[pa.length - 1].y) < 1e-9;
            if (closed && pieces.length > 1) {
              const first = pieces[0]; const last = pieces[pieces.length - 1];
              const f0 = first[0]; const l1 = last[last.length - 1];
              if (Math.hypot(f0.x - l1.x, f0.y - l1.y) < 1e-9) { pieces[0] = last.concat(first.slice(1)); pieces.pop(); }
            }
            pieces.forEach((pc) => {
              if (pc.length < 2) return;
              const q = straight ? dropCollinear(pc, num(T.collinearTolMm, 0.002)) : pc;
              if (pa.meta) q.meta = pa.meta;
              wedge.push(q);
            });
          }
        });
        return { fr, wedge };
      };

      let N = wedgeCount(p);
      let { fr, wedge } = cut(N);
      const ptsOf = (w) => w.reduce((n, q) => n + q.length, 0);
      const requested = N;
      for (let guard = 0; guard < 4 && N > 2 && N * ptsOf(wedge) > budget; guard += 1) {
        let next = Math.max(2, Math.floor(budget / Math.max(1, ptsOf(wedge))));
        if (mirror && next % 2) next -= 1;
        next = Math.max(2, Math.min(N - 1, next));
        if (next === N) break;
        N = next;
        ({ fr, wedge } = cut(N));
      }
      if (N < requested) {
        setNotice(id, `Kaleidoscope drew ${N} segments to stay within the point budget. Lower Segments, or thin the art first.`);
      }

      const out = [];
      for (let k = 0; k < N; k += 1) {
        const f = copyFn(c, fr.a0, fr.W, k, mirror);
        for (let i = 0; i < wedge.length; i += 1) {
          const q = wedge[i].map(f);
          if (wedge[i].meta) q.meta = wedge[i].meta;
          out.push(q);
        }
      }
      if (p.weld === false) return out;
      const tol = Math.max(1e-4, num(T.weldTolMm, 0.005));
      return joinEnds(dedupeSegments(out.map((q) => dropCollinear(q, num(T.collinearTolMm, 0.002))).map((q, i) => { if (out[i].meta) q.meta = out[i].meta; return q; }), tol), tol);
    },
    guides(p, ctx) {
      const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
      const c = centerOf(p, ctx);
      const N = wedgeCount(p);
      const a0 = num(p.startAngle, 0);
      const W = 360 / N;
      const tw = p.mode === 'pinwheel' ? num(p.twist, 0) : 0;
      const reach = Math.max(20, (num(ctx.R) > 1e-6 ? num(ctx.R) : num(T.overlayReachMm, 90)) * 1.15);
      const at = (r, deg) => { const a = (deg + tw * (r / TWIST_REF_MM)) * DEG; return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }; };
      const edge = (deg) => { const pts = []; for (let i = 0; i <= 12; i += 1) pts.push(at((reach * i) / 12, deg)); return pts; };
      const guides = [];
      const lower = edge(a0); const upper = edge(a0 + W);
      const arc = []; const arcN = Math.max(6, Math.ceil(W / 6));
      for (let i = 1; i < arcN; i += 1) arc.push(at(reach, a0 + (W * i) / arcN));
      guides.push({ kind: 'poly', pts: lower.concat(arc, upper.slice().reverse()), closed: true, label: `${N} wedges` });
      for (let k = 1; k < N && k < 16; k += 1) guides.push({ kind: 'poly', pts: edge(a0 + k * W), closed: false, faint: true });
      guides.push({
        kind: 'point', p: c, label: 'center',
        handles: [{ id: 'center', at: c, cursor: 'move', apply: (pt) => ({ params: { cx: pt.x - base.x, cy: pt.y - base.y } }) }],
      });
      guides.push({
        kind: 'none',
        handles: [{
          id: 'startAngle', at: at(reach, a0), cursor: 'grab',
          apply: (pt) => {
            const r = Math.hypot(pt.x - c.x, pt.y - c.y);
            const raw = Math.atan2(pt.y - c.y, pt.x - c.x) / DEG - tw * (r / TWIST_REF_MM);
            const wrapped = ((raw + 540) % 360) - 180;
            return { params: { startAngle: wrapped } };
          },
        }],
      });
      return guides;
    },
    scaleParams(p, s) {
      const out = { ...p };
      ['cx', 'cy'].forEach((k) => { out[k] = num(p[k], 0) * s; });
      return out;
    },
    summary: (p) => `${p.mode === 'rotate' ? 'Rotate' : (p.mode === 'pinwheel' ? 'Pinwheel' : 'Mirror')} · ${E.fmt(p.segments)} wedges${p.squeeze ? ' · squeezed' : ''}`,
    // test hook
    wedgeCount,
  });
})();
