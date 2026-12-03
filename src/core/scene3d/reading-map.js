/**
 * Scene3D.ReadingMap (w3-scene3d) — reading maps with ink bands.
 *
 * A reading map measures one property of the visible surface under every point of the composed fill ink and turns it
 * into ink: the fill lines are cut where the property crosses a band edge and each band gets its own pen (Bands), or
 * the lines thin out as the property rises (Dither: a fixed ordered pattern; Density: seeded random).
 *
 * Channels (all read from the depth-resolved front faces, so a hidden face never votes):
 *   height     world height of the surface point           (0 = lowest point of the scene, 1 = highest)
 *   depth      distance from the camera                    (0 = nearest, 1 = farthest)
 *   light      the light that reaches the surface           (0 = lit, 1 = dark: darker means more ink)
 *   slope      steepness of the face                        (0 = flat ground-like, 1 = vertical wall)
 *   curvature  how fast the surface turns                   (0 = flat, 1 = sharp fold)
 *   thickness  front-to-back thickness of the solid         (0 = thin, 1 = thick)
 *   normal     compass direction the face points            (0..1 round the compass: one pen per face direction)
 * Blend mode mixes pen 1 and pen 2 along every line: the share of pen 2 rises with the map, decided per short unit of line.
 * Every channel is a "darkness" in 0..1: band 0 = the lightest, the last band = the darkest.
 *
 * Like the pass stack this is a pure post-step on the finished ink: it never recomputes the scene.
 * DOM-free. Registers `Vectura.Scene3D.ReadingMap`.
 */
