/**
 * reactionDiffusion algorithm: "Reaction Diffusion" (w3-gen-a).
 *
 * A Gray-Scott two-chemical simulation (U feeds V, V eats U and kills itself) on a grid that is masked
 * to a container (circle, rectangle or the page margin). Chemical V starts as a few seed blobs inside
 * the container and grows into coral, maze, spots or dividing cells depending on Feed and Kill.
 * "Iterations" is the moment you keep: the same seed at iteration 800 and at 3000 are two frames of one
 * growth. Output is the V = Level iso-contour (marching squares), chained into polylines.
 *
 * Cost control. The grid is capped (Resolution) and the run is capped (cell-updates budget); when the cap
 * trips, `noticeForParams` names the slider to move. Large runs go to a Web Worker (the step function is
 * serialised into the worker, so main thread and worker share one body). While the worker runs, the layer
 * shows a short preview and re-generates when the full field arrives; where Workers do not exist (tests,
 * old browsers) the full run happens on the main thread.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const MAX_RESOLUTION = 300;
  const MAX_ITERATIONS = 12000;
  const MAX_WORK = 3e8; // cell-updates (cells x iterations), main thread or worker
  const WORKER_THRESHOLD = 6e6; // above this, use a worker when one exists
  const PREVIEW_WORK = 3e6;
  const MAX_PATHS = 6000;

  // Feed / Kill pairs (Pearson 1993, Karl Sims' tuning).
  const PATTERNS = {
    coral: { feed: 0.0545, kill: 0.062 },
    maze: { feed: 0.029, kill: 0.057 },
    spots: { feed: 0.025, kill: 0.06 },
    cells: { feed: 0.0367, kill: 0.0649 },
  };

  /**
   * Gray-Scott integration. Self-contained on purpose: it is serialised with toString() into a Worker.
   * Cells outside `mask` are inert (zero-flux), so patterns bounce off the container wall.
   * args: { gw, gh, mask, seeds: [[cx, cy, r], ...], feed, kill, iterations }
   * returns Float32Array (gw*gh) of chemical V.
   */
  function runGrayScott(args) {
    const gw = args.gw; const gh = args.gh; const mask = args.mask;
    const n = gw * gh;
    let u = new Float32Array(n).fill(1);
    let v = new Float32Array(n);
    let u2 = new Float32Array(n);
    let v2 = new Float32Array(n);
    let rs = (args.rngSeed | 0) + 12345;
    for (let s = 0; s < args.seeds.length; s++) {
      const cx = args.seeds[s][0]; const cy = args.seeds[s][1]; const r = args.seeds[s][2];
      const x0 = Math.max(0, Math.floor(cx - r * 1.4)); const x1 = Math.min(gw - 1, Math.ceil(cx + r * 1.4));
      const y0 = Math.max(0, Math.floor(cy - r * 1.4)); const y1 = Math.min(gh - 1, Math.ceil(cy + r * 1.4));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!mask[y * gw + x]) continue;
          const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          // Ragged edge: a perfect disc grows into a perfect ring, so jitter the radius per cell.
          rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
          const rr = r * (0.7 + 0.6 * (rs / 4294967296));
          if (d2 <= rr * rr) { u[y * gw + x] = 0.5; v[y * gw + x] = 1; }
        }
      }
    }
    // Interior cells (in the mask, all 8 neighbours in it too) skip the zero-flux wall lookups: there each
    // lookup picks the neighbour, so the fast path gives the same numbers in the same order. Most of the grid
    // is interior, and the 8 per-cell branches were most of the cost (worse under coverage instrumentation).
    const inner = new Uint8Array(n);
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const i = y * gw + x;
        if (mask[i] && mask[i - 1] && mask[i + 1] && mask[i - gw] && mask[i + gw]
          && mask[i - gw - 1] && mask[i - gw + 1] && mask[i + gw - 1] && mask[i + gw + 1]) inner[i] = 1;
      }
    }
    const du = 1.0; const dv = 0.5; const F = args.feed; const K = args.kill;
    const iters = args.iterations;
    // Optional (w4-creative): per-cell feed / kill maps and anisotropic diffusion. Without them the
    // original loop below runs unchanged.
    const fMap = args.feedMap || null; const kMap = args.killMap || null;
    const an = Number(args.aniso) || 0;
    if (fMap || kMap || an) {
      const ang = ((Number(args.anisoAngle) || 0) * Math.PI) / 180;
      const c2 = Math.cos(2 * ang); const s2 = Math.sin(2 * ang);
      // Neighbour weights still sum to 1; the axis pair gets more, the cross pair less.
      const wh = 0.2 * (1 + an * c2); const wv = 0.2 * (1 - an * c2);
      const wd = 0.05 * (1 + an * s2); const wa = 0.05 * (1 - an * s2);
      for (let it = 0; it < iters; it++) {
        for (let y = 1; y < gh - 1; y++) {
          const row = y * gw;
          for (let x = 1; x < gw - 1; x++) {
            const i = row + x;
            let a = i - 1; let b = i + 1; let c = i - gw; let d = i + gw;
            let e = i - gw - 1; let f = i - gw + 1; let g = i + gw - 1; let h = i + gw + 1;
            if (!inner[i]) {
              if (!mask[i]) { u2[i] = u[i]; v2[i] = v[i]; continue; }
              if (!mask[a]) a = i; if (!mask[b]) b = i; if (!mask[c]) c = i; if (!mask[d]) d = i;
              if (!mask[e]) e = i; if (!mask[f]) f = i; if (!mask[g]) g = i; if (!mask[h]) h = i;
            }
            const uc = u[i]; const vc = v[i];
            const lu = wh * (u[a] + u[b]) + wv * (u[c] + u[d]) + wd * (u[e] + u[h]) + wa * (u[f] + u[g]) - uc;
            const lv = wh * (v[a] + v[b]) + wv * (v[c] + v[d]) + wd * (v[e] + v[h]) + wa * (v[f] + v[g]) - vc;
            const Fi = fMap ? fMap[i] : F; const Ki = kMap ? kMap[i] : K;
            const uvv = uc * vc * vc;
            let nu = uc + du * lu - uvv + Fi * (1 - uc);
            let nv = vc + dv * lv + uvv - (Ki + Fi) * vc;
            if (nu < 0) nu = 0; else if (nu > 1) nu = 1;
            if (nv < 0) nv = 0; else if (nv > 1) nv = 1;
            u2[i] = nu; v2[i] = nv;
          }
        }
        let t = u; u = u2; u2 = t;
        t = v; v = v2; v2 = t;
      }
      return v;
    }
    for (let it = 0; it < iters; it++) {
      for (let y = 1; y < gh - 1; y++) {
        const row = y * gw;
        for (let x = 1; x < gw - 1; x++) {
          const i = row + x;
          let a = i - 1; let b = i + 1; let c = i - gw; let d = i + gw;
          let e = i - gw - 1; let f = i - gw + 1; let g = i + gw - 1; let h = i + gw + 1;
          if (!inner[i]) {
            if (!mask[i]) { u2[i] = u[i]; v2[i] = v[i]; continue; }
            // Zero-flux walls: a masked-out neighbour counts as the centre value.
            if (!mask[a]) a = i; if (!mask[b]) b = i; if (!mask[c]) c = i; if (!mask[d]) d = i;
            if (!mask[e]) e = i; if (!mask[f]) f = i; if (!mask[g]) g = i; if (!mask[h]) h = i;
          }
          const uc = u[i]; const vc = v[i];
          const lu = 0.2 * (u[a] + u[b] + u[c] + u[d]) + 0.05 * (u[e] + u[f] + u[g] + u[h]) - uc;
          const lv = 0.2 * (v[a] + v[b] + v[c] + v[d]) + 0.05 * (v[e] + v[f] + v[g] + v[h]) - vc;
          const uvv = uc * vc * vc;
          let nu = uc + du * lu - uvv + F * (1 - uc);
          let nv = vc + dv * lv + uvv - (K + F) * vc;
          if (nu < 0) nu = 0; else if (nu > 1) nu = 1;
          if (nv < 0) nv = 0; else if (nv > 1) nv = 1;
          u2[i] = nu; v2[i] = nv;
        }
      }
      let t = u; u = u2; u2 = t;
      t = v; v = v2; v2 = t;
    }
    return v;
  }

  const normalize = (p) => {
    const named = PATTERNS[p.pattern];
    return {
      pattern: named ? p.pattern : 'custom',
      feed: named ? named.feed : clamp(finite(p.feed, 0.0545), 0.01, 0.1),
      kill: named ? named.kill : clamp(finite(p.kill, 0.062), 0.04, 0.075),
      resolution: clamp(Math.round(finite(p.resolution, 160)), 30, MAX_RESOLUTION),
      iterations: clamp(Math.round(finite(p.iterations, 5000)), 0, MAX_ITERATIONS),
      level: clamp(finite(p.level, 0.22), 0.05, 0.6),
      container: ['circle', 'rectangle', 'margin', 'hexagon', 'ring'].includes(p.container) ? p.container : 'circle',
      containerSize: clamp(finite(p.containerSize, 90), 20, 100),
      seedMode: ['center', 'scatter', 'ring', 'line', 'grid'].includes(p.seedMode) ? p.seedMode : 'scatter',
      seedCount: clamp(Math.round(finite(p.seedCount, 8)), 1, 60),
      seedSize: clamp(finite(p.seedSize, 3), 1, 20),
      seed: Math.round(finite(p.seed, 1)),
      // w4-creative: each default reproduces the previous growth exactly.
      gradient: ['none', 'linear', 'radial'].includes(p.gradient) ? p.gradient : 'none',
      gradientTo: PATTERNS[p.gradientTo] ? p.gradientTo : 'maze',
      gradientAngle: finite(p.gradientAngle, 90),
      anisotropy: clamp(finite(p.anisotropy, 0), 0, 0.6),
      anisoAngle: finite(p.anisoAngle, 0),
      contourLevels: clamp(Math.round(finite(p.contourLevels, 1)), 1, 6),
      levelSpread: clamp(finite(p.levelSpread, 0.1), 0.02, 0.3),
    };
  };

  const resolveContainer = (cfg, bounds) => {
    const m = finite(bounds.m, 0);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const cx = m + dW / 2; const cy = m + dH / 2;
    const k = cfg.containerSize / 100;
    let w; let h;
    const round = ['circle', 'hexagon', 'ring'].includes(cfg.container);
    if (round) { w = h = Math.min(dW, dH) * k; }
    else if (cfg.container === 'rectangle') { w = dW * k; h = dH * k; }
    else { w = dW; h = dH; }
    return {
      cx, cy, x0: cx - w / 2, y0: cy - h / 2, w, h,
      circle: cfg.container === 'circle' || cfg.container === 'ring',
      hexagon: cfg.container === 'hexagon',
      hole: cfg.container === 'ring' ? RING_HOLE : 0,
    };
  };

  const RING_HOLE = 0.45; // inner radius of the Ring container, as a fraction of the outer radius
  const HEX_NORMALS = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
  const HEX_APOTHEM = Math.sqrt(3) / 2;

  // Feed / Kill per grid cell for the Gradient option: the pattern blends from Pattern to Gradient To.
  const buildFeedKillMaps = (cfg, setup) => {
    if (cfg.gradient === 'none') return null;
    const to = PATTERNS[cfg.gradientTo];
    const { gw, gh } = setup;
    const feedMap = new Float32Array(gw * gh);
    const killMap = new Float32Array(gw * gh);
    const cx = gw / 2; const cy = gh / 2;
    const a = (cfg.gradientAngle * Math.PI) / 180;
    const dx = Math.cos(a); const dy = Math.sin(a);
    const halfProj = Math.max(1e-6, (Math.abs(dx) * gw + Math.abs(dy) * gh) / 2);
    const R = Math.max(1e-6, Math.min(gw, gh) / 2);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const px = x + 0.5 - cx; const py = y + 0.5 - cy;
        const t = cfg.gradient === 'radial'
          ? clamp(Math.hypot(px, py) / R, 0, 1)
          : clamp(0.5 + (px * dx + py * dy) / (2 * halfProj), 0, 1);
        feedMap[y * gw + x] = cfg.feed + (to.feed - cfg.feed) * t;
        killMap[y * gw + x] = cfg.kill + (to.kill - cfg.kill) * t;
      }
    }
    return { feedMap, killMap };
  };

  // Grid + mask + seed blobs for a configuration. Pure and deterministic.
  // Grid cell (x, y) is centred at (ox + (x + 0.5) * cell, oy + (y + 0.5) * cell) in mm.
  const buildSetup = (cfg, bounds) => {
    const box = resolveContainer(cfg, bounds);
    const cell = Math.max(box.w, box.h) / cfg.resolution;
    const gw = Math.max(8, Math.ceil(box.w / cell) + 2); // +2: inert border so contours close
    const gh = Math.max(8, Math.ceil(box.h / cell) + 2);
    const ox = box.cx - (gw * cell) / 2;
    const oy = box.cy - (gh * cell) / 2;
    const mask = new Uint8Array(gw * gh);
    const cxg = gw / 2; const cyg = gh / 2;
    const rx = box.w / cell / 2; const ry = box.h / cell / 2;
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        if (box.circle) {
          const dx = (x + 0.5 - cxg) / rx; const dy = (y + 0.5 - cyg) / ry;
          if (dx * dx + dy * dy > 1) continue;
          if (box.hole && dx * dx + dy * dy < box.hole * box.hole) continue;
        } else if (box.hexagon) {
          // Pointy-top hexagon inscribed in the container circle (apothem = cos 30 deg).
          const dx = (x + 0.5 - cxg) / rx; const dy = (y + 0.5 - cyg) / ry;
          if (HEX_NORMALS.some(([nx, ny]) => dx * nx + dy * ny > HEX_APOTHEM)) continue;
        } else if (Math.abs(x + 0.5 - cxg) > rx || Math.abs(y + 0.5 - cyg) > ry) continue;
        mask[y * gw + x] = 1;
      }
    }
    const rng = new Vectura.SeededRNG(cfg.seed * 6151 + 29);
    const seeds = [];
    const sr = cfg.seedSize;
    if (cfg.seedMode === 'center') seeds.push([cxg, cyg, sr]);
    else if (cfg.seedMode === 'line') {
      // Seed Count horizontal lines of overlapping blobs, evenly spaced over the container height.
      const span = rx * 0.9;
      const step = Math.max(1, sr);
      for (let l = 0; l < cfg.seedCount; l++) {
        const ly = cyg + ((l + 0.5) / cfg.seedCount - 0.5) * ry * 1.6;
        for (let sx = -span; sx <= span; sx += step) seeds.push([cxg + sx, ly, sr]);
      }
    } else if (cfg.seedMode === 'grid') {
      // A square lattice of about Seed Count blobs across the container.
      const side = Math.max(1, Math.round(Math.sqrt(cfg.seedCount)));
      for (let gy = 0; gy < side; gy++) {
        for (let gx = 0; gx < side; gx++) {
          seeds.push([cxg + ((gx + 0.5) / side - 0.5) * rx * 1.6, cyg + ((gy + 0.5) / side - 0.5) * ry * 1.6, sr]);
        }
      }
    }
    else if (cfg.seedMode === 'ring') {
      const rr = Math.max(0, Math.min(rx, ry) * 0.55);
      for (let i = 0; i < cfg.seedCount; i++) {
        const a = (i / cfg.seedCount) * Math.PI * 2;
        seeds.push([cxg + Math.cos(a) * rr, cyg + Math.sin(a) * rr, sr]);
      }
    } else {
      for (let i = 0; i < cfg.seedCount; i++) {
        let tries = 0; let sx; let sy;
        do {
          sx = 1 + rng.nextFloat() * (gw - 2); sy = 1 + rng.nextFloat() * (gh - 2); tries++;
        } while (tries < 40 && !mask[Math.floor(sy) * gw + Math.floor(sx)]);
        seeds.push([sx, sy, sr]);
      }
    }
    return { gw, gh, mask, seeds, cell, box, ox, oy };
  };

  // Chain marching-squares segments of field at `level` into polylines in mm.
  const contours = (field, gw, gh, level, cell, x0, y0) => {
    const N = gw * gh;
    const segA = []; const segB = [];
    const at = (x, y) => field[y * gw + x];
    const H = (x, y) => y * gw + x;
    const Vv = (x, y) => N + y * gw + x;
    for (let y = 0; y < gh - 1; y++) {
      for (let x = 0; x < gw - 1; x++) {
        const tl = at(x, y) > level; const tr = at(x + 1, y) > level;
        const br = at(x + 1, y + 1) > level; const bl = at(x, y + 1) > level;
        const idx = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const top = H(x, y); const bottom = H(x, y + 1); const left = Vv(x, y); const right = Vv(x + 1, y);
        const push = (a, b) => { segA.push(a); segB.push(b); };
        switch (idx) {
          case 1: push(left, bottom); break;
          case 2: push(bottom, right); break;
          case 3: push(left, right); break;
          case 4: push(top, right); break;
          case 5: {
            const centre = (at(x, y) + at(x + 1, y) + at(x + 1, y + 1) + at(x, y + 1)) / 4 > level;
            if (centre) { push(top, left); push(right, bottom); } else { push(top, right); push(left, bottom); }
            break;
          }
          case 6: push(top, bottom); break;
          case 7: push(top, left); break;
          case 8: push(top, left); break;
          case 9: push(top, bottom); break;
          case 10: {
            const centre = (at(x, y) + at(x + 1, y) + at(x + 1, y + 1) + at(x, y + 1)) / 4 > level;
            if (centre) { push(top, right); push(left, bottom); } else { push(top, left); push(right, bottom); }
            break;
          }
          case 11: push(top, right); break;
          case 12: push(left, right); break;
          case 13: push(bottom, right); break;
          case 14: push(left, bottom); break;
          default: break;
        }
      }
    }
    const adj = new Map();
    const link = (e, s) => { const l = adj.get(e); if (l) l.push(s); else adj.set(e, [s]); };
    for (let s = 0; s < segA.length; s++) { link(segA[s], s); link(segB[s], s); }
    const point = (e) => {
      if (e < N) {
        const x = e % gw; const y = (e - x) / gw;
        const a = at(x, y); const b = at(x + 1, y);
        const t = (level - a) / ((b - a) || 1e-9);
        return { x: x0 + (x + 0.5 + t) * cell, y: y0 + (y + 0.5) * cell };
      }
      const k = e - N; const x = k % gw; const y = (k - x) / gw;
      const a = at(x, y); const b = at(x, y + 1);
      const t = (level - a) / ((b - a) || 1e-9);
      return { x: x0 + (x + 0.5) * cell, y: y0 + (y + 0.5 + t) * cell };
    };
    const other = (s, e) => (segA[s] === e ? segB[s] : segA[s]);
    const used = new Uint8Array(segA.length);
    const out = [];
    for (let s0 = 0; s0 < segA.length; s0++) {
      if (used[s0]) continue;
      used[s0] = 1;
      const edges = [segA[s0], segB[s0]];
      let closed = false;
      let cur = s0; let e = segB[s0];
      for (;;) {
        const next = (adj.get(e) || []).find((q) => q !== cur && !used[q]);
        if (next === undefined) { closed = e === edges[0]; break; }
        used[next] = 1; e = other(next, e); cur = next; edges.push(e);
        if (e === edges[0]) { closed = true; break; }
      }
      if (!closed) {
        cur = s0; e = segA[s0];
        for (;;) {
          const next = (adj.get(e) || []).find((q) => q !== cur && !used[q]);
          if (next === undefined) break;
          used[next] = 1; e = other(next, e); cur = next; edges.unshift(e);
        }
      }
      if (edges.length < 3) continue;
      const pts = edges.map(point);
      if (closed) {
        pts[pts.length - 1] = { x: pts[0].x, y: pts[0].y };
      }
      pts.meta = closed ? { closed: true } : {};
      out.push(pts);
    }
    return out;
  };

  const effectiveIterations = (cfg, setup) => {
    const cells = setup.gw * setup.gh;
    const cap = Math.floor(MAX_WORK / cells);
    return { iterations: Math.min(cfg.iterations, cap), capped: cfg.iterations > cap, cap };
  };

  const buildNotice = (cfg, info, pathCount, isPending) => {
    if (isPending) {
      return { severity: 'info', controls: ['iterations'], message: 'Computing the full growth in the background. A short preview shows until it arrives.' };
    }
    if (info && info.capped) {
      return {
        severity: 'warn', controls: ['iterations', 'resolution'],
        message: `Work budget reached: growth stopped at ${fmt(info.iterations)} of ${fmt(cfg.iterations)} iterations. Lower Iterations or Resolution to remove this limit.`,
      };
    }
    if (pathCount > MAX_PATHS) {
      return {
        severity: 'warn', controls: ['resolution', 'level'],
        message: `Path budget reached: ${fmt(pathCount)} contours, kept the ${fmt(MAX_PATHS)} longest. Lower Resolution or raise Level to remove this limit.`,
      };
    }
    return null;
  };

  // --- field cache + worker -------------------------------------------------------------------
  const fieldCache = new Map(); // key -> Float32Array
  const pendingKeys = new Set();
  const noticeCache = new Map();
  const simKey = (cfg, bounds) => JSON.stringify([
    bounds && bounds.width, bounds && bounds.height, bounds && bounds.m,
    cfg.container, cfg.containerSize, cfg.resolution, cfg.feed, cfg.kill, cfg.iterations,
    cfg.seedMode, cfg.seedCount, cfg.seedSize, cfg.seed,
    ...(cfg.gradient !== 'none' ? [cfg.gradient, cfg.gradientTo, cfg.gradientAngle] : []),
    ...(cfg.anisotropy ? [cfg.anisotropy, cfg.anisoAngle] : []),
  ]);
  const levelKey = (key, cfg) => JSON.stringify([key, cfg.level, cfg.contourLevels, cfg.levelSpread]);
  const remember = (key, field) => {
    fieldCache.set(key, field);
    if (fieldCache.size > 6) fieldCache.delete(fieldCache.keys().next().value);
  };

  const workerSource = () => `const runGrayScott = ${runGrayScott.toString()};\nself.onmessage = (e) => { const v = runGrayScott(e.data); self.postMessage(v, [v.buffer]); };`;

  const canUseWorker = () => typeof Worker === 'function' && typeof Blob === 'function'
    && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

  // Run a job in a worker; resolves with the field, rejects when the worker cannot start or fails.
  const runInWorker = (args, WorkerCtor) => new Promise((resolve, reject) => {
    let worker; let url;
    try {
      url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
      worker = new (WorkerCtor || Worker)(url);
    } catch (err) { reject(err); return; }
    const done = () => { try { worker.terminate(); URL.revokeObjectURL(url); } catch (e) { /* ignore */ } };
    worker.onmessage = (e) => { done(); resolve(e.data); };
    worker.onerror = (e) => { done(); reject(e); };
    worker.postMessage({ ...args, mask: args.mask.slice() });
  });

  const regenerateLayers = () => {
    const app = Vectura.appInstance || window.app;
    const engine = app && app.engine;
    if (!engine || !engine.layers) return;
    engine.layers.filter((l) => l.type === 'reactionDiffusion').forEach((l) => engine.generate(l.id));
    if (app.render) app.render();
  };

  const toPaths = (field, setup, cfg, p) => {
    let paths = contours(field, setup.gw, setup.gh, cfg.level, setup.cell, setup.ox, setup.oy);
    // Contour Levels: extra iso-lines above Level, Level Spread apart (nested bands like a topo map).
    for (let j = 1; j < cfg.contourLevels; j++) {
      const lv = cfg.level + j * cfg.levelSpread;
      if (lv >= 0.97) break;
      paths = paths.concat(contours(field, setup.gw, setup.gh, lv, setup.cell, setup.ox, setup.oy));
    }
    if (paths.length > MAX_PATHS) paths = paths.sort((a, b) => b.length - a.length).slice(0, MAX_PATHS);
    paths.forEach((path) => {
      path.meta = { ...(path.meta || {}), algorithm: 'reactionDiffusion', ...(p.curves === true ? {} : { straight: true }) };
    });
    return paths;
  };

  // runGrayScott arguments. The optional maps / anisotropy keys are present only when in use.
  const simArgs = (cfg, setup, iterations) => {
    const args = {
      gw: setup.gw, gh: setup.gh, mask: setup.mask, seeds: setup.seeds, rngSeed: cfg.seed, feed: cfg.feed, kill: cfg.kill, iterations,
    };
    const maps = buildFeedKillMaps(cfg, setup);
    if (maps) { args.feedMap = maps.feedMap; args.killMap = maps.killMap; }
    if (cfg.anisotropy) { args.aniso = cfg.anisotropy; args.anisoAngle = cfg.anisoAngle; }
    return args;
  };

  const simulate = (cfg, setup, iterations) => runGrayScott(simArgs(cfg, setup, iterations));

  function boundsFromApp() {
    const V = window.Vectura || {};
    const inst = V.appInstance || window.app;
    const profile = inst && inst.engine && inst.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  }

  window.Vectura.AlgorithmRegistry.reactionDiffusion = {
    generate: (p, rng, noise, bounds) => {
      const cfg = normalize(p);
      const setup = buildSetup(cfg, bounds);
      const info = effectiveIterations(cfg, setup);
      const key = simKey(cfg, bounds);
      const cells = setup.gw * setup.gh;
      let field = fieldCache.get(key);
      let isPending = false;
      if (!field) {
        if (cells * info.iterations > WORKER_THRESHOLD && canUseWorker()) {
          // Short preview now; the full field comes from the worker, then the layer regenerates.
          isPending = true;
          if (!pendingKeys.has(key)) {
            pendingKeys.add(key);
            runInWorker(simArgs(cfg, setup, info.iterations)).then(
              (v) => remember(key, v),
              () => remember(key, simulate(cfg, setup, info.iterations)), // main-thread fallback
            ).then(() => { pendingKeys.delete(key); regenerateLayers(); });
          }
          field = simulate(cfg, setup, Math.max(1, Math.min(info.iterations, Math.floor(PREVIEW_WORK / cells))));
        } else {
          field = simulate(cfg, setup, info.iterations);
          remember(key, field);
        }
      }
      const paths = toPaths(field, setup, cfg, p);
      noticeCache.set(levelKey(key, cfg), buildNotice(cfg, info, paths.length, isPending));
      if (noticeCache.size > 32) noticeCache.delete(noticeCache.keys().next().value);
      return paths;
    },
    noticeForParams: (p, bounds) => {
      const cfg = normalize(p || {});
      return noticeCache.get(levelKey(simKey(cfg, bounds || boundsFromApp()), cfg)) || null;
    },
    PATTERNS,
    MAX_WORK,
    MAX_RESOLUTION,
    WORKER_THRESHOLD,
    normalize,
    buildSetup,
    runGrayScott,
    workerSource,
    runInWorker,
    contours,
    effectiveIterations,
    formula: () => 'dU = Du*lap(U) - U*V^2 + F*(1-U)\ndV = Dv*lap(V) + U*V^2 - (F+k)*V',
  };
})();
