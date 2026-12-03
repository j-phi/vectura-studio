/**
 * ToneStyle "depthportrait" - closed contours of a height field, like a relief map of the picture.
 *
 * Height source: a depth map (a 16-bit PNG, read at full precision by Vectura.DepthPng) or, with no map, the photo
 * brightness (bright = high). White in a depth map is near and high. "Photo Relief" mixes the photo darkness into the
 * depth (dark pulls the height down). "Relief Limit" caps the height, so the top becomes a flat plateau with no lines.
 * "Sea Level" leaves everything below it blank; the coastline (the line at the sea level) is its own contour with
 * role "coast". "Smallest Island" drops specks of land and tiny closed loops. "Shadow Lines" add extra contours of the
 * photo in the darks, kept clear of the height contours. Every Nth contour and the coastline can go to a second pen
 * (Vectura.IndexContour). Built on Vectura.ContourTrace so it shares the Contour and Topography engines.
 */
(function registerDepthPortraitStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil; const CT = Vectura.ContourTrace;
  if (!ToneStyles || !U || !CT) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  const DEFAULTS = {
    source: 'depth', // 'depth' = the depth map when there is one, 'photo' = photo brightness
    depthPng: '', // data URL of the depth map (set by the file chooser)
    invertDepth: false,
    reliefMix: 0, // 0..1 share of photo brightness mixed into the depth
    reliefLimit: 1, // heights above this are flattened
    levels: 14,
    seaLevel: 0.08,
    coastline: true,
    shadowLines: 0,
    shadowTone: 0.7, // darkness (coverage) at which the extra shadow contours start
    minIslandMm2: 6,
    indexEvery: 0,
    indexPenSlot: 0,
    coastPenSlot: 0,
    detailMm: 0.6,
    smoothMm: 0.8,
    maxPoints: 1500000,
    penWidthMm: 0.3,
  };

  ToneStyles.register('depthportrait', {
    label: 'Depth Contours',
    defaults: { ...DEFAULTS },
    generate(tone, params) {
      const c = cfg(); const p = { ...DEFAULTS, ...(params || {}) };
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const paths = [];
      const W = tone.widthMm; const H = tone.heightMm;
      if (!(W > 0) || !(H > 0)) return paths;

      let g = Math.max(0.1, num(p.detailMm, DEFAULTS.detailMm));
      const maxCells = 400000;
      while ((Math.ceil(W / g) + 1) * (Math.ceil(H / g) + 1) > maxCells) g *= 1.25;
      if (g > Math.max(0.1, num(p.detailMm, DEFAULTS.detailMm)) + 1e-9) U.addNote(paths, 'Detail', 'Contour grid coarsened to stay within budget: raise Detail or use a smaller picture area.');
      const cols = Math.ceil(W / g) + 1; const rows = Math.ceil(H / g) + 1;
      const xs = new Float32Array(cols); const ys = new Float32Array(rows);
      for (let i = 0; i < cols; i++) xs[i] = Math.min(tone.x0 + W, tone.x0 + i * g);
      for (let j = 0; j < rows; j++) ys[j] = Math.min(tone.y0 + H, tone.y0 + j * g);

      // photo: brightness (bright = high) and darkness (coverage)
      const cov = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cov[j * cols + i] = tone.sample(xs[i], ys[j]);

      let map = null;
      if (p.source !== 'photo' && p.depthPng) {
        const DP = Vectura.DepthPng;
        map = DP ? DP.cached(p.depthPng) : null;
        if (!map) U.addNote(paths, 'Depth Map', `${DP && DP.cached.lastError ? DP.cached.lastError : 'The depth map could not be read'}: using the photo brightness instead.`);
      } else if (p.source !== 'photo') {
        U.addNote(paths, 'Depth Map', 'No depth map chosen: contours follow the photo brightness. Choose a 16-bit PNG depth map.');
      }
      let Hf = new Float32Array(cols * rows);
      const mix = map ? clamp(num(p.reliefMix, 0), 0, 1) : 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const bright = 1 - cov[k];
          let hgt = bright;
          if (map) {
            const d = Vectura.DepthPng.sample(map, (xs[i] - tone.x0) / W, (ys[j] - tone.y0) / H);
            hgt = (1 - mix) * d + mix * bright;
          }
          Hf[k] = p.invertDepth ? 1 - hgt : hgt;
        }
      }
      Hf = CT.boxBlur(Hf, cols, rows, Math.round(num(p.smoothMm, DEFAULTS.smoothMm) / g));
      const sea = clamp(num(p.seaLevel, DEFAULTS.seaLevel), 0, 0.98);
      const top = clamp(num(p.reliefLimit, 1), sea + 0.02, 1);
      for (let k = 0; k < Hf.length; k++) if (Hf[k] > top) Hf[k] = top;

      // land = height at or above sea level, minus specks
      const minIsland = Math.max(0, num(p.minIslandMm2, DEFAULTS.minIslandMm2));
      const raw = new Uint8Array(cols * rows);
      for (let k = 0; k < raw.length; k++) raw[k] = Hf[k] >= sea + 1e-4 ? 1 : 0;
      const land = CT.removeSmallIslands(raw, cols, rows, g, minIsland);
      for (let k = 0; k < Hf.length; k++) if (!land[k]) Hf[k] = Math.min(Hf[k], sea - 0.01);
      const ci = (x) => clamp(Math.round((x - tone.x0) / g), 0, cols - 1);
      const cj = (y) => clamp(Math.round((y - tone.y0) / g), 0, rows - 1);
      // one cell of slack: the coastline lies on the land edge and must not be clipped away
      const inLand = (x, y) => {
        const i = ci(x); const j = cj(y);
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const ii = i + a; const jj = j + b;
          if (ii >= 0 && jj >= 0 && ii < cols && jj < rows && land[jj * cols + ii] === 1) return true;
        }
        return false;
      };
      let landCells = 0; for (let k = 0; k < land.length; k++) landCells += land[k];
      if (!landCells) { U.addNote(paths, 'Sea Level', 'Everything is below sea level: lower Sea Level or Smallest Island.'); return paths; }

      const nLevels = Math.max(1, Math.min(120, Math.floor(num(p.levels, DEFAULTS.levels))));
      // contours span the real relief (sea level up to the highest land, or the relief limit)
      let peak = sea; for (let k = 0; k < Hf.length; k++) if (land[k] && Hf[k] > peak) peak = Hf[k];
      const hi = Math.min(top, peak);
      const levels = [sea + 1e-4];
      for (let k = 1; k <= nLevels; k++) levels.push(sea + ((hi - sea) * k) / (nLevels + 1));
      const maxPoints = Math.max(1000, Math.floor(num(p.maxPoints, DEFAULTS.maxPoints)));
      const grid = { xs, ys, cols, rows };
      const traced = CT.traceLevels(Hf, grid, levels, {
        smoothPasses: 3, minGapMm: minGap, inside: inLand, minIslandMm2: minIsland, maxPoints, meta: { algorithm: 'tone-depthportrait' },
      });
      if (traced.capped) U.addNote(paths, 'Levels', 'Point budget reached: lower Levels or raise Detail.');
      const idx = CT.createClearanceIndex(minGap);
      for (const line of traced) {
        const first = line.meta.level === 0;
        if (first) { line.meta = { ...line.meta, role: 'coast' }; delete line.meta.level; } else line.meta = { ...line.meta, level: line.meta.level - 1 };
        if (first && p.coastline === false) continue;
        paths.push(line); idx.add(line);
      }

      // extra contours of the photo darkness in the darks, kept clear of the height contours
      const nShadow = Math.max(0, Math.min(12, Math.floor(num(p.shadowLines, 0))));
      if (nShadow > 0) {
        const t0 = clamp(num(p.shadowTone, DEFAULTS.shadowTone), 0.05, 0.98);
        const Cb = CT.boxBlur(cov, cols, rows, Math.round(num(p.smoothMm, DEFAULTS.smoothMm) / g));
        const sl = [];
        for (let k = 0; k < nShadow; k++) sl.push(t0 + ((0.99 - t0) * k) / Math.max(1, nShadow));
        const sh = CT.traceLevels(Cb, grid, sl, { smoothPasses: 3, minGapMm: minGap, inside: inLand, minIslandMm2: minIsland, maxPoints, meta: { algorithm: 'tone-depthportrait', role: 'shadow' } });
        for (const line of sh) {
          delete line.meta.level;
          let run = [];
          const flush = () => { if (run.length > 1) { run.meta = line.meta; paths.push(run); idx.add(run); } run = []; };
          for (let i = 1; i < line.length; i++) {
            let ok = true;
            for (const q of idx.dense(line[i - 1], line[i])) if (idx.near(q[0], q[1])) { ok = false; break; }
            if (ok) { if (!run.length) run.push(line[i - 1]); run.push(line[i]); } else flush();
          }
          flush();
        }
      }

      if (Vectura.IndexContour && (num(p.indexEvery, 0) >= 1 || num(p.coastPenSlot, 0) >= 1)) {
        Vectura.IndexContour.apply(paths, { every: num(p.indexEvery, 0), penSlot: num(p.indexPenSlot, 0), coastPenSlot: num(p.coastPenSlot, 0) });
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