(function registerScene3DReadingMap() {
  'use strict';

  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});
  const Scene3D = (Vectura.Scene3D = Vectura.Scene3D || {});

  const CHANNELS = Object.freeze([
    { id: 'light', label: 'Light' },
    { id: 'height', label: 'Height' },
    { id: 'depth', label: 'Depth' },
    { id: 'slope', label: 'Slope' },
    { id: 'curvature', label: 'Curvature' },
    { id: 'thickness', label: 'Thickness' },
    { id: 'normal', label: 'Face direction' },
  ]);
  const CHANNEL_IDS = CHANNELS.map((c) => c.id);
  const MODES = Object.freeze([
    { id: 'bands', label: 'Bands (one pen per band)' },
    { id: 'dither', label: 'Dither (ordered pattern)' },
    { id: 'density', label: 'Density (random thinning)' },
    { id: 'blend', label: 'Two-pen blend (ratio follows the map)' },
  ]);
  const MODE_IDS = MODES.map((m) => m.id);
  const BANDS_MIN = 2;
  const BANDS_MAX = 5;
  const CELL = 0.5;
  const DRAFT_CELL = 1.5;
  const STEP = 0.6; // mm between samples along a line
  const UNIT = 2.4; // mm of one dither / density decision
  const MIN_KEEP = 0.1; // the lightest band still keeps this share of its ink

  const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
  const isIndexKey = (k) => /^\d+$/.test(k);

  // null when the scene has no enabled reading map.
  const normalize = (raw) => {
    if (!isObject(raw) || raw.enabled !== true) return null;
    const bands = Math.round(clamp(finite(raw.bands, 3), BANDS_MIN, BANDS_MAX));
    const pens = Array.isArray(raw.pens) ? raw.pens.slice(0, BANDS_MAX).map((p) => (typeof p === 'string' && p ? p : null)) : [];
    while (pens.length < BANDS_MAX) pens.push(null);
    return {
      channel: CHANNEL_IDS.includes(raw.channel) ? raw.channel : 'light',
      mode: MODE_IDS.includes(raw.mode) ? raw.mode : 'bands',
      bands,
      pens,
      invert: raw.invert === true,
      seed: Math.round(clamp(finite(raw.seed, 1), 0, 9999)),
    };
  };

  const hash01 = (a, b) => {
    let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ── The field: one value per cell of a depth-resolved raster ───────────────────────────────────────────────
  const centroidOf = (verts) => {
    let x = 0; let y = 0; let z = 0;
    verts.forEach((q) => { x += q.x; y += q.y; z += q.z; });
    const n = Math.max(1, verts.length);
    return { x: x / n, y: y / n, z: z / n };
  };

  // Per-vertex curvature of one object: the angle between a vertex's faces' normals and their mean, over 45 degrees.
  const vertexCurvature = (rec) => {
    const sums = new Map();
    (rec.faces || []).forEach((f) => {
      const n = f.normalWorld;
      if (!n || !Array.isArray(f.indices)) return;
      f.indices.forEach((i) => {
        const s = sums.get(i) || { x: 0, y: 0, z: 0 };
        s.x += n.x; s.y += n.y; s.z += n.z;
        sums.set(i, s);
      });
    });
    const out = new Map();
    sums.forEach((s, i) => {
      const len = Math.hypot(s.x, s.y, s.z) || 1;
      out.set(i, { x: s.x / len, y: s.y / len, z: s.z / len });
    });
    return out;
  };
  const turn = (n, m) => {
    const c = clamp(n.x * m.x + n.y * m.y + n.z * m.z, -1, 1);
    return clamp(Math.acos(c) / (Math.PI / 4), 0, 1);
  };

  // opts: { draft?: coarse grid }. Returns { cell, range, at(x, y) -> darkness 0..1 | NaN } or null.
  const buildField = (assembled, bounds, channel, opts) => {
    const S3 = Scene3D;
    if (!S3.Params || !S3.Scene) return null;
    const cell = opts && opts.draft ? DRAFT_CELL : CELL;
    const p = S3.Params.normalizeParams(assembled);
    const scene = S3.Scene.assembleScene(p, bounds || {});
    const lights = Array.isArray(p.lights) ? p.lights : [];
    const W = Math.max(1, Number(bounds && bounds.width) || 200);
    const H = Math.max(1, Number(bounds && bounds.height) || 200);
    const nx = Math.ceil(W / cell) + 1;
    const ny = Math.ceil(H / cell) + 1;
    const val = new Float32Array(nx * ny).fill(NaN);
    const depth = new Float32Array(nx * ny).fill(-Infinity);
    const back = channel === 'thickness' ? new Float32Array(nx * ny).fill(-Infinity) : null;
    const objects = scene.objects || [];

    // the per-vertex attribute of a face: array of numbers (one per polygon vertex) or one number for the whole face
    const attrOf = (rec, face, curv) => {
      const wv = face.worldVerts || [];
      if (channel === 'height') return wv.map((q) => q.y);
      if (channel === 'depth') return face.polygon.map((q) => q.z || 0);
      if (channel === 'normal') {
        const n = face.normalWorld;
        if (!n || Math.hypot(n.x, n.z) < 1e-6) return 0;
        return (Math.atan2(n.z, n.x) / (Math.PI * 2) + 1) % 1;
      }
      if (channel === 'slope') return clamp(Math.acos(clamp(Math.abs(face.normalWorld ? face.normalWorld.y : 0), 0, 1)) / (Math.PI / 2), 0, 1);
      if (channel === 'curvature') {
        return (face.indices || []).map((i) => (curv && curv.get(i) && face.normalWorld ? turn(face.normalWorld, curv.get(i)) : 0));
      }
      if (channel === 'light') {
        if (!lights.length || !S3.Regions || !face.normalWorld) return 0;
        const I = S3.Regions.combinedIntensity(face.normalWorld, centroidOf(wv), lights);
        return 1 - clamp(Number.isFinite(I) ? I : 1, 0, 1);
      }
      return 0;
    };

    const raster = (a, b, c, va, vb, vc, mode) => {
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) / cell));
      const maxX = Math.min(nx - 1, Math.ceil(Math.max(a.x, b.x, c.x) / cell));
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y) / cell));
      const maxY = Math.min(ny - 1, Math.ceil(Math.max(a.y, b.y, c.y) / cell));
      const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(d) < 1e-12) return;
      for (let j = minY; j <= maxY; j += 1) {
        const y = j * cell;
        for (let i = minX; i <= maxX; i += 1) {
          const x = i * cell;
          const w1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d;
          const w2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d;
          const w3 = 1 - w1 - w2;
          if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
          const z = w1 * (a.z || 0) + w2 * (b.z || 0) + w3 * (c.z || 0);
          const k = j * nx + i;
          if (mode === 'front') {
            if (z >= depth[k]) { depth[k] = z; val[k] = w1 * va + w2 * vb + w3 * vc; }
          } else if (z < depth[k] - 1e-6 && z > back[k]) {
            back[k] = z; // the nearest back face behind the front surface
          }
        }
      }
    };

    objects.forEach((rec) => {
      const curv = channel === 'curvature' ? vertexCurvature(rec) : null;
      (rec.faces || []).forEach((face) => {
        if (!face.front || !face.polygon || face.polygon.length < 3) return;
        const at = attrOf(rec, face, curv);
        const get = (i) => (Array.isArray(at) ? (at[i] !== undefined ? at[i] : 0) : at);
        for (let k = 1; k + 1 < face.polygon.length; k += 1) {
          raster(face.polygon[0], face.polygon[k], face.polygon[k + 1], get(0), get(k), get(k + 1), 'front');
        }
      });
    });
    if (back) {
      objects.forEach((rec) => {
        (rec.faces || []).forEach((face) => {
          if (face.front || !face.polygon || face.polygon.length < 3) return;
          for (let k = 1; k + 1 < face.polygon.length; k += 1) {
            raster(face.polygon[0], face.polygon[k], face.polygon[k + 1], 0, 0, 0, 'back');
          }
        });
      });
      for (let k = 0; k < val.length; k += 1) {
        if (depth[k] === -Infinity) continue;
        val[k] = back[k] === -Infinity ? 0 : depth[k] - back[k];
      }
    }

    // Channels measured against the scene itself are stretched to 0..1 over the covered cells; the rest are absolute.
    let lo = Infinity; let hi = -Infinity;
    for (let k = 0; k < val.length; k += 1) { const v = val[k]; if (!Number.isNaN(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    const relative = channel === 'height' || channel === 'depth' || channel === 'thickness';
    const span = hi - lo;
    const norm = (v) => {
      if (!relative) return clamp(v, 0, 1);
      if (!(span > 1e-9)) return 0.5;
      const t = (v - lo) / span;
      return channel === 'depth' ? 1 - t : t; // nearest = lightest... depth: far = darker, so near is 0
    };
    return {
      cell,
      channel,
      range: Number.isFinite(lo) ? { lo, hi } : null,
      at: (x, y) => {
        const i = clamp(Math.round(x / cell), 0, nx - 1);
        const j = clamp(Math.round(y / cell), 0, ny - 1);
        const v = val[j * nx + i];
        return Number.isNaN(v) ? NaN : norm(v);
      },
    };
  };

  // ── Applying a map to the ink ──────────────────────────────────────────────────────────────────────────────
  const COPY_DROP = ['anchors', 'closed', 'forceCurves', 'straight'];
  const shell = (src, pts, patch) => {
    Object.keys(src).forEach((k) => { if (!isIndexKey(k) && k !== 'meta') pts[k] = src[k]; });
    const meta = { ...(src.meta || {}), ...(patch || {}) };
    COPY_DROP.forEach((k) => { delete meta[k]; });
    pts.meta = meta;
    return pts;
  };

  // Samples of one path at <= STEP mm: [{ x, y, z, seg, f }] (every original vertex kept).
  const sample = (path) => {
    const out = [];
    for (let i = 0; i < path.length; i += 1) {
      const a = path[i];
      if (!a) continue;
      if (i > 0 && path[i - 1]) {
        const b = path[i - 1];
        const len = Math.hypot(a.x - b.x, a.y - b.y);
        const n = Math.floor(len / STEP);
        for (let s = 1; s <= n; s += 1) {
          const f = s / (n + 1);
          out.push({ x: b.x + (a.x - b.x) * f, y: b.y + (a.y - b.y) * f, z: (b.z || 0) + ((a.z || 0) - (b.z || 0)) * f, mid: true });
        }
      }
      out.push({ x: a.x, y: a.y, z: a.z || 0, mid: false, src: a });
    }
    return out;
  };

  const bandOf = (d, n) => clamp(Math.floor(d * n), 0, n - 1);

  // spec: normalize() output. familyOf: Passes.familyOf (only the visible fill is mapped).
  // Returns the same array when nothing changes; otherwise a new array (the input paths are never mutated).
  const apply = (paths, field, spec, familyOf, isOccluded) => {
    if (!Array.isArray(paths) || !field || !spec) return paths;
    const n = spec.bands;
    const darkOf = (x, y) => {
      const d = field.at(x, y);
      if (Number.isNaN(d)) return NaN;
      return spec.invert ? 1 - d : d;
    };
    let changed = false;
    const out = [];
    paths.forEach((path, pi) => {
      const mapped = Array.isArray(path) && path.length >= 2 && familyOf(path) === 'fill' && !(isOccluded && isOccluded(path));
      if (!mapped) { out.push(path); return; }
      const smp = sample(path);
      const ds = smp.map((q) => darkOf(q.x, q.y));
      if (ds.every((d) => Number.isNaN(d))) { out.push(path); return; }
      changed = true;
      const mk = (a, b, patch) => {
        const pts = smp.slice(a, b + 1).map((q) => (q.src && !q.mid ? { ...q.src } : { x: q.x, y: q.y, z: q.z }));
        if (pts.length < 2) return null;
        return shell(path, pts, patch);
      };
      if (spec.mode === 'bands') {
        let start = 0; let cur = Number.isNaN(ds[0]) ? -1 : bandOf(ds[0], n);
        for (let i = 1; i <= smp.length; i += 1) {
          const b = i < smp.length ? (Number.isNaN(ds[i]) ? cur : bandOf(ds[i], n)) : -2;
          if (b === cur) continue;
          // a run [start, i-1]; the next run starts on the shared point so the line stays continuous
          const pen = cur >= 0 ? spec.pens[cur] : null;
          const piece = mk(start, Math.min(i, smp.length - 1), pen ? { penId: pen, readBand: cur } : { readBand: cur });
          if (piece) out.push(piece);
          start = i; cur = b;
        }
        return;
      }
      if (spec.mode === 'blend') {
        // two pens: one pen decision per UNIT of line length (pen 2 with probability = the map's darkness)
        let a = 0; let acc = 0; let unit = 0; let cur = -1; let runStart = 0;
        const pick = (i0, i1) => {
          const d = ds[Math.floor((i0 + i1) / 2)];
          if (Number.isNaN(d)) return 0;
          return hash01(pi * 7919 + unit, spec.seed) < d ? 1 : 0;
        };
        const emit = (i0, i1, which) => {
          const pen = spec.pens[which];
          const piece = mk(i0, i1, pen ? { penId: pen, readBand: which } : { readBand: which });
          if (piece) out.push(piece);
        };
        for (let i = 1; i <= smp.length; i += 1) {
          if (i < smp.length) acc += Math.hypot(smp[i].x - smp[i - 1].x, smp[i].y - smp[i - 1].y);
          if (i === smp.length || acc >= UNIT) {
            const which = pick(a, i - 1 < a ? a : i - 1);
            if (cur >= 0 && which !== cur) { emit(runStart, a, cur); runStart = a; }
            if (cur < 0 || which !== cur) { if (cur < 0) runStart = a; cur = which; }
            a = i - 1; acc = 0; unit += 1;
            if (i === smp.length) { emit(runStart, smp.length - 1, cur); cur = -1; }
          }
        }
        return;
      }
      // dither / density: one keep-or-cut decision per UNIT of line length, taken at the unit's mid point
      const pen = spec.pens[0];
      let start = -1; let acc = 0; let unitStart = 0; let unitIdx = 0;
      const decide = (a, b) => {
        const q = smp[Math.floor((a + b) / 2)];
        const d = ds[Math.floor((a + b) / 2)];
        if (Number.isNaN(d)) return true;
        const keep = MIN_KEEP + (1 - MIN_KEEP) * d;
        if (spec.mode === 'dither') {
          const th = (BAYER4[(Math.floor(q.y / UNIT) & 3) * 4 + (Math.floor(q.x / UNIT) & 3)] + 0.5) / 16;
          return keep > th;
        }
        return hash01(pi * 7919 + unitIdx, spec.seed) < keep;
      };
      const flush = (a, b) => {
        const piece = mk(a, b, pen ? { penId: pen } : null);
        if (piece) out.push(piece);
      };
      for (let i = 1; i <= smp.length; i += 1) {
        if (i < smp.length) acc += Math.hypot(smp[i].x - smp[i - 1].x, smp[i].y - smp[i - 1].y);
        if (i === smp.length || acc >= UNIT) {
          const keep = decide(unitStart, i - 1 < unitStart ? unitStart : i - 1);
          if (keep) { if (start < 0) start = unitStart; } else if (start >= 0) { flush(start, unitStart); start = -1; }
          unitStart = i - 1; acc = 0; unitIdx += 1;
          if (i === smp.length) { if (start >= 0) flush(start, smp.length - 1); start = -1; }
        }
      }
    });
    return changed ? out : paths;
  };

  Scene3D.ReadingMap = {
    CHANNELS, MODES, BANDS_MIN, BANDS_MAX, normalize, buildField, apply, bandOf,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Scene3D.ReadingMap;
})();
