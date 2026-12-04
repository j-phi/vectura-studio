/**
 * Stitch (string art) algorithm definition.
 *
 * Two guide curves each carry N points; a straight thread joins point i on curve A to point
 * (i * step + offset) on curve B. Threads are true 2-point straight lines (meta.straight), the
 * optional guide curves are densely sampled and fitted to beziers by the layer's Curves option.
 *
 * w4-creative: Aspect stretches the guides; Step Layers adds passes at Step + 1, Step + 2, ...;
 * Thread Bow curves threads (sampled, no meta.straight); Drop Threads, Density Falloff and Thread
 * Jitter use a seeded PRNG (Variation Seed). All default to off, so old layers draw unchanged.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  // Path budget: more threads than this makes the canvas, export and plotter job unwieldy.
  const MAX_THREADS = 6000;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Threads drawn for a parameter set, before any budget thinning (also read by the control hint).
  const estimateThreads = (p = {}) => {
    const points = Math.round(clamp(num(p.points, 120), 2, 1000));
    const repeats = Math.round(clamp(num(p.repeats, 1), 1, 24));
    const skip = Math.round(clamp(num(p.threadSkip, 0), 0, 20));
    const layers = Math.round(clamp(num(p.stepLayers, 1), 1, 6));
    return repeats * layers * Math.ceil(points / (skip + 1));
  };

  // w4-creative: small deterministic PRNG (mulberry32) keyed by the Variation seed.
  const prng = (seed) => {
    let a = (Math.imul(Math.floor(seed) | 0, 2654435761) >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Evenly spaced points along an open or closed parametric guide. `at(t)` takes t in [0,1].
  const sample = (at, n, closed) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push(at(closed ? i / n : n === 1 ? 0 : i / (n - 1)));
    return out;
  };

  // Point at fraction t along a closed polygon perimeter.
  const polygonAt = (vertices, t) => {
    const n = vertices.length;
    const f = (((t % 1) + 1) % 1) * n;
    const i = Math.min(n - 1, Math.floor(f));
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const u = f - i;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  };

  // Guide pair in a local frame centered on (0,0), sized by `r` (half extent).
  const buildGuides = (p, r, n) => {
    const type = p.curveType || 'circle';
    const spread = clamp(num(p.spread, 90), 10, 180) * DEG;
    const sides = Math.round(clamp(num(p.sides, 5), 3, 16));
    switch (type) {
      case 'linePair': {
        // Two lines meeting at a vertex at the lower left, opening by `spread`.
        const half = spread / 2;
        const vx = -r * 0.5;
        const vy = r * 0.5;
        const dir = -Math.PI / 4; // bisector points up and to the right
        const ray = (ang) => (t) => ({ x: vx + Math.cos(ang) * r * t * 1.2, y: vy + Math.sin(ang) * r * t * 1.2 });
        return { a: sample(ray(dir - half), n, false), b: sample(ray(dir + half), n, false), closedA: false, closedB: false };
      }
      case 'twoArcs': {
        // Two facing arcs of one circle: left arc and right arc, each spanning `spread`.
        const rad = r;
        const arc = (center) => (t) => {
          const ang = center + (t - 0.5) * spread;
          return { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad };
        };
        return { a: sample(arc(Math.PI), n, false), b: sample(arc(0), n, false), closedA: false, closedB: false };
      }
      case 'circleLine': {
        const cr = r * 0.55;
        const circle = (t) => ({ x: Math.cos(t * TAU) * cr, y: -r * 0.35 + Math.sin(t * TAU) * cr });
        const line = (t) => ({ x: -r + t * r * 2, y: r * 0.8 });
        return { a: sample(circle, n, true), b: sample(line, n, false), closedA: true, closedB: false };
      }
      case 'polygon': {
        const verts = [];
        for (let i = 0; i < sides; i++) {
          const ang = -Math.PI / 2 + (i / sides) * TAU;
          verts.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }
        const pts = sample((t) => polygonAt(verts, t), n, true);
        return { a: pts, b: pts, closedA: true, closedB: true };
      }
      case 'circle':
      default: {
        const pts = sample((t) => ({ x: Math.cos(t * TAU) * r, y: Math.sin(t * TAU) * r }), n, true);
        return { a: pts, b: pts, closedA: true, closedB: true };
      }
    }
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const cx = width / 2 + num(p.guideX, 0);
    const cy = height / 2 + num(p.guideY, 0);
    const r = (Math.min(width, height) - inset * 2) * 0.5 * (clamp(num(p.guideSize, 90), 5, 200) / 100);
    const n = Math.round(clamp(num(p.points, 120), 2, 1000));
    const step = clamp(num(p.step, 2), -200, 200);
    const offset = Math.round(num(p.offset, 0));
    const repeats = Math.round(clamp(num(p.repeats, 1), 1, 24));
    const repeatRotation = num(p.repeatRotation, 30) * DEG;
    const baseRotation = num(p.guideRotation, 0) * DEG;
    let stride = Math.round(clamp(num(p.threadSkip, 0), 0, 20)) + 1;
    // w4-creative controls (each fallback equals its ALGO_DEFAULTS value: off).
    const layers = Math.round(clamp(num(p.stepLayers, 1), 1, 6));
    const jitter = clamp(num(p.threadJitter, 0), 0, 100) / 100;
    const drop = clamp(num(p.threadDrop, 0), 0, 95) / 100;
    const falloff = clamp(num(p.densityFalloff, 0), -100, 100) / 100;
    const bow = clamp(num(p.threadBow, 0), -100, 100) / 100;
    const aspect = clamp(num(p.guideAspect, 100), 20, 300) / 100;
    const rand = jitter > 0 || drop > 0 || falloff !== 0 ? prng(num(p.stitchSeed, 1)) : null;

    // Budget: thin the threads (never emit nothing) and say which control to change.
    let notice = null;
    const want = repeats * layers * Math.ceil(n / stride);
    if (want > MAX_THREADS) {
      stride = Math.ceil((repeats * layers * n) / MAX_THREADS);
      const kept = repeats * layers * Math.ceil(n / stride);
      notice = {
        control: 'threadSkip',
        message: `Stitch would draw ${want} threads; showing ${kept}. Lower Points or Repeats, or raise Thread Skip.`,
      };
    }

    const guides = buildGuides(p, r, n);
    const paths = [];
    const mod = (v) => ((v % n) + n) % n;

    for (let rep = 0; rep < repeats; rep++) {
      const ang = baseRotation + rep * repeatRotation;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const place = aspect === 1
        ? (pt) => ({ x: cx + pt.x * cos - pt.y * sin, y: cy + pt.x * sin + pt.y * cos })
        : (pt) => ({ x: cx + pt.x * aspect * cos - pt.y * sin, y: cy + pt.x * aspect * sin + pt.y * cos });
      for (let layer = 0; layer < layers; layer++) {
        const layerStep = step + layer;
        for (let i = 0; i < n; i += stride) {
          let j = mod(Math.round(i * layerStep + offset));
          if (rand) {
            // Density falloff thins threads along guide A; Drop removes a random share; Jitter moves the far end.
            const u = i / n;
            const keep = falloff > 0 ? 1 - falloff * u : 1 + falloff * (1 - u);
            const r1 = rand();
            const r2 = rand();
            const r3 = rand();
            if (falloff !== 0 && r1 >= keep) continue;
            if (drop > 0 && r2 < drop) continue;
            if (jitter > 0) j = mod(j + Math.round((r3 - 0.5) * 2 * jitter * n * 0.1));
          }
          const a = place(guides.a[i]);
          const b = place(guides.b[j]);
          if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) continue;
          if (bow !== 0) {
            // Bowed thread: a quadratic curve that bulges sideways by Bow x half its length.
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            const ctrl = { x: mx - (b.y - a.y) * bow * 0.5, y: my + (b.x - a.x) * bow * 0.5 };
            const curve = [a];
            const SEG = 12;
            for (let s = 1; s < SEG; s++) {
              const t = s / SEG;
              const w = 1 - t;
              curve.push({ x: w * w * a.x + 2 * w * t * ctrl.x + t * t * b.x, y: w * w * a.y + 2 * w * t * ctrl.y + t * t * b.y });
            }
            curve.push(b);
            curve.meta = { algorithm: 'stitch', kind: 'thread' };
            paths.push(curve);
            continue;
          }
          const thread = [a, b];
          thread.meta = { algorithm: 'stitch', straight: true, kind: 'thread' };
          paths.push(thread);
        }
      }
      if (p.showGuides) {
        const emit = (pts, closed, kindTag) => {
          const dense = [];
          const total = pts.length;
          if (total < 2) return;
          // Re-evaluate densely: guides are smooth, so draw the sampled points through the
          // layer's bezier fit rather than as coarse chords.
          for (let k = 0; k < total; k++) dense.push(place(pts[k]));
          if (closed) dense.push({ ...dense[0] });
          dense.meta = { algorithm: 'stitch', closed, kind: kindTag };
          paths.push(dense);
        };
        const type = p.curveType || 'circle';
        if (type === 'polygon') {
          // Straight polygon edges stay exact 2-point lines.
          const sides = Math.round(clamp(num(p.sides, 5), 3, 16));
          for (let s = 0; s < sides; s++) {
            const a0 = -Math.PI / 2 + (s / sides) * TAU;
            const a1 = -Math.PI / 2 + ((s + 1) / sides) * TAU;
            const e = [place({ x: Math.cos(a0) * r, y: Math.sin(a0) * r }), place({ x: Math.cos(a1) * r, y: Math.sin(a1) * r })];
            e.meta = { algorithm: 'stitch', straight: true, kind: 'guide' };
            paths.push(e);
          }
        } else if (type === 'linePair' || (type === 'circleLine')) {
          // Lines: only the endpoints matter.
          const lineOf = (pts) => {
            const e = [place(pts[0]), place(pts[pts.length - 1])];
            e.meta = { algorithm: 'stitch', straight: true, kind: 'guide' };
            paths.push(e);
          };
          if (type === 'linePair') { lineOf(guides.a); lineOf(guides.b); } else {
            lineOf(guides.b);
            emit(sample((t) => ({ x: Math.cos(t * TAU) * r * 0.55, y: -r * 0.35 + Math.sin(t * TAU) * r * 0.55 }), 240, true), true, 'guide');
          }
        } else if (type === 'twoArcs') {
          const spread = clamp(num(p.spread, 90), 10, 180) * DEG;
          [Math.PI, 0].forEach((center) => {
            emit(sample((t) => ({ x: Math.cos(center + (t - 0.5) * spread) * r, y: Math.sin(center + (t - 0.5) * spread) * r }), 120, false), false, 'guide');
          });
        } else {
          emit(sample((t) => ({ x: Math.cos(t * TAU) * r, y: Math.sin(t * TAU) * r }), 240, true), true, 'guide');
        }
      }
    }
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.StitchMath = { estimateThreads, MAX_THREADS };
  window.Vectura.AlgorithmRegistry.stitch = {
    generate,
    formula: (p = {}) => `Thread from point i on guide A to point i x ${num(p.step, 2)} + ${Math.round(num(p.offset, 0))} on guide B.`,
  };
})();
