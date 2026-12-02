/*
 * Vectura Studio - Cell cutting helper shared by Shatter and Split (registers Vectura.Effects.CellCut).
 *
 * A "cell model" describes how the plane is divided into cells:
 *   { count, locate(x, y) -> cell id, crossings(a, b) -> sorted t values in (0, 1) where segment a-b may change
 *     cell, center(id) -> { x, y } }
 * cut(paths, model, transformFor, opts) clips every polyline to every cell it passes through (the cut lands on the
 * cell boundary, not on a vertex), joins consecutive pieces of one cell back into a polyline, and moves each piece
 * with its cell's transform { cx, cy, cos, sin, s, dx, dy } (turn and scale about the cell center, then slide).
 * Straight stretches stay straight; the registry's post pass fits beziers to curved sources afterward.
 *
 * Models: voronoiModel (nearest of N seeded sites, boundaries solved exactly), glassModel (rays and rings around an
 * impact point), gridModel (columns / rows / checkerboard). Pure and deterministic.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  if (!E) return;
  const TAU = Math.PI * 2;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const rngOf = (seed, salt) => {
    const R = Vectura.SeededRNG;
    const r = new R((Math.abs(Math.floor(num(seed))) * 7919 + salt * 104729 + 12345) % 0x7fffffff);
    for (let i = 0; i < 4; i += 1) r.nextFloat();
    return r;
  };

  // ---- notices: a message per effect id, set by the last run that actually computed ---------------------------
  const notices = new Map();
  const notice = (id) => (notices.get(id) || '');

  // ---- models -------------------------------------------------------------------------------------------------
  const voronoiModel = (box, count, seed) => {
    const n = Math.max(1, Math.floor(count));
    const w = Math.max(1e-6, box.w);
    const h = Math.max(1e-6, box.h);
    const cols = Math.max(1, Math.round(Math.sqrt((n * w) / h)));
    const rows = Math.max(1, Math.ceil(n / cols));
    const rng = rngOf(seed, 1);
    const all = [];
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        all.push({
          x: box.minX + ((i + 0.5 + (rng.nextFloat() - 0.5) * 0.9) * w) / cols,
          y: box.minY + ((j + 0.5 + (rng.nextFloat() - 0.5) * 0.9) * h) / rows,
        });
      }
    }
    // Drop the extras at random so the count is exact.
    while (all.length > n) all.splice(Math.floor(rng.nextFloat() * all.length), 1);
    const sites = all;
    const nearest = (x, y) => {
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < sites.length; i += 1) {
        const d = (sites[i].x - x) ** 2 + (sites[i].y - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    return {
      count: sites.length,
      sites,
      locate: nearest,
      center: (id) => sites[id],
      // Walk the segment: from the current site, the next change is the earliest bisector it crosses.
      crossings(a, b) {
        const out = [];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        let cur = nearest(a.x, a.y);
        let t = 0;
        for (let guard = 0; guard < sites.length * 2 + 4; guard += 1) {
          const sc = sites[cur];
          const sc2 = sc.x * sc.x + sc.y * sc.y;
          let best = 1;
          let bj = -1;
          for (let j = 0; j < sites.length; j += 1) {
            if (j === cur) continue;
            const sj = sites[j];
            const ex = sc.x - sj.x;
            const ey = sc.y - sj.y;
            const slope = 2 * (dx * ex + dy * ey);
            if (slope >= -1e-12) continue;
            const at0 = 2 * (a.x * ex + a.y * ey) + (sj.x * sj.x + sj.y * sj.y - sc2);
            const tt = -at0 / slope;
            if (tt > t + 1e-9 && tt < best) { best = tt; bj = j; }
          }
          if (bj < 0) break;
          out.push(best);
          t = best;
          cur = bj;
        }
        return out;
      },
    };
  };

  // Impact glass: radial cracks (rays) from the impact point, and ring cracks whose radius differs a little in
  // every sector, like real glass. Cell id = sector * rings + ring.
  const glassModel = (box, impact, count, seed) => {
    const n = Math.max(2, Math.floor(count));
    const rays = Math.max(3, Math.min(64, Math.round(Math.sqrt(n * 1.6))));
    const rings = Math.max(1, Math.ceil(n / rays));
    const rng = rngOf(seed, 2);
    const sp = TAU / rays;
    const a0 = rng.nextFloat() * TAU;
    const angles = [];
    for (let i = 0; i < rays; i += 1) angles.push((((a0 + (i + (rng.nextFloat() - 0.5) * 0.5) * sp) % TAU) + TAU) % TAU);
    angles.sort((p, q) => p - q);
    // Radii between the nearest and the farthest corner of the art, so rings are not wasted on empty space.
    const cornerD = [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]]
      .map(([x, y]) => Math.hypot(x - impact.x, y - impact.y));
    const rMax = Math.max(1e-3, ...cornerD);
    const inside = impact.x >= box.minX && impact.x <= box.maxX && impact.y >= box.minY && impact.y <= box.maxY;
    const nx = Math.min(Math.max(impact.x, box.minX), box.maxX);
    const ny = Math.min(Math.max(impact.y, box.minY), box.maxY);
    const rMin = inside ? 0 : Math.hypot(nx - impact.x, ny - impact.y);
    const radii = []; // radii[s] = ascending thresholds, rings - 1 of them
    const flat = [];
    for (let s = 0; s < rays; s += 1) {
      const row = [];
      for (let k = 0; k < rings - 1; k += 1) {
        const base = rMin + (rMax - rMin) * (((k + 1) / rings) ** 1.6);
        row.push(base * (1 + (rng.nextFloat() - 0.5) * 0.3));
      }
      row.sort((p, q) => p - q);
      radii.push(row);
      row.forEach((r) => flat.push(r));
    }
    flat.sort((p, q) => p - q);
    const sectorOf = (ang) => {
      let lo = 0;
      let hi = rays - 1;
      if (ang < angles[0]) return rays - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (angles[mid] <= ang) lo = mid; else hi = mid - 1;
      }
      return lo;
    };
    const locate = (x, y) => {
      const ang = (((Math.atan2(y - impact.y, x - impact.x)) % TAU) + TAU) % TAU;
      const s = sectorOf(ang);
      const r = Math.hypot(x - impact.x, y - impact.y);
      const row = radii[s];
      let k = 0;
      while (k < row.length && row[k] <= r) k += 1;
      return s * rings + k;
    };
    const dirs = angles.map((a) => ({ x: Math.cos(a), y: Math.sin(a) }));
    return {
      count: rays * rings,
      rays,
      rings,
      angles,
      radii,
      locate,
      center(id) {
        const s = Math.floor(id / rings);
        const k = id % rings;
        const aLo = angles[s];
        let aHi = angles[(s + 1) % rays];
        if (aHi <= aLo) aHi += TAU;
        const am = (aLo + aHi) / 2;
        const row = radii[s];
        const lo = k === 0 ? 0 : row[k - 1];
        const hi = k >= row.length ? rMax : row[k];
        const rm = (lo + hi) / 2;
        return { x: impact.x + rm * Math.cos(am), y: impact.y + rm * Math.sin(am) };
      },
      crossings(a, b) {
        const out = [];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ax = a.x - impact.x;
        const ay = a.y - impact.y;
        for (let i = 0; i < rays; i += 1) {
          const u = dirs[i];
          const den = dx * u.y - dy * u.x;
          if (Math.abs(den) < 1e-12) continue;
          const t = -(ax * u.y - ay * u.x) / den;
          if (t <= 1e-9 || t >= 1 - 1e-9) continue;
          if ((ax + t * dx) * u.x + (ay + t * dy) * u.y < 0) continue; // the other half of the line
          out.push(t);
        }
        // Circles: only radii the segment's distance range spans.
        const dA = Math.hypot(ax, ay);
        const dB = Math.hypot(b.x - impact.x, b.y - impact.y);
        const len2 = dx * dx + dy * dy;
        let dMin = Math.min(dA, dB);
        if (len2 > 1e-18) {
          const tc = -(ax * dx + ay * dy) / len2;
          if (tc > 0 && tc < 1) dMin = Math.hypot(ax + tc * dx, ay + tc * dy);
        }
        const dMax = Math.max(dA, dB);
        const qa = len2;
        const qb = 2 * (ax * dx + ay * dy);
        for (let i = 0; i < flat.length; i += 1) {
          const r = flat[i];
          if (r < dMin) continue;
          if (r > dMax) break;
          if (qa < 1e-18) continue;
          const c = ax * ax + ay * ay - r * r;
          const disc = qb * qb - 4 * qa * c;
          if (disc < 0) continue;
          const sq = Math.sqrt(disc);
          const t1 = (-qb - sq) / (2 * qa);
          const t2 = (-qb + sq) / (2 * qa);
          if (t1 > 1e-9 && t1 < 1 - 1e-9) out.push(t1);
          if (t2 > 1e-9 && t2 < 1 - 1e-9 && Math.abs(t2 - t1) > 1e-9) out.push(t2);
        }
        out.sort((p, q) => p - q);
        return out;
      },
    };
  };

  // Columns, rows or a checkerboard over the art's box. Cell id = row * cols + col.
  const gridModel = (box, cols, rows) => {
    const nc = Math.max(1, Math.floor(cols));
    const nr = Math.max(1, Math.floor(rows));
    const cw = Math.max(1e-6, box.w) / nc;
    const ch = Math.max(1e-6, box.h) / nr;
    const clampI = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
    return {
      count: nc * nr,
      cols: nc,
      rows: nr,
      cw,
      ch,
      locate: (x, y) => clampI(Math.floor((y - box.minY) / ch), nr) * nc + clampI(Math.floor((x - box.minX) / cw), nc),
      center: (id) => ({ x: box.minX + ((id % nc) + 0.5) * cw, y: box.minY + (Math.floor(id / nc) + 0.5) * ch }),
      crossings(a, b) {
        const out = [];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) > 1e-12) {
          for (let k = 1; k < nc; k += 1) {
            const t = (box.minX + k * cw - a.x) / dx;
            if (t > 1e-9 && t < 1 - 1e-9) out.push(t);
          }
        }
        if (Math.abs(dy) > 1e-12) {
          for (let k = 1; k < nr; k += 1) {
            const t = (box.minY + k * ch - a.y) / dy;
            if (t > 1e-9 && t < 1 - 1e-9) out.push(t);
          }
        }
        out.sort((p, q) => p - q);
        return out;
      },
    };
  };

  // ---- cutting ------------------------------------------------------------------------------------------------
  const META_DROP = ['anchors', 'forceCurves', 'originalAnchors', 'kind', 'straight', 'baked', 'closed'];
  const stripMeta = (meta) => {
    const m = {};
    Object.keys(meta || {}).forEach((k) => { if (!META_DROP.includes(k)) m[k] = meta[k]; });
    return m;
  };
  const plen = (pts) => {
    let s = 0;
    for (let i = 1; i < pts.length; i += 1) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return s;
  };

  // Cut one polyline into { id, pts } pieces (in path order).
  const cutPath = (path, model) => {
    const pieces = [];
    let cur = null;
    const flush = () => { if (cur && cur.pts.length > 1) pieces.push(cur); cur = null; };
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1];
      const b = path[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const ts = model.crossings(a, b);
      let u0 = 0;
      for (let k = 0; k <= ts.length; k += 1) {
        const u1 = k < ts.length ? ts[k] : 1;
        if (u1 - u0 < 1e-9) { u0 = Math.max(u0, u1); continue; }
        const um = (u0 + u1) / 2;
        const id = model.locate(a.x + dx * um, a.y + dy * um);
        const p1 = { x: a.x + dx * u1, y: a.y + dy * u1 };
        if (u1 === 1 && b.c) p1.c = 1;
        if (cur && cur.id === id) {
          // Same cell: extend (an interior boundary the path never really crossed adds no vertex).
          if (u0 > 0) cur.pts[cur.pts.length - 1] = p1; else cur.pts.push(p1);
        } else {
          flush();
          const p0 = { x: a.x + dx * u0, y: a.y + dy * u0 };
          if (u0 === 0 && a.c) p0.c = 1;
          cur = { id, pts: [p0, p1] };
        }
        u0 = u1;
      }
    }
    flush();
    // A closed path that starts and ends in one cell is one piece, not two.
    const f = path[0];
    const l = path[path.length - 1];
    if (pieces.length > 1 && Math.hypot(f.x - l.x, f.y - l.y) < 1e-6 && pieces[0].id === pieces[pieces.length - 1].id) {
      const last = pieces.pop();
      pieces[0] = { id: last.id, pts: last.pts.concat(pieces[0].pts.slice(1)) };
    }
    return pieces;
  };

  // opts: { maxPieces, minPieceMm }. Returns { paths, tripped, pieces }.
  const cut = (paths, model, transformFor, opts = {}) => {
    const maxPieces = Math.max(1, Math.floor(num(opts.maxPieces, 60000)));
    const minPiece = Math.max(0, num(opts.minPieceMm, 0.05));
    const tf = new Map();
    const tfOf = (id) => {
      let t = tf.get(id);
      if (!t) { t = transformFor(id); tf.set(id, t); }
      return t;
    };
    const out = [];
    let tripped = false;
    for (let pi = 0; pi < paths.length; pi += 1) {
      const path = paths[pi];
      if (!Array.isArray(path) || path.length < 2) continue;
      if (tripped) { out.push(path); continue; }
      const pieces = cutPath(path, model);
      if (out.length + pieces.length > maxPieces) { tripped = true; out.push(path); continue; }
      const base = path.meta ? stripMeta(path.meta) : null;
      pieces.forEach((pc) => {
        if (plen(pc.pts) < minPiece && pieces.length > 1) return;
        const t = tfOf(pc.id);
        const mapped = pc.pts.map((q) => {
          const rx = q.x - t.cx;
          const ry = q.y - t.cy;
          const o = { x: t.cx + t.s * (t.cos * rx - t.sin * ry) + t.dx, y: t.cy + t.s * (t.sin * rx + t.cos * ry) + t.dy };
          if (q.c) o.c = 1;
          return o;
        });
        if (base) mapped.meta = { ...base };
        out.push(mapped);
      });
    }
    return { paths: out, tripped, pieces: out.length };
  };

  E.CellCut = { voronoiModel, glassModel, gridModel, cutPath, cut, rngOf, notice, setNotice: (id, msg) => { if (!id) return; if (msg) notices.set(id, msg); else notices.delete(id); } };
})();
