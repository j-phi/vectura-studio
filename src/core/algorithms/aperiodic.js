/**
 * Aperiodic tiles generator (standalone layer).
 *
 * Three tilings that never repeat: Penrose P3 (thick and thin rhombs), Penrose P2 (kites and darts) and
 * Ammann-Beenker (squares and 45 degree rhombs). Penrose tilings are grown by deflation of Robinson
 * triangles (each generation splits every triangle into smaller ones); Ammann-Beenker comes from the
 * de Bruijn multigrid, which needs no recursion. Each tile can be decorated with its outline (every shared
 * edge is plotted once and edges are chained into long strokes), arcs that join the midpoints of its edges
 * into connected tracks (smooth beziers, joined across tiles by Vectura.TrackJoin), and an inset outline.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const PHI = (1 + Math.sqrt(5)) / 2;
  const DEG = Math.PI / 180;
  // Tile budget: more tiles than this makes the canvas, export and plotter job unwieldy.
  const MAX_TILES = 6000;
  const TILINGS = ['penroseP3', 'penroseP2', 'ammannBeenker'];
  // Average tile area in units of edge length squared (long edge for kites and darts).
  const AVG_AREA = { penroseP3: 0.8, penroseP2: 0.5, ammannBeenker: 0.83 };

  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  // ---- composition: lens and clip ---------------------------------------------------------------

  // Lens strength a: g(u) = u (1 + a u) / (1 + a) maps radius fraction u (pre-lens) to radius fraction g(u).
  // a > 0 shrinks the centre tiles and grows the outer ones; a < 0 swells the centre (fisheye).
  const lensStrength = (p) => {
    const l = clamp(num(p.lens, 0), -100, 100) / 100;
    return l >= 0 ? 2 * l : 0.45 * l;
  };
  // Past U_MAX the curve continues as a straight line so far points never fold back.
  const LENS_U_MAX = 1.1;
  const lensG = (u, a) => {
    if (u <= LENS_U_MAX) return (u * (1 + a * u)) / (1 + a);
    const g0 = (LENS_U_MAX * (1 + a * LENS_U_MAX)) / (1 + a);
    const d0 = (1 + 2 * a * LENS_U_MAX) / (1 + a);
    return g0 + Math.max(0.01, d0) * (u - LENS_U_MAX);
  };
  const lensGInv = (g, a) => (Math.abs(a) < 1e-9 ? g : (-1 + Math.sqrt(Math.max(0, 1 + 4 * a * g * (1 + a)))) / (2 * a));
  // Area scale of the lens at pre-lens radius fraction u (tiles per area divide by it).
  const lensJ = (u, a) => ((1 + 2 * a * u) / (1 + a)) * ((1 + a * u) / (1 + a));
  const farCorner = (c, rect) => Math.max(
    Math.hypot(rect.x0 - c.x, rect.y0 - c.y), Math.hypot(rect.x1 - c.x, rect.y0 - c.y),
    Math.hypot(rect.x0 - c.x, rect.y1 - c.y), Math.hypot(rect.x1 - c.x, rect.y1 - c.y),
  );
  const clipShapeOf = (p) => {
    const TJ = Vectura.TrackJoin;
    const shapes = (TJ && TJ.CLIP_SHAPES) || ['page'];
    return shapes.includes(p.clipShape) ? p.clipShape : 'page';
  };
  // Composition centre (Centre X / Y) and the clip shape around it.
  const composition = (p, rect, rot) => {
    const W = rect.x1 - rect.x0;
    const H = rect.y1 - rect.y0;
    const center = {
      x: (rect.x0 + rect.x1) / 2 + (clamp(num(p.offsetX, 0), -50, 50) / 100) * W,
      y: (rect.y0 + rect.y1) / 2 + (clamp(num(p.offsetY, 0), -50, 50) / 100) * H,
    };
    const shape = clipShapeOf(p);
    const r = (clamp(num(p.clipSize, 90), 10, 150) / 100) * (Math.min(W, H) / 2);
    const clip = shape === 'page' || !Vectura.TrackJoin ? null : Vectura.TrackJoin.makeClip(shape, center.x, center.y, r, rot);
    return { center, clip };
  };

  // Tiles the parameters would lay down on a page before budget thinning (also read by the control hint).
  const estimateTiles = (p = {}, width = 297, height = 210) => {
    const edge = Math.max(0.5, num(p.tileScale, 14));
    const avg = AVG_AREA[p.tiling] || AVG_AREA.penroseP3;
    const a = lensStrength(p);
    if (a === 0 && clipShapeOf(p) === 'page') return Math.ceil((width * height) / (avg * edge * edge));
    // Lens and clip: integrate the tile density over a sample grid of the page.
    const rect = { x0: 0, y0: 0, x1: width, y1: height };
    const { center, clip } = composition(p, rect, num(p.rotation, 0) * DEG);
    const R = farCorner(center, rect) || 1;
    const NX = 32;
    const NY = 24;
    let sum = 0;
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        const pt = { x: ((i + 0.5) / NX) * width, y: ((j + 0.5) / NY) * height };
        if (clip && !Vectura.TrackJoin.insideClip(clip, pt)) continue;
        sum += a === 0 ? 1 : 1 / Math.max(0.02, lensJ(lensGInv(Math.hypot(pt.x - center.x, pt.y - center.y) / R, a), a));
      }
    }
    return Math.ceil(((width * height) / (avg * edge * edge)) * (sum / (NX * NY)));
  };

  // ---- Penrose deflation ------------------------------------------------------------------------

  // Robinson triangles (c: 0 acute 36-72-72, 1 obtuse 108-36-36) around the origin, apex at the center.
  const p3Wheel = (R, rot) => {
    const tris = [];
    for (let i = 0; i < 10; i++) {
      let B = { x: R * Math.cos((2 * i - 1) * Math.PI / 10 + rot), y: R * Math.sin((2 * i - 1) * Math.PI / 10 + rot) };
      let C = { x: R * Math.cos((2 * i + 1) * Math.PI / 10 + rot), y: R * Math.sin((2 * i + 1) * Math.PI / 10 + rot) };
      if (i % 2 === 0) [B, C] = [C, B];
      tris.push({ c: 0, A: { x: 0, y: 0 }, B, C });
    }
    return tris;
  };

  const p3Deflate = (tris) => {
    const out = [];
    tris.forEach(({ c, A, B, C }) => {
      if (c === 0) {
        const P = lerp(A, B, 1 / PHI);
        out.push({ c: 0, A: C, B: P, C: B }, { c: 1, A: P, B: C, C: A });
      } else {
        const Q = lerp(B, A, 1 / PHI);
        const R = lerp(B, C, 1 / PHI);
        out.push({ c: 1, A: R, B: C, C: A }, { c: 1, A: Q, B: R, C: B }, { c: 0, A: R, B: Q, C: A });
      }
    });
    return out;
  };

  const bboxHits = (pts, rect, margin) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x < x0) x0 = pts[i].x;
      if (pts[i].x > x1) x1 = pts[i].x;
      if (pts[i].y < y0) y0 = pts[i].y;
      if (pts[i].y > y1) y1 = pts[i].y;
    }
    return x1 >= rect.x0 - margin && x0 <= rect.x1 + margin && y1 >= rect.y0 - margin && y0 <= rect.y1 + margin;
  };

  // Deflate `gens` times about `center`, dropping triangles that cannot reach the page (margin = 3 edges).
  const growTriangles = (center, R0, rot, gens, rect) => {
    let tris = p3Wheel(R0, rot).map((t) => ({
      c: t.c,
      A: { x: t.A.x + center.x, y: t.A.y + center.y },
      B: { x: t.B.x + center.x, y: t.B.y + center.y },
      C: { x: t.C.x + center.x, y: t.C.y + center.y },
    }));
    let edge = R0;
    for (let g = 0; g < gens; g++) {
      tris = p3Deflate(tris);
      edge /= PHI;
      tris = tris.filter((t) => bboxHits([t.A, t.B, t.C], rect, edge * 3));
    }
    return tris;
  };

  // P3: thin rhombs are two acute triangles glued on their base, thick rhombs two obtuse ones.
  const buildP3Tiles = (tris) => {
    const keyer = makeKeyer();
    const byBase = new Map();
    tris.forEach((t, i) => {
      const k = `${t.c}|${edgeKey(keyer, t.B, t.C)}`;
      const list = byBase.get(k);
      if (list) list.push(i);
      else byBase.set(k, [i]);
    });
    const tiles = [];
    const used = new Uint8Array(tris.length);
    byBase.forEach((list) => {
      if (list.length === 2) {
        const a = tris[list[0]];
        const b = tris[list[1]];
        used[list[0]] = 1;
        used[list[1]] = 1;
        const thin = a.c === 0;
        tiles.push({ kind: thin ? 'thin' : 'thick', poly: [a.A, a.B, b.A, a.C], arcs: thin ? [0, 2] : [1, 3] });
      }
    });
    tris.forEach((t, i) => {
      if (!used[i]) tiles.push({ kind: t.c === 0 ? 'thin' : 'thick', poly: [t.A, t.B, t.C], arcs: [], half: true });
    });
    return tiles;
  };

  // P2: half-kites (acute, legs phi) and half-darts (obtuse, legs 1) are the same triangle tiling regrouped:
  // keep acute triangles whole; an obtuse one splits into a half-kite and a half-dart.
  const buildP2Tiles = (tris) => {
    const halves = [];
    tris.forEach((t) => {
      if (t.c === 0) {
        halves.push({ k: 'K', A: t.A, B: t.B, C: t.C });
      } else {
        const R = lerp(t.B, t.C, 1 / PHI);
        halves.push({ k: 'K', A: t.B, B: t.A, C: R }, { k: 'D', A: R, B: t.C, C: t.A });
      }
    });
    const keyer = makeKeyer();
    // Two halves of the same kind that share a leg and its apex are the two halves of one tile.
    const legs = new Map();
    halves.forEach((h, i) => {
      [h.B, h.C].forEach((end, e) => {
        const k = `${h.k}|${pointKey(keyer, h.A)}|${edgeKey(keyer, h.A, end)}`;
        const list = legs.get(k);
        if (list) list.push({ i, e });
        else legs.set(k, [{ i, e }]);
      });
    });
    const nb = halves.map(() => []);
    legs.forEach((list) => {
      if (list.length === 2) {
        nb[list[0].i].push({ j: list[1].i, ei: list[0].e, ej: list[1].e });
        nb[list[1].i].push({ j: list[0].i, ei: list[1].e, ej: list[0].e });
      }
    });
    const mate = new Int32Array(halves.length).fill(-1);
    const mateLeg = new Int32Array(halves.length).fill(-1); // which leg (0 = B, 1 = C) is shared
    const seen = new Uint8Array(halves.length);
    for (let s = 0; s < halves.length; s++) {
      if (seen[s]) continue;
      // Collect the chain (paths start at an end, cycles anywhere) and pair it off two by two.
      const comp = [];
      const stack = [s];
      seen[s] = 1;
      while (stack.length) {
        const u = stack.pop();
        comp.push(u);
        nb[u].forEach(({ j }) => { if (!seen[j]) { seen[j] = 1; stack.push(j); } });
      }
      const end = comp.find((u) => nb[u].length <= 1);
      const first = end !== undefined ? end : Math.min(...comp);
      const order = [first];
      const vis = new Set([first]);
      let cur = first;
      for (;;) {
        const step = nb[cur].find(({ j }) => !vis.has(j));
        if (!step) break;
        order.push(step.j);
        vis.add(step.j);
        cur = step.j;
      }
      for (let q = 0; q + 1 < order.length; q += 2) {
        const a = order[q];
        const b = order[q + 1];
        const link = nb[a].find(({ j }) => j === b);
        mate[a] = b;
        mate[b] = a;
        mateLeg[a] = link.ei;
        mateLeg[b] = link.ej;
      }
    }
    const tiles = [];
    halves.forEach((h, i) => {
      const m = mate[i];
      if (m === -1) {
        tiles.push({ kind: h.k === 'K' ? 'kite' : 'dart', poly: [h.A, h.B, h.C], arcs: [], half: true });
        return;
      }
      if (m < i) return;
      const o = halves[m];
      const sharedA = mateLeg[i] === 0 ? h.B : h.C; // far end of the shared leg (tail or tip)
      const freeA = mateLeg[i] === 0 ? h.C : h.B;
      const freeB = mateLeg[m] === 0 ? o.C : o.B;
      // kite: apex, wing, tail, wing; dart: notch, wing, tip, wing
      tiles.push({ kind: h.k === 'K' ? 'kite' : 'dart', poly: [h.A, freeA, sharedA, freeB], arcs: [1, 3] });
    });
    return tiles;
  };

  // ---- Ammann-Beenker (de Bruijn multigrid) -----------------------------------------------------

  const AB_OFFSETS = [0.0231, 0.0173, 0.0117, 0.0079];
  const buildAmmannBeenker = (center, edge, rot, rect) => {
    const E = [0, 1, 2, 3].map((k) => ({ x: Math.cos(k * Math.PI / 4), y: Math.sin(k * Math.PI / 4) }));
    const halfDiag = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2;
    const Rx = Math.ceil((halfDiag + edge * 3) / (2 * edge)) + 2;
    const tiles = [];
    for (let j = 0; j < 4; j++) {
      for (let k = j + 1; k < 4; k++) {
        const det = E[j].x * E[k].y - E[j].y * E[k].x;
        for (let a = -Rx; a <= Rx; a++) {
          for (let b = -Rx; b <= Rx; b++) {
            // x . e_j + g_j = a and x . e_k + g_k = b
            const ra = a - AB_OFFSETS[j];
            const rb = b - AB_OFFSETS[k];
            const x = (ra * E[k].y - rb * E[j].y) / det;
            const y = (E[j].x * rb - E[k].x * ra) / det;
            if (Math.hypot(x, y) > Rx) continue;
            let px = 0;
            let py = 0;
            for (let m = 0; m < 4; m++) {
              if (m === j || m === k) continue;
              const K = Math.ceil(x * E[m].x + y * E[m].y + AB_OFFSETS[m] - 1e-9);
              px += K * E[m].x;
              py += K * E[m].y;
            }
            px += a * E[j].x + b * E[k].x;
            py += a * E[j].y + b * E[k].y;
            const unitPts = [
              { x: px, y: py },
              { x: px + E[j].x, y: py + E[j].y },
              { x: px + E[j].x + E[k].x, y: py + E[j].y + E[k].y },
              { x: px + E[k].x, y: py + E[k].y },
            ];
            const cr = Math.cos(rot);
            const sr = Math.sin(rot);
            const poly = unitPts.map((u) => ({
              x: center.x + (u.x * cr - u.y * sr) * edge,
              y: center.y + (u.x * sr + u.y * cr) * edge,
            }));
            if (!bboxHits(poly, rect, edge * 0.5)) continue;
            const square = (k - j) === 2;
            // rhombs: arcs about the 45 degree corners; squares: opposite corners
            tiles.push({ kind: square ? 'square' : 'rhomb', poly, arcs: square ? [0, 2] : acutePair(poly) });
          }
        }
      }
    }
    return tiles;
  };

  const acutePair = (poly) => {
    const cosAt = (i) => {
      const p = poly[i];
      const a = poly[(i + 3) % 4];
      const b = poly[(i + 1) % 4];
      const ux = a.x - p.x;
      const uy = a.y - p.y;
      const vx = b.x - p.x;
      const vy = b.y - p.y;
      return (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
    };
    return cosAt(0) > cosAt(1) ? [0, 2] : [1, 3];
  };

  // ---- shared helpers ---------------------------------------------------------------------------

  // Vertices computed along different routes differ in the last bits; snap them to one id.
  const makeKeyer = () => ({ cells: new Map(), next: 0, eps: 1e-4 * 1 });
  const pointKey = (keyer, p) => {
    const q = 1 / (keyer.eps * 20);
    const cx = Math.round(p.x * q);
    const cy = Math.round(p.y * q);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = keyer.cells.get(`${cx + dx},${cy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          if (Math.abs(list[i].x - p.x) < keyer.eps * 10 && Math.abs(list[i].y - p.y) < keyer.eps * 10) return list[i].id;
        }
      }
    }
    const id = keyer.next++;
    const k = `${cx},${cy}`;
    const list = keyer.cells.get(k);
    const rec = { x: p.x, y: p.y, id };
    if (list) list.push(rec);
    else keyer.cells.set(k, [rec]);
    return id;
  };
  const edgeKey = (keyer, a, b) => {
    const ka = pointKey(keyer, a);
    const kb = pointKey(keyer, b);
    return ka < kb ? `${ka}-${kb}` : `${kb}-${ka}`;
  };

  // Cubic bezier from m1 to m2 (fraction f along edges (V,W1) and (V,W2), 0.5 = midpoints) that leaves m1
  // and arrives at m2 perpendicular to those edges
  // (a true circular arc about V when both edges have the same length), sampled for the curve fitter.
  const edgeArc = (V, W1, W2, f = 0.5) => {
    const m1 = lerp(V, W1, f);
    const m2 = lerp(V, W2, f);
    const d1 = { x: W1.x - V.x, y: W1.y - V.y };
    const d2 = { x: W2.x - V.x, y: W2.y - V.y };
    const chord = { x: m2.x - m1.x, y: m2.y - m1.y };
    const tangent = (d) => {
      let t = { x: -d.y, y: d.x };
      if (t.x * chord.x + t.y * chord.y < 0) t = { x: -t.x, y: -t.y };
      const len = Math.hypot(t.x, t.y) || 1;
      return { x: t.x / len, y: t.y / len };
    };
    const t1 = tangent(d1);
    const t2 = tangent(d2);
    // Intersect m1 + s t1 with m2 - u t2, i.e. solve s t1 + u t2 = m2 - m1.
    const det = t1.x * t2.y - t1.y * t2.x;
    if (Math.abs(det) < 1e-9) return [m1, m2];
    const rx = m2.x - m1.x;
    const ry = m2.y - m1.y;
    const s = (rx * t2.y - ry * t2.x) / det;
    const u = (t1.x * ry - t1.y * rx) / det;
    if (!(s > 0) || !(u > 0)) return [m1, m2];
    const turn = Math.acos(clamp(t1.x * t2.x + t1.y * t2.y, -1, 1));
    const kappa = (4 / 3) * Math.tan(turn / 4) / Math.tan(turn / 2);
    const c1 = { x: m1.x + t1.x * s * kappa, y: m1.y + t1.y * s * kappa };
    const c2 = { x: m2.x - t2.x * u * kappa, y: m2.y - t2.y * u * kappa };
    const n = Math.max(6, Math.ceil(turn / (7.5 * DEG)));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const m = 1 - t;
      pts.push({
        x: m * m * m * m1.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * m2.x,
        y: m * m * m * m1.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * m2.y,
      });
    }
    return pts;
  };

  const polyArea = (poly) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  };

  // Inset a simple polygon by distance d (mitered corners).
  const insetPolygon = (poly, d) => {
    const n = poly.length;
    const sign = polyArea(poly) >= 0 ? 1 : -1;
    const lines = [];
    for (let i = 0; i < n; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % n];
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = (-(q.y - p.y) / len) * sign;
      const ny = ((q.x - p.x) / len) * sign;
      lines.push({ px: p.x + nx * d, py: p.y + ny * d, dx: (q.x - p.x) / len, dy: (q.y - p.y) / len });
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = lines[(i + n - 1) % n];
      const b = lines[i];
      const den = a.dx * b.dy - a.dy * b.dx;
      if (Math.abs(den) < 1e-9) { out.push({ x: b.px, y: b.py }); continue; }
      const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / den;
      out.push({ x: a.px + a.dx * t, y: a.py + a.dy * t });
    }
    return out;
  };

  // Clip a polyline to the rectangle; returns the runs that survive. Straight segments stay exact.
  const clipPolyline = (pts, rect) => {
    const runs = [];
    let run = null;
    const clipSeg = (a, b) => {
      let t0 = 0;
      let t1 = 1;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const edges = [[-dx, a.x - rect.x0], [dx, rect.x1 - a.x], [-dy, a.y - rect.y0], [dy, rect.y1 - a.y]];
      for (let i = 0; i < 4; i++) {
        const [pp, qq] = edges[i];
        if (Math.abs(pp) < 1e-12) { if (qq < 0) return null; continue; }
        const r = qq / pp;
        if (pp < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
      }
      return { t0, t1 };
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const hit = clipSeg(a, b);
      if (!hit) { if (run && run.length > 1) runs.push(run); run = null; continue; }
      const pa = hit.t0 === 0 ? a : { x: a.x + (b.x - a.x) * hit.t0, y: a.y + (b.y - a.y) * hit.t0 };
      const pb = hit.t1 === 1 ? b : { x: a.x + (b.x - a.x) * hit.t1, y: a.y + (b.y - a.y) * hit.t1 };
      if (!run) run = [{ x: pa.x, y: pa.y }];
      else if (hit.t0 > 0) { if (run.length > 1) runs.push(run); run = [{ x: pa.x, y: pa.y }]; }
      run.push({ x: pb.x, y: pb.y });
      if (hit.t1 < 1) { if (run.length > 1) runs.push(run); run = null; }
    }
    if (run && run.length > 1) runs.push(run);
    return runs;
  };

  const insideRect = (pts, rect) => pts.every((p) => p.x >= rect.x0 && p.x <= rect.x1 && p.y >= rect.y0 && p.y <= rect.y1);

  // ---- decorations ------------------------------------------------------------------------------

  const centroidOf = (poly) => {
    let x = 0;
    let y = 0;
    poly.forEach((v) => { x += v.x; y += v.y; });
    return { x: x / poly.length, y: y / poly.length };
  };

  // Direction (radians) of the tile's long axis: the longer diagonal of a quad, the longest edge otherwise.
  const longAxis = (poly) => {
    if (poly.length === 4) {
      const d02 = Math.hypot(poly[2].x - poly[0].x, poly[2].y - poly[0].y);
      const d13 = Math.hypot(poly[3].x - poly[1].x, poly[3].y - poly[1].y);
      const [a, b] = d02 >= d13 ? [poly[0], poly[2]] : [poly[1], poly[3]];
      return Math.atan2(b.y - a.y, b.x - a.x);
    }
    let best = 0;
    let ang = 0;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l > best) { best = l; ang = Math.atan2(b.y - a.y, b.x - a.x); }
    });
    return ang;
  };

  // Parallel hatch lines across a polygon at angle `ang`, `spacing` apart, on a page-wide phase so the
  // lines of neighbouring tiles with the same direction line up. Alternate lines run back and forth.
  const hatchPoly = (poly, ang, spacing) => {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    // local frame: u along the hatch, v across it
    const loc = poly.map((pt) => ({ u: pt.x * c + pt.y * s, v: -pt.x * s + pt.y * c }));
    let v0 = Infinity;
    let v1 = -Infinity;
    loc.forEach((pt) => { if (pt.v < v0) v0 = pt.v; if (pt.v > v1) v1 = pt.v; });
    const out = [];
    let flip = false;
    for (let v = Math.ceil(v0 / spacing + 1e-9) * spacing; v < v1 - 1e-9; v += spacing) {
      const us = [];
      for (let i = 0; i < loc.length; i++) {
        const a = loc[i];
        const b = loc[(i + 1) % loc.length];
        if ((a.v <= v) === (b.v <= v)) continue;
        us.push(a.u + ((v - a.v) / (b.v - a.v)) * (b.u - a.u));
      }
      us.sort((x, y) => x - y);
      for (let k = 0; k + 1 < us.length; k += 2) {
        if (us[k + 1] - us[k] < 1e-6) continue;
        const seg = [us[k], us[k + 1]].map((u) => ({ x: u * c - v * s, y: u * s + v * c }));
        out.push(flip ? seg.reverse() : seg);
      }
      flip = !flip;
    }
    return out;
  };

  const lineHit = (pt, d, q, e) => {
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((q.x - pt.x) * e.y - (q.y - pt.y) * e.x) / den;
    return { x: pt.x + d.x * t, y: pt.y + d.y * t };
  };

  const insidePoly = (poly, pt, tol) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    if (inside) return true;
    // on the boundary (within tol) counts as inside
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(a.x + dx * t - pt.x, a.y + dy * t - pt.y) < tol) return true;
    }
    return false;
  };

  // Hankin strapwork: two rays leave every edge midpoint at the contact angle; each ray pairs with the
  // partner that closes the shortest strap inside the tile. Rays of neighbouring tiles leave a shared
  // midpoint in one straight line, so straps run on across tiles. halfW > 0 draws each strap as two
  // parallel lines that end on the tile edges (a band).
  const strapStrands = (poly, theta, halfW) => {
    const n = poly.length;
    const sign = polyArea(poly) >= 0 ? 1 : -1;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const rays = [];
    const edges = [];
    let size = 0;
    for (let i = 0; i < n; i++) {
      const P = poly[i];
      const Q = poly[(i + 1) % n];
      const len = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
      size = Math.max(size, len);
      const d = { x: (Q.x - P.x) / len, y: (Q.y - P.y) / len };
      const nr = { x: -d.y * sign, y: d.x * sign };
      const M = lerp(P, Q, 0.5);
      edges.push({ P, d });
      rays.push({ e: i, o: M, v: { x: ct * d.x + st * nr.x, y: ct * d.y + st * nr.y } });
      rays.push({ e: i, o: M, v: { x: -ct * d.x + st * nr.x, y: -ct * d.y + st * nr.y } });
    }
    const cands = [];
    for (let a = 0; a < rays.length; a++) {
      for (let b = a + 1; b < rays.length; b++) {
        const ra = rays[a];
        const rb = rays[b];
        if (ra.e === rb.e) continue;
        const den = ra.v.x * rb.v.y - ra.v.y * rb.v.x;
        const wx = rb.o.x - ra.o.x;
        const wy = rb.o.y - ra.o.y;
        if (Math.abs(den) < 1e-9) {
          // At the limit angle two rays run head-on along one line: the strap is the straight chord.
          const along = wx * ra.v.x + wy * ra.v.y;
          const off = Math.abs(wx * ra.v.y - wy * ra.v.x);
          if (ra.v.x * rb.v.x + ra.v.y * rb.v.y < -0.999 && along > 0 && off < size * 1e-6) {
            cands.push({ cost: along, a, b, X: { x: (ra.o.x + rb.o.x) / 2, y: (ra.o.y + rb.o.y) / 2 } });
          }
          continue;
        }
        const s = (wx * rb.v.y - wy * rb.v.x) / den;
        const t = (wx * ra.v.y - wy * ra.v.x) / den;
        if (!(s > 1e-6) || !(t > 1e-6)) continue;
        const X = { x: ra.o.x + ra.v.x * s, y: ra.o.y + ra.v.y * s };
        if (!insidePoly(poly, X, size * 1e-6)) continue;
        cands.push({ cost: s + t, a, b, X });
      }
    }
    cands.sort((u, v) => u.cost - v.cost || u.a - v.a || u.b - v.b);
    // Shortest straps first (Hankin); when that strands a ray (kites and darts), search all pairings
    // for the one that pairs the most rays, then the shortest.
    let chosen = [];
    const greedyUsed = new Uint8Array(rays.length);
    cands.forEach((c) => {
      if (greedyUsed[c.a] || greedyUsed[c.b]) return;
      greedyUsed[c.a] = 1;
      greedyUsed[c.b] = 1;
      chosen.push(c);
    });
    if (chosen.length * 2 < rays.length && rays.length <= 12) {
      const byRay = rays.map(() => []);
      cands.forEach((c) => { byRay[c.a].push(c); });
      const taken = new Uint8Array(rays.length);
      let best = { pairs: chosen.length, cost: chosen.reduce((s, c) => s + c.cost, 0), list: chosen };
      const cur = [];
      const search = (i, cost) => {
        while (i < rays.length && taken[i]) i++;
        if (i >= rays.length) {
          if (cur.length > best.pairs || (cur.length === best.pairs && cost < best.cost - 1e-9)) best = { pairs: cur.length, cost, list: cur.slice() };
          return;
        }
        // upper bound: even pairing every free ray cannot beat the best
        let free = 0;
        for (let k = i; k < rays.length; k++) if (!taken[k]) free++;
        if (cur.length + Math.floor(free / 2) < best.pairs) return;
        taken[i] = 1;
        byRay[i].forEach((c) => {
          if (taken[c.b]) return;
          taken[c.b] = 1;
          cur.push(c);
          search(i + 1, cost + c.cost);
          cur.pop();
          taken[c.b] = 0;
        });
        search(i + 1, cost);
        taken[i] = 0;
      };
      search(0, 0);
      chosen = best.list;
    }
    const out = [];
    chosen.forEach(({ a, b, X }) => {
      const A = rays[a].o;
      const B = rays[b].o;
      if (!(halfW > 0)) { out.push([{ x: A.x, y: A.y }, { x: X.x, y: X.y }, { x: B.x, y: B.y }]); return; }
      const u1 = { x: X.x - A.x, y: X.y - A.y };
      const u2 = { x: B.x - X.x, y: B.y - X.y };
      const l1 = Math.hypot(u1.x, u1.y) || 1;
      const l2 = Math.hypot(u2.x, u2.y) || 1;
      const n1 = { x: -u1.y / l1, y: u1.x / l1 };
      const n2 = { x: -u2.y / l2, y: u2.x / l2 };
      const ea = edges[rays[a].e];
      const eb = edges[rays[b].e];
      [halfW, -halfW].forEach((w) => {
        const p1 = { x: A.x + n1.x * w, y: A.y + n1.y * w };
        const p2 = { x: X.x + n2.x * w, y: X.y + n2.y * w };
        const start = lineHit(p1, u1, ea.P, ea.d);
        const end = lineHit(p2, u2, eb.P, eb.d);
        const corner = lineHit(p1, u1, p2, u2) || { x: X.x + n1.x * w, y: X.y + n1.y * w };
        if (!start || !end) return;
        if (Math.hypot(corner.x - X.x, corner.y - X.y) > size * 2) return;
        out.push([{ x: start.x, y: start.y }, { x: corner.x, y: corner.y }, { x: end.x, y: end.y }]);
      });
    });
    return out;
  };

  const ringAt = (c, r, n = 24) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i % n) * ((2 * Math.PI) / n);
      pts.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
    }
    return pts;
  };

  // thick rhomb, kite and square are the large class; thin rhomb, dart and 45 degree rhomb the small one
  const CLASS_OF = { thick: 'large', kite: 'large', square: 'large', thin: 'small', dart: 'small', rhomb: 'small' };
  const ARC_FAMILIES = ['primary', 'secondary', 'both'];
  const HATCH_MODES = ['off', 'large', 'small', 'all'];
  const SPOKE_MODES = ['off', 'edges', 'corners'];

  // ---- generate ---------------------------------------------------------------------------------

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const W = rect.x1 - rect.x0;
    const H = rect.y1 - rect.y0;
    const tiling = TILINGS.includes(p.tiling) ? p.tiling : 'penroseP3';
    const gens = Math.round(clamp(num(p.generations, 6), 1, 9));
    const rot = num(p.rotation, 0) * DEG;
    const { center, clip } = composition(p, rect, rot);
    const seed = Math.round(num(p.seed, 0));
    const TJ = Vectura.TrackJoin;
    const wantOutline = p.drawOutline !== false;
    const drawArcs = p.drawArcs === true;
    const drawInset = p.drawInset === true;
    const drawStrap = p.drawStrap === true;
    const spokes = SPOKE_MODES.includes(p.spokes) ? p.spokes : 'off';
    const dotSize = clamp(num(p.vertexDots, 0), 0, 8);
    const hatchMode = HATCH_MODES.includes(p.hatchMode) ? p.hatchMode : 'off';
    const anyDecoration = drawArcs || drawInset || drawStrap || spokes !== 'off' || dotSize > 0 || hatchMode !== 'off';
    // Every decoration off would plot nothing: fall back to the outline and say which box to tick.
    const drawOutline = wantOutline || !anyDecoration;
    const insetFrac = clamp(num(p.insetAmount, 30), 5, 70) / 100;
    const notices = [];
    if (!wantOutline && !anyDecoration) {
      notices.push({
        control: 'drawOutline',
        message: 'Outline, Connected Arc Tracks and Inset are all off, so the outline is drawn. Tick one of them to choose what to plot.',
      });
    }

    const lensA = lensStrength(p);
    const warpAmt = clamp(num(p.warp, 0), 0, 100) / 100;
    const warpScale = clamp(num(p.warpScale, 80), 5, 400);
    const scatter = clamp(num(p.scatter, 0), 0, 90) * DEG;
    const dropChance = clamp(num(p.dropChance, 0), 0, 95) / 100;
    const showClasses = ['large', 'small'].includes(p.showClasses) ? p.showClasses : 'both';

    let edge = clamp(num(p.tileScale, 14), 2, 120);
    const want = estimateTiles({ ...p, tiling, tileScale: edge }, W, H);
    if (want > MAX_TILES) {
      const grown = edge * Math.sqrt(want / MAX_TILES);
      notices.push({
        control: 'tileScale',
        message: `Aperiodic tiles would lay about ${want} tiles; tile scale raised to ${grown.toFixed(1)} mm. Raise Tile Scale to draw fewer.`,
      });
      edge = grown;
    }

    // Tiles are laid in a pre-distortion space; lens, warp and scatter move them afterwards, so the
    // pre-space patch must reach every point that lands on the page.
    const Rmax = farCorner(center, rect);
    const warpPx = warpAmt * edge;
    const pad = warpPx * 1.5 + (scatter > 0 ? edge : 0);
    let cullRect = rect;
    if (lensA > 0) {
      const R = Rmax + pad;
      cullRect = { x0: center.x - R, y0: center.y - R, x1: center.x + R, y1: center.y + R };
    } else if (pad > 0) {
      cullRect = { x0: rect.x0 - pad, y0: rect.y0 - pad, x1: rect.x1 + pad, y1: rect.y1 + pad };
    }

    let tiles;
    if (tiling === 'ammannBeenker') {
      tiles = buildAmmannBeenker(center, edge, rot, cullRect);
    } else {
      const R0 = edge * Math.pow(PHI, gens);
      const halfDiag = Math.hypot(W, H) / 2;
      if (R0 < halfDiag * 0.98) {
        notices.push({
          control: 'generations',
          message: `The tiling stops short of the page edges. Raise Generations to ${Math.min(9, gens + 1)} or more, or raise Tile Scale, to fill the page.`,
        });
      }
      const tris = growTriangles(center, R0, rot, gens, cullRect);
      tiles = tiling === 'penroseP2' ? buildP2Tiles(tris) : buildP3Tiles(tris);
    }

    // Seeded per-tile choices hash the pre-distortion centroid, so they never depend on tile order.
    if (dropChance > 0 || scatter > 0) {
      tiles.forEach((t) => {
        const c = centroidOf(t.poly);
        t.drop = dropChance > 0 && TJ.hash01(c.x, c.y, seed, 1) < dropChance;
        t.turn = scatter > 0 ? (TJ.hash01(c.x, c.y, seed, 2) * 2 - 1) * scatter : 0;
      });
      tiles = tiles.filter((t) => !t.drop);
    }
    if (showClasses !== 'both') tiles = tiles.filter((t) => CLASS_OF[t.kind] === showClasses);

    // Lens and warp move every vertex by its position, so shared vertices stay shared.
    const doWarp = warpAmt > 0 && !!noise && typeof noise.noise2D === 'function';
    if (lensA !== 0 || doWarp) {
      const move = (v) => {
        let x = v.x;
        let y = v.y;
        if (lensA !== 0) {
          const dx = x - center.x;
          const dy = y - center.y;
          const r = Math.hypot(dx, dy);
          if (r > 1e-12) {
            const k = (lensG(r / Rmax, lensA) * Rmax) / r;
            x = center.x + dx * k;
            y = center.y + dy * k;
          }
        }
        if (doWarp) {
          x += warpPx * noise.noise2D(v.x / warpScale, v.y / warpScale);
          y += warpPx * noise.noise2D(v.x / warpScale + 31.7, v.y / warpScale - 17.3);
        }
        return { x, y };
      };
      tiles.forEach((t) => { t.poly = t.poly.map(move); });
    }
    if (scatter > 0) {
      tiles.forEach((t) => {
        const c = centroidOf(t.poly);
        const cr = Math.cos(t.turn);
        const sr = Math.sin(t.turn);
        t.poly = t.poly.map((v) => ({ x: c.x + (v.x - c.x) * cr - (v.y - c.y) * sr, y: c.y + (v.x - c.x) * sr + (v.y - c.y) * cr }));
      });
    }

    tiles = tiles.filter((t) => bboxHits(t.poly, rect, 0));
    if (clip) tiles = tiles.filter((t) => bboxHits(t.poly, clip.bbox, 0));

    const paths = [];
    const kinds = {};
    let halves = 0;
    tiles.forEach((t) => { if (t.half) halves++; else kinds[t.kind] = (kinds[t.kind] || 0) + 1; });
    const stats = { tiles: tiles.length, kinds, halves, edges: 0, arcs: 0 };

    const pushRun = (run, meta) => {
      if (!clip) {
        run.meta = { ...meta };
        paths.push(run);
        return;
      }
      TJ.clipToShape(run, clip).forEach((piece) => {
        piece.meta = { ...meta };
        paths.push(piece);
      });
    };
    const emitRuns = (pts, meta, closed) => {
      if (closed && insideRect(pts, rect) && (!clip || pts.every((pt) => TJ.insideClip(clip, pt)))) {
        pts.meta = { ...meta, closed: true };
        paths.push(pts);
        return;
      }
      clipPolyline(pts, rect).forEach((run) => pushRun(run, meta));
    };

    if (drawOutline) {
      const keyer = makeKeyer();
      const seen = new Set();
      const strands = [];
      tiles.forEach((t) => {
        const n = t.poly.length;
        for (let i = 0; i < n; i++) {
          const a = t.poly[i];
          const b = t.poly[(i + 1) % n];
          const k = edgeKey(keyer, a, b);
          if (seen.has(k)) continue;
          seen.add(k);
          strands.push([{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
        }
      });
      stats.edges = strands.length;
      const chains = TJ ? TJ.join(strands, { angleTol: 180 }) : strands.map((pts) => ({ pts }));
      chains.forEach((chain) => emitRuns(chain.pts, { algorithm: 'aperiodic', kind: 'outline', straight: true }, chain.closed));
    }

    if (hatchMode !== 'off') {
      const spacing = clamp(num(p.hatchSpacing, 2), 0.3, 20);
      const hAng = num(p.hatchAngle, 0) * DEG;
      let hatches = 0;
      tiles.forEach((t) => {
        if (hatchMode !== 'all' && CLASS_OF[t.kind] !== hatchMode) return;
        hatchPoly(t.poly, longAxis(t.poly) + hAng, spacing).forEach((seg) => {
          hatches++;
          emitRuns(seg, { algorithm: 'aperiodic', kind: 'hatch', straight: true }, false);
        });
      });
      stats.hatches = hatches;
    }

    if (drawArcs) {
      const family = ARC_FAMILIES.includes(p.arcFamily) ? p.arcFamily : 'primary';
      const arcLines = Math.round(clamp(num(p.arcLines, 1), 1, 5));
      const arcGap = clamp(num(p.arcGap, 8), 2, 20) / 100;
      const fracs = [];
      for (let k = 0; k < arcLines; k++) fracs.push(clamp(0.5 + (k - (arcLines - 1) / 2) * arcGap, 0.04, 0.96));
      const strands = [];
      tiles.forEach((t) => {
        const n = t.poly.length;
        if (!t.arcs.length) return;
        let corners = t.arcs;
        if (family !== 'primary') {
          const others = [];
          for (let i = 0; i < n; i++) if (!t.arcs.includes(i)) others.push(i);
          corners = family === 'secondary' ? others : t.arcs.concat(others);
        }
        corners.forEach((vi) => {
          const V = t.poly[vi];
          fracs.forEach((f) => {
            const arc = edgeArc(V, t.poly[(vi + n - 1) % n], t.poly[(vi + 1) % n], f);
            arc.meta = { algorithm: 'aperiodic', kind: 'track' };
            strands.push(arc);
          });
        });
      });
      stats.arcs = strands.length;
      const tracks = TJ ? TJ.join(strands) : strands.map((pts) => ({ pts }));
      tracks.forEach((track) => emitRuns(track.pts, { algorithm: 'aperiodic', kind: 'track' }, track.closed));
    }

    if (drawStrap) {
      const theta = clamp(num(p.contactAngle, 60), 5, 85) * DEG;
      const halfW = ((clamp(num(p.strapWidth, 0), 0, 40) / 100) * edge) / 2;
      const strands = [];
      tiles.forEach((t) => { strapStrands(t.poly, theta, halfW).forEach((s) => strands.push(s)); });
      stats.straps = strands.length;
      const chains = TJ ? TJ.join(strands) : strands.map((pts) => ({ pts }));
      chains.forEach((chain) => emitRuns(chain.pts, { algorithm: 'aperiodic', kind: 'strap', straight: true }, chain.closed));
    }

    if (spokes !== 'off') {
      const strands = [];
      tiles.forEach((t) => {
        const c = centroidOf(t.poly);
        const n = t.poly.length;
        for (let i = 0; i < n; i++) {
          const end = spokes === 'edges' ? lerp(t.poly[i], t.poly[(i + 1) % n], 0.5) : t.poly[i];
          strands.push([{ x: c.x, y: c.y }, { x: end.x, y: end.y }]);
        }
      });
      stats.spokes = strands.length;
      const chains = TJ ? TJ.join(strands, { angleTol: spokes === 'edges' ? 180 : 35 }) : strands.map((pts) => ({ pts }));
      chains.forEach((chain) => emitRuns(chain.pts, { algorithm: 'aperiodic', kind: 'spoke', straight: true }, chain.closed));
    }

    if (dotSize > 0) {
      const byDegree = p.dotScaling === 'degree';
      const keyer = makeKeyer();
      const verts = new Map();
      tiles.forEach((t) => {
        const n = t.poly.length;
        for (let i = 0; i < n; i++) {
          const a = t.poly[i];
          const ka = pointKey(keyer, a);
          let rec = verts.get(ka);
          if (!rec) { rec = { pt: a, nb: new Set() }; verts.set(ka, rec); }
          rec.nb.add(pointKey(keyer, t.poly[(i + 1) % n]));
          rec.nb.add(pointKey(keyer, t.poly[(i + n - 1) % n]));
        }
      });
      verts.forEach(({ pt, nb }) => {
        const r = byDegree ? dotSize * (nb.size / 5) : dotSize;
        emitRuns(ringAt(pt, r), { algorithm: 'aperiodic', kind: 'dot' }, true);
      });
      stats.dots = verts.size;
    }

    if (drawInset) {
      const count = Math.round(clamp(num(p.insetCount, 1), 1, 8));
      stats.insets = 0;
      tiles.forEach((t) => {
        if (t.poly.length < 4 && t.half) return;
        const r = (2 * Math.abs(polyArea(t.poly))) / (t.poly.reduce((s, a, i) => s + Math.hypot(a.x - t.poly[(i + 1) % t.poly.length].x, a.y - t.poly[(i + 1) % t.poly.length].y), 0) || 1);
        for (let k = count; k >= 1; k--) {
          const ring = insetPolygon(t.poly, r * insetFrac * k / count);
          ring.push({ x: ring[0].x, y: ring[0].y });
          stats.insets++;
          emitRuns(ring, { algorithm: 'aperiodic', kind: 'inset', straight: true }, true);
        }
      });
    }

    if (notices.length) {
      Object.defineProperty(paths, 'notice', { value: notices[0], enumerable: false, configurable: true, writable: true });
    }
    Object.defineProperty(paths, 'stats', { value: stats, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.AperiodicMath = { estimateTiles, MAX_TILES, TILINGS, edgeArc, insetPolygon, clipPolyline, hatchPoly, strapStrands };
  window.Vectura.AlgorithmRegistry.aperiodic = {
    generate,
    formula: (p = {}) => `${p.tiling || 'penroseP3'} tiling at ${num(p.tileScale, 14)} mm edges; shared edges plot once.`,
  };
})();
