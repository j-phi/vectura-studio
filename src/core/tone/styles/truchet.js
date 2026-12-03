/**
 * ToneStyles "truchet" — a grid of Truchet tiles. Each tile draws quarter-circle arcs around two
 * opposite corners; the orientation is a seeded hash of the tile, and the number of concentric arcs per
 * corner (0 = blank .. Bands) follows the tile's tone, so dark tiles are thick with arcs and light ones
 * empty. Arcs meet the tile edges at the midpoints (and symmetric offsets), so neighbouring tiles of
 * equal tone flow into continuous curves.
 *
 * Band spacing equals the pen clamp; the tile is enlarged so arcs of the two corners never come closer
 * than the clamp. Arcs are sampled densely (the layer's Curves fit makes them smooth beziers).
 */
(function registerTruchetStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  const hash = (i, j, seed) => {
    let h = (Math.imul(i + 374761393, 668265263) ^ Math.imul(j + 1274126177, 2246822519) ^ Math.imul(seed + 97, 3266489917)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  ToneStyles.register('truchet', {
    label: 'Truchet',
    defaults: { spacingMm: 4, bands: 3, toneCutoff: 0.08, maxTiles: 40000 },
    generate(tone, params, rng) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const bands = clamp(Math.floor(num(p.bands, 3)), 1, 4);
      const k = minGap; // band spacing
      // arcs of the two corners: centres cell*sqrt2 apart, outer radius cell/2 + (bands-1)k/2
      // => cell*(sqrt2 - 1) >= (bands-1)k + minGap
      const minCell = ((bands - 1) * k + minGap) / (Math.SQRT2 - 1) + 1e-6;
      let cell = Math.max(num(p.spacingMm, 4), minCell);
      const R = U.rectOf(tone);
      const W = R.x1 - R.x0; const H = R.y1 - R.y0;
      const maxTiles = Math.max(16, Math.floor(num(p.maxTiles, 40000)));
      const paths = [];
      if ((W / cell) * (H / cell) > maxTiles) {
        cell = Math.sqrt((W * H) / maxTiles);
        U.addNote(paths, 'Tile Size', 'Truchet tile cap reached: raise Tile Size to keep the full picture.');
      }
      const cutoff = clamp(num(p.toneCutoff, 0.08), 0, 0.5);
      const seed = (rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(p.seed, 1))) | 0;
      const nx = Math.max(1, Math.floor(W / cell + 1e-9)); const ny = Math.max(1, Math.floor(H / cell + 1e-9)); // floor: a tile never shrinks below the pen-safe minimum
      const cw = W / nx; const ch = H / ny; const cs = Math.min(cw, ch);
      const offsetsFor = (n) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * k);
      const arc = (ox, oy, a0, offset, out) => {
        // quarter arc around corner (ox, oy), radius cs/2 + offset, from angle a0 to a0 + 90deg;
        // the part outside the picture is dropped (split), never clamped onto the edge
        const r = cs / 2 + offset;
        const m = Math.max(8, Math.ceil((r * Math.PI) / 2 / 0.35));
        let pts = [];
        const end = () => { if (pts.length > 1) { pts.meta = { algorithm: 'tone-truchet' }; out.push(pts); } pts = []; };
        for (let s = 0; s <= m; s++) {
          const a = a0 + (s / m) * (Math.PI / 2);
          const x = ox + Math.cos(a) * r; const y = oy + Math.sin(a) * r;
          if (x < R.x0 - 1e-9 || x > R.x1 + 1e-9 || y < R.y0 - 1e-9 || y > R.y1 + 1e-9) { end(); continue; }
          pts.push({ x, y });
        }
        end();
      };
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const x0 = R.x0 + i * cw; const y0 = R.y0 + j * ch;
          const level = Math.round(clamp(tone.sample(x0 + cw / 2, y0 + ch / 2), 0, 1) * bands);
          if (tone.sample(x0 + cw / 2, y0 + ch / 2) < cutoff || level < 1) continue;
          const flip = hash(i, j, seed) < 0.5;
          // corners: A = top-left & D = bottom-right, or B = top-right & C = bottom-left
          const ox0 = x0 + (cw - cs) / 2; const oy0 = y0 + (ch - cs) / 2;
          const corners = flip
            ? [[ox0, oy0, 0], [ox0 + cs, oy0 + cs, Math.PI]]
            : [[ox0 + cs, oy0, Math.PI / 2], [ox0, oy0 + cs, -Math.PI / 2]];
          for (const [ox, oy, a0] of corners) for (const off of offsetsFor(level)) arc(ox, oy, a0, off, paths);
        }
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
