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

  // Tiles the parameters would lay down on a page before budget thinning (also read by the control hint).
  const estimateTiles = (p = {}, width = 297, height = 210) => {
    const edge = Math.max(0.5, num(p.tileScale, 14));
    const avg = AVG_AREA[p.tiling] || AVG_AREA.penroseP3;
    return Math.ceil((width * height) / (avg * edge * edge));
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

  // Cubic bezier from m1 to m2 that leaves m1 and arrives at m2 perpendicular to edges (V,W1) and (V,W2)
  // (a true circular arc about V when both edges have the same length), sampled for the curve fitter.
  const edgeArc = (V, W1, W2) => {
    const m1 = lerp(V, W1, 0.5);
    const m2 = lerp(V, W2, 0.5);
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

  // ---- generate ---------------------------------------------------------------------------------

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const W = rect.x1 - rect.x0;
    const H = rect.y1 - rect.y0;
    const center = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
    const tiling = TILINGS.includes(p.tiling) ? p.tiling : 'penroseP3';
    const gens = Math.round(clamp(num(p.generations, 6), 1, 9));
    const rot = num(p.rotation, 0) * DEG;
    const wantOutline = p.drawOutline !== false;
    const drawArcs = p.drawArcs === true;
    const drawInset = p.drawInset === true;
    // All three layers off would plot nothing: fall back to the outline and say which box to tick.
    const drawOutline = wantOutline || (!drawArcs && !drawInset);
    const insetFrac = clamp(num(p.insetAmount, 30), 5, 70) / 100;
    const notices = [];
    if (!wantOutline && !drawArcs && !drawInset) {
      notices.push({
        control: 'drawOutline',
        message: 'Outline, Connected Arc Tracks and Inset are all off, so the outline is drawn. Tick one of them to choose what to plot.',
      });
    }

    let edge = clamp(num(p.tileScale, 14), 2, 120);
    const want = estimateTiles({ tiling, tileScale: edge }, W, H);
    if (want > MAX_TILES) {
      const grown = edge * Math.sqrt(want / MAX_TILES);
      notices.push({
        control: 'tileScale',
        message: `Aperiodic tiles would lay about ${want} tiles; tile scale raised to ${grown.toFixed(1)} mm. Raise Tile Scale to draw fewer.`,
      });
      edge = grown;
    }

    let tiles;
    if (tiling === 'ammannBeenker') {
      tiles = buildAmmannBeenker(center, edge, rot, rect);
    } else {
      const R0 = edge * Math.pow(PHI, gens);
      const halfDiag = Math.hypot(W, H) / 2;
      if (R0 < halfDiag * 0.98) {
        notices.push({
          control: 'generations',
          message: `The tiling stops short of the page edges. Raise Generations to ${Math.min(9, gens + 1)} or more, or raise Tile Scale, to fill the page.`,
        });
      }
      const tris = growTriangles(center, R0, rot, gens, rect);
      tiles = tiling === 'penroseP2' ? buildP2Tiles(tris) : buildP3Tiles(tris);
    }
    tiles = tiles.filter((t) => bboxHits(t.poly, rect, 0));

    const paths = [];
    const kinds = {};
    let halves = 0;
    tiles.forEach((t) => { if (t.half) halves++; else kinds[t.kind] = (kinds[t.kind] || 0) + 1; });
    const stats = { tiles: tiles.length, kinds, halves, edges: 0, arcs: 0 };

    const emitRuns = (pts, meta, closed) => {
      if (closed && insideRect(pts, rect)) {
        pts.meta = { ...meta, closed: true };
        paths.push(pts);
        return;
      }
      clipPolyline(pts, rect).forEach((run) => {
        run.meta = { ...meta };
        paths.push(run);
      });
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
      const chains = Vectura.TrackJoin ? Vectura.TrackJoin.join(strands, { angleTol: 180 }) : strands.map((pts) => ({ pts }));
      chains.forEach((chain) => emitRuns(chain.pts, { algorithm: 'aperiodic', kind: 'outline', straight: true }, chain.closed));
    }

    if (drawArcs) {
      const strands = [];
      tiles.forEach((t) => {
        const n = t.poly.length;
        t.arcs.forEach((vi) => {
          const V = t.poly[vi];
          const arc = edgeArc(V, t.poly[(vi + n - 1) % n], t.poly[(vi + 1) % n]);
          arc.meta = { algorithm: 'aperiodic', kind: 'track' };
          strands.push(arc);
        });
      });
      stats.arcs = strands.length;
      const tracks = Vectura.TrackJoin ? Vectura.TrackJoin.join(strands) : strands.map((pts) => ({ pts }));
      tracks.forEach((track) => emitRuns(track.pts, { algorithm: 'aperiodic', kind: 'track' }, track.closed));
    }

    if (drawInset) {
      tiles.forEach((t) => {
        if (t.poly.length < 4 && t.half) return;
        const r = (2 * Math.abs(polyArea(t.poly))) / (t.poly.reduce((s, a, i) => s + Math.hypot(a.x - t.poly[(i + 1) % t.poly.length].x, a.y - t.poly[(i + 1) % t.poly.length].y), 0) || 1);
        const ring = insetPolygon(t.poly, r * insetFrac);
        ring.push({ x: ring[0].x, y: ring[0].y });
        emitRuns(ring, { algorithm: 'aperiodic', kind: 'inset', straight: true }, true);
      });
    }

    if (notices.length) {
      Object.defineProperty(paths, 'notice', { value: notices[0], enumerable: false, configurable: true, writable: true });
    }
    Object.defineProperty(paths, 'stats', { value: stats, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.AperiodicMath = { estimateTiles, MAX_TILES, TILINGS, edgeArc, insetPolygon, clipPolyline };
  window.Vectura.AlgorithmRegistry.aperiodic = {
    generate,
    formula: (p = {}) => `${p.tiling || 'penroseP3'} tiling at ${num(p.tileScale, 14)} mm edges; shared edges plot once.`,
  };
})();
