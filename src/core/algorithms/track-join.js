/**
 * Track join (shared by Truchet and Aperiodic tiles).
 *
 * Takes many short strands (arcs, lines) whose ends meet at shared ports and chains them into long
 * continuous paths so a plotter lifts the pen as rarely as possible. At every port the strands that meet
 * are paired by straightness (tangents pointing away from the port should be opposite), so a smooth arc
 * only ever continues into a smooth arc. Ends that find no partner stay path ends.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const DEFAULT_ANGLE_TOL = 35; // degrees a path may bend at a port before it is not joined

  const keyOf = (pt, q) => `${Math.round(pt.x * q)},${Math.round(pt.y * q)}`;

  // Unit tangent leaving the strand at its start (end 0) or its finish (end 1), pointing away from the port.
  const outward = (pts, end) => {
    const n = pts.length;
    const a = end === 0 ? pts[0] : pts[n - 1];
    for (let i = 1; i < n; i++) {
      const b = end === 0 ? pts[i] : pts[n - 1 - i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-9) return { x: dx / len, y: dy / len };
    }
    return { x: 0, y: 0 };
  };

  /**
   * @param {Array<Array<{x:number,y:number}>>} strands each with >= 2 points; `.meta` is optional
   * @param {{quantum?: number, angleTol?: number}} [opts] quantum = grid units per mm used to match ports
   *   (default 400); angleTol = largest bend in degrees allowed at a port (default 35, 180 joins anything)
   * @returns {Array<{pts: Array<{x:number,y:number}>, closed: boolean, strands: number, meta: object|undefined}>}
   */
  const join = (strands, opts = {}) => {
    const q = opts.quantum || 400;
    const COS_TOL = Math.cos((Number.isFinite(opts.angleTol) ? opts.angleTol : DEFAULT_ANGLE_TOL) * Math.PI / 180);
    const count = strands.length;
    const nodes = new Map();
    const tangents = new Array(count);
    for (let s = 0; s < count; s++) {
      const pts = strands[s];
      tangents[s] = [outward(pts, 0), outward(pts, 1)];
      [0, 1].forEach((end) => {
        const k = keyOf(end === 0 ? pts[0] : pts[pts.length - 1], q);
        let list = nodes.get(k);
        if (!list) { list = []; nodes.set(k, list); }
        list.push({ s, end });
      });
    }
    // link[s*2+end] = partner index (s2*2+end2) or -1
    const link = new Int32Array(count * 2).fill(-1);
    nodes.forEach((list) => {
      if (list.length < 2) return;
      const cands = [];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          if (a.s === b.s) continue; // a loop closes through its own two ends below
          const ta = tangents[a.s][a.end];
          const tb = tangents[b.s][b.end];
          const dot = ta.x * tb.x + ta.y * tb.y;
          if (dot <= -COS_TOL + 1e-9) cands.push({ dot, i, j, a, b });
        }
      }
      cands.sort((u, v) => u.dot - v.dot || u.a.s - v.a.s || u.b.s - v.b.s || u.a.end - v.a.end);
      cands.forEach(({ a, b }) => {
        const ia = a.s * 2 + a.end;
        const ib = b.s * 2 + b.end;
        if (link[ia] !== -1 || link[ib] !== -1) return;
        link[ia] = ib;
        link[ib] = ia;
      });
    });
    // A strand whose own two ends meet (a closed arc loop) links to itself.
    for (let s = 0; s < count; s++) {
      if (link[s * 2] === -1 && link[s * 2 + 1] === -1) {
        const pts = strands[s];
        if (pts.length > 2 && keyOf(pts[0], q) === keyOf(pts[pts.length - 1], q)) {
          link[s * 2] = s * 2 + 1;
          link[s * 2 + 1] = s * 2;
        }
      }
    }

    const visited = new Uint8Array(count);
    const out = [];
    const walk = (startS, startEnd) => {
      // Enter strand startS at `startEnd` and follow links to the far end.
      const pts = [];
      let s = startS;
      let enter = startEnd;
      let used = 0;
      let closed = false;
      for (;;) {
        visited[s] = 1;
        used++;
        const src = strands[s];
        const ordered = enter === 0 ? src : src.slice().reverse();
        for (let i = pts.length ? 1 : 0; i < ordered.length; i++) pts.push({ x: ordered[i].x, y: ordered[i].y });
        const exit = enter === 0 ? 1 : 0;
        const nxt = link[s * 2 + exit];
        if (nxt === -1) break;
        const ns = nxt >> 1;
        if (visited[ns]) { closed = ns === startS && (nxt & 1) === startEnd; break; }
        s = ns;
        enter = nxt & 1;
      }
      if (closed && pts.length > 2) pts[pts.length - 1] = { x: pts[0].x, y: pts[0].y };
      out.push({ pts, closed, strands: used, meta: strands[startS].meta });
    };
    // Open chains first: begin at every strand end that has no partner.
    for (let s = 0; s < count; s++) {
      if (visited[s]) continue;
      if (link[s * 2] === -1) walk(s, 0);
      else if (link[s * 2 + 1] === -1) walk(s, 1);
    }
    // What is left lies on closed loops.
    for (let s = 0; s < count; s++) if (!visited[s]) walk(s, 0);
    return out;
  };

  // ---- composition helpers (shared by Truchet and Aperiodic tiles) ------------------------------

  const CLIP_SHAPES = ['page', 'circle', 'hexagon', 'octagon', 'decagon', 'star'];
  const CLIP_SIDES = { hexagon: 6, octagon: 8, decagon: 10 };

  // A clip shape centred on (cx, cy) with radius r, turned by rot radians. 'page' (or unknown) returns null.
  const makeClip = (shape, cx, cy, r, rot = 0) => {
    if (!CLIP_SHAPES.includes(shape) || shape === 'page' || !(r > 0)) return null;
    const bbox = { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
    if (shape === 'circle') return { kind: 'circle', cx, cy, r, bbox };
    const pts = [];
    if (shape === 'star') {
      for (let i = 0; i < 10; i++) {
        const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.5 : r;
        pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
      }
    } else {
      const n = CLIP_SIDES[shape];
      for (let i = 0; i < n; i++) {
        const a = rot - Math.PI / 2 + (i * 2 * Math.PI) / n;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
    }
    return { kind: 'poly', pts, bbox };
  };

  const insideClip = (clip, pt) => {
    if (!clip) return true;
    if (clip.kind === 'circle') return Math.hypot(pt.x - clip.cx, pt.y - clip.cy) <= clip.r + 1e-9;
    const pts = clip.pts;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i];
      const b = pts[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };

  // Parameters t in (0, 1) where segment a->b crosses the clip boundary.
  const crossings = (clip, a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const out = [];
    if (clip.kind === 'circle') {
      const fx = a.x - clip.cx;
      const fy = a.y - clip.cy;
      const A = dx * dx + dy * dy;
      if (A < 1e-18) return out;
      const B = 2 * (fx * dx + fy * dy);
      const C = fx * fx + fy * fy - clip.r * clip.r;
      const disc = B * B - 4 * A * C;
      if (disc <= 0) return out;
      const sq = Math.sqrt(disc);
      [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].forEach((t) => { if (t > 1e-9 && t < 1 - 1e-9) out.push(t); });
      return out;
    }
    const pts = clip.pts;
    for (let i = 0; i < pts.length; i++) {
      const c = pts[i];
      const d = pts[(i + 1) % pts.length];
      const sx = d.x - c.x;
      const sy = d.y - c.y;
      const den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
      const u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) out.push(t);
    }
    return out.sort((p, q) => p - q);
  };

  // Clip a polyline to a clip shape; returns the runs that lie inside (straight segments stay exact).
  const clipToShape = (pts, clip) => {
    if (!clip) return [pts];
    const runs = [];
    let run = null;
    const close = () => { if (run && run.length > 1) runs.push(run); run = null; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const ts = [0, ...crossings(clip, a, b), 1];
      for (let k = 1; k < ts.length; k++) {
        const t0 = ts[k - 1];
        const t1 = ts[k];
        const tm = (t0 + t1) / 2;
        const keep = insideClip(clip, { x: a.x + (b.x - a.x) * tm, y: a.y + (b.y - a.y) * tm });
        if (!keep) { close(); continue; }
        const p0 = t0 === 0 ? a : { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
        const p1 = t1 === 1 ? b : { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
        if (!run) run = [{ x: p0.x, y: p0.y }];
        run.push({ x: p1.x, y: p1.y });
        if (t1 < 1) close();
      }
    }
    close();
    return runs;
  };

  // Order-free seeded hash of a position: the same point and seed always give the same value in [0, 1).
  const hash01 = (x, y, seed = 0, salt = 0) => {
    let h = Math.imul(Math.round(x * 100) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(y * 100) | 0, 0x165667b1);
    h = Math.imul(h ^ (Math.round(seed) | 0), 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    h = Math.imul(h, 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  };

  Vectura.TrackJoin = { join, CLIP_SHAPES, makeClip, insideClip, clipToShape, hash01 };
})();
