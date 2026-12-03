/*
 * Per-glyph coverage samplers for filled Text layers (w3-text-jitter).
 *
 * The reference geometry is the SAME layout with jitter 0 (jitter only moves
 * each outline point by at most `jitter` mm), so a probe point that sits more
 * than `jitter + margin` away from every clean outline edge is unambiguously
 * ink, counter or outside on the jittered glyph too.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

// Parse the vendored Inter TTF (the default Text face) with the vendored
// opentype build, so tests render the real web-font outlines headless.
const loadInter = () => {
  // eslint-disable-next-line global-require
  const opentype = require(path.join(ROOT, 'src/vendor/opentype.min.js'));
  const buf = fs.readFileSync(path.join(ROOT, 'src/vendor/inter-400.ttf'));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};

// Nonzero winding over a ring set: the fill rule fonts are authored for.
const windingAt = (rings, px, py) => {
  let w = 0;
  for (const poly of rings) {
    for (let i = 0, n = poly.length; i < n; i += 1) {
      const a = poly[i]; const b = poly[(i + 1) % n];
      if (a.y <= py) {
        if (b.y > py && (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x) > 0) w += 1;
      } else if (b.y <= py && (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x) < 0) w -= 1;
    }
  }
  return w;
};

const segDist = (px, py, a, b) => {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - a.x) * dx + (py - a.y) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
};

const distToRings = (rings, px, py) => {
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0, n = r.length; i < n; i += 1) {
      const d = segDist(px, py, r[i], r[(i + 1) % n]);
      if (d < best) best = d;
    }
  }
  return best;
};

const bboxOf = (pts) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
};

// Group outline rings into glyphs by overlapping x-ranges (the test words use
// positive tracking, so neighbouring glyphs never share an x-range).
const groupGlyphs = (rings) => {
  const items = rings.map((r) => ({ r, b: bboxOf(r) })).sort((a, b) => a.b.minX - b.b.minX);
  const glyphs = [];
  for (const it of items) {
    const g = glyphs.find((q) => it.b.minX < q.b.maxX && it.b.maxX > q.b.minX);
    if (g) {
      g.rings.push(it.r);
      g.b = { minX: Math.min(g.b.minX, it.b.minX), minY: Math.min(g.b.minY, it.b.minY), maxX: Math.max(g.b.maxX, it.b.maxX), maxY: Math.max(g.b.maxY, it.b.maxY) };
    } else glyphs.push({ rings: [it.r], b: { ...it.b } });
  }
  return glyphs;
};

const fillSegments = (fills) => {
  const segs = [];
  for (const f of fills) for (let i = 1; i < f.length; i += 1) segs.push([f[i - 1], f[i]]);
  return segs;
};

/*
 * Classify a grid of probe points against the CLEAN glyphs and measure the
 * jittered fill:
 *   ink     — deep inside clean ink: is a fill stroke within `reach` mm?
 *   counter — deep inside a clean counter (winding 0 but inside the outer bbox
 *             and enclosed by the glyph): no fill stroke within `clear` mm.
 *   outside — deep outside every glyph: no fill stroke within `clear` mm.
 */
const measureGlyphFill = ({ cleanRings, fills, margin, reach, clear = 0.15, step = 0.6 }) => {
  const glyphs = groupGlyphs(cleanRings);
  const segs = fillSegments(fills);
  // Bucket segments on a coarse grid so each probe only checks nearby strokes.
  const CELL = Math.max(reach, clear, 1);
  const grid = new Map();
  const key = (i, j) => `${i},${j}`;
  for (const s of segs) {
    const [a, b] = s;
    const i0 = Math.floor(Math.min(a.x, b.x) / CELL); const i1 = Math.floor(Math.max(a.x, b.x) / CELL);
    const j0 = Math.floor(Math.min(a.y, b.y) / CELL); const j1 = Math.floor(Math.max(a.y, b.y) / CELL);
    for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) {
      const k = key(i, j);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(s);
    }
  }
  const near = (px, py, d) => {
    const ci = Math.floor(px / CELL); const cj = Math.floor(py / CELL);
    for (let i = ci - 1; i <= ci + 1; i += 1) for (let j = cj - 1; j <= cj + 1; j += 1) {
      const list = grid.get(key(i, j));
      if (list && list.some(([a, b]) => segDist(px, py, a, b) <= d)) return true;
    }
    return false;
  };
  return glyphs.map((g) => {
    const res = { inkProbes: 0, inkHit: 0, counterProbes: 0, counterHit: 0, outsideProbes: 0, outsideHit: 0, segs: 0 };
    for (const [a, b] of segs) {
      const mx = (a.x + b.x) / 2;
      if (mx >= g.b.minX && mx <= g.b.maxX) res.segs += 1;
    }
    for (let x = g.b.minX - 2; x <= g.b.maxX + 2; x += step) {
      for (let y = g.b.minY - 2; y <= g.b.maxY + 2; y += step) {
        if (distToRings(cleanRings, x, y) <= margin) continue;
        const inside = windingAt(g.rings, x, y) !== 0;
        if (inside) {
          res.inkProbes += 1;
          if (near(x, y, reach)) res.inkHit += 1;
          continue;
        }
        // Not ink, but inside one of the glyph's own rings → a counter.
        const enclosed = g.rings.some((r) => windingAt([r], x, y) !== 0);
        if (enclosed) {
          res.counterProbes += 1;
          if (near(x, y, clear)) res.counterHit += 1;
        } else {
          res.outsideProbes += 1;
          if (near(x, y, clear)) res.outsideHit += 1;
        }
      }
    }
    res.inkCoverage = res.inkProbes ? res.inkHit / res.inkProbes : 0;
    return res;
  });
};

module.exports = { loadInter, windingAt, measureGlyphFill, groupGlyphs, bboxOf, ROOT };
