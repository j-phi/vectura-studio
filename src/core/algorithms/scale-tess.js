/**
 * Scale Tessellation (scaleTess): overlapping fish-scale (seigaiha) and wave-fan lattices, plus a
 * hex-tile string-art fan.
 *
 * Scales and fans: a staggered lattice of cells, each a stack of concentric arcs (scaled copies of one
 * base curve) with an optional dotted outer ring. Cells are painted in order and every cell hides what
 * lies behind it (painter's-order clipping through Vectura.PathBoolean). Hex Fan: a hex lattice where
 * each tile carries a straight-thread fan between two of its edges, cycling through up to four pens.
 * An erosion field (gradient + the shared Noise Rack) drops tiles. Arcs are densely sampled; the layer's
 * Curves option fits them to beziers, threads are exact 2-point lines.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  // Budgets. Past them the tile size or thread count is raised (never an empty result) and a notice names the control.
  const MAX_TILES = 1300;
  const MAX_THREADS = 7000;
  const ARC_STEP_MM = 1.1;
  const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Tiles a parameter set would lay down (also read by the control hint).
  const estimateTiles = (p = {}, width = 297, height = 210) => {
    const size = Math.max(2, num(p.tileSize, 22));
    if (p.mode === 'hexFan') {
      const r = size / 2;
      return Math.ceil(width / (Math.sqrt(3) * r) + 2) * Math.ceil(height / (1.5 * r) + 2);
    }
    const r = size / 2;
    return Math.ceil(width / size + 2) * Math.ceil(height / (r * 0.5) + 4);
  };
  const estimateThreads = (p = {}, width = 297, height = 210) => {
    if (p.mode !== 'hexFan') return 0;
    const fans = Math.round(clamp(num(p.fansPerTile, 1), 1, 3));
    return estimateTiles(p, width, height) * fans * (Math.round(clamp(num(p.threads, 14), 3, 60)) + 1);
  };

  const resolvePens = () => {
    const pens = Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };

  // Radius multiplier of the base curve at fan angle `u` in [-1, 1] across the sweep.
  // w4-creative: 'scalloped' (four lobes with cusps) and 'dented' (heart-like dip at the crown) join round/pointed.
  const baseRadius = (shape, u) => {
    if (shape === 'pointed') return 1 + 0.28 * Math.pow(1 - Math.abs(u), 2);
    if (shape === 'scalloped') return 1 + 0.12 * Math.abs(Math.cos(TAU * u));
    if (shape === 'dented') return 1 - 0.2 * Math.pow(1 - Math.abs(u), 3);
    return 1;
  };
  const SHAPES = ['round', 'pointed', 'scalloped', 'dented'];

  const hash2 = (x, y, seed) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed | 0) + 17, 2147483629);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) % 100003) / 100003;
  };

  // Points of one base-curve arc of radius r about (cx, cy), fanned toward `dir` (default up, -90 deg) across `sweep`.
  const arcPoints = (cx, cy, r, sweep, shape, dir = -Math.PI / 2) => {
    const n = Math.max(10, Math.ceil((r * sweep) / ARC_STEP_MM));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1;
      const a = dir + (u * sweep) / 2;
      const rr = r * baseRadius(shape, u);
      pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
    }
    return pts;
  };

  // Budget check shared by generate() and the panel hint: the raised tile size and the message naming the control.
  const budgetFor = (p, tileSize, width, height) => {
    if (p.mode === 'hexFan') {
      const want = estimateThreads({ ...p, tileSize }, width, height);
      if (want > MAX_THREADS * 1.4) {
        const size = tileSize * Math.sqrt(want / (MAX_THREADS * 1.4));
        return {
          tileSize: size,
          notice: {
            control: 'tileSize',
            message: `Scale Tessellation would draw about ${Math.round(want)} threads; tile size raised to ${size.toFixed(0)} mm. Raise Tile Size or lower Threads per Fan.`,
          },
        };
      }
      return { tileSize, notice: null };
    }
    const want = estimateTiles({ ...p, tileSize }, width, height);
    if (want > MAX_TILES * 1.8) {
      const size = tileSize * Math.sqrt(want / (MAX_TILES * 1.8));
      return {
        tileSize: size,
        notice: { control: 'tileSize', message: `Scale Tessellation would lay ${want} tiles; tile size raised to ${size.toFixed(0)} mm. Raise Tile Size.` },
      };
    }
    return { tileSize, notice: null };
  };
  const noticeForParams = (p = {}) => budgetFor(p || {}, clamp(num((p || {}).tileSize, 22), 4, 120), 297, 210).notice;

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const PB = Vectura.PathBoolean;
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const x0 = inset;
    const y0 = inset;
    const x1 = width - inset;
    const y1 = height - inset;
    const rect = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const mode = ['scales', 'fans', 'hexFan'].includes(p.mode) ? p.mode : 'scales';
    let tileSize = clamp(num(p.tileSize, 22), 4, 120);
    const stagger = clamp(num(p.rowStagger, 0.5), 0, 1);
    const arcs = Math.round(clamp(num(p.arcsPerTile, 5), 1, 10));
    const sweep = clamp(num(p.fanSweep, 180), 40, 360) * DEG;
    const shape = SHAPES.includes(p.baseCurve) ? p.baseCurve : 'round';
    // w4-creative: fan direction, seeded per-cell size / turn jitter, arc spacing curve.
    const fanAngle = num(p.fanAngle, 0) * DEG;
    const sizeJitter = clamp(num(p.sizeJitter, 0), 0, 0.8);
    const angleJitter = clamp(num(p.angleJitter, 0), 0, 90) * DEG;
    const ringGrowth = clamp(num(p.ringGrowth, 1), 0.3, 3);
    const jitterSeed = Math.round(num(p.seed, 0));
    const order = ['topDown', 'bottomUp', 'off'].includes(p.occlusionOrder) ? p.occlusionOrder : 'topDown';
    const dotRing = Boolean(p.dotRing);
    const dotSize = clamp(num(p.dotSize, 0.7), 0.2, 3);
    const penCycle = Math.round(clamp(num(p.penCycle, 1), 1, 4));
    const erosion = clamp(num(p.erosion, 0), 0, 1);
    const erosionAngle = num(p.erosionAngle, 90) * DEG;
    const erosionNoise = clamp(num(p.erosionNoise, 0.5), 0, 1);

    const budget = budgetFor({ ...p, mode }, tileSize, width, height);
    tileSize = budget.tileSize;
    const notice = budget.notice;

    // Erosion: a gradient across the page, perturbed by the shared Noise Rack, decides which tiles drop.
    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = erosion > 0 && noiseLayers.length && NoiseRack && noise ? NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 1), 0) || 1;
    const noiseAt = (x, y) => {
      if (!rack) return 0;
      let combined;
      const meta = { worldX: x, worldY: y };
      for (let i = 0; i < noiseLayers.length; i++) {
        const layer = noiseLayers[i];
        const v = rack.sampleScalar(x, y, layer, meta) * (layer.amplitude ?? 1);
        combined = combined === undefined ? v : NoiseRack.combineBlend({ combined, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
      }
      return clamp((combined ?? 0) / maxAmp, -1, 1);
    };
    const gdx = Math.cos(erosionAngle);
    const gdy = Math.sin(erosionAngle);
    const projs = rect.map((c) => c.x * gdx + c.y * gdy);
    const pMin = Math.min(...projs);
    const pMax = Math.max(...projs);
    const eroded = (cx, cy) => {
      if (!(erosion > 0)) return false;
      const g = (cx * gdx + cy * gdy - pMin) / Math.max(1e-6, pMax - pMin);
      const field = g + noiseAt(cx, cy) * erosionNoise * 0.5;
      return field > 1 - erosion;
    };

    const pens = penCycle > 1 ? resolvePens() : [];
    const penFor = (index) => (pens.length > 1 ? pens[((index % penCycle) + penCycle) % penCycle % pens.length].id : null);
    const stamp = (path, meta, index) => {
      const penId = penFor(index);
      path.meta = { algorithm: 'scaleTess', ...meta };
      if (penId) path.meta.penId = penId;
      return path;
    };

    const paths = [];

    if (mode === 'hexFan') {
      const R = tileSize / 2;
      const hexW = Math.sqrt(3) * R;
      const rowStep = 1.5 * R;
      const threads = Math.round(clamp(num(p.threads, 14), 3, 60));
      const fans = Math.round(clamp(num(p.fansPerTile, 1), 1, 3));
      const turnStep = Math.round(num(p.fanTurn, 60) / 60);
      const rows = Math.ceil((y1 - y0) / rowStep) + 3;
      const cols = Math.ceil((x1 - x0) / hexW) + 3;
      for (let r = -1; r < rows; r++) {
        for (let c = -1; c < cols; c++) {
          const cx = x0 + c * hexW + (((r % 2) + 2) % 2) * hexW * stagger;
          const cy = y0 + r * rowStep;
          if (eroded(cx, cy)) continue;
          const verts = [];
          for (let j = 0; j < 6; j++) {
            const a = -Math.PI / 2 + (j * TAU) / 6;
            verts.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R });
          }
          const tileIndex = c + r * 2;
          const corner0 = (((tileIndex * turnStep) % 6) + 6) % 6;
          const corners = fans === 1 ? [corner0] : fans === 2 ? [corner0, (corner0 + 3) % 6] : [corner0, (corner0 + 2) % 6, (corner0 + 4) % 6];
          corners.forEach((corner, fanIndex) => {
            const P = verts[corner];
            const A = verts[(corner + 1) % 6];
            const B = verts[(corner + 5) % 6];
            for (let i = 0; i <= threads; i++) {
              const t = i / threads;
              const a = { x: P.x + (A.x - P.x) * t, y: P.y + (A.y - P.y) * t };
              const b = { x: P.x + (B.x - P.x) * (1 - t), y: P.y + (B.y - P.y) * (1 - t) };
              if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) continue;
              // Clip to the page: threads wholly outside are skipped, crossing ones are cut.
              const pieces = PB ? PB.segmentPathByPolygons([a, b], [rect], { invert: true }) : [[a, b]];
              pieces.forEach((piece) => {
                if (piece.length < 2) return;
                paths.push(stamp(piece, { straight: true, kind: 'thread' }, tileIndex + fanIndex));
              });
            }
          });
        }
      }
      if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
      return paths;
    }

    // Scales / Fans: lattice of cells painted in order.
    const R = tileSize / 2;
    const rowStep = R * 0.5;
    const ribs = mode === 'fans' ? Math.round(clamp(num(p.fanRibs, 6), 0, 16)) : 0;
    const dotCount = Math.round(clamp(num(p.dotCount, 18), 4, 60));
    const dotGap = dotSize * 2.2;
    const margin = dotRing ? dotGap + dotSize : 0;
    // Turned or jittered cells can reach past the plain upward fan: widen the cull box and the overlap reach.
    const turned = fanAngle !== 0 || angleJitter > 0 || sizeJitter > 0;
    const cullR = turned ? R * (1 + sizeJitter * 0.5) * 1.3 : R;
    const rows = Math.ceil((y1 - y0) / rowStep) + 4;
    const cols = Math.ceil((x1 - x0) / tileSize) + 3;
    const cells = [];
    for (let r = turned ? -6 : -2; r < rows; r++) {
      for (let c = turned ? -3 : -2; c < cols + (turned ? 1 : 0); c++) {
        const cx = x0 + c * tileSize + (((r % 2) + 2) % 2) * tileSize * stagger;
        const cy = y0 + r * rowStep;
        if (cullR === R) {
          if (cy - R - margin > y1 || cy + R < y0 || cx + R + margin < x0 || cx - R - margin > x1) continue;
        } else if (cy - cullR - margin > y1 || cy + cullR + margin < y0 || cx + cullR + margin < x0 || cx - cullR - margin > x1) continue;
        if (eroded(cx, cy)) continue;
        cells.push({ cx, cy, r, c });
      }
    }
    // Paint order: later cells hide earlier ones.
    cells.sort((a, b) => (a.r - b.r) || (a.c - b.c));
    if (order === 'bottomUp') cells.reverse();

    const bboxOf = (pts) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i];
        if (q.x < minX) minX = q.x;
        if (q.x > maxX) maxX = q.x;
        if (q.y < minY) minY = q.y;
        if (q.y > maxY) maxY = q.y;
      }
      return { minX, minY, maxX, maxY };
    };
    const boxesOverlap = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
    const lines = cells.map((cell, index) => {
      const set = [];
      const Rc = sizeJitter > 0 ? R * (1 + sizeJitter * (hash2(cell.c, cell.r, jitterSeed) * 2 - 1) * 0.5) : R;
      const dir = -Math.PI / 2 + fanAngle + (angleJitter > 0 ? angleJitter * (hash2(cell.c, cell.r, jitterSeed + 7919) * 2 - 1) : 0);
      const ringR = (k) => (ringGrowth === 1 ? (Rc * k) / arcs : Rc * Math.pow(k / arcs, ringGrowth));
      for (let k = 1; k <= arcs; k++) {
        set.push({ pts: arcPoints(cell.cx, cell.cy, ringR(k), sweep, shape, dir), meta: { kind: 'arc', ring: k } });
      }
      if (ribs > 0) {
        const inner = ringR(1);
        for (let k = 0; k < ribs; k++) {
          const u = ribs === 1 ? 0 : (k / (ribs - 1)) * 2 - 1;
          const a = dir + (u * sweep) / 2;
          const m = baseRadius(shape, u);
          set.push({
            pts: [
              { x: cell.cx + Math.cos(a) * inner * m, y: cell.cy + Math.sin(a) * inner * m },
              { x: cell.cx + Math.cos(a) * Rc * m, y: cell.cy + Math.sin(a) * Rc * m },
            ],
            meta: { kind: 'rib', straight: true },
          });
        }
      }
      if (dotRing) {
        const dotR = Rc + dotGap;
        for (let k = 0; k < dotCount; k++) {
          const u = dotCount === 1 ? 0 : (k / (dotCount - 1)) * 2 - 1;
          const a = dir + (u * sweep) / 2;
          const m = baseRadius(shape, u);
          const dx = cell.cx + Math.cos(a) * dotR * m;
          const dy = cell.cy + Math.sin(a) * dotR * m;
          const ring = [];
          const segs = 14;
          for (let s = 0; s <= segs; s++) ring.push({ x: dx + Math.cos((s / segs) * TAU) * dotSize, y: dy + Math.sin((s / segs) * TAU) * dotSize });
          set.push({ pts: ring, meta: { kind: 'dot', closed: true }, center: { x: dx, y: dy } });
        }
      }
      // Occluder: the outer arc closed back through the center (full disc past 350 degrees).
      const outer = arcPoints(cell.cx, cell.cy, Rc, sweep, shape, dir);
      const poly = sweep >= 350 * DEG ? outer : [...outer, { x: cell.cx, y: cell.cy }];
      return { cell, index, set, poly, box: bboxOf(poly) };
    });

    const reach = (turned ? cullR * 2 : tileSize) + margin * 2 + 1;
    // Spatial grid (bucket = reach): only cells within reach on both axes can overlap, and those
    // always sit in the 3x3 neighborhood. Tops are still applied to each cell in index order.
    const grid = new Map();
    const keyOf = (gx, gy) => gx * 100003 + gy;
    for (let j = 0; j < lines.length && order !== 'off' && PB; j++) {
      const top = lines[j];
      const gx = Math.floor(top.cell.cx / reach);
      const gy = Math.floor(top.cell.cy / reach);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(keyOf(gx + dx, gy + dy));
          if (!bucket) continue;
          for (let q = 0; q < bucket.length; q++) {
            const under = bucket[q];
            if (Math.abs(under.cell.cx - top.cell.cx) > reach || Math.abs(under.cell.cy - top.cell.cy) > reach) continue;
            const next = [];
            under.set.forEach((item) => {
              if (item.meta.kind === 'dot') {
                if (!PB.pointInPolygon(item.center, PB.closePolygonIfNeeded(top.poly))) next.push(item);
                return;
              }
              // A path whose box misses the occluder's box cannot be clipped by it.
              if (!boxesOverlap(bboxOf(item.pts), top.box)) {
                next.push(item);
                return;
              }
              PB.segmentPathByPolygons(item.pts, [top.poly]).forEach((piece) => next.push({ pts: piece, meta: item.meta }));
            });
            under.set = next;
          }
        }
      }
      const own = keyOf(gx, gy);
      if (!grid.has(own)) grid.set(own, []);
      grid.get(own).push(top);
    }

    lines.forEach((entry) => {
      entry.set.forEach((item) => {
        const ib = bboxOf(item.pts);
        const inside = ib.minX >= x0 && ib.maxX <= x1 && ib.minY >= y0 && ib.maxY <= y1;
        const pieces = PB && !inside ? PB.segmentPathByPolygons(item.pts, [rect], { invert: true }) : [item.pts];
        pieces.forEach((piece) => {
          if (piece.length < 2) return;
          const out = piece.map((pt) => ({ x: pt.x, y: pt.y }));
          const uncut = pieces.length === 1 && piece.length === item.pts.length;
          paths.push(stamp(out, item.meta.kind === 'dot' ? (uncut ? { kind: 'dot', closed: true } : { kind: 'dot' }) : item.meta, entry.cell.c + entry.cell.r));
        });
      });
    });

    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.ScaleTessMath = { estimateTiles, estimateThreads, MAX_TILES, MAX_THREADS };
  window.Vectura.AlgorithmRegistry.scaleTess = {
    generate,
    noticeForParams,
    formula: (p = {}) =>
      p.mode === 'hexFan'
        ? `Hex tiles of ${num(p.tileSize, 22)} mm, each a fan of ${Math.round(num(p.threads, 14))} straight threads between two edges.`
        : `Staggered cells of ${num(p.tileSize, 22)} mm, each ${Math.round(num(p.arcsPerTile, 5))} concentric arcs; each cell hides its neighbors behind it.`,
  };
})();
