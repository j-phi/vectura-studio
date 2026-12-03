/**
 * ToneStyles "burin" — engraving-style parallel lines that bend with the picture's relief and swell
 * in the shadows.
 *
 * Each ribbon is a base line at pitch `spacingMm`. Relief: the base line is pushed sideways by the
 * tone gradient across it (tanh-limited, smoothed along the line), so lines bend around forms.
 * Swell: a ribbon is made of up to `strands` offset passes (centre first, then alternating sides);
 * strand k only draws where tone exceeds its threshold, so darker tone = a wider ribbon of
 * back-and-forth strands. Strands run in alternating directions (a serpentine, so the pen travels
 * little). Strand gap = the pen clamp; pitch is raised to strands x clamp; relief amplitude is
 * capped by the slack that leaves, so no two lines are ever closer than the clamp.
 */
(function registerBurinStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3, hatch: { maxSamples: 2000000 } };
  const { clamp, num } = U;

  // strand index order: centre, then alternating sides (0, +1, -1, +2, ...)
  const strandOffsetIndex = (k) => (k === 0 ? 0 : (k % 2 === 1 ? (k + 1) / 2 : -k / 2));

  ToneStyles.register('burin', {
    label: 'Burin Engraving',
    defaults: { angleDeg: 20, spacingMm: 2.4, strands: 3, relief: 0.8, swellStart: 0.12, stepMm: 0.4, maxLines: 3000 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const S = clamp(Math.floor(num(p.strands, 3)), 1, 5);
      const paths = [];
      let pitch = Math.max(num(p.spacingMm, 2.4), S * minGap);
      const maxLines = Math.max(1, Math.floor(num(p.maxLines, 3000)));
      const R = U.rectOf(tone);
      const half = Math.hypot(tone.widthMm, tone.heightMm) / 2;
      if ((2 * half) / pitch > maxLines) {
        pitch = (2 * half) / maxLines;
        U.addNote(paths, 'Line Spacing', 'Burin line cap reached: raise Line Spacing to keep the full picture.');
      }
      const slack = Math.max(0, pitch - S * minGap);
      const amp = (slack / 2) * clamp(num(p.relief, 0.8), 0, 1);
      if (num(p.relief, 0.8) > 0 && slack < 0.1) U.addNote(paths, 'Line Spacing', 'Burin lines cannot bend at this Line Spacing: raise Line Spacing or lower Strands (Swell).');
      const swellStart = clamp(num(p.swellStart, 0.12), 0.01, 0.9);
      const maxSamples = Math.max(1000, Math.floor(num(p.maxSamples, (c.hatch && c.hatch.maxSamples) || 2000000)));
      let step = Math.max(0.1, num(p.stepMm, 0.4));
      const estSamples = ((2 * half) / pitch) * ((2 * half) / step);
      if (estSamples > maxSamples) {
        step = (((2 * half) / pitch) * (2 * half)) / maxSamples;
        U.addNote(paths, 'Line Spacing', 'Burin sampling budget reached: raise Line Spacing.');
      }
      const th = (num(p.angleDeg, 20) * Math.PI) / 180;
      const dx = Math.cos(th); const dy = Math.sin(th); const nx = -dy; const ny = dx;
      const cx = (R.x0 + R.x1) / 2; const cy = (R.y0 + R.y1) / 2;
      const delta = Math.max(0.5, pitch * 0.5);
      const K = Math.ceil(half / pitch);
      const n = Math.ceil((2 * half) / step);
      const inside = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      let serp = 0;
      for (let k = -K; k <= K; k++) {
        const px = cx + nx * k * pitch; const py = cy + ny * k * pitch;
        // sample the ribbon centre: base position, tone, displacement
        const base = []; // {bx,by,cov,d} or null outside
        for (let i = 0; i <= n; i++) {
          const t = -half + (i / n) * (2 * half);
          const bx = px + dx * t; const by = py + dy * t;
          if (!inside(bx, by)) { base.push(null); continue; }
          const cov = tone.sample(bx, by);
          const g = (tone.sample(bx + nx * delta, by + ny * delta) - tone.sample(bx - nx * delta, by - ny * delta)) / (2 * delta);
          base.push({ bx, by, cov, d: g });
        }
        // smooth the gradient along the line (forward-backward running mean), then limit
        const W = 6;
        const sm = (arr) => { // moving average over non-null neighbours
          const out = arr.map(() => 0);
          for (let i = 0; i < arr.length; i++) {
            if (!arr[i]) continue;
            let s = 0; let cnt = 0;
            for (let j = Math.max(0, i - W); j <= Math.min(arr.length - 1, i + W); j++) if (arr[j]) { s += arr[j].d; cnt += 1; }
            out[i] = s / cnt;
          }
          return out;
        };
        const dSm = sm(base);
        const disp = dSm.map((g) => amp * Math.tanh((g * pitch * 6) * 1));
        let rowStrands = [];
        for (let s = 0; s < S; s++) {
          const off = strandOffsetIndex(s) * minGap;
          const thr = S === 1 ? swellStart : swellStart + ((1 - swellStart) * 0.85 * s) / S;
          let run = [];
          const runs = [];
          for (let i = 0; i < base.length; i++) {
            const b = base[i];
            if (!b || b.cov < thr) { if (run.length > 1) runs.push(run); run = []; continue; }
            const o = off + disp[i];
            const qx = b.bx + nx * o; const qy = b.by + ny * o;
            // points pushed outside the picture end the run (clamping would pile strands onto the edge)
            if (!inside(qx, qy)) { if (run.length > 1) runs.push(run); run = []; continue; }
            run.push({ x: qx, y: qy });
          }
          if (run.length > 1) runs.push(run);
          rowStrands = rowStrands.concat(runs.map((r) => ({ s, r })));
        }
        for (const { r } of rowStrands) {
          if (serp % 2 === 1) r.reverse();
          serp += 1;
          r.meta = { algorithm: 'tone-burin' };
          paths.push(r);
        }
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
