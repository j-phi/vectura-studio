/**
 * ToneStyles "topography" — contours of wave travel time from a seed point (fast marching / Eikonal solver).
 * Speed comes from tone (dark = slow), so contours bunch up in the darks like the shading of a relief map.
 *
 *   ToneStyles.generate('topography', tone, { spacingMm, seedX, seedY, toneInfluence, backgroundCutoff, minIslandMm2, ... }, rng)
 *
 * Spacing: contour k sits at travel time k x spacing. With speed s the local distance between contours is
 * spacing x s, so the speed floor is set to (1.05 x the pen gap) / spacing: contours can never be closer than
 * the pen clamp by construction, and a clearance check against earlier levels (ContourTrace) is a second guard.
 * Background removal: coverage below `backgroundCutoff` is background; its islands (connected inked regions)
 * and closed contour loops smaller than `minIslandMm2` are dropped, and contours are clipped to the kept mask.
 * Built on Vectura.ContourTrace (fastMarch, traceLevels, removeSmallIslands) so a depth-map contour portrait can
 * share it. Deterministic (no randomness).
 */
(function registerTopographyStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil; const CT = Vectura.ContourTrace;
  if (!ToneStyles || !U || !CT) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };

  const DEFAULTS = {
    spacingMm: 1.2, // travel-time step between contours, expressed as distance at full speed
    seedX: 0.5, // wave source across the picture, 0..1
    seedY: 0.5,
    toneInfluence: 0.7, // 0 = plain distance rings, 1 = darkest tone is slowest
    detailMm: 0.8, // solver grid cell
    smoothMm: 1.5, // tone smoothing before it becomes speed
    backgroundCutoff: 0.08, // coverage below this is background (0 = keep everything)
    minIslandMm2: 6, // drop background-cut specks and loops smaller than this area
    maxLevels: 400,
    maxWork: 20000000, // grid cells x contour levels the tracer may scan (~0.75 s); keeps a large picture from freezing the UI
    penWidthMm: 0.3,
    maxPoints: 1500000,
  };

  ToneStyles.register('topography', {
    label: 'Topography',
    defaults: { ...DEFAULTS },
    generate(tone, params) {
      const c = cfg(); const p = { ...DEFAULTS, ...(params || {}) };
      const penW = U.num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const paths = [];
      const W = tone.widthMm; const H = tone.heightMm;
      if (!(W > 0) || !(H > 0)) return paths;

      let g = Math.max(0.1, U.num(p.detailMm, DEFAULTS.detailMm));
      const maxCells = 300000;
      while ((Math.ceil(W / g) + 1) * (Math.ceil(H / g) + 1) > maxCells) g *= 1.25;
      if (g > Math.max(0.1, U.num(p.detailMm, DEFAULTS.detailMm)) + 1e-9) U.addNote(paths, 'Detail', 'Topography grid coarsened to stay within budget: raise Detail or use a smaller picture area.');
      const cols = Math.ceil(W / g) + 1; const rows = Math.ceil(H / g) + 1;
      const xs = new Float32Array(cols); const ys = new Float32Array(rows);
      for (let i = 0; i < cols; i++) xs[i] = Math.min(tone.x0 + W, tone.x0 + i * g);
      for (let j = 0; j < rows; j++) ys[j] = Math.min(tone.y0 + H, tone.y0 + j * g);

      let cov = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cov[j * cols + i] = tone.sample(xs[i], ys[j]);
      cov = CT.boxBlur(cov, cols, rows, Math.round(U.num(p.smoothMm, DEFAULTS.smoothMm) / g));

      const spacing = Math.max(U.num(p.spacingMm, DEFAULTS.spacingMm), minGap * 1.05);
      const influence = U.clamp(U.num(p.toneInfluence, DEFAULTS.toneInfluence), 0, 1);
      const floor = U.clamp((minGap * 1.05) / spacing, 0.02, 1);
      const speed = new Float32Array(cols * rows);
      for (let n = 0; n < speed.length; n++) speed[n] = Math.max(floor, 1 - influence * cov[n]);

      const sx = U.clamp(U.num(p.seedX, 0.5), 0, 1) * (cols - 1);
      const sy = U.clamp(U.num(p.seedY, 0.5), 0, 1) * (rows - 1);
      const T = CT.fastMarch(speed, cols, rows, g, sx, sy);
      let tMax = 0;
      for (let n = 0; n < T.length; n++) if (Number.isFinite(T[n]) && T[n] > tMax) tMax = T[n];

      // Level count / budget: raise the step when there would be more levels than allowed.
      const maxLevelsParam = Math.max(2, Math.floor(U.num(p.maxLevels, DEFAULTS.maxLevels)));
      const maxByWork = Math.max(2, Math.floor(Math.max(1, U.num(p.maxWork, DEFAULTS.maxWork)) / (cols * rows)));
      const maxLevels = Math.min(maxLevelsParam, maxByWork);
      let dt = spacing;
      if (tMax / dt > maxLevels) {
        dt = tMax / maxLevels;
        U.addNote(paths, 'Contour Spacing', maxByWork < maxLevelsParam
          ? `Topography would take too long at this size: spacing was raised so it draws ${maxLevels} contours. Raise Contour Spacing or Detail, or use a smaller picture area.`
          : `Topography level limit reached (${maxLevels} contours): raise Contour Spacing to cover the whole picture evenly.`);
      }
      const levels = [];
      for (let t = dt; t < tMax; t += dt) levels.push(t);

      // Background mask: kept where coverage >= cutoff, minus small islands.
      const cutoff = U.clamp(U.num(p.backgroundCutoff, DEFAULTS.backgroundCutoff), 0, 0.99);
      const minIsland = Math.max(0, U.num(p.minIslandMm2, DEFAULTS.minIslandMm2));
      let inside = null;
      if (cutoff > 0) {
        const raw = new Uint8Array(cols * rows);
        for (let n = 0; n < raw.length; n++) raw[n] = cov[n] >= cutoff ? 1 : 0;
        const mask = CT.removeSmallIslands(raw, cols, rows, g, minIsland);
        inside = (x, y) => {
          const i = U.clamp(Math.round((x - tone.x0) / g), 0, cols - 1); const j = U.clamp(Math.round((y - tone.y0) / g), 0, rows - 1);
          return mask[j * cols + i] === 1;
        };
      }
      const traced = CT.traceLevels(T, { xs, ys, cols, rows }, levels, {
        smoothPasses: 3, minGapMm: minGap, inside, minIslandMm2: minIsland,
        maxPoints: Math.max(1000, Math.floor(U.num(p.maxPoints, DEFAULTS.maxPoints))), meta: { algorithm: 'tone-topography' },
      });
      for (const run of traced) paths.push(run);
      if (traced.capped) U.addNote(paths, 'Contour Spacing', 'Topography point budget reached: raise Contour Spacing or Detail.');
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
