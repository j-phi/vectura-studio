/**
 * topo algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  const { frac, applyPad, clipToDisc } = window.Vectura.AlgorithmUtils;
  window.Vectura.AlgorithmRegistry.topo = {
      generate: (p, rng, noise, bounds) => {
        const { m, width, height } = bounds;
        const inset = bounds.truncate ? m : 0;
        const left = inset;
        const top = inset;
        const w = width - inset * 2;
        const h = height - inset * 2;
        const res = Math.max(20, Math.floor(p.resolution ?? 120));
        const cols = res;
        const rows = res;
        const cellW = w / cols;
        const cellH = h / rows;
        const sensitivity = Math.max(0.01, p.sensitivity ?? 1);
        const thresholdOffset = p.thresholdOffset ?? 0;
        const levels = Math.max(1, Math.floor(p.levels ?? 10));
        const rack = window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
        const applyTile = (nx, ny, mode, padding = 0) => {
          const pad = Math.max(0, Math.min(0.45, padding));
          switch (mode) {
            case 'brick': { const row = Math.floor(ny); return { x: applyPad(frac(nx + (row % 2) * 0.5), pad), y: applyPad(frac(ny), pad) }; }
            case 'hex': { const hy = ny / 0.866; const row = Math.floor(hy); return { x: applyPad(frac(nx + (row % 2) * 0.5), pad), y: applyPad(frac(hy), pad) }; }
            case 'diamond': { const ax = nx + ny; const ay = -nx + ny; return { x: applyPad(frac(ax), pad), y: applyPad(frac(ay), pad) }; }
            case 'triangle': { let fx = frac(nx); let fy = frac(ny); if (fx + fy > 1) { fx = 1 - fx; fy = 1 - fy; } return { x: applyPad(fx, pad), y: applyPad(fy, pad) }; }
            case 'offset': { const col = Math.floor(nx); return { x: applyPad(frac(nx), pad), y: applyPad(frac(ny + (col % 2) * 0.5), pad) }; }
            case 'radial': { const r = Math.hypot(nx, ny); const a = Math.atan2(ny, nx) / (Math.PI * 2) + 0.5; return { x: applyPad(frac(r), pad) * Math.cos(applyPad(frac(a), pad) * Math.PI * 2), y: applyPad(frac(r), pad) * Math.sin(applyPad(frac(a), pad) * Math.PI * 2) }; }
            case 'checker': { const cx = Math.floor(nx); const cy = Math.floor(ny); let fx = frac(nx); if ((cx + cy) % 2 !== 0) fx = 1 - fx; return { x: applyPad(fx, pad), y: applyPad(frac(ny), pad) }; }
            case 'wave': { return { x: applyPad(frac(nx + Math.sin(ny * Math.PI * 2) * 0.1), pad), y: applyPad(frac(ny + Math.sin(nx * Math.PI * 2) * 0.1), pad) }; }
            case 'grid':
            default: return { x: applyPad(frac(nx), pad), y: applyPad(frac(ny), pad) };
          }
        };

        const { stack: defaultStack, layer: defaultLayer } =
          window.Vectura.NoiseRack.defaultConfigFor('topo', p);
        const noiseLayers = (Array.isArray(p.noises) && p.noises.length ? p.noises : defaultStack)
          .map((noiseLayer) => ({
            ...defaultLayer,
            ...(noiseLayer || {}),
            enabled: noiseLayer?.enabled !== false,
          }))
          .filter((noiseLayer) => noiseLayer.enabled !== false);

        // Every noise layer hidden: contour a gentle built-in base field instead of a flat one (a flat
        // field puts every level outside the field and draws nothing). Only used when no layer is active,
        // so any layer stack with an active noise is untouched.
        const baseFieldPhase = (p.seed ?? 0) * 0.37;
        const sampleBaseField = (worldX, worldY) => {
          const u = (worldX - left) / Math.max(1, w);
          const v = (worldY - top) / Math.max(1, h);
          return (
            Math.sin(u * Math.PI * 1.7 + 0.6 + baseFieldPhase) * Math.cos(v * Math.PI * 1.3 + baseFieldPhase * 0.5) +
            0.35 * Math.sin((u + v) * Math.PI * 2.3 - baseFieldPhase)
          );
        };

        // Each layer's projection into noise space (Topo's own centring, image framing and tiling);
        // the shared stack sampler runs the per-layer loop and the blend.
        const projectLayer = (noiseLayer) => {
          const zoom = window.Vectura.NoiseRack.resolveEffectiveZoom(noiseLayer, 0.003);
          const freq = Math.max(0.05, noiseLayer.freq ?? 1);
          const angle = ((noiseLayer.angle ?? 0) * Math.PI) / 180;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const shiftX = noiseLayer.shiftX ?? 0;
          const shiftY = noiseLayer.shiftY ?? 0;
          const tileMode = noiseLayer.tileMode || 'off';
          const tilePadding = noiseLayer.tilePadding ?? 0;
          return (worldX, worldY) => {
            let sampleX;
            let sampleY;
            if (noiseLayer.type === 'image' && tileMode === 'off') {
              const u = (worldX - inset + shiftX) / Math.max(1, w) - 0.5;
              const v = (worldY - inset + shiftY) / Math.max(1, h) - 0.5;
              sampleX = u / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1);
              sampleY = v / Math.max(0.05, noiseLayer.imageHeight ?? 1);
            } else {
              const centeredX = noiseLayer.type === 'polygon' ? worldX - (inset + w * 0.5) : worldX;
              const centeredY = noiseLayer.type === 'polygon' ? worldY - (inset + h * 0.5) : worldY;
              const dx2 = centeredX * cosA - centeredY * sinA + shiftX;
              const dy2 = centeredX * sinA + centeredY * cosA + shiftY;
              const widthScale =
                noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1) : freq;
              const heightScale =
                noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1) : 1;
              sampleX = dx2 * zoom * widthScale;
              sampleY = dy2 * zoom * heightScale;
              if (tileMode !== 'off') {
                const tiled = applyTile(sampleX, sampleY, tileMode, tilePadding);
                sampleX = tiled.x;
                sampleY = tiled.y;
                if (noiseLayer.type === 'polygon') { sampleX = (tiled.x - 0.5) * 2; sampleY = (tiled.y - 0.5) * 2; }
              }
            }
            return rack.evaluate(sampleX, sampleY, noiseLayer, { worldX, worldY, bounds });
          };
        };
        const sampleStack = window.Vectura.NoiseRack.createStackSampler({ layers: noiseLayers, rack, project: projectLayer });

        const sampleFieldNoise = (worldX, worldY) => {
          if (!noiseLayers.length) return sampleBaseField(worldX, worldY);
          return sampleStack(worldX, worldY) ?? 0;
        };

        const field = Array.from({ length: rows + 1 }, () => new Array(cols + 1).fill(0));
        let minVal = Infinity;
        let maxVal = -Infinity;
        for (let y = 0; y <= rows; y++) {
          for (let x = 0; x <= cols; x++) {
            const wx = left + x * cellW;
            const wy = top + y * cellH;
            let v = sampleFieldNoise(wx, wy);
            v = Math.sign(v) * Math.pow(Math.abs(v), 1 / sensitivity);
            if (!Number.isFinite(v)) v = 0;
            field[y][x] = v;
            minVal = Math.min(minVal, v);
            maxVal = Math.max(maxVal, v);
          }
        }

        const thresholds = [];
        // A (near) constant field has no contours; keep the thresholds finite instead of dividing by zero.
        const span = maxVal - minVal > 1e-12 ? maxVal - minVal : 1;
        // Level spread (10..100 %) narrows the band of levels about the field's midpoint; offset (-50..50 %)
        // slides it. Spread 100 / offset 0 reduces to the plain even spacing (byte-identical).
        const levelSpread = Math.max(10, Math.min(100, p.levelSpread ?? 100)) / 100;
        const levelOffset = Math.max(-50, Math.min(50, p.levelOffset ?? 0)) / 100;
        // thresholdOffset is in raw field units, but the field range depends on amplitude and sensitivity.
        // Keep the band's centre inside the field (within 45 % of the span of its midpoint) so a large
        // offset can never push every level out of range and blank the layer.
        // The user's own Level Offset (±50 %) is never clamped; only a threshold offset that would push the band
        // further out than that is limited.
        const shiftLimit = Math.max(0.45, Math.abs(levelOffset)) * span;
        const bandShift = Math.max(-shiftLimit, Math.min(shiftLimit, levelOffset * span + thresholdOffset));
        for (let i = 1; i <= levels; i++) {
          const t = minVal + span * ((1 - levelSpread) / 2 + (levelSpread * i) / (levels + 1)) + bandShift;
          thresholds.push(t);
        }
        /* w2-fills: level numbers for index contours; optional coastline at sea level */
        const thresholdMeta = thresholds.map((_, k) => ({ algorithm: 'topo', level: k }));
        if (p.indexCoast) {
          const sea = Math.max(0, Math.min(1, p.seaLevel ?? 0.35));
          thresholds.push(minVal + sea * span + thresholdOffset);
          thresholdMeta.push({ algorithm: 'topo', level: -1, role: 'coast' });
        }
        /* end w2-fills */

        const sampleField = (x, y) => {
          const gx = Math.max(0, Math.min(cols, (x - left) / cellW));
          const gy = Math.max(0, Math.min(rows, (y - top) / cellH));
          const x0 = Math.floor(gx);
          const y0 = Math.floor(gy);
          const x1 = Math.min(cols, x0 + 1);
          const y1 = Math.min(rows, y0 + 1);
          const tx = gx - x0;
          const ty = gy - y0;
          const v00 = field[y0][x0];
          const v10 = field[y0][x1];
          const v01 = field[y1][x0];
          const v11 = field[y1][x1];
          const vx0 = v00 + (v10 - v00) * tx;
          const vx1 = v01 + (v11 - v01) * tx;
          return vx0 + (vx1 - vx0) * ty;
        };

        const refineByGradient = (pt, threshold) => {
          const hStep = Math.min(cellW, cellH) * 0.5;
          const fx = (sampleField(pt.x + hStep, pt.y) - sampleField(pt.x - hStep, pt.y)) / (2 * hStep);
          const fy = (sampleField(pt.x, pt.y + hStep) - sampleField(pt.x, pt.y - hStep)) / (2 * hStep);
          const denom = fx * fx + fy * fy + 1e-6;
          const diff = sampleField(pt.x, pt.y) - threshold;
          return { x: pt.x - (diff * fx) / denom, y: pt.y - (diff * fy) / denom };
        };

        const pointKey = (pt) => `${(pt?.x ?? 0).toFixed(3)},${(pt?.y ?? 0).toFixed(3)}`;
        const isClosedPath = (path) =>
          Array.isArray(path) && path.length > 2 && pointKey(path[0]) === pointKey(path[path.length - 1]);
        const ensureClosedPath = (path) => {
          if (!Array.isArray(path) || path.length < 2) return path;
          const next = path.slice();
          if (isClosedPath(next)) {
            const first = next[0];
            next[next.length - 1] = { x: first.x, y: first.y };
            return next;
          }
          const first = next[0];
          next.push({ x: first.x, y: first.y });
          return next;
        };

        const smoothPath = (path, iterations = 1, closed = false) => {
          let pts = path.slice();
          if (closed && pts.length > 1 && isClosedPath(pts)) {
            pts = pts.slice(0, -1);
          }
          for (let iter = 0; iter < iterations; iter++) {
            if (pts.length < 2) break;
            const next = [];
            if (closed) {
              for (let i = 0; i < pts.length; i++) {
                const p0 = pts[i];
                const p1 = pts[(i + 1) % pts.length];
                const q = { x: p0.x * 0.75 + p1.x * 0.25, y: p0.y * 0.75 + p1.y * 0.25 };
                const r = { x: p0.x * 0.25 + p1.x * 0.75, y: p0.y * 0.25 + p1.y * 0.75 };
                next.push(q, r);
              }
            } else {
              for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[i];
                const p1 = pts[i + 1];
                const q = { x: p0.x * 0.75 + p1.x * 0.25, y: p0.y * 0.75 + p1.y * 0.25 };
                const r = { x: p0.x * 0.25 + p1.x * 0.75, y: p0.y * 0.25 + p1.y * 0.75 };
                next.push(q, r);
              }
            }
            pts = next;
          }
          if (closed && pts.length > 2) {
            pts.push({ x: pts[0].x, y: pts[0].y });
          }
          return pts;
        };

        const discClip = p.clipShape === 'circle';
        const clipRadius = Math.max(5, Math.min(400, p.clipRadius ?? 80));
        const paths = [];
        const contourSets = window.Vectura.AlgorithmUtils.isoContours(field, thresholds, {
          left,
          top,
          cellW,
          cellH,
          refine: p.mappingMode === 'gradient' ? refineByGradient : undefined,
        });
        thresholds.forEach((threshold, thresholdIndex) => {
          contourSets[thresholdIndex].forEach((path) => {
            if (path.length < 2) return;
            const closed = isClosedPath(path);
            let next = path;
            if (p.mappingMode === 'smooth') next = smoothPath(path, 1, closed);
            if (p.mappingMode === 'bezier') next = smoothPath(path, 2, closed);
            if (closed) next = ensureClosedPath(next);
            /* w2-fills */
            next.meta = { ...(next.meta || {}), ...thresholdMeta[thresholdIndex] };
            /* end w2-fills */
            if (discClip) {
              // Circular clip about the page centre, after smoothing (runs keep the contour's meta).
              const { runs, whole } = clipToDisc(next, width / 2, height / 2, clipRadius);
              if (whole && runs.length === 1) { paths.push(next); return; }
              runs.forEach((run) => {
                if (run.length < 2) return;
                run.meta = { ...next.meta };
                paths.push(run);
              });
              return;
            }
            paths.push(next);
          });
        });

        /* w2-fills: every Nth contour (and the coastline) to a second pen */
        if (window.Vectura.IndexContour && (Number(p.indexEvery) >= 1 || p.indexCoast)) {
          window.Vectura.IndexContour.apply(paths, { every: p.indexEvery, penSlot: p.indexPenSlot });
        }
        /* end w2-fills */
        return paths;
      },
      formula: (p) =>
        `field = Σ Noise Rack layers over x,y\ncontours = marchingSquares(field, ${p.levels})\nmapping = ${p.mappingMode || 'marching'}`,
    };
})();
