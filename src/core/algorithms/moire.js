/**
 * Moire curtain algorithm definition.
 *
 * Two to four line fields (parallel lines or concentric circles), each warped by a smooth wave
 * (plus the shared Noise Rack) and offset by a per-field phase, so they interfere. Every field is
 * densely sampled; the layer's Curves option fits the samples to beziers. Each field is stamped
 * with its own pen (successive pens from the pen list).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  // Path budget: total lines over all fields. Past it the spacing is widened (never an empty result).
  const MAX_LINES = 1200;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Lines one parameter set would draw per field, before budget thinning (also read by the control hint).
  const estimateLines = (p = {}, width = 297, height = 210) => {
    const fields = Math.round(clamp(num(p.fieldCount, 2), 1, 4));
    const spacing = Math.max(0.2, num(p.spacing, 3));
    const reach = Math.hypot(width, height) / 2;
    const perField = (p.lineType === 'circles' ? reach + num(p.circleShift, 0) * 2 : reach * 2) / spacing;
    return Math.ceil(perField) * fields;
  };

  // Liang-Barsky: portion of segment a->b inside the rectangle, as [t0, t1] or null.
  const clipSegment = (a, b, rect) => {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const edges = [
      [-dx, a.x - rect.x0],
      [dx, rect.x1 - a.x],
      [-dy, a.y - rect.y0],
      [dy, rect.y1 - a.y],
    ];
    for (let i = 0; i < 4; i++) {
      const [pk, qk] = edges[i];
      if (Math.abs(pk) < 1e-12) {
        if (qk < 0) return null;
      } else {
        const t = qk / pk;
        if (pk < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
      }
    }
    return t0 <= t1 ? [t0, t1] : null;
  };

  // Split a sampled polyline into runs inside the rectangle (crossings interpolated onto the edge).
  const clipPolyline = (pts, rect, closed) => {
    const runs = [];
    let run = null;
    let allInside = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const hit = clipSegment(a, b, rect);
      if (!hit) { run = null; allInside = false; continue; }
      const p0 = { x: a.x + (b.x - a.x) * hit[0], y: a.y + (b.y - a.y) * hit[0] };
      const p1 = { x: a.x + (b.x - a.x) * hit[1], y: a.y + (b.y - a.y) * hit[1] };
      if (hit[0] > 0 || hit[1] < 1) allInside = false;
      if (!run || hit[0] > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    if (closed && allInside && runs.length === 1) return { runs, closed: true };
    return { runs, closed: false };
  };

  const resolvePens = () => {
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const cx = width / 2;
    const cy = height / 2;
    const fields = Math.round(clamp(num(p.fieldCount, 2), 1, 4));
    const circles = p.lineType === 'circles';
    let spacing = clamp(num(p.spacing, 3), 0.2, 40);
    const spacingStep = num(p.spacingStep, 0) / 100;
    const baseAngle = num(p.angle, 0);
    const angleStep = num(p.angleStep, 4);
    const warpAmp = clamp(num(p.warpAmp, 5), 0, 100);
    const warpFreq = clamp(num(p.warpFreq, 3), 0, 60);
    const phaseStep = num(p.phaseStep, 90);
    const shift = num(p.circleShift, 14);

    // Budget: widen the spacing so the total line count fits, and say which control to change.
    let notice = null;
    const want = estimateLines({ ...p, spacing }, width, height);
    if (want > MAX_LINES) {
      const factor = want / MAX_LINES;
      spacing *= factor;
      notice = {
        control: 'spacing',
        message: `Moire would draw ${want} lines; spacing widened to ${spacing.toFixed(1)} mm. Raise Line Spacing or lower Fields.`,
      };
    }

    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = noiseLayers.length && NoiseRack && noise ? NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;
    const noiseAt = (x, y, phaseShiftMm) => {
      if (!rack) return 0;
      let combined;
      const meta = { worldX: x, worldY: y };
      for (let i = 0; i < noiseLayers.length; i++) {
        const layer = noiseLayers[i];
        const v = rack.sampleScalar(x + phaseShiftMm, y, layer, meta) * (layer.amplitude ?? 1);
        combined = combined === undefined ? v : NoiseRack.combineBlend({ combined, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
      }
      return combined ?? 0;
    };

    const pens = p.fieldPens === false ? [] : resolvePens();
    const reach = Math.hypot(width, height) / 2;
    const paths = [];

    for (let f = 0; f < fields; f++) {
      const angle = (baseAngle + f * angleStep) * DEG;
      const fieldSpacing = Math.max(0.2, spacing * (1 + f * spacingStep));
      const phase = (f * phaseStep) * DEG; // radians
      const phaseFrac = ((f * phaseStep) / 360);
      const noiseShift = phaseFrac * 100;
      const penId = pens.length > 1 ? pens[f % pens.length].id : null;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      const nx = -dirY;
      const ny = dirX;
      const push = (pts, closed, lineIndex) => {
        const { runs, closed: stillClosed } = clipPolyline(pts, rect, closed);
        runs.forEach((run) => {
          if (run.length < 2) return;
          const meta = { algorithm: 'moire', field: f, line: lineIndex };
          if (penId) meta.penId = penId;
          if (stillClosed) meta.closed = true;
          run.meta = meta;
          paths.push(run);
        });
      };

      if (!circles) {
        const wavelength = warpFreq > 0 ? 100 / warpFreq : 100;
        const step = clamp(wavelength / 24, 0.6, 4);
        const count = Math.ceil(reach / fieldSpacing) + 1;
        const lineShift = phaseFrac * fieldSpacing;
        for (let k = -count; k <= count; k++) {
          const off = k * fieldSpacing + lineShift;
          const pts = [];
          const n = Math.ceil((reach * 2) / step);
          for (let i = 0; i <= n; i++) {
            const t = -reach + i * step;
            const x = cx + dirX * t + nx * off;
            const y = cy + dirY * t + ny * off;
            const w = warpAmp * Math.sin(TAU * warpFreq * t / 100 + phase) + noiseAt(x, y, noiseShift);
            pts.push({ x: x + nx * w, y: y + ny * w });
          }
          push(pts, false, k);
        }
      } else {
        const ccx = cx + dirX * shift * f;
        const ccy = cy + dirY * shift * f;
        const maxR = Math.hypot(Math.max(ccx, width - ccx), Math.max(ccy, height - ccy)) + warpAmp;
        const lobes = Math.round(warpFreq);
        const lineShift = phaseFrac * fieldSpacing;
        for (let k = 0; ; k++) {
          const radius = k * fieldSpacing + lineShift;
          if (radius > maxR) break;
          if (radius <= 0.01) continue;
          const stepLen = clamp(Math.sqrt(8 * radius * 0.04), 1, 4);
          const n = Math.max(48, Math.ceil((TAU * radius) / stepLen));
          const pts = [];
          for (let i = 0; i <= n; i++) {
            const th = (i / n) * TAU;
            const bx = ccx + Math.cos(th) * radius;
            const by = ccy + Math.sin(th) * radius;
            const w = warpAmp * Math.sin(lobes * th + phase) + noiseAt(bx, by, noiseShift);
            pts.push({ x: ccx + Math.cos(th) * (radius + w), y: ccy + Math.sin(th) * (radius + w) });
          }
          // Close the ring exactly so the seam has no gap or kink.
          pts[pts.length - 1] = { x: pts[0].x, y: pts[0].y };
          push(pts, true, k);
        }
      }
    }
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.MoireMath = { estimateLines, MAX_LINES };
  window.Vectura.AlgorithmRegistry.moire = {
    generate,
    formula: (p = {}) => `${Math.round(clamp(num(p.fieldCount, 2), 1, 4))} warped line fields offset by phase; the overlap interferes.`,
  };
})();
