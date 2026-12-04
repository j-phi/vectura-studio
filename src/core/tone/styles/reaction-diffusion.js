/**
 * ToneStyles "rdtexture" — the picture as a Turing texture (w4-image-b).
 *
 * One Gray-Scott growth (the shared `runGrayScott` from the Reaction Diffusion generator, worker + main-thread
 * fallback, work budget) fills the picture rectangle from scattered seeds. The tone then moves the iso-line:
 * the drawn field is V + gain * (tone - 0.5), contoured at `level`. Dark areas push the line outwards, so the
 * pattern thickens; light areas pull it in until it thins out and vanishes (below `toneCutoff` it is blank).
 *
 *   maze    labyrinth stripes         coral   branching, fatter stripes     spots   dots that merge in the darks
 *   ridges  maze seeded as parallel lines at `ridgeAngleDeg`, so the stripes run mostly one way
 *
 * The growth does not depend on the picture, so it is cached by geometry + pattern + iterations; changing the
 * picture only redoes the (cheap) contour step. Big runs go to a Web Worker and the layer regenerates when the
 * field arrives; a short preview shows meanwhile. Notes name Pattern Scale and Iterations when a budget trips.
 */
(function registerRdTextureStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const { clamp, num } = U;

  const WAVELENGTH_CELLS = 14; // one stripe period, in grid cells
  const MAX_SIDE_CELLS = 300;
  const PREVIEW_WORK = 3e6;
  const MAX_PATHS = 6000;
  const MAX_SEEDS = 4000;
  const FALLBACK_PATTERNS = {
    maze: { feed: 0.029, kill: 0.057 },
    coral: { feed: 0.0545, kill: 0.062 },
    spots: { feed: 0.025, kill: 0.06 },
  };

  const DEFAULTS = {
    pattern: 'maze',
    scaleMm: 9,
    iterations: 2500,
    gain: 0.4,
    level: 0.22,
    toneCutoff: 0.06,
    ridgeAngleDeg: 0,
    minLengthMm: 1.2,
    seed: 1,
    penWidthMm: 0.3,
  };

  const fieldCache = new Map();
  const pendingKeys = new Set();
  const remember = (key, field) => {
    fieldCache.set(key, field);
    if (fieldCache.size > 6) fieldCache.delete(fieldCache.keys().next().value);
  };

  const RD = () => (Vectura.AlgorithmRegistry && Vectura.AlgorithmRegistry.reactionDiffusion) || null;

  const canUseWorker = () => typeof Worker === 'function' && typeof Blob === 'function'
    && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

  const regenerateTraceLayers = () => {
    const app = Vectura.appInstance || (typeof window !== 'undefined' ? window.app : null);
    const engine = app && app.engine;
    if (!engine || !engine.layers) return;
    engine.layers.filter((l) => l.type === 'imageTrace').forEach((l) => engine.generate(l.id));
    if (app.render) app.render();
  };

  // Deterministic seed blobs: a jittered grid, or blob chains along parallel lines for `ridges`.
  const buildSeeds = (gw, gh, mask, pattern, angleDeg, seed, sparse) => {
    const rng = new Vectura.SeededRNG(seed * 7919 + 31);
    const seeds = [];
    const ok = (x, y) => x >= 1 && y >= 1 && x < gw - 1 && y < gh - 1 && mask[Math.floor(y) * gw + Math.floor(x)];
    if (pattern === 'ridges') {
      const a = (angleDeg * Math.PI) / 180;
      const dx = Math.cos(a); const dy = Math.sin(a);
      const half = Math.hypot(gw, gh) / 2;
      const step = WAVELENGTH_CELLS * 0.5;
      for (let k = -half; k <= half && seeds.length < MAX_SEEDS; k += WAVELENGTH_CELLS * 1.3 * sparse) {
        for (let t = -half; t <= half && seeds.length < MAX_SEEDS; t += 3.5) {
          const x = gw / 2 - dy * k + dx * t;
          const y = gh / 2 + dx * k + dy * t;
          if (ok(x, y)) seeds.push([x, y, 2.4]);
        }
      }
      return seeds;
    }
    const sp = WAVELENGTH_CELLS * 1.4 * sparse;
    for (let y = sp / 2; y < gh && seeds.length < MAX_SEEDS; y += sp) {
      for (let x = sp / 2; x < gw && seeds.length < MAX_SEEDS; x += sp) {
        const sx = x + (rng.nextFloat() - 0.5) * sp * 0.8;
        const sy = y + (rng.nextFloat() - 0.5) * sp * 0.8;
        if (ok(sx, sy)) seeds.push([sx, sy, 3]);
      }
    }
    return seeds;
  };

  // Gray-Scott can die out when seeds are packed too tight. If nothing survived, retry with sparser seeds.
  const runAlive = (rd, job, iterations) => {
    let field = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      field = rd.runGrayScott(job(iterations, 1 + attempt * 0.45));
      let max = 0;
      for (let i = 0; i < field.length; i++) if (field[i] > max) max = field[i];
      if (max > 0.05) break;
    }
    return field;
  };

  ToneStyles.register('rdtexture', {
    label: 'Reaction texture',
    defaults: { ...DEFAULTS },
    generate(tone, params) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const out = [];
      const W = num(tone.widthMm, 0); const H = num(tone.heightMm, 0);
      if (!(W > 0) || !(H > 0)) return out;
      const rd = RD();
      if (!rd || typeof rd.runGrayScott !== 'function' || typeof rd.contours !== 'function') {
        U.addNote(out, 'pattern', 'Reaction texture needs the Reaction Diffusion generator, which is not loaded.');
        return out;
      }
      const pattern = ['maze', 'coral', 'spots', 'ridges'].includes(p.pattern) ? p.pattern : 'maze';
      const named = pattern === 'ridges' ? 'maze' : pattern;
      const fk = (rd.PATTERNS && rd.PATTERNS[named]) || FALLBACK_PATTERNS[named];
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = ToneStyles.minGapMm(penW);
      // Both edges of a stripe are drawn, so the line spacing is about half a stripe period.
      const minScale = gap * 2.4;
      const scale = Math.max(num(p.scaleMm, DEFAULTS.scaleMm), minScale);
      let cell = scale / WAVELENGTH_CELLS;
      let scaleNote = null;
      const minCell = Math.max(W, H) / MAX_SIDE_CELLS;
      if (cell < minCell) {
        cell = minCell;
        scaleNote = `Pattern Scale is too fine for this picture size. It is now ${(cell * WAVELENGTH_CELLS).toFixed(1)} mm. Raise Pattern Scale to remove this limit.`;
      }
      const gw = Math.ceil(W / cell) + 2; const gh = Math.ceil(H / cell) + 2;
      const R = U.rectOf(tone);
      const ox = R.x0 - cell; const oy = R.y0 - cell;
      const mask = new Uint8Array(gw * gh);
      for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) mask[y * gw + x] = 1;

      let iterations = clamp(Math.round(num(p.iterations, DEFAULTS.iterations)), 0, 12000);
      const cap = Math.floor((rd.MAX_WORK || 3e8) / (gw * gh));
      let capNote = null;
      if (iterations > cap) {
        capNote = `Work budget reached: growth stopped at ${cap} of ${iterations} iterations. Lower Iterations or raise Pattern Scale to remove this limit.`;
        iterations = cap;
      }
      const seed = Math.round(num(p.seed, 1));
      const angle = pattern === 'ridges' ? num(p.ridgeAngleDeg, 0) : 0;
      const key = JSON.stringify([gw, gh, cell, pattern, iterations, seed, angle]);
      const job = (iters, sparse = 1) => ({
        gw, gh, mask, seeds: buildSeeds(gw, gh, mask, pattern, angle, seed, sparse),
        rngSeed: seed, feed: fk.feed, kill: fk.kill, iterations: iters,
      });
      let field = fieldCache.get(key);
      let pending = false;
      if (!field) {
        const work = gw * gh * iterations;
        if (work > (rd.WORKER_THRESHOLD || 6e6) && canUseWorker() && typeof rd.runInWorker === 'function') {
          pending = true;
          if (!pendingKeys.has(key)) {
            pendingKeys.add(key);
            // Worker run; if the growth died out (seeds too tight), retry sparser, then fall back to the main thread.
            const viaWorker = async () => {
              for (let attempt = 0; attempt < 3; attempt++) {
                const v = await rd.runInWorker(job(iterations, 1 + attempt * 0.45));
                let max = 0;
                for (let i = 0; i < v.length; i++) if (v[i] > max) max = v[i];
                if (max > 0.05 || attempt === 2) return v;
              }
              return null;
            };
            viaWorker().then(
              (v) => remember(key, v),
              () => remember(key, runAlive(rd, job, iterations)),
            ).then(() => { pendingKeys.delete(key); regenerateTraceLayers(); });
          }
          field = rd.runGrayScott(job(Math.max(1, Math.min(iterations, Math.floor(PREVIEW_WORK / (gw * gh))))));
        } else {
          field = runAlive(rd, job, iterations);
          remember(key, field);
        }
      }

      // Tone moves the iso-line: dark thickens, light thins and vanishes.
      const gain = clamp(num(p.gain, DEFAULTS.gain), 0, 1);
      const level = clamp(num(p.level, DEFAULTS.level), 0.05, 0.6);
      const maxShift = level * 0.92;
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.9);
      const shifted = new Float32Array(gw * gh);
      for (let y = 1; y < gh - 1; y++) {
        const py = oy + (y + 0.5) * cell;
        for (let x = 1; x < gw - 1; x++) {
          const i = y * gw + x;
          const cov = tone.sample(ox + (x + 0.5) * cell, py);
          shifted[i] = cov < cutoff ? -1 : field[i] + Math.min(maxShift, gain * (cov - 0.5));
        }
      }
      const minLen = Math.max(0, num(p.minLengthMm, DEFAULTS.minLengthMm));
      let paths = rd.contours(shifted, gw, gh, level, cell, ox, oy);
      paths = paths.filter((pl) => U.polyLength(pl) >= minLen);
      let trimmed = false;
      if (paths.length > MAX_PATHS) { paths.sort((a, b) => b.length - a.length); paths = paths.slice(0, MAX_PATHS); trimmed = true; }
      paths.forEach((pl) => {
        for (let k = 0; k < pl.length; k++) {
          pl[k] = { x: clamp(pl[k].x, R.x0, R.x1), y: clamp(pl[k].y, R.y0, R.y1) };
        }
        const closed = !!(pl.meta && pl.meta.closed);
        pl.meta = { algorithm: 'tone-rdtexture', closed };
        out.push(pl);
      });
      if (pending) U.addNote(out, 'iterations', 'Computing the full growth in the background. A short preview shows until it arrives.');
      if (scaleNote) U.addNote(out, 'scaleMm', scaleNote);
      if (capNote) U.addNote(out, 'iterations', capNote);
      if (trimmed) U.addNote(out, 'scaleMm', `Path budget reached: kept the ${MAX_PATHS} longest lines. Raise Pattern Scale to remove this limit.`);
      if (!out.length && !pending) U.addNote(out, 'iterations', 'No lines to draw. Raise Iterations so the pattern can grow, or lower Light Cutoff.');
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
