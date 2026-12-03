/**
 * ToneStyles "tonetile" — tone-tile hatching. The picture is cut into tiles; each tile is hatched with a
 * line gap taken from the tile's mean tone, and light tiles stay blank.
 *
 * Tile modes (`tileMode`):
 *   stones    jittered grid seeds relaxed twice (Lloyd), cut as Voronoi cells
 *   triangles jittered lattice split into triangles
 *   rects     recursive rectangles split along the long side while tone variance stays high
 *   regions   quadtree leaves (split by tone variance) become Voronoi seeds, so tiles hug tone edges
 *   quadtree  quadtree squares drawn as outlines only (no hatch); depth shows where tone changes
 * Every tile is convex, so hatching is a min/max scan. A tile is inset so hatch lines stay at least the pen
 * clamp from the neighbour (and from the outline when `outlines` is on). Shared edges are drawn once.
 * Work is capped by `maxTiles`; the note names Tile Size.
 */
(function registerToneTileStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  // keep the part of convex polygon `poly` where nx*x + ny*y <= c (Sutherland-Hodgman, one plane)
  const clipHalf = (poly, nx, ny, c) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]; const b = poly[(i + 1) % poly.length];
      const da = nx * a.x + ny * a.y - c; const db = nx * b.x + ny * b.y - c;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  };

  const area = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i]; const b = poly[(i + 1) % poly.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
  const centroidOf = (poly) => { let x = 0; let y = 0; poly.forEach((q) => { x += q.x; y += q.y; }); return { x: x / poly.length, y: y / poly.length }; };

  // Shrink a convex polygon by d on every side. Returns [] when nothing is left.
  const inset = (poly, d) => {
    if (d <= 0) return poly;
    const sgn = area(poly) >= 0 ? 1 : -1;
    let out = poly;
    for (let i = 0; i < poly.length && out.length >= 3; i++) {
      const a = poly[i]; const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x; const dy = b.y - a.y; const len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      const nx = (dy / len) * sgn; const ny = (-dx / len) * sgn;
      out = clipHalf(out, nx, ny, nx * a.x + ny * a.y - d);
    }
    return out.length >= 3 && Math.abs(area(out)) > 1e-6 ? out : [];
  };

  // Hatch a convex polygon with parallel lines at angle `ang`, gap `gap`, lines on a global lattice.
  const hatchConvex = (poly, ang, gap, minLen, out, tag) => {
    const ca = Math.cos(ang); const sa = Math.sin(ang);
    let vMin = Infinity; let vMax = -Infinity;
    const P = poly.map((q) => ({ u: q.x * ca + q.y * sa, v: -q.x * sa + q.y * ca }));
    P.forEach((q) => { vMin = Math.min(vMin, q.v); vMax = Math.max(vMax, q.v); });
    const k0 = Math.ceil(vMin / gap); const k1 = Math.floor(vMax / gap);
    for (let k = k0; k <= k1; k++) {
      const v = k * gap;
      let uLo = Infinity; let uHi = -Infinity;
      for (let i = 0; i < P.length; i++) {
        const a = P[i]; const b = P[(i + 1) % P.length];
        if ((a.v <= v && b.v >= v) || (a.v >= v && b.v <= v)) {
          const t = Math.abs(b.v - a.v) < 1e-12 ? 0 : (v - a.v) / (b.v - a.v);
          const u = a.u + (b.u - a.u) * t;
          if (u < uLo) uLo = u;
          if (u > uHi) uHi = u;
        }
      }
      if (uHi - uLo < minLen) continue;
      const p = [{ x: uLo * ca - v * sa, y: uLo * sa + v * ca }, { x: uHi * ca - v * sa, y: uHi * sa + v * ca }];
      p.meta = { algorithm: tag, straight: true };
      out.push(p);
    }
  };

  const hash2 = (i, j, seed) => {
    let h = (Math.imul(i + 374761393, 668265263) ^ Math.imul(j + 1274126177, 2246822519) ^ Math.imul(seed + 97, 3266489917)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // tone standard deviation over an n x n sample lattice of a rectangle
  const rectSd = (tone, x0, y0, w, h, n) => {
    let s = 0; let s2 = 0; let c = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const t = tone.sample(x0 + ((i + 0.5) / n) * w, y0 + ((j + 0.5) / n) * h);
        s += t; s2 += t * t; c += 1;
      }
    }
    const m = s / c;
    return Math.sqrt(Math.max(0, s2 / c - m * m));
  };

  const polyTone = (tone, poly) => {
    const c = centroidOf(poly);
    let s = tone.sample(c.x, c.y); let n = 1;
    poly.forEach((q) => { s += tone.sample(c.x + (q.x - c.x) * 0.6, c.y + (q.y - c.y) * 0.6); n += 1; });
    return s / n;
  };

  // Binary (rects) or quad (squares) split by variance. Returns leaves {x,y,w,h,depth}.
  const splitTree = (tone, R, minSize, maxSize, varLimit, quad, maxLeaves) => {
    const leaves = [];
    const stack = [{ x: R.x0, y: R.y0, w: R.x1 - R.x0, h: R.y1 - R.y0, depth: 0 }];
    let capped = false;
    while (stack.length) {
      const r = stack.pop();
      const room = quad ? Math.min(r.w, r.h) >= minSize * 2 : Math.max(r.w, r.h) >= minSize * 2;
      let split = false;
      if (Math.max(r.w, r.h) > maxSize) split = true;
      else if (room) split = rectSd(tone, r.x, r.y, r.w, r.h, 5) > varLimit;
      if (split && leaves.length + stack.length >= maxLeaves) { split = false; capped = true; }
      if (!split || !room) { leaves.push(r); continue; }
      if (quad) {
        const hw = r.w / 2; const hh = r.h / 2;
        [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b]) => stack.push({ x: r.x + a * hw, y: r.y + b * hh, w: hw, h: hh, depth: r.depth + 1 }));
      } else if (r.w >= r.h) {
        stack.push({ x: r.x, y: r.y, w: r.w / 2, h: r.h, depth: r.depth + 1 }, { x: r.x + r.w / 2, y: r.y, w: r.w / 2, h: r.h, depth: r.depth + 1 });
      } else {
        stack.push({ x: r.x, y: r.y, w: r.w, h: r.h / 2, depth: r.depth + 1 }, { x: r.x, y: r.y + r.h / 2, w: r.w, h: r.h / 2, depth: r.depth + 1 });
      }
    }
    leaves.capped = capped;
    return leaves;
  };

  // Voronoi cells of seeds clipped to rect R (convex polygons), bucket accelerated.
  const voronoi = (seeds, R, bucket) => {
    const W = R.x1 - R.x0; const H = R.y1 - R.y0;
    const nx = Math.max(1, Math.ceil(W / bucket)); const ny = Math.max(1, Math.ceil(H / bucket));
    const grid = new Map();
    const key = (i, j) => j * (nx + 4) + i;
    const bi = (x) => clamp(Math.floor((x - R.x0) / bucket), 0, nx - 1);
    const bj = (y) => clamp(Math.floor((y - R.y0) / bucket), 0, ny - 1);
    seeds.forEach((s, idx) => { const k = key(bi(s.x), bj(s.y)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(idx); });
    const radiusOf = (poly, s) => { let rad = 0; poly.forEach((q) => { rad = Math.max(rad, Math.hypot(q.x - s.x, q.y - s.y)); }); return rad; };
    return seeds.map((s, idx) => {
      let poly = [{ x: R.x0, y: R.y0 }, { x: R.x1, y: R.y0 }, { x: R.x1, y: R.y1 }, { x: R.x0, y: R.y1 }];
      const ci = bi(s.x); const cj = bj(s.y);
      for (let ring = 0; ring <= Math.max(nx, ny); ring++) {
        const rad = radiusOf(poly, s);
        if (ring > 1 && (ring - 1) * bucket > 2 * rad) break;
        const cand = [];
        for (let j = cj - ring; j <= cj + ring; j++) {
          for (let i = ci - ring; i <= ci + ring; i++) {
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || i < 0 || j < 0 || i >= nx || j >= ny) continue;
            const list = grid.get(key(i, j));
            if (list) list.forEach((o) => { if (o !== idx) cand.push(o); });
          }
        }
        cand.sort((a, b) => Math.hypot(seeds[a].x - s.x, seeds[a].y - s.y) - Math.hypot(seeds[b].x - s.x, seeds[b].y - s.y));
        for (const o of cand) {
          const t = seeds[o];
          if (Math.hypot(t.x - s.x, t.y - s.y) > 2 * radiusOf(poly, s)) break;
          poly = clipHalf(poly, t.x - s.x, t.y - s.y, ((t.x * t.x + t.y * t.y) - (s.x * s.x + s.y * s.y)) / 2);
          if (poly.length < 3) break;
        }
        if (poly.length < 3) break;
      }
      return poly.length >= 3 ? poly : null;
    }).filter(Boolean);
  };

  ToneStyles.register('tonetile', {
    label: 'Tone Tiles',
    defaults: {
      tileMode: 'stones', tileMm: 9, minTileMm: 3, varLimit: 0.12, jitter: 0.6, spacingMm: 0.7, maxSpacingMm: 3.5,
      lightCut: 0.12, angleDeg: 45, angleMode: 'varied', crossAbove: 0.8, outlines: true, maxTiles: 6000, maxLines: 400000,
    },
    generate(tone, params, rng) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const R = U.rectOf(tone);
      const W = R.x1 - R.x0; const H = R.y1 - R.y0;
      const mode = ['stones', 'triangles', 'rects', 'regions', 'quadtree'].includes(p.tileMode) ? p.tileMode : 'stones';
      const outlinesOn = p.outlines === undefined ? true : !!p.outlines;
      const paths = [];
      let tileMm = Math.max(num(p.tileMm, 9), minGap * 3);
      const maxTiles = Math.max(16, Math.floor(num(p.maxTiles, 6000)));
      const gridMode = mode === 'stones' || mode === 'triangles';
      if (gridMode && (W / tileMm) * (H / tileMm) > maxTiles) {
        tileMm = Math.sqrt((W * H) / maxTiles);
        U.addNote(paths, 'Tile Size', 'Tile cap reached: raise Tile Size to keep the full picture.');
      }
      const minTile = Math.max(num(p.minTileMm, 3), minGap * 2);
      const varLimit = clamp(num(p.varLimit, 0.12), 0.01, 0.6);
      const seed = (rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(p.seed, 1))) | 0;
      const jit = clamp(num(p.jitter, 0.6), 0, 1);
      const nxC = Math.max(1, Math.round(W / tileMm)); const nyC = Math.max(1, Math.round(H / tileMm));
      const cw = W / nxC; const ch = H / nyC;
      const rectPoly = (r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];

      // ---- build tiles (convex polygons) ----
      const tiles = [];
      if (mode === 'stones') {
        let seeds = [];
        for (let j = 0; j < nyC; j++) {
          for (let i = 0; i < nxC; i++) {
            seeds.push({ x: R.x0 + (i + 0.5 + (hash2(i, j, seed) - 0.5) * jit) * cw, y: R.y0 + (j + 0.5 + (hash2(i, j, seed + 7) - 0.5) * jit) * ch });
          }
        }
        for (let it = 0; it < 2; it++) {
          const cells = voronoi(seeds, R, Math.max(cw, ch));
          if (cells.length !== seeds.length) break;
          seeds = cells.map((poly) => centroidOf(poly));
        }
        voronoi(seeds, R, Math.max(cw, ch)).forEach((poly) => tiles.push({ poly, depth: 0 }));
      } else if (mode === 'triangles') {
        const vx = (i, j) => {
          const jx = i === 0 || i === nxC ? 0 : (hash2(i, j, seed) - 0.5) * jit * cw * 0.8;
          const jy = j === 0 || j === nyC ? 0 : (hash2(i, j, seed + 7) - 0.5) * jit * ch * 0.8;
          return { x: R.x0 + i * cw + jx, y: R.y0 + j * ch + jy };
        };
        for (let j = 0; j < nyC; j++) {
          for (let i = 0; i < nxC; i++) {
            const a = vx(i, j); const b = vx(i + 1, j); const d = vx(i, j + 1); const e = vx(i + 1, j + 1);
            if ((i + j) % 2 === 0) tiles.push({ poly: [a, b, e], depth: 0 }, { poly: [a, e, d], depth: 0 });
            else tiles.push({ poly: [a, b, d], depth: 0 }, { poly: [b, e, d], depth: 0 });
          }
        }
      } else {
        const quad = mode !== 'rects';
        const leaves = splitTree(tone, R, mode === 'rects' ? minTile : Math.max(minTile, 2), tileMm * 3, varLimit, quad, maxTiles);
        if (leaves.capped) U.addNote(paths, 'Tile Size', 'Tile cap reached: raise Min Tile or Variance Limit to keep the full picture.');
        if (mode === 'regions') {
          const seeds = leaves.map((r, i) => ({ x: r.x + r.w * (0.5 + (hash2(i, 3, seed) - 0.5) * jit * 0.8), y: r.y + r.h * (0.5 + (hash2(i, 5, seed) - 0.5) * jit * 0.8) }));
          voronoi(seeds, R, Math.max(tileMm, 2)).forEach((poly) => tiles.push({ poly, depth: 0 }));
        } else leaves.forEach((r) => tiles.push({ poly: rectPoly(r), depth: r.depth }));
      }

      // ---- hatch + outlines ----
      const lightCut = clamp(num(p.lightCut, 0.12), 0, 0.95);
      const sMin = Math.max(num(p.spacingMm, 0.7), minGap);
      const sMax = Math.max(num(p.maxSpacingMm, 3.5), sMin);
      const baseAng = (num(p.angleDeg, 45) * Math.PI) / 180;
      const varied = p.angleMode !== 'fixed';
      const crossAbove = clamp(num(p.crossAbove, 0.8), 0.3, 1.01);
      const maxLines = Math.max(1000, Math.floor(num(p.maxLines, 400000)));
      const edgeSeen = new Set();
      const ek = (a, b) => {
        const r = (v) => Math.round(v * 200);
        const k1 = `${r(a.x)},${r(a.y)}`; const k2 = `${r(b.x)},${r(b.y)}`;
        return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      };
      const gapIn = outlinesOn ? minGap : minGap / 2;
      let capped = false;
      tiles.forEach((t, idx) => {
        const tn = polyTone(tone, t.poly);
        if (mode === 'quadtree') { if (tn < lightCut * 0.5) return; } else if (tn < lightCut) return;
        if (outlinesOn || mode === 'quadtree') {
          for (let i = 0; i < t.poly.length; i++) {
            const a = t.poly[i]; const b = t.poly[(i + 1) % t.poly.length];
            const k = ek(a, b);
            if (edgeSeen.has(k)) continue;
            edgeSeen.add(k);
            const e = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]; e.meta = { algorithm: 'tone-tile-outline', straight: true }; paths.push(e);
          }
        }
        if (mode === 'quadtree') return;
        const inner = inset(t.poly, gapIn);
        if (!inner.length) return;
        if (paths.length > maxLines) { capped = true; return; }
        const norm = clamp((tn - lightCut) / Math.max(1e-6, 1 - lightCut), 0, 1);
        const gap = Math.max(minGap, sMax + (sMin - sMax) * norm);
        const ang = varied ? baseAng + (hash2(idx, 11, seed) - 0.5) * Math.PI * 0.9 : baseAng;
        hatchConvex(inner, ang, gap, Math.min(0.4, minGap), paths, 'tone-tile');
        if (tn >= crossAbove) hatchConvex(inner, ang + Math.PI / 2, gap, Math.min(0.4, minGap), paths, 'tone-tile');
      });
      if (capped) U.addNote(paths, 'Tile Size', 'Line cap reached: raise Tile Size or Line Gap.');
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
