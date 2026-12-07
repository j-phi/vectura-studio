/**
 * Truchet tiles generator (standalone layer).
 *
 * A lattice (square, hex or triangle) is filled with tiles whose strands meet at shared edge ports, a
 * placement field (random, stripes, radial, wave or the Noise Rack) picks each tile's variant, and the
 * strands are joined into long continuous tracks (Vectura.TrackJoin). Tube mode draws every track as a
 * ribbon: both sides offset, round caps, and over-under gaps where tracks cross. Arcs are sampled finely
 * and fitted to beziers by the layer's Curves option.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const SQRT3 = Math.sqrt(3);
  // Tile budget: more tiles than this makes the canvas, export and plotter job unwieldy.
  const MAX_TILES = 5000;
  const ARC_STEP = 7.5 * DEG;

  const TILE_SETS = ['smith', 'nested', 'diagonal', 'woven', 'hex', 'triangle'];
  const FIELDS = ['random', 'stripes', 'radial', 'wave', 'noise'];
  const ARC_STYLES = ['arc', 'chamfer', 'circuit'];

  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const frac = (v) => v - Math.floor(v);
  const familyOf = (set) => (set === 'hex' ? 'hex' : set === 'triangle' ? 'triangle' : 'square');

  // Tiles one parameter set would lay down before budget thinning (also read by the control hint).
  const estimateTiles = (p = {}, width = 297, height = 210) => {
    const size = Math.max(0.5, num(p.tileSize, 12));
    const area = width * height;
    const family = familyOf(p.tileSet);
    if (family === 'hex') return Math.ceil(area / (1.5 * SQRT3 * size * size));
    if (family === 'triangle') return Math.ceil(area / ((SQRT3 / 4) * size * size));
    const base = area / (size * size);
    const depth = Math.round(clamp(num(p.splitDepth, 0), 0, 4));
    const chance = clamp(num(p.splitChance, 0), 0, 100) / 100;
    // Each split turns one tile into four, so it adds three tiles; the next level splits the new quarters.
    let total = base;
    let live = base;
    for (let d = 0; d < depth; d++) {
      const splits = live * chance;
      total += splits * 3;
      live = splits * 4;
    }
    return Math.ceil(total);
  };

  // ---- small geometry helpers -------------------------------------------------------------------

  const unit = (a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  };

  // Arc about V from direction d1 to direction d2 (the short way), radius r.
  const arcAround = (V, d1, d2, r) => {
    const a1 = Math.atan2(d1.y, d1.x);
    let delta = Math.atan2(d2.y, d2.x) - a1;
    while (delta > Math.PI) delta -= TAU;
    while (delta <= -Math.PI) delta += TAU;
    const n = Math.max(4, Math.ceil(Math.abs(delta) / ARC_STEP));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a1 + (delta * i) / n;
      pts.push({ x: V.x + Math.cos(a) * r, y: V.y + Math.sin(a) * r });
    }
    return pts;
  };

  const polyLength = (pts) => {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return len;
  };

  // Piece of a polyline between arc-length positions s0..s1.
  const subPolyline = (pts, cum, s0, s1) => {
    const out = [];
    const at = (s) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const seg = cum[i] - cum[i - 1] || 1;
      const t = clamp((s - cum[i - 1]) / seg, 0, 1);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    };
    out.push(at(s0));
    for (let i = 1; i < pts.length - 1; i++) if (cum[i] > s0 && cum[i] < s1) out.push({ x: pts[i].x, y: pts[i].y });
    out.push(at(s1));
    return out;
  };

  // Remove the given arc-length intervals from a polyline; returns the surviving runs.
  const cutPolyline = (pts, intervals) => {
    if (!intervals.length) return [pts];
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1];
    const sorted = intervals.slice().sort((a, b) => a[0] - b[0]);
    const runs = [];
    let cursor = 0;
    sorted.forEach(([a, b]) => {
      if (a - cursor > 1e-6) runs.push(subPolyline(pts, cum, cursor, Math.min(a, total)));
      cursor = Math.max(cursor, b);
    });
    if (total - cursor > 1e-6) runs.push(subPolyline(pts, cum, cursor, total));
    return runs;
  };

  const segIntersect = (a, b, c, d) => {
    const r = { x: b.x - a.x, y: b.y - a.y };
    const s = { x: d.x - c.x, y: d.y - c.y };
    const den = r.x * s.y - r.y * s.x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
    const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t, u, p: { x: a.x + r.x * t, y: a.y + r.y * t } };
  };

  // Crossings between strands of one tile template: [{a, b, p, sa, sb}] with arc-length positions.
  const findCrossings = (strands) => {
    const out = [];
    const cums = strands.map((pts) => {
      const c = [0];
      for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      return c;
    });
    for (let a = 0; a < strands.length; a++) {
      for (let b = a + 1; b < strands.length; b++) {
        for (let i = 0; i < strands[a].length - 1; i++) {
          for (let j = 0; j < strands[b].length - 1; j++) {
            const hit = segIntersect(strands[a][i], strands[a][i + 1], strands[b][j], strands[b][j + 1]);
            if (!hit) continue;
            const sa = cums[a][i] + (cums[a][i + 1] - cums[a][i]) * hit.t;
            const sb = cums[b][j] + (cums[b][j + 1] - cums[b][j]) * hit.u;
            out.push({ a, b, p: hit.p, sa, sb });
          }
        }
      }
    }
    out.sort((u, v) => (u.sa - v.sa) || (u.sb - v.sb));
    return out;
  };

  const bezierPts = (p0, p1, p2, p3, n) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const m = 1 - t;
      pts.push({
        x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
        y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y,
      });
    }
    return pts;
  };

  // Crossing tile templates in local units (square side 1 / hex circumradius 1).
  const WOVEN_TEMPLATE = (() => {
    const strands = [
      [{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }],
      [{ x: 0, y: -0.5 }, { x: 0, y: 0.5 }],
    ];
    return { strands, crossings: findCrossings(strands) };
  })();

  const HEX_WEAVE_TEMPLATE = (() => {
    const a = SQRT3 / 2;
    const mid = (k) => ({ x: a * Math.cos((30 + 60 * k) * DEG), y: a * Math.sin((30 + 60 * k) * DEG) });
    const twist = 24 * DEG;
    const rot = (v, ang) => ({ x: v.x * Math.cos(ang) - v.y * Math.sin(ang), y: v.x * Math.sin(ang) + v.y * Math.cos(ang) });
    const strands = [0, 1, 2].map((k) => {
      const m0 = mid(k);
      const m1 = mid(k + 3);
      const h = 0.62;
      const in0 = rot({ x: -m0.x / a, y: -m0.y / a }, twist);
      const in1 = rot({ x: -m1.x / a, y: -m1.y / a }, twist);
      return bezierPts(m0, { x: m0.x + in0.x * h, y: m0.y + in0.y * h }, { x: m1.x + in1.x * h, y: m1.y + in1.y * h }, m1, 28);
    });
    return { strands, crossings: findCrossings(strands) };
  })();

  // ---- tube outlines ----------------------------------------------------------------------------

  const capPts = (c, theta, sign, h, n) => {
    const out = [];
    for (let i = 1; i < n; i++) {
      const a = theta + sign * (Math.PI / 2 - (Math.PI * i) / n);
      out.push({ x: c.x + Math.cos(a) * h, y: c.y + Math.sin(a) * h });
    }
    return out;
  };

  // Offset polylines either side of a centerline; round caps at open ends.
  const tubeOutline = (pts, closed, half) => {
    const n = pts.length;
    if (n < 2) return [];
    const usable = closed ? n - 1 : n;
    const nrm = [];
    for (let i = 0; i < usable; i++) {
      const prev = closed ? pts[(i - 1 + usable) % usable] : pts[Math.max(0, i - 1)];
      const next = closed ? pts[(i + 1) % usable] : pts[Math.min(n - 1, i + 1)];
      const inDir = i === 0 && !closed ? unit(pts[0], pts[1]) : unit(prev, pts[i]);
      const outDir = i === usable - 1 && !closed ? unit(pts[n - 2], pts[n - 1]) : unit(pts[i], next);
      const nx = -(inDir.y + outDir.y);
      const ny = inDir.x + outDir.x;
      const len = Math.hypot(nx, ny) || 1;
      const cosHalf = clamp(len / 2, 0.35, 1);
      nrm.push({ x: nx / len / cosHalf, y: ny / len / cosHalf });
    }
    const side = (sign) => pts.slice(0, usable).map((pt, i) => ({ x: pt.x + nrm[i].x * half * sign, y: pt.y + nrm[i].y * half * sign }));
    const left = side(1);
    const right = side(-1);
    if (closed) {
      left.push({ ...left[0] });
      right.push({ ...right[0] });
      return [left, right];
    }
    const tEnd = Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x);
    const tStart = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    const outline = [
      ...left,
      ...capPts(pts[n - 1], tEnd, 1, half, 12).map((pt) => pt),
      ...right.slice().reverse(),
      ...capPts(pts[0], tStart + Math.PI, 1, half, 12),
    ];
    outline.push({ ...outline[0] });
    return [outline];
  };

  // ---- generate ---------------------------------------------------------------------------------

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const W = rect.x1 - rect.x0;
    const H = rect.y1 - rect.y0;
    const set = TILE_SETS.includes(p.tileSet) ? p.tileSet : 'smith';
    const family = familyOf(set);
    const fieldMode = FIELDS.includes(p.placement) ? p.placement : 'random';
    const tube = p.tubeMode === true || set === 'woven';
    const rand = rng && typeof rng.nextFloat === 'function' ? () => rng.nextFloat() : Math.random;

    let size = clamp(num(p.tileSize, 12), 1, 120);
    const depth = family === 'square' ? Math.round(clamp(num(p.splitDepth, 0), 0, 4)) : 0;
    const chance = clamp(num(p.splitChance, 0), 0, 100) / 100;
    const notices = [];

    // Budget 1: too many base tiles -> grow the tile (never an empty result).
    const wantTiles = estimateTiles({ ...p, tileSize: size, splitDepth: 0 }, W, H);
    if (wantTiles > MAX_TILES) {
      const grown = size * Math.sqrt(wantTiles / MAX_TILES);
      notices.push({
        control: 'tileSize',
        message: `Truchet would lay ${wantTiles} tiles; tile size raised to ${grown.toFixed(1)} mm. Raise Tile Size to draw fewer.`,
      });
      size = grown;
    }

    const nLines = tube ? 1 : (set === 'smith' || set === 'diagonal' ? 1 : Math.round(clamp(num(p.arcLines, 3), 1, 5)));
    const lineGapUnit = (() => {
      const g = clamp(num(p.lineGap, 8), 1, 20) / 100;
      return nLines > 1 ? Math.min(g, 0.14 / ((nLines - 1) / 2)) : 0;
    })();
    const tubeWidthUnit = clamp(num(p.tubeWidth, 18), 4, 40) / 100;
    const crossGapUnit = clamp(num(p.crossGap, 6), 0, 20) / 100;
    // Weave tiles are single-strand, so they cannot sit among multi-line arc tiles (tracks would end at them).
    const weaveBlocked = family === 'hex' && nLines > 1 && num(p.weaveMix, 35) > 0;
    if (weaveBlocked) {
      notices.push({
        control: 'weaveMix',
        message: 'Weave Mix is ignored while Lines per Arc is above 1. Set Lines per Arc to 1 to mix in weave tiles.',
      });
    }
    const hexWeaveChance = weaveBlocked ? 0 : clamp(num(p.weaveMix, 35), 0, 100) / 100;
    // Tubes are sized from the smallest tile actually laid, so split tiles never invert the offsets.
    let minTile = Infinity;

    // Placement field.
    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = fieldMode === 'noise' && noiseLayers.length && NoiseRack && noise
      ? NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 })
      : null;
    const sampleStack = rack ? NoiseRack.createStackSampler({ layers: noiseLayers, rack }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;
    const period = clamp(num(p.fieldScale, 60), 4, 400);
    const fieldAngle = num(p.fieldAngle, 0) * DEG;
    const fieldWarp = clamp(num(p.fieldWarp, 50), 0, 200) / 100;
    const fieldBias = clamp(num(p.fieldBias, 0), -50, 50) / 100;
    const fieldMix = clamp(num(p.fieldMix, 0), 0, 100) / 100;
    const cx = (rect.x0 + rect.x1) / 2;
    const cy = (rect.y0 + rect.y1) / 2;
    const dirX = Math.cos(fieldAngle);
    const dirY = Math.sin(fieldAngle);
    const fieldValue = (x, y) => {
      let v;
      if (fieldMode === 'random') return rand();
      if (fieldMode === 'stripes') {
        v = frac(((x - cx) * dirX + (y - cy) * dirY) / period);
      } else if (fieldMode === 'radial') {
        v = frac(Math.hypot(x - cx, y - cy) / period);
      } else if (fieldMode === 'wave') {
        const along = (x - cx) * dirX + (y - cy) * dirY;
        const across = -(x - cx) * dirY + (y - cy) * dirX;
        v = frac((along + Math.sin((TAU * across) / (period * 2)) * period * fieldWarp * 0.5) / period);
      } else if (rack) {
        v = clamp(0.5 + 0.5 * ((sampleStack(x, y) ?? 0) / maxAmp), 0, 0.999999);
      } else {
        return rand();
      }
      v = clamp(v + fieldBias, 0, 0.999999);
      if (fieldMix > 0 && rand() < fieldMix) v = rand();
      return v;
    };
    const pick = (x, y, count) => Math.min(count - 1, Math.floor(clamp(fieldValue(x, y), 0, 0.999999) * count));

    // Creative composition: corner style, seeded holes, track thinning and a clip shape.
    const TJ = Vectura.TrackJoin;
    const seed = Math.round(num(p.seed, 0));
    const arcStyle = ARC_STYLES.includes(p.arcStyle) ? p.arcStyle : 'arc';
    const tileDrop = clamp(num(p.tileDrop, 0), 0, 95) / 100;
    const trackDrop = clamp(num(p.trackDrop, 0), 0, 95) / 100;
    const minTrackLength = clamp(num(p.minTrackLength, 0), 0, 1000);
    const clipShape = TJ && TJ.CLIP_SHAPES.includes(p.clipShape) ? p.clipShape : 'page';
    const clip = clipShape === 'page'
      ? null
      : TJ.makeClip(clipShape, cx, cy, (clamp(num(p.clipSize, 90), 10, 150) / 100) * (Math.min(W, H) / 2), 0);
    // Drop is decided after the tile's variant is picked, so the tiles that stay keep their look.
    // A coarse lattice has only a few tiles, so a seeded drop can remove them all. `lowestHash` remembers the
    // tile closest to surviving; if none survives, the lattice is laid again with the drop set to that hash.
    let lowestHash = Infinity;
    const dropped = (c) => {
      if (!(tileDrop > 0)) return false;
      const h = TJ.hash01(c.x, c.y, seed, 11);
      if (h < lowestHash) lowestHash = h;
      return h < tileDrop;
    };

    const strands = [];
    let tileCount = 0;
    const pushStrand = (pts, meta) => {
      pts.meta = meta;
      strands.push(pts);
    };
    const arcRadii = (edge) => {
      const out = [];
      for (let k = 0; k < nLines; k++) out.push(edge * (0.5 + (k - (nLines - 1) / 2) * lineGapUnit));
      return out;
    };
    const cornerArcs = (poly, corners, edge) => {
      const radii = arcRadii(edge);
      corners.forEach((c) => {
        const V = poly[c];
        const d1 = unit(V, poly[(c - 1 + poly.length) % poly.length]);
        const d2 = unit(V, poly[(c + 1) % poly.length]);
        radii.forEach((r) => {
          if (arcStyle === 'arc') { pushStrand(arcAround(V, d1, d2, r), { algorithm: 'truchet', kind: 'track' }); return; }
          const p1 = { x: V.x + d1.x * r, y: V.y + d1.y * r };
          const p2 = { x: V.x + d2.x * r, y: V.y + d2.y * r };
          if (arcStyle === 'chamfer') { pushStrand([p1, p2], { algorithm: 'truchet', kind: 'track', straight: true }); return; }
          // circuit: leave each port square to its edge for half the radius, then cut across (circuit-board bends)
          const inward = (d, o) => {
            const dot = o.x * d.x + o.y * d.y;
            const v = { x: o.x - d.x * dot, y: o.y - d.y * dot };
            const l = Math.hypot(v.x, v.y) || 1;
            return { x: v.x / l, y: v.y / l };
          };
          const n1 = inward(d1, d2);
          const n2 = inward(d2, d1);
          const h = r * 0.5;
          pushStrand([p1, { x: p1.x + n1.x * h, y: p1.y + n1.y * h }, { x: p2.x + n2.x * h, y: p2.y + n2.y * h }, p2], { algorithm: 'truchet', kind: 'track', straight: true });
        });
      });
    };
    // Crossing tiles: strands from a template, under-strands cut around each crossing.
    const crossingStrands = (tpl, center, scale, parity) => {
      const cutLocal = Math.min(0.4, (tube ? tubeWidthUnit + crossGapUnit : crossGapUnit) * (scale === size ? 1 : 1));
      const cutByStrand = tpl.strands.map(() => []);
      tpl.crossings.forEach((cr, ci) => {
        const overIsA = (ci + parity) % 2 === 0;
        const under = overIsA ? cr.b : cr.a;
        const s = overIsA ? cr.sb : cr.sa;
        cutByStrand[under].push([s - cutLocal, s + cutLocal]);
      });
      tpl.strands.forEach((pts, si) => {
        cutPolyline(pts, cutByStrand[si]).forEach((run) => {
          if (run.length < 2) return;
          pushStrand(run.map((pt) => ({ x: center.x + pt.x * scale, y: center.y + pt.y * scale })), { algorithm: 'truchet', kind: 'track' });
        });
      });
    };

    const placeSquare = (x, y, s, ix, iy) => {
      const c = { x: x + s / 2, y: y + s / 2 };
      if (s < minTile) minTile = s;
      const variant = pick(c.x, c.y, 2);
      if (dropped(c)) return;
      tileCount++;
      if (set === 'diagonal') {
        const line = variant === 0 ? [{ x, y }, { x: x + s, y: y + s }] : [{ x: x + s, y }, { x, y: y + s }];
        pushStrand(line, { algorithm: 'truchet', kind: 'track', straight: true });
      } else if (set === 'woven') {
        crossingStrands(WOVEN_TEMPLATE, c, s, ix + iy + variant);
      } else {
        const poly = [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
        cornerArcs(poly, variant === 0 ? [0, 2] : [1, 3], s);
      }
    };

    if (family === 'square') {
      const cols = Math.max(1, Math.floor(W / size));
      const rows = Math.max(1, Math.floor(H / size));
      const gx0 = rect.x0 + (W - cols * size) / 2;
      const gy0 = rect.y0 + (H - rows * size) / 2;
      const totalBase = cols * rows;
      let committed = totalBase; // finished tiles plus quads still waiting to be visited
      let splitBlocked = false;
      const visit = (x, y, s, level, ix, iy) => {
        if (level < depth && chance > 0 && rand() < chance) {
          // A split turns one tile into four; stop once the budget is spent.
          if (committed + 3 <= MAX_TILES) {
            committed += 3;
            const h = s / 2;
            visit(x, y, h, level + 1, ix * 2, iy * 2);
            visit(x + h, y, h, level + 1, ix * 2 + 1, iy * 2);
            visit(x, y + h, h, level + 1, ix * 2, iy * 2 + 1);
            visit(x + h, y + h, h, level + 1, ix * 2 + 1, iy * 2 + 1);
            return;
          }
          splitBlocked = true;
        }
        placeSquare(x, y, s, ix, iy);
      };
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          visit(gx0 + i * size, gy0 + j * size, size, 0, i, j);
        }
      }
      if (splitBlocked) {
        notices.push({
          control: 'splitChance',
          message: `Truchet stopped splitting at ${MAX_TILES} tiles. Lower Split Chance or Split Depth, or raise Tile Size.`,
        });
      }
    } else if (family === 'hex') {
      const R = size;
      const a = (SQRT3 / 2) * R;
      const cols = Math.max(1, Math.floor((W - 2 * R) / (1.5 * R)) + 1);
      const rows = Math.max(1, Math.floor((H - a) / (2 * a)));
      const totalW = 2 * R + 1.5 * R * (cols - 1);
      const totalH = 2 * a * rows + (cols > 1 ? a : 0);
      const ox = rect.x0 + (W - totalW) / 2 + R;
      const oy = rect.y0 + (H - totalH) / 2 + a;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const center = { x: ox + c * 1.5 * R, y: oy + r * 2 * a + (c % 2 ? a : 0) };
          let variant = pick(center.x, center.y, 2);
          if (R < minTile) minTile = R;
          const weave = hexWeaveChance > 0 && rand() < hexWeaveChance;
          if (dropped(center)) continue;
          tileCount++;
          if (weave) {
            crossingStrands(HEX_WEAVE_TEMPLATE, center, R, c + r + variant);
          } else {
            const poly = [];
            for (let k = 0; k < 6; k++) poly.push({ x: center.x + R * Math.cos(k * 60 * DEG), y: center.y + R * Math.sin(k * 60 * DEG) });
            cornerArcs(poly, variant === 0 ? [1, 3, 5] : [0, 2, 4], R);
          }
        }
      }
    } else {
      const L = size;
      const h = (SQRT3 / 2) * L;
      const rows = Math.max(1, Math.floor(H / h));
      const cols = Math.max(1, Math.floor((W - L / 2) / L));
      const oy = rect.y0 + (H - rows * h) / 2;
      const ox = rect.x0 + (W - (cols * L + L / 2)) / 2;
      const tri = (v0, v1, v2) => {
        const center = { x: (v0.x + v1.x + v2.x) / 3, y: (v0.y + v1.y + v2.y) / 3 };
        const variant = pick(center.x, center.y, 3);
        if (dropped(center)) return;
        tileCount++;
        cornerArcs([v0, v1, v2], [variant], L);
      };
      for (let j = 0; j < rows; j++) {
        const yT = oy + j * h;
        const yB = yT + h;
        const offT = (j % 2) * (L / 2);
        const offB = ((j + 1) % 2) * (L / 2);
        for (let i = 0; i < cols; i++) {
          const tx = ox + offT + i * L;
          const bx = ox + offB + i * L;
          tri({ x: tx, y: yT }, { x: tx + L, y: yT }, { x: tx + L / 2, y: yB });
          if (bx + L <= rect.x1 + 1e-6 && bx >= rect.x0 - 1e-6) tri({ x: bx, y: yB }, { x: bx + L, y: yB }, { x: bx + L / 2, y: yT });
        }
      }
    }

    // Tile Drop must thin the lattice, never empty it: keep the tile with the lowest drop hash.
    if (tileDrop > 0 && tileCount === 0 && Number.isFinite(lowestHash)) {
      return generate({ ...p, tileDrop: lowestHash * 100 }, rng, noise, bounds);
    }

    // Join the strands into long tracks, then draw them as lines or tubes.
    // Straight corner styles bend at the ports, so they join with any bend (each port has one partner).
    let tracks = Vectura.TrackJoin
      ? Vectura.TrackJoin.join(strands, arcStyle === 'arc' ? {} : { angleTol: 180 })
      : strands.map((pts) => ({ pts, closed: false, meta: pts.meta }));
    if (trackDrop > 0 || minTrackLength > 0) {
      // Track Drop and Min Track Length thin the tracks; they never remove the last one (keep the longest).
      const allTracks = tracks;
      tracks = tracks.filter((track) => {
        if (track.pts.length < 2) return false;
        if (minTrackLength > 0 && polyLength(track.pts) < minTrackLength) return false;
        if (trackDrop > 0) {
          let mx = 0;
          let my = 0;
          track.pts.forEach((pt) => { mx += pt.x; my += pt.y; });
          if (TJ.hash01(mx / track.pts.length, my / track.pts.length, seed, 12) < trackDrop) return false;
        }
        return true;
      });
      if (!tracks.length && allTracks.length) {
        const longest = allTracks.reduce((best, track) => (polyLength(track.pts) > polyLength(best.pts) ? track : best));
        if (longest.pts.length >= 2) tracks = [longest];
      }
    }
    if (clip) {
      const cut = [];
      tracks.forEach((track) => {
        if (track.pts.length < 2) return;
        if (track.pts.every((pt) => TJ.insideClip(clip, pt))) { cut.push(track); return; }
        TJ.clipToShape(track.pts, clip).forEach((run) => cut.push({ pts: run, closed: false, meta: track.meta }));
      });
      tracks = cut;
    }
    const paths = [];
    const half = (tubeWidthUnit * (Number.isFinite(minTile) ? minTile : size)) / 2;
    tracks.forEach((track) => {
      if (track.pts.length < 2) return;
      if (tube) {
        tubeOutline(track.pts, track.closed, half).forEach((outline) => {
          outline.meta = { algorithm: 'truchet', kind: 'tube', closed: true };
          paths.push(outline);
        });
        return;
      }
      const out = track.pts;
      const meta = { algorithm: 'truchet', kind: 'track' };
      if (track.closed) meta.closed = true;
      if (track.meta && track.meta.straight) meta.straight = true;
      out.meta = meta;
      paths.push(out);
    });

    if (notices.length) {
      Object.defineProperty(paths, 'notice', { value: notices[0], enumerable: false, configurable: true, writable: true });
    }
    Object.defineProperty(paths, 'stats', { value: { tiles: tileCount, strands: strands.length, tracks: tracks.length }, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.TruchetMath = { estimateTiles, MAX_TILES, TILE_SETS, tubeOutline, cutPolyline, findCrossings };
  window.Vectura.AlgorithmRegistry.truchet = {
    generate,
    formula: (p = {}) => `${p.tileSet || 'smith'} tiles at ${num(p.tileSize, 12)} mm, placed by ${p.placement || 'random'}; strands joined into continuous tracks.`,
  };
})();
