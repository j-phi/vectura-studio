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

  Vectura.TrackJoin = { join };
})();
