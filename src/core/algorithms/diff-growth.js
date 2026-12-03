/**
 * diffGrowth algorithm: "Differential Growth".
 *
 * A closed loop (or an open line) of nodes that folds like coral as it grows inside a boundary.
 * Each iteration every node feels three forces: attraction (a spring to its two neighbours that
 * holds the edge length near Spacing), alignment (a pull toward the midpoint of its neighbours,
 * which keeps the curve smooth) and repulsion (a push away from every other node within a radius,
 * found through a uniform spatial hash). Edges longer than the maximum edge length are split, so
 * the curve keeps lengthening and has to fold. Curl rotates the repulsion push, which makes the
 * folds spiral instead of bulge. The Noise Rack stack (last in the panel) modulates how strongly
 * each region repels, so growth is fast in some parts and slow in others.
 *
 * It is a simulation, so it is bounded twice: a node budget (Max Nodes) and a work budget
 * (neighbour tests). When either trips, growth stops early and `noticeForParams` names the slider
 * to move. Output is one path (the engine's Curves fit turns the dense samples into beziers).
 * The algorithm is listed in Vectura.HEAVY_ALGORITHMS, so it gets the Live / Generate switch.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;

  // Hard ceilings, independent of the sliders.
  const HARD_MAX_NODES = 12000;
  const MAX_WORK = 90e6; // neighbour tests across the whole run
  const NOISE_REFRESH = 8; // iterations between noise samples per node

  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const resolveBoundary = (p, bounds) => {
    const m = finite(bounds.m, 0);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const kind = ['circle', 'rectangle', 'margin'].includes(p.boundary) ? p.boundary : 'circle';
    const size = clamp(finite(p.boundarySize, 90), 20, 100) / 100;
    const cx = m + dW / 2;
    const cy = m + dH / 2;
    if (kind === 'margin') return { kind, cx, cy, x0: m, y0: m, x1: m + dW, y1: m + dH };
    if (kind === 'rectangle') {
      return { kind, cx, cy, x0: cx - (dW * size) / 2, y0: cy - (dH * size) / 2, x1: cx + (dW * size) / 2, y1: cy + (dH * size) / 2 };
    }
    const r = (Math.min(dW, dH) * size) / 2;
    return { kind, cx, cy, r, x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
  };

  const normalize = (p) => {
    const spacing = clamp(finite(p.spacing, 2), 0.4, 10);
    return {
      spacing,
      iterations: clamp(Math.round(finite(p.iterations, 350)), 1, 2000),
      maxNodes: clamp(Math.round(finite(p.maxNodes, 4000)), 100, HARD_MAX_NODES),
      attraction: clamp(finite(p.attraction, 0.5), 0, 1),
      repulsion: clamp(finite(p.repulsion, 0.6), 0, 2),
      growth: clamp(finite(p.growth, 2), 0, 10),
      alignment: clamp(finite(p.alignment, 0.3), 0, 1),
      curl: clamp(finite(p.curl, 0), -1, 1),
      startShape: p.startShape === 'line' ? 'line' : 'loop',
      startSize: clamp(finite(p.startSize, 12), 2, 100),
      noiseInfluence: clamp(finite(p.noiseInfluence, 0.5), 0, 1),
      seed: Math.round(finite(p.seed, 1)),
    };
  };

  const initialNodes = (cfg, bnd, rng) => {
    const s = cfg.spacing;
    const xs = [];
    const ys = [];
    const jitter = s * 0.06;
    if (cfg.startShape === 'line') {
      const half = Math.min(cfg.startSize / 2, (bnd.x1 - bnd.x0) / 2 - s);
      const n = Math.max(4, Math.round((half * 2) / s));
      for (let i = 0; i <= n; i++) {
        xs.push(bnd.cx - half + (2 * half * i) / n);
        ys.push(bnd.cy + (rng.nextFloat() - 0.5) * jitter * 2);
      }
    } else {
      const maxR = bnd.kind === 'circle' ? bnd.r - s : Math.min(bnd.x1 - bnd.x0, bnd.y1 - bnd.y0) / 2 - s;
      const r = clamp(cfg.startSize / 2, s, Math.max(s, maxR));
      const n = Math.max(12, Math.round((TAU * r) / s));
      const phase = rng.nextFloat() * TAU;
      for (let i = 0; i < n; i++) {
        const a = phase + (i / n) * TAU;
        const rr = r + (rng.nextFloat() - 0.5) * jitter * 2;
        xs.push(bnd.cx + Math.cos(a) * rr);
        ys.push(bnd.cy + Math.sin(a) * rr);
      }
    }
    return { xs, ys };
  };

  // Run the simulation. Returns { xs, ys, closed, iterationsRun, hitNodes, hitWork, work }.
  const simulate = (cfg, bnd, rng, modulator) => {
    const closed = cfg.startShape !== 'line';
    const s = cfg.spacing;
    const maxEdge = s * 1.5;
    const radius = s * 3;
    const r2 = radius * radius;
    const maxStep = s * 0.2;
    const k = cfg.attraction * 0.35;
    const a = cfg.alignment * 0.5;
    const rep = cfg.repulsion * s * 0.12;
    const cosC = Math.cos(cfg.curl * 1.1);
    const sinC = Math.sin(cfg.curl * 1.1);

    let { xs, ys } = initialNodes(cfg, bnd, rng);
    let n = xs.length;
    let mod = new Float64Array(n).fill(1);

    const gw = Math.max(1, Math.min(512, Math.ceil((bnd.x1 - bnd.x0) / radius) + 1));
    const gh = Math.max(1, Math.min(512, Math.ceil((bnd.y1 - bnd.y0) / radius) + 1));
    const cellCount = gw * gh;
    const cellStart = new Int32Array(cellCount + 1);
    let cellOf = new Int32Array(n);
    let order = new Int32Array(n);

    let fx = new Float64Array(n * 2);
    let fy = new Float64Array(n * 2);
    let work = 0;
    let hitNodes = false;
    let hitWork = false;
    let iterationsRun = 0;

    const project = (i) => {
      if (bnd.kind === 'circle') {
        const dx = xs[i] - bnd.cx;
        const dy = ys[i] - bnd.cy;
        const d = Math.hypot(dx, dy);
        const lim = bnd.r - s * 0.25;
        if (d > lim) { xs[i] = bnd.cx + (dx / d) * lim; ys[i] = bnd.cy + (dy / d) * lim; }
      } else {
        const pad = s * 0.25;
        xs[i] = clamp(xs[i], bnd.x0 + pad, bnd.x1 - pad);
        ys[i] = clamp(ys[i], bnd.y0 + pad, bnd.y1 - pad);
      }
    };

    for (let it = 0; it < cfg.iterations; it++) {
      if (work > MAX_WORK) { hitWork = true; break; }
      iterationsRun = it + 1;

      if (modulator && it % NOISE_REFRESH === 0) {
        for (let i = 0; i < n; i++) mod[i] = modulator(xs[i], ys[i]);
      }

      // Spatial hash (counting sort of node indices by cell).
      cellStart.fill(0);
      if (cellOf.length < n) { cellOf = new Int32Array(n * 2); order = new Int32Array(n * 2); }
      for (let i = 0; i < n; i++) {
        const cx = clamp(Math.floor((xs[i] - bnd.x0) / radius), 0, gw - 1);
        const cy = clamp(Math.floor((ys[i] - bnd.y0) / radius), 0, gh - 1);
        const c = cy * gw + cx;
        cellOf[i] = c;
        cellStart[c + 1]++;
      }
      for (let c = 0; c < cellCount; c++) cellStart[c + 1] += cellStart[c];
      const fill = cellStart.slice(0, cellCount);
      for (let i = 0; i < n; i++) order[fill[cellOf[i]]++] = i;

      if (fx.length < n) { fx = new Float64Array(n * 2); fy = new Float64Array(n * 2); }
      for (let i = 0; i < n; i++) {
        const prev = closed ? (i + n - 1) % n : i - 1;
        const next = closed ? (i + 1) % n : i + 1;
        const px = xs[i];
        const py = ys[i];
        let ax = 0;
        let ay = 0;
        let cnt = 0;
        let mx = 0;
        let my = 0;
        if (prev >= 0) {
          const dx = xs[prev] - px; const dy = ys[prev] - py;
          const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
          const pull = k * (d - s) / d;
          ax += dx * pull; ay += dy * pull; mx += xs[prev]; my += ys[prev]; cnt++;
        }
        if (next < n) {
          const dx = xs[next] - px; const dy = ys[next] - py;
          const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
          const pull = k * (d - s) / d;
          ax += dx * pull; ay += dy * pull; mx += xs[next]; my += ys[next]; cnt++;
        }
        if (cnt === 2) { ax += (mx / 2 - px) * a; ay += (my / 2 - py) * a; }

        // Repulsion from non-adjacent nodes (hash neighbourhood).
        let rx = 0;
        let ry = 0;
        const ci = cellOf[i] % gw;
        const cj = (cellOf[i] - ci) / gw;
        for (let gy = Math.max(0, cj - 1); gy <= Math.min(gh - 1, cj + 1); gy++) {
          for (let gx = Math.max(0, ci - 1); gx <= Math.min(gw - 1, ci + 1); gx++) {
            const c = gy * gw + gx;
            for (let q = cellStart[c]; q < cellStart[c + 1]; q++) {
              const j = order[q];
              if (j === i) continue;
              work++;
              const dx = px - xs[j];
              const dy = py - ys[j];
              const d2 = dx * dx + dy * dy;
              if (d2 >= r2 || d2 < 1e-12) continue;
              // Skip the nodes right next to this one along the curve (their spring handles them).
              let gap = Math.abs(j - i);
              if (closed && gap > n / 2) gap = n - gap;
              if (gap <= 1) continue;
              const d = Math.sqrt(d2);
              const w = (1 - d / radius);
              const push = (rep * w * w * 3) / d;
              rx += dx * push;
              ry += dy * push;
            }
          }
        }
        const m = mod[i];
        fx[i] = ax + (rx * cosC - ry * sinC) * m;
        fy[i] = ay + (rx * sinC + ry * cosC) * m;
      }

      for (let i = 0; i < n; i++) {
        let dx = fx[i];
        let dy = fy[i];
        const mag = Math.hypot(dx, dy);
        if (mag > maxStep) { dx = (dx / mag) * maxStep; dy = (dy / mag) * maxStep; }
        xs[i] += dx;
        ys[i] += dy;
        project(i);
      }

      // Split long edges and insert growth nodes (budgeted).
      const edgeCount = closed ? n : n - 1;
      const grow = new Uint8Array(edgeCount);
      let splits = 0;
      const growProb = cfg.growth / 100;
      for (let i = 0; i < edgeCount; i++) {
        const j = (i + 1) % n;
        const long = Math.hypot(xs[j] - xs[i], ys[j] - ys[i]) > maxEdge;
        const pick = growProb > 0 && rng.nextFloat() < growProb * ((mod[i] + mod[j]) / 2);
        if (long || pick) { grow[i] = 1; splits++; }
      }
      if (splits > 0) {
        const room = cfg.maxNodes - n;
        if (room <= 0) { hitNodes = true; break; }
        const nx = [];
        const ny = [];
        const nm = [];
        let used = 0;
        for (let i = 0; i < n; i++) {
          nx.push(xs[i]); ny.push(ys[i]); nm.push(mod[i]);
          if (i < edgeCount) {
            const j = (i + 1) % n;
            if (grow[i]) {
              if (used < room) {
                nx.push((xs[i] + xs[j]) / 2); ny.push((ys[i] + ys[j]) / 2); nm.push((mod[i] + mod[j]) / 2);
                used++;
              } else hitNodes = true;
            }
          }
        }
        xs = nx; ys = ny; n = xs.length;
        mod = Float64Array.from(nm);
        if (hitNodes) break;
      }
    }
    return { xs, ys, closed, iterationsRun, hitNodes, hitWork, work, n: xs.length };
  };

  const buildNotice = (cfg, result) => {
    if (result.hitNodes) {
      const atHard = cfg.maxNodes >= HARD_MAX_NODES;
      return {
        severity: 'warn',
        controls: atHard ? ['spacing', 'iterations'] : ['maxNodes', 'spacing'],
        message: atHard
          ? `Node budget reached: growth stopped at ${fmt(result.n)} nodes after ${fmt(result.iterationsRun)} of ${fmt(cfg.iterations)} iterations. Raise Spacing or lower Growth Iterations to remove this limit.`
          : `Node budget reached: growth stopped at ${fmt(result.n)} nodes after ${fmt(result.iterationsRun)} of ${fmt(cfg.iterations)} iterations. Raise Max Nodes (up to ${fmt(HARD_MAX_NODES)}) or raise Spacing to let it keep growing.`,
      };
    }
    if (result.hitWork) {
      return {
        severity: 'warn',
        controls: ['iterations', 'spacing'],
        message: `Work budget reached: growth stopped at ${fmt(result.n)} nodes after ${fmt(result.iterationsRun)} of ${fmt(cfg.iterations)} iterations. Lower Growth Iterations or raise Spacing to remove this limit.`,
      };
    }
    return null;
  };

  // Count proper crossings between non-adjacent edges (spatial grid, used by tests and diagnostics).
  const countSelfIntersections = (xs, ys, closed) => {
    const n = xs.length;
    const edges = closed ? n : n - 1;
    if (edges < 4) return 0;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
      minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
    }
    let avg = 0;
    for (let i = 0; i < edges; i++) { const j = (i + 1) % n; avg += Math.hypot(xs[j] - xs[i], ys[j] - ys[i]); }
    const cell = Math.max(avg / edges, 1e-6) * 2;
    const gw = Math.min(1024, Math.ceil((maxX - minX) / cell) + 1);
    const gh = Math.min(1024, Math.ceil((maxY - minY) / cell) + 1);
    const buckets = new Map();
    const cx = (x) => clamp(Math.floor((x - minX) / cell), 0, gw - 1);
    const cy = (y) => clamp(Math.floor((y - minY) / cell), 0, gh - 1);
    for (let i = 0; i < edges; i++) {
      const j = (i + 1) % n;
      const x0 = cx(Math.min(xs[i], xs[j])); const x1 = cx(Math.max(xs[i], xs[j]));
      const y0 = cy(Math.min(ys[i], ys[j])); const y1 = cy(Math.max(ys[i], ys[j]));
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
        const key = gy * gw + gx;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(i);
      }
    }
    const orient = (ax, ay, bx, by, qx, qy) => (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
    const seen = new Set();
    let count = 0;
    buckets.forEach((list) => {
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) {
          const i = list[a]; const j = list[b];
          const gap = Math.abs(i - j);
          if (gap <= 1 || (closed && gap >= edges - 1)) continue;
          const key = i * n + j;
          if (seen.has(key)) continue;
          seen.add(key);
          const i2 = (i + 1) % n; const j2 = (j + 1) % n;
          const d1 = orient(xs[i], ys[i], xs[i2], ys[i2], xs[j], ys[j]);
          const d2 = orient(xs[i], ys[i], xs[i2], ys[i2], xs[j2], ys[j2]);
          const d3 = orient(xs[j], ys[j], xs[j2], ys[j2], xs[i], ys[i]);
          const d4 = orient(xs[j], ys[j], xs[j2], ys[j2], xs[i2], ys[i2]);
          if (d1 * d2 < 0 && d3 * d4 < 0) count++;
        }
      }
    });
    return count;
  };

  const boundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  // The panel hint reads the notice of the most recent run with the same parameters.
  const noticeCache = new Map();
  const signature = (p, bounds) => JSON.stringify([
    bounds && bounds.width, bounds && bounds.height, bounds && bounds.m,
    p.boundary, p.boundarySize, p.startShape, p.startSize, p.spacing, p.iterations, p.maxNodes,
    p.attraction, p.repulsion, p.growth, p.alignment, p.curl, p.noiseInfluence, p.seed, p.noises,
  ]);

  const buildModulator = (p, noise, cfg) => {
    const layers = (Array.isArray(p.noises) ? p.noises : []).filter((nl) => nl && nl.enabled !== false);
    if (!layers.length || cfg.noiseInfluence <= 0 || !Vectura.NoiseRack) return null;
    const rack = Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
    const { layer: base } = Vectura.NoiseRack.defaultConfigFor('diffGrowth', p);
    const merged = layers.map((nl) => ({ ...base, ...nl, enabled: true }));
    const maxAmp = merged.reduce((sum, nl) => sum + Math.abs(nl.amplitude ?? 0), 0) || 1;
    return (x, y) => {
      let combined;
      merged.forEach((nl) => {
        const value = rack.sampleScalar(x, y, nl, { worldX: x, worldY: y }) * (nl.amplitude ?? 1);
        combined = Vectura.NoiseRack.combineBlend({ combined, value, blend: nl.blend || 'add', maxAmplitude: maxAmp });
      });
      const v = clamp((combined ?? 0) / maxAmp, -1, 1);
      return clamp(1 + v * cfg.noiseInfluence * 0.9, 0.1, 2);
    };
  };

  window.Vectura.AlgorithmRegistry.diffGrowth = {
    generate: (p, rng, noise, bounds) => {
      const cfg = normalize(p);
      const bnd = resolveBoundary(p, bounds);
      const seeded = new Vectura.SeededRNG(cfg.seed * 7919 + 13);
      const result = simulate(cfg, bnd, seeded, buildModulator(p, noise, cfg));
      const notice = buildNotice(cfg, result);
      noticeCache.set(signature(p, bounds), notice);
      if (noticeCache.size > 32) noticeCache.delete(noticeCache.keys().next().value);
      const path = [];
      for (let i = 0; i < result.n; i++) path.push({ x: result.xs[i], y: result.ys[i] });
      if (result.closed && path.length) path.push({ x: path[0].x, y: path[0].y });
      path.meta = {
        algorithm: 'diffGrowth',
        nodes: result.n,
        iterations: result.iterationsRun,
        ...(result.closed ? { closed: true } : {}),
        ...(p.curves === true ? {} : { straight: true }),
      };
      return [path];
    },
    getNotice: (p, bounds) => {
      const cfg = normalize(p || {});
      return buildNotice(cfg, simulate(cfg, resolveBoundary(p || {}, bounds || boundsFromApp()), new Vectura.SeededRNG(cfg.seed * 7919 + 13), null));
    },
    noticeForParams: (p, bounds) => noticeCache.get(signature(p || {}, bounds || boundsFromApp())) || null,
    simulate,
    initialNodes,
    normalize,
    resolveBoundary,
    countSelfIntersections,
    HARD_MAX_NODES,
    MAX_WORK,
    formula: () => 'node force = attraction (spring to neighbours) + alignment (toward neighbour midpoint) + repulsion (nearby nodes, rotated by curl)\nedge longer than 1.5 x spacing: insert a node at its midpoint',
  };
})();
