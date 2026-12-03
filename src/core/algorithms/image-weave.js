/**
 * imageWeave algorithm — "Weave".
 *
 * A picture is rendered as a stack of parallel lines that waver side-to-side; the
 * local darkness of the image drives BOTH the wave amplitude and its frequency, so
 * shadows read as tight high-amplitude wobble and highlights flatten to near-straight
 * lines. One continuous pen stroke per row makes it ideal plotter line art; the
 * Continuity control can thread the rows into a single boustrophedon stroke (single)
 * or stitch them with ladder connectors on both ends (double), mirroring Wavetable.
 * With no uploaded picture it weaves the built-in shaded sphere.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

  /* w4-image-b */
  const noticeCache = new Map();
  const noticeKey = (p) => JSON.stringify([p.weaveLayout, p.lineCount, p.detail, p.frequency, p.spiralCenterX, p.spiralCenterY, p.lineAngle]);
  /* end w4-image-b */

  window.Vectura.AlgorithmRegistry.imageWeave = {
    generate: (p, rng, noise, bounds) => {
      const IS = Vectura.ImageSource;
      if (!IS) return [];
      IS.ensure(p, () => { try { Vectura.appInstance && Vectura.appInstance.regen && Vectura.appInstance.regen(); } catch (e) {} });
      const luma = IS.resolveLuma(p);

      const { m, dW, dH } = bounds;
      const aspect = IS.aspect(p);
      let rectW = dW; let rectH = dW / aspect;
      if (rectH > dH) { rectH = dH; rectW = dH * aspect; }
      const cx = m + dW / 2; const cy = m + dH / 2;

      /* w2-image-e */
      // Engraved-ribbon / stepped-block engine (new params default to the classic wobble).
      if ((p.weaveStyle === 'ribbon' || p.weaveStyle === 'block') && Vectura.ImageWeaveRibbon) {
        const lumaRaw = IS.resolveLuma({ ...p, brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 100 });
        return Vectura.ImageWeaveRibbon.generate(p, { luma, lumaRaw, rectW, rectH, cx, cy, penWidth: bounds.penWidth });
      }
      /* end w2-image-e */
      const lineCount = clamp(Math.round(finite(p.lineCount, 160)), 10, 1000);
      const amplitude = Math.max(0, finite(p.amplitude, 1.2));
      const frequency = clamp(finite(p.frequency, 5000), 5, 10000);
      const detail = clamp(finite(p.detail, 72) / 100, 0.01, 1);
      const angle = (finite(p.lineAngle, 0) * Math.PI) / 180;
      const drawWhite = p.drawWhiteAreas !== false;
      const continuity = ['none', 'single', 'double'].includes(p.continuity) ? p.continuity : 'none';
      const WHITE_TONE = 0.004;

      // Cycle budget grows non-linearly with the Frequency knob; sample count scales
      // with Detail and the cycle target, capped for bounded cost.
      const targetCycles = 1 + Math.pow(frequency / 10000, 0.85) * 900;
      const sampleBudget = clamp(Math.floor(2200000 / lineCount), 320, 5200);
      const samples = clamp(Math.round(96 + detail * 220 + targetCycles * 4), 48, sampleBudget);
      const basePhaseStep = (Math.PI * 2 * targetCycles) / Math.max(1, samples);
      const span = Math.SQRT2; // cover the rotated diagonal of the unit square

      /* w4-image-b: wave shape, spiral layout, second perpendicular set (defaults reproduce the classic sine rows) */
      const SHAPES = ['sine', 'triangle', 'sawtooth', 'square', 'loops'];
      const waveShape = SHAPES.includes(p.waveShape) ? p.waveShape : 'sine';
      const spiral = p.weaveLayout === 'spiral';
      const crossSet = p.crossSet === true && !spiral;
      const TAU = Math.PI * 2;
      // Unit wave (-1..1) of the phase. `sine` keeps the exact classic expression.
      const unitWave = (ph) => {
        switch (waveShape) {
          case 'triangle': return (2 / Math.PI) * Math.asin(Math.sin(ph));
          case 'sawtooth': { const t = ph / TAU; return 2 * (t - Math.floor(t + 0.5)); }
          case 'square': return clamp(Math.sin(ph) * 6, -1, 1);
          default: return Math.sin(ph);
        }
      };
      const loops = waveShape === 'loops';
      /* end w4-image-b */

      // Build every row's in-bounds runs for one line direction (a row breaks into several when
      // Draw White Areas is off). Continuity is applied afterward, so sampling is always forward
      // and the boustrophedon reversal stays purely post-hoc.
      const buildRows = (rowAngle) => {
        const cos = Math.cos(rowAngle); const sin = Math.sin(rowAngle);
        // Perpendicular (to the row direction) along which the wobble is applied, in mm.
        const normalX = -sin; const normalY = cos;
        const rowRuns = [];
        for (let row = 0; row < lineCount; row++) {
          const rowT = lineCount === 1 ? 0.5 : row / (lineCount - 1);
          const localV = (rowT - 0.5) * span;
          // Row-constant halves of the rotation — hoisted out of the per-sample loop
          // (same products, so bit-identical to inlining localV * sin / cos).
          const lvSin = localV * sin;
          const lvCos = localV * cos;
          const runs = [];
          let seg = [];
          const flush = () => { if (seg.length > 1) runs.push(seg); seg = []; };
          let phase = 0;
          for (let s = 0; s <= samples; s++) {
            const t = s / samples;
            const localU = (t - 0.5) * span;
            // Rotate the row by lineAngle into image uv space (centred on 0.5).
            const u = 0.5 + localU * cos - lvSin;
            const v = 0.5 + localU * sin + lvCos;
            if (u < 0 || u > 1 || v < 0 || v > 1) { flush(); continue; }
            const darkness = 1 - luma(u, v);
            if (!drawWhite && darkness <= WHITE_TONE) { flush(); continue; }
            phase += basePhaseStep * (0.18 + darkness * 0.82);
            const offset = (waveShape === 'sine' ? Math.sin(phase) : unitWave(phase)) * amplitude * darkness;
            let px = cx + (u - 0.5) * rectW + normalX * offset;
            let py = cy + (v - 0.5) * rectH + normalY * offset;
            if (loops) {
              // Loop: the along-row shift is the quarter-turn partner of the sideways shift.
              const along = Math.cos(phase) * amplitude * darkness;
              px += cos * along; py += sin * along;
            }
            seg.push({ x: px, y: py });
          }
          flush();
          rowRuns.push(runs);
        }
        return rowRuns;
      };

      /* w4-image-b: one Archimedean spiral from a movable centre; wiggle runs across the spiral arm */
      let spiralNote = null;
      const buildSpiral = () => {
        const ucx = clamp(finite(p.spiralCenterX, 0.5), 0, 1); const ucy = clamp(finite(p.spiralCenterY, 0.5), 0, 1);
        const mx = cx + (ucx - 0.5) * rectW; const my = cy + (ucy - 0.5) * rectH;
        const x0 = cx - rectW / 2; const y0 = cy - rectH / 2;
        const maxR = Math.max(
          Math.hypot(mx - x0, my - y0), Math.hypot(mx - (x0 + rectW), my - y0),
          Math.hypot(mx - x0, my - (y0 + rectH)), Math.hypot(mx - (x0 + rectW), my - (y0 + rectH)),
        );
        const pitch = maxR / lineCount; // radial gap between arms (mm)
        const rowStep = (span * rectW) / samples; // same sample pitch as a row
        const totalLen = (Math.PI * maxR * maxR) / Math.max(1e-6, pitch);
        const MAX_POINTS = 250000;
        const step = Math.max(rowStep, totalLen / MAX_POINTS);
        if (step > rowStep * 1.001) {
          spiralNote = { severity: 'warn', controls: ['lineCount', 'detail'], message: 'Point budget reached: the spiral wiggle is coarser than the rows. Lower Lines or Detail to remove this limit.' };
        }
        const startA = angle;
        const runs = [];
        let seg = [];
        const flush = () => { if (seg.length > 1) runs.push(seg); seg = []; };
        let phase = 0; let theta = 0; let guard = 0;
        // Arc-length stepping: dTheta = step / r (r floored so the centre does not stall).
        while (guard++ < MAX_POINTS + 10) {
          const r = pitch * theta / TAU;
          if (r > maxR) break;
          const a = theta + startA;
          const ca = Math.cos(a); const sa = Math.sin(a);
          const bx = mx + ca * r; const by = my + sa * r;
          const u = 0.5 + (bx - cx) / rectW; const v = 0.5 + (by - cy) / rectH;
          theta += step / Math.max(r, step);
          if (u < 0 || u > 1 || v < 0 || v > 1) { flush(); continue; }
          const darkness = 1 - luma(u, v);
          if (!drawWhite && darkness <= WHITE_TONE) { flush(); continue; }
          phase += basePhaseStep * (0.18 + darkness * 0.82);
          const offset = (waveShape === 'sine' ? Math.sin(phase) : unitWave(phase)) * amplitude * darkness;
          // Spiral arm direction is the tangent (-sa, ca); the wiggle goes along the radius (ca, sa).
          let px = bx + ca * offset; let py = by + sa * offset;
          if (loops) { const along = Math.cos(phase) * amplitude * darkness; px += -sa * along; py += ca * along; }
          seg.push({ x: px, y: py });
        }
        flush();
        return [runs];
      };
      /* end w4-image-b */

      // Turn one set of rows into paths according to Continuity.
      const assemble = (rowRuns, paths) => {
        if (continuity === 'single') {
          // One continuous boustrophedon stroke: reverse odd rows, then thread every
          // run together, inserting a jump point wherever successive ends don't meet.
          const snake = [];
          rowRuns.forEach((runs, row) => {
            if (!runs.length) return;
            const ordered = row % 2 === 1
              ? runs.slice().reverse().map((run) => run.slice().reverse())
              : runs;
            ordered.forEach((run) => {
              if (run.length < 2) return;
              if (snake.length) {
                const last = snake[snake.length - 1];
                const start = run[0];
                if (last.x !== start.x || last.y !== start.y) snake.push({ x: start.x, y: start.y });
              }
              snake.push(...run);
            });
          });
          if (snake.length > 1) {
            snake.meta = { algorithm: 'imageWeave', straight: true };
            paths.push(snake);
          }
        } else {
          rowRuns.forEach((runs) => {
            runs.forEach((run) => {
              if (run.length > 1) {
                run.meta = { algorithm: 'imageWeave', straight: true };
                paths.push(run);
              }
            });
          });
          if (continuity === 'double') {
            // Keep rows separate but stitch consecutive rows on BOTH ends, ladder-style.
            const ends = rowRuns.map((runs) => {
              if (!runs.length) return null;
              const first = runs[0];
              const last = runs[runs.length - 1];
              return { left: first[0], right: last[last.length - 1] };
            });
            for (let i = 0; i < ends.length - 1; i++) {
              const a = ends[i];
              const b = ends[i + 1];
              if (!a || !b) continue;
              if (a.left && b.left) {
                const link = [a.left, b.left];
                link.meta = { algorithm: 'imageWeave', straight: true };
                paths.push(link);
              }
              if (a.right && b.right) {
                const link = [a.right, b.right];
                link.meta = { algorithm: 'imageWeave', straight: true };
                paths.push(link);
              }
            }
          }
        }
      };

      const paths = [];
      assemble(spiral ? buildSpiral() : buildRows(angle), paths);
      /* w4-image-b */
      if (crossSet) assemble(buildRows(angle + Math.PI / 2), paths);
      noticeCache.set(noticeKey(p), spiralNote);
      /* end w4-image-b */
      return paths.filter((path) => path.length > 1);
    },
    /* w4-image-b */
    noticeForParams: (p) => noticeCache.get(noticeKey(p || {})) || null,
    /* end w4-image-b */
    formula: () => 'lateral wobble: freq & amplitude ∝ darkness(u,v)',
  };
})();
