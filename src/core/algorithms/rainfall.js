/**
 * rainfall algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  const { frac, applyPad } = window.Vectura.AlgorithmUtils;
  // Spiral drop fill point budget (deep audit F17): at least 600 points, or 200 per mm of fill radius.
  const SPIRAL_MIN_STEP_BUDGET = 600;
  const SPIRAL_STEPS_PER_MM = 200;
  window.Vectura.AlgorithmRegistry.rainfall = {
      generate: (p, rng, noise, bounds) => {
        const T = (window.Vectura.AlgorithmTuning && window.Vectura.AlgorithmTuning.rainfall) || {
          noiseScale: 0.01,
          gustScale: 0.003,
          spiralFactor: 0.5,
          paddingMax: 0.45,
        };
        const HEX_RATIO = Math.sqrt(3) / 2;
        const { m, dW, dH, width, height } = bounds;
        const count = Math.max(1, Math.floor(p.count ?? 1));
        const traceLength = Math.max(0.01, p.traceLength ?? 40);
        const traceStep = Math.max(1, p.traceStep ?? 4);
        const lengthJitter = Math.max(0, Math.min(1, p.lengthJitter ?? 0));
        const stepJitter = Math.max(0, Math.min(1, p.stepJitter ?? 0));
        const turbulence = Math.max(0, p.turbulence ?? 0);
        const gustStrength = Math.max(0, Math.min(1, p.gustStrength ?? 0));
        const rainfallAngle = ((p.rainfallAngle ?? 150) * Math.PI) / 180;
        const angleJitter = ((p.angleJitter ?? 0) * Math.PI) / 180;
        const windStrength = Math.max(0, p.windStrength ?? 0);
        const windAngle = ((p.windAngle ?? 180) * Math.PI) / 180;
        const fillAngle = ((p.fillAngle ?? 0) * Math.PI) / 180;
        const fillAmplitude = Math.max(0.1, p.fillAmplitude ?? 1.0);
        const fillShiftX = p.fillShiftX ?? 0;
        const fillShiftY = p.fillShiftY ?? 0;
        const dropSize = Math.max(0, p.dropSize ?? 0);
        const dropSizeJitter = Math.max(0, Math.min(1, p.dropSizeJitter ?? 0));
        const widthMultiplier = Math.max(1, Math.round(p.widthMultiplier ?? 1));
        const thickeningMode = p.thickeningMode || 'parallel';
        const dropShape = p.dropShape || 'none';
        const dropFill = p.dropFill || 'none';
        const fillDensity = Math.max(0.1, p.fillDensity ?? 1);
        const fillPadding = Math.max(0, p.fillPadding ?? 0);
        const trailBreaks = p.trailBreaks || 'none';
        const breakSpacing = Math.max(1, p.breakSpacing ?? 10);
        const breakLengthJitter = Math.max(0, Math.min(1, p.breakLengthJitter ?? 0));
        const breakWidthJitter = Math.max(0, Math.min(1, p.breakWidthJitter ?? 0));
        const breakRandomness = Math.max(0, Math.min(1, p.breakRandomness ?? 0));
        const noiseScale = T.noiseScale;
        const gustScale = T.gustScale;
        const noiseApply = p.noiseApply || 'trails';

        // Arch-7 (audit 2026-05-20): trail wobble + gust used to bypass the
        // rack via raw `noise.noise2D(...)` calls. We now share a single
        // rack evaluator across the main noise stack AND the wobble/gust
        // samplers so rainfall has exactly one noise space, per
        // docs/noise-rack-architecture.md.
        const rack = window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
        // Minimal simplex layer-def used solely for the per-step trail
        // displacement samples below. `type: 'simplex'` makes
        // `rack.evaluate(x, y, …)` fall through to `noise.noise2D(x, y)`,
        // so this is byte-identical to the previous bypass when the raw
        // `(px * scale, py * scale)` coordinates are passed in directly.
        const TRAIL_NOISE_DEF = { type: 'simplex' };

        const buildNoiseStack = () => {
          const inset = bounds.truncate ? m : 0;
          const innerW = width - inset * 2;
          const innerH = height - inset * 2;
          const applyTile = (nx, ny, mode, padding = 0) => {
            const pad = Math.max(0, Math.min(T.paddingMax, padding));
            switch (mode) {
              case 'brick': {
                const row = Math.floor(ny);
                const fx = applyPad(frac(nx + (row % 2) * 0.5), pad);
                const fy = applyPad(frac(ny), pad);
                return { x: fx, y: fy };
              }
              case 'hex': {
                const hy = ny / HEX_RATIO;
                const row = Math.floor(hy);
                const fx = applyPad(frac(nx + (row % 2) * 0.5), pad);
                const fy = applyPad(frac(hy), pad);
                return { x: fx, y: fy };
              }
              case 'diamond': {
                const ax = nx + ny;
                const ay = -nx + ny;
                const fx = applyPad(frac(ax), pad);
                const fy = applyPad(frac(ay), pad);
                return { x: fx, y: fy };
              }
              case 'triangle': {
                let fx = frac(nx);
                let fy = frac(ny);
                if (fx + fy > 1) {
                  fx = 1 - fx;
                  fy = 1 - fy;
                }
                return { x: applyPad(fx, pad), y: applyPad(fy, pad) };
              }
              case 'offset': {
                const col = Math.floor(nx);
                const fx = applyPad(frac(nx), pad);
                const fy = applyPad(frac(ny + (col % 2) * 0.5), pad);
                return { x: fx, y: fy };
              }
              case 'radial': {
                const r = Math.hypot(nx, ny);
                const a = Math.atan2(ny, nx) / (Math.PI * 2) + 0.5;
                const rr = applyPad(frac(r), pad);
                const aa = applyPad(frac(a), pad) * Math.PI * 2;
                return { x: rr * Math.cos(aa), y: rr * Math.sin(aa) };
              }
              case 'spiral': {
                const r = Math.hypot(nx, ny);
                const a = Math.atan2(ny, nx) / (Math.PI * 2) + 0.5;
                const spiral = r + a * T.spiralFactor;
                const rr = applyPad(frac(spiral), pad);
                const aa = applyPad(frac(a), pad) * Math.PI * 2;
                return { x: rr * Math.cos(aa), y: rr * Math.sin(aa) };
              }
              case 'checker': {
                const cx = Math.floor(nx);
                const cy = Math.floor(ny);
                let fx = frac(nx);
                let fy = frac(ny);
                if ((cx + cy) % 2 !== 0) fx = 1 - fx;
                return { x: applyPad(fx, pad), y: applyPad(fy, pad) };
              }
              case 'wave': {
                const fx = applyPad(frac(nx + Math.sin(ny * Math.PI * 2) * 0.1), pad);
                const fy = applyPad(frac(ny + Math.sin(nx * Math.PI * 2) * 0.1), pad);
                return { x: fx, y: fy };
              }
              case 'grid':
              default: {
                const fx = applyPad(frac(nx), pad);
                const fy = applyPad(frac(ny), pad);
                return { x: fx, y: fy };
              }
            }
          };
          const noiseBase = {
            enabled: true,
            type: p.noiseType || 'simplex',
            blend: 'add',
            amplitude: p.amplitude ?? 0,
            zoom: p.zoom ?? 0.02,
            freq: p.freq ?? 1,
            angle: p.noiseAngle ?? 0,
            shiftX: 0,
            shiftY: 0,
            tileMode: 'off',
            tilePadding: 0,
            patternScale: 1,
            warpStrength: 1,
            cellularScale: 1,
            cellularJitter: 1,
            stepsCount: 5,
            seed: 0,
            noiseStyle: 'linear',
            noiseThreshold: 0,
            imageWidth: 1,
            imageHeight: 1,
            microFreq: 0,
            imageInvertColor: false,
            imageInvertOpacity: false,
            imageId: p.noiseImageId || '',
            imageName: p.noiseImageName || '',
            imageAlgo: p.imageAlgo || 'luma',
            imageEffects: [
              {
                id: 'effect-1',
                enabled: true,
                mode: 'luma',
                imageBrightness: 0,
                imageLevelsLow: 0,
                imageLevelsHigh: 1,
                imageEmbossStrength: 1,
                imageSharpenAmount: 1,
                imageSharpenRadius: 1,
                imageMedianRadius: 1,
                imageGamma: 1,
                imageContrast: 1,
                imageSolarize: 0.5,
                imagePixelate: 12,
                imageDither: 0.5,
                imageThreshold: 0.5,
                imagePosterize: 5,
                imageBlur: 0,
                imageBlurRadius: 0,
                imageBlurStrength: 1,
                imageEdgeBlur: 0,
                imageHighpassRadius: 1,
                imageHighpassStrength: 1,
                imageLowpassRadius: 2,
                imageLowpassStrength: 0.6,
                imageVignetteStrength: 0.4,
                imageVignetteRadius: 0.85,
                imageCurveStrength: 0.4,
                imageBandCenter: 0.5,
                imageBandWidth: 0.3,
              },
            ],
            imageThreshold: p.imageThreshold ?? 0.5,
            imagePosterize: p.imagePosterize ?? 5,
            imageBlur: p.imageBlur ?? 0,
            imageBlurRadius: 0,
            imageBlurStrength: 1,
            imageBrightness: 0,
            imageLevelsLow: 0,
            imageLevelsHigh: 1,
            imageEmbossStrength: 1,
            imageSharpenAmount: 1,
            imageSharpenRadius: 1,
            imageMedianRadius: 1,
            imageGamma: 1,
            imageContrast: 1,
            imageSolarize: 0.5,
            imagePixelate: 12,
            imageDither: 0.5,
            polygonZoomReference: p.zoom ?? 0.02,
            polygonRadius: 2,
            polygonSides: 6,
            polygonRotation: 0,
            polygonOutline: 0,
            polygonEdgeRadius: 0,
          };
          const noiseStack = (Array.isArray(p.noises) && p.noises.length ? p.noises : [noiseBase]).map((noiseLayer) => ({
            ...noiseBase,
            ...(noiseLayer || {}),
            enabled: noiseLayer?.enabled !== false,
            blend: noiseLayer?.blend || noiseBase.blend,
          }));
          const noiseSamplers = noiseStack
            .filter((noiseLayer) => noiseLayer.enabled !== false)
            .map((noiseLayer) => {
              const angle = ((noiseLayer.angle ?? 0) * Math.PI) / 180;
              const cosA = Math.cos(angle);
              const sinA = Math.sin(angle);
              const zoom = window.Vectura.NoiseRack.resolveEffectiveZoom(noiseLayer, noiseBase.zoom);
              const freq = noiseLayer.freq ?? noiseBase.freq;
              const amplitude = noiseLayer.amplitude ?? noiseBase.amplitude;
              const shiftX = (noiseLayer.shiftX ?? 0) * innerW * 0.5;
              const shiftY = (noiseLayer.shiftY ?? 0) * innerH * 0.5;
              const tileMode = noiseLayer.tileMode || 'grid';
              const tilePadding = noiseLayer.tilePadding ?? 0;
              return {
                blend: noiseLayer.blend || 'add',
                amplitude,
                sample: (x, y) => {
                if (noiseLayer.type === 'image' && tileMode === 'off') {
                  const imageZoom = Math.max(0.1, zoom * 50);
                    const widthScale = 1 / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1);
                    const heightScale = 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1);
                    const u = (x - inset) / innerW - 0.5 + (noiseLayer.shiftX ?? 0);
                    const v = (y - inset) / innerH - 0.5 + (noiseLayer.shiftY ?? 0);
                    const ix = u * imageZoom * widthScale;
                    const iy = v * imageZoom * heightScale;
                    const rx = ix * cosA - iy * sinA;
                    const ry = ix * sinA + iy * cosA;
                    return rack.evaluate(rx, ry, noiseLayer, { worldX: x, worldY: y });
                  }
                  const widthScale =
                    noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1) : freq;
                  const heightScale =
                    noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1) : 1;
                  const centeredX = noiseLayer.type === 'polygon' ? x - (inset + innerW * 0.5) : x;
                  const centeredY = noiseLayer.type === 'polygon' ? y - (inset + innerH * 0.5) : y;
                  const nx = (centeredX + shiftX) * zoom * widthScale;
                  const ny = (centeredY + shiftY) * zoom * heightScale;
                  const rx = nx * cosA - ny * sinA;
                  const ry = nx * sinA + ny * cosA;
                  let tx = rx;
                  let ty = ry;
                  if (tileMode && tileMode !== 'off') {
                    const tiled = applyTile(rx, ry, tileMode, tilePadding);
                    tx = tiled.x;
                    ty = tiled.y;
                    if (noiseLayer.type === 'polygon') { tx = (tiled.x - 0.5) * 2; ty = (tiled.y - 0.5) * 2; }
                  }
                  return rack.evaluate(tx, ty, noiseLayer, { worldX: x, worldY: y });
                },
              };
            });
          const maxAmp = noiseSamplers.reduce((sum, sampler) => sum + Math.abs(sampler.amplitude || 0), 0) || 1;
          return { noiseSamplers, maxAmp };
        };

        const { noiseSamplers, maxAmp } = buildNoiseStack();
        const hasNoiseStack = noiseSamplers.length > 0;
        const sampleNoise = (x, y) => {
          if (!hasNoiseStack) return 0;
          let combined;
          noiseSamplers.forEach((sampler) => {
            const value = sampler.sample(x, y) * sampler.amplitude;
            combined = window.Vectura.NoiseRack.combineBlend({
              combined,
              value,
              blend: sampler.blend,
              maxAmplitude: maxAmp,
            });
          });
          return combined ?? 0;
        };
        const applyNoiseOffset = (pt, dirX, dirY) => {
          if (!hasNoiseStack) return pt;
          const off = sampleNoise(pt.x, pt.y);
          const perpX = -dirY;
          const perpY = dirX;
          return { x: pt.x + perpX * off, y: pt.y + perpY * off };
        };

        const windX = Math.sin(windAngle) * windStrength;
        const windY = -Math.cos(windAngle) * windStrength;

        const store = window.Vectura?.NOISE_IMAGES || {};
        const mask = p.silhouetteId ? store[p.silhouetteId] : null;
        const hasMask = Boolean(mask && mask.data && mask.width && mask.height);
        const maskAlpha = (x, y) => {
          if (!hasMask) return 1;
          const tileW = Math.max(1, p.silhouetteWidth ?? dW);
          const tileH = Math.max(1, p.silhouetteHeight ?? dH);
          const tilesX = Math.max(1, Math.round(p.silhouetteTilesX ?? 1));
          const tilesY = Math.max(1, Math.round(p.silhouetteTilesY ?? 1));
          const spacing = Math.max(0, p.silhouetteSpacing ?? 0);
          const offsetX = p.silhouetteOffsetX ?? 0;
          const offsetY = p.silhouetteOffsetY ?? 0;
          const totalW = tilesX * tileW + (tilesX - 1) * spacing;
          const totalH = tilesY * tileH + (tilesY - 1) * spacing;
          const originX = (width - totalW) / 2 + offsetX;
          const originY = (height - totalH) / 2 + offsetY;
          const relX = x - originX;
          const relY = y - originY;
          if (relX < 0 || relY < 0 || relX > totalW || relY > totalH) return p.silhouetteInvert ? 1 : 0;
          const strideX = tileW + spacing;
          const strideY = tileH + spacing;
          const tileX = Math.floor(relX / strideX);
          const tileY = Math.floor(relY / strideY);
          if (tileX < 0 || tileX >= tilesX || tileY < 0 || tileY >= tilesY) return p.silhouetteInvert ? 1 : 0;
          const localX = relX - tileX * strideX;
          const localY = relY - tileY * strideY;
          if (localX > tileW || localY > tileH) return p.silhouetteInvert ? 1 : 0;
          const u = localX / tileW;
          const v = localY / tileH;
          const ix = Math.min(mask.width - 1, Math.max(0, Math.floor(u * mask.width)));
          const iy = Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height)));
          const idx = (iy * mask.width + ix) * 4;
          const alpha = (mask.data[idx + 3] ?? 0) / 255;
          return p.silhouetteInvert ? 1 - alpha : alpha;
        };

        const rotatePoint = (pt, angle) => {
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          return { x: pt.x * cos - pt.y * sin, y: pt.x * sin + pt.y * cos };
        };

        const buildDropShape = (center, size, angle) => {
          if (!size || dropShape === 'none') return [];
          const paths = [];
          if (dropShape === 'circle') {
            const circle = [];
            circle.meta = { kind: 'circle', cx: center.x, cy: center.y, r: size };
            paths.push(circle);
          } else if (dropShape === 'square') {
            const pts = [
              { x: -size, y: -size },
              { x: size, y: -size },
              { x: size, y: size },
              { x: -size, y: size },
            ];
            const path = pts.map((pt) => {
              const rotated = rotatePoint(pt, angle);
              return { x: center.x + rotated.x, y: center.y + rotated.y };
            });
            path.push({ ...path[0] });
            paths.push(path);
          } else if (dropShape === 'teardrop') {
            const arcSteps = 18;
            const headR = size;
            const headY = headR * 0.6;
            const tailY = -headR * 1.4;
            const pts = [];
            for (let i = 0; i <= arcSteps; i++) {
              const t = i / arcSteps;
              const theta = t * Math.PI;
              pts.push({ x: Math.cos(theta) * headR, y: Math.sin(theta) * headR + headY });
            }
            pts.push({ x: 0, y: tailY });
            const path = pts.map((pt) => {
              const rotated = rotatePoint(pt, angle);
              return { x: center.x + rotated.x, y: center.y + rotated.y };
            });
            path.push({ ...path[0] });
            paths.push(path);
          }

          if (dropFill !== 'none') {
            const fillPaths = [];
            const fillSize = Math.max(0, size - fillPadding);
            if (fillSize <= 0.1) return paths;
            const fillRotation = angle + fillAngle;
            const outline = (() => {
              if (dropShape === 'circle') {
                const pts = [];
                const steps = 32;
                for (let i = 0; i < steps; i++) {
                  const t = (i / steps) * Math.PI * 2;
                  pts.push({ x: Math.cos(t) * fillSize, y: Math.sin(t) * fillSize });
                }
                return pts;
              }
              if (dropShape === 'square') {
                return [
                  { x: -fillSize, y: -fillSize },
                  { x: fillSize, y: -fillSize },
                  { x: fillSize, y: fillSize },
                  { x: -fillSize, y: fillSize },
                ];
              }
              const arcSteps = 18;
              const headR = fillSize;
              const headY = headR * 0.6;
              const tailY = -headR * 1.4;
              const pts = [];
              for (let i = 0; i <= arcSteps; i++) {
                const t = i / arcSteps;
                const theta = t * Math.PI;
                pts.push({ x: Math.cos(theta) * headR, y: Math.sin(theta) * headR + headY });
              }
              pts.push({ x: 0, y: tailY });
              return pts;
            })();

            const rotateOutline = outline.map((pt) => rotatePoint(pt, angle));
            const outlineAbs = rotateOutline.map((pt) => ({ x: center.x + pt.x, y: center.y + pt.y }));
            const pointInPoly = (pt, poly) => {
              let inside = false;
              for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const xi = poly[i].x;
                const yi = poly[i].y;
                const xj = poly[j].x;
                const yj = poly[j].y;
                const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-6) + xi;
                if (intersect) inside = !inside;
              }
              return inside;
            };
            const clipPath = (path) => {
              let current = [];
              const segments = [];
              path.forEach((pt) => {
                if (pointInPoly(pt, outlineAbs)) {
                  current.push(pt);
                } else {
                  if (current.length > 1) segments.push(current);
                  current = [];
                }
              });
              if (current.length > 1) segments.push(current);
              if (!segments.length) return null;
              return segments.reduce((best, seg) => (seg.length > best.length ? seg : best), segments[0]);
            };

            const centroid = outlineAbs.reduce(
              (acc, pt) => ({ x: acc.x + pt.x, y: acc.y + pt.y }),
              { x: 0, y: 0 }
            );
            centroid.x /= outlineAbs.length || 1;
            centroid.y /= outlineAbs.length || 1;
            centroid.x += fillShiftX;
            centroid.y += fillShiftY;

            const lineSegmentsForAngle = (lineAngle, spacing) => {
              const dir = { x: Math.cos(lineAngle), y: Math.sin(lineAngle) };
              const perp = { x: -dir.y, y: dir.x };
              const projections = outlineAbs.map((pt) => (pt.x - centroid.x) * perp.x + (pt.y - centroid.y) * perp.y);
              const minProj = Math.min(...projections);
              const maxProj = Math.max(...projections);
              const segments = [];
              const step = Math.max(0.2, spacing);
              for (let d = minProj; d <= maxProj; d += step) {
                const p0 = { x: centroid.x + perp.x * d, y: centroid.y + perp.y * d };
                const intersections = [];
                for (let i = 0; i < outlineAbs.length; i++) {
                  const a = outlineAbs[i];
                  const b = outlineAbs[(i + 1) % outlineAbs.length];
                  const vx = b.x - a.x;
                  const vy = b.y - a.y;
                  const det = dir.x * vy - dir.y * vx;
                  if (Math.abs(det) < 1e-6) continue;
                  const dx = a.x - p0.x;
                  const dy = a.y - p0.y;
                  const t = (dx * vy - dy * vx) / det;
                  const u = (dx * dir.y - dy * dir.x) / det;
                  if (u >= 0 && u <= 1) {
                    intersections.push({ t, x: p0.x + dir.x * t, y: p0.y + dir.y * t });
                  }
                }
                intersections.sort((a, b) => a.t - b.t);
                for (let k = 0; k + 1 < intersections.length; k += 2) {
                  const p1 = intersections[k];
                  const p2 = intersections[k + 1];
                  segments.push([p1, p2]);
                }
              }
              return segments;
            };

            const densitySpacing = Math.max(0.05, fillSize * 0.2) / fillDensity;
            if (dropFill === 'spiral') {
              const densityFactor = Math.max(0.2, fillDensity);
              const loops = 2.2 + densityFactor * 3.4;
              // Point budget scaled to the drop: a high Fill Density used to emit 120 points per unit
              // of density for every drop (6,000 at density 50). Default and preset densities sit
              // far below the budget, so their output is unchanged.
              const stepBudget = Math.max(SPIRAL_MIN_STEP_BUDGET, Math.ceil(SPIRAL_STEPS_PER_MM * fillSize));
              const steps = Math.min(stepBudget, Math.max(40, Math.round(120 * densityFactor)));
              const path = [];
              for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const ang = t * loops * Math.PI * 2;
                const minR = Math.max(0, fillSize * (0.04 / densityFactor));
                const rr = Math.max(minR, fillSize * (1 - t));
                const pt = rotatePoint({ x: Math.cos(ang) * rr, y: Math.sin(ang) * rr }, fillRotation);
                path.push({ x: center.x + pt.x, y: center.y + pt.y });
              }
              const clipped = clipPath(path);
              if (clipped) fillPaths.push(clipped);
            } else if (dropFill === 'hash' || dropFill === 'crosshatch') {
              const angles =
                dropFill === 'hash'
                  ? [fillRotation, fillRotation + Math.PI / 2]
                  : [fillRotation + Math.PI / 4, fillRotation - Math.PI / 4];
              angles.forEach((ang) => {
                const segments = lineSegmentsForAngle(ang, densitySpacing);
                segments.forEach(([p1, p2]) => {
                  fillPaths.push([
                    { x: p1.x, y: p1.y },
                    { x: p2.x, y: p2.y },
                  ]);
                });
              });
            } else if (dropFill === 'snake') {
              const segments = lineSegmentsForAngle(fillRotation, densitySpacing);
              if (segments.length) {
                const path = [];
                segments.forEach(([p1, p2], idx) => {
                  if (idx % 2 === 0) {
                    path.push({ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y });
                  } else {
                    path.push({ x: p2.x, y: p2.y }, { x: p1.x, y: p1.y });
                  }
                });
                fillPaths.push(path);
              }
            } else if (dropFill === 'sinusoidal') {
              const segments = lineSegmentsForAngle(fillRotation, densitySpacing);
              const amp = densitySpacing * 0.45 * fillAmplitude;
              segments.forEach(([p1, p2], idx) => {
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const len = Math.hypot(dx, dy) || 1;
                const steps = Math.max(24, Math.floor(len / 4));
                const dir = { x: dx / len, y: dy / len };
                const perp = { x: -dir.y, y: dir.x };
                const phase = idx % 2 === 0 ? 0 : Math.PI;
                const cycles = Math.max(1, Math.round(len / (densitySpacing * 3)));
                const path = [];
                for (let i = 0; i <= steps; i++) {
                  const t = i / steps;
                  const base = { x: p1.x + dir.x * len * t, y: p1.y + dir.y * len * t };
                  const wave = Math.sin(t * Math.PI * 2 * cycles + phase) * amp;
                  path.push({ x: base.x + perp.x * wave, y: base.y + perp.y * wave });
                }
                fillPaths.push(path);
              });
            }
            fillPaths.forEach((path) => paths.push(path));
          }

          return paths;
        };

        const buildOffsets = (spacing) => {
          const offsets = [];
          if (widthMultiplier === 1) {
            offsets.push(0);
          } else {
            const half = (widthMultiplier - 1) / 2;
            for (let i = 0; i < widthMultiplier; i++) {
              offsets.push((i - half) * spacing);
            }
          }
          return offsets;
        };

        const buildTracePaths = (basePath, perpX, perpY, spacing) => {
          if (!basePath || basePath.length < 2) return [];
          const paths = [];
          const phase = rng.nextFloat() * Math.PI * 2;
          const waveFreq = 2 + widthMultiplier * 0.4;
          const waveAmp = spacing * 0.6;
          const offsets = buildOffsets(spacing);
          const offsetPaths = offsets.map((offset, idx) =>
            basePath.map((pt, i) => {
              let off = offset;
              if (thickeningMode === 'sinusoidal') {
                const t = basePath.length > 1 ? i / (basePath.length - 1) : 0;
                off += Math.sin(t * Math.PI * 2 * waveFreq + phase + idx) * waveAmp;
              }
              return { x: pt.x + perpX * off, y: pt.y + perpY * off };
            })
          );
          if (thickeningMode === 'snake' && offsetPaths.length > 1) {
            const snake = [];
            offsetPaths.forEach((path, idx) => {
              if (idx % 2 === 0) {
                snake.push(...path);
              } else {
                snake.push(...path.slice().reverse());
              }
            });
            paths.push(snake);
          } else {
            offsetPaths.forEach((path) => paths.push(path));
          }
          return paths;
        };

        const applyTrailBreaks = (path, stepSize) => {
          if (!path || path.length < 2 || trailBreaks === 'none') return [path];
          const baseSeg = Math.max(2, Math.round(breakSpacing / Math.max(0.5, stepSize)));
          const segments = [];
          let idx = 0;
          const total = path.length;
          const lengthJitter = (n) =>
            Math.max(1, Math.round(n * (1 + (rng.nextFloat() * 2 - 1) * breakLengthJitter)));
          const gapJitter = (n) =>
            Math.max(1, Math.round(n * (1 + (rng.nextFloat() * 2 - 1) * breakWidthJitter)));
          while (idx < total - 1) {
            const t = idx / Math.max(1, total - 1);
            let segLen = baseSeg;
            let gapLen = baseSeg;
            switch (trailBreaks) {
              case 'sparse':
                segLen = baseSeg * 3;
                gapLen = baseSeg * 2;
                break;
              case 'regular':
                segLen = baseSeg * 2;
                gapLen = baseSeg;
                break;
              case 'random':
                segLen = baseSeg * (0.5 + rng.nextFloat() * 1.5);
                gapLen = baseSeg * (0.5 + rng.nextFloat() * 1.5);
                break;
              case 'stutter':
                segLen = baseSeg * 0.7;
                gapLen = baseSeg * 0.5;
                break;
              case 'dashes':
                segLen = baseSeg * 3;
                gapLen = baseSeg * 1.3;
                break;
              case 'fade':
                segLen = baseSeg * (2 - t);
                gapLen = baseSeg * (0.5 + t * 2);
                break;
              case 'burst':
                segLen = baseSeg * 1.2;
                gapLen = (idx % Math.max(6, baseSeg * 3) === 0 ? baseSeg * 3 : baseSeg * 0.5);
                break;
              case 'drop':
                segLen = baseSeg * (1.5 + t * 2.5);
                gapLen = baseSeg * (0.6 + (1 - t) * 1.1);
                break;
              case 'drip':
                segLen = baseSeg * (1 + t * 2);
                gapLen = baseSeg * 0.8;
                break;
              case 'speckle':
                segLen = baseSeg * 0.4;
                gapLen = baseSeg * 1.6;
                break;
              default:
                break;
            }
            const randFactor = breakRandomness > 0 ? 1 + (rng.nextFloat() * 2 - 1) * breakRandomness : 1;
            segLen = lengthJitter(segLen * randFactor);
            gapLen = gapJitter(gapLen * randFactor);
            const end = Math.min(total, idx + Math.max(2, Math.round(segLen)));
            const segment = path.slice(idx, end);
            if (segment.length >= 2) segments.push(segment);
            idx = Math.min(total, end + Math.max(1, Math.round(gapLen)));
          }
          return segments.length ? segments : [path];
        };

        const paths = [];
        let created = 0;
        let attempts = 0;
        const maxAttempts = count * 8;
        while (created < count && attempts < maxAttempts) {
          attempts++;
          let x = m + rng.nextFloat() * dW;
          let y = m + rng.nextFloat() * dH;
          if (hasMask) {
            let tries = 0;
            while (tries < 12 && maskAlpha(x, y) < 0.1) {
              x = m + rng.nextFloat() * dW;
              y = m + rng.nextFloat() * dH;
              tries++;
            }
            if (maskAlpha(x, y) < 0.1) continue;
          }

          const angleOffset = angleJitter ? (rng.nextFloat() * 2 - 1) * angleJitter : 0;
          const localAngle = rainfallAngle + angleOffset;
          const baseDirX = Math.sin(localAngle);
          const baseDirY = -Math.cos(localAngle);
          let headDirX = baseDirX + windX;
          let headDirY = baseDirY + windY;
          const headLen = Math.hypot(headDirX, headDirY) || 1;
          headDirX /= headLen;
          headDirY /= headLen;
          const dirX = -headDirX;
          const dirY = -headDirY;
          const perpX = -dirY;
          const perpY = dirX;
          const lenFactor = lengthJitter > 0 ? 1 + (rng.nextFloat() * 2 - 1) * lengthJitter : 1;
          const localLength = Math.max(0.01, traceLength * lenFactor);
          const stepFactor = stepJitter > 0 ? 1 + (rng.nextFloat() * 2 - 1) * stepJitter : 1;
          // Short traces shrink the step so the two-step minimum never overshoots the length.
          const localStep = Math.min(Math.max(1, traceStep * stepFactor), localLength / 2);
          const steps = Math.max(2, Math.floor(localLength / localStep));
          const spacing = Math.max(0.35, dropSize * 0.25, localStep * 0.15);

          const basePath = [{ x, y }];
          let px = x;
          let py = y;
          for (let s = 0; s < steps; s++) {
            const n = rack.evaluate(px * noiseScale, py * noiseScale, TRAIL_NOISE_DEF);
            const wobble = n * turbulence;
            const gust = gustStrength > 0
              ? rack.evaluate(px * gustScale, py * gustScale, TRAIL_NOISE_DEF) * gustStrength
              : 0;
            const dx = dirX + perpX * (wobble + gust);
            const dy = dirY + perpY * (wobble + gust);
            const len = Math.hypot(dx, dy) || 1;
            px += (dx / len) * localStep;
            py += (dy / len) * localStep;
            if (px < m || px > width - m || py < m || py > height - m) break;
            if (hasMask && maskAlpha(px, py) < 0.1) break;
            basePath.push({ x: px, y: py });
          }
          if (basePath.length < 2) continue;
          const trailUseNoise = noiseApply === 'trails' || noiseApply === 'both';
          const dropUseNoise = noiseApply === 'droplets' || noiseApply === 'both';
          const pathForBreaks = trailUseNoise ? basePath.map((pt) => applyNoiseOffset(pt, dirX, dirY)) : basePath;
          const broken = applyTrailBreaks(pathForBreaks, localStep);
          broken.forEach((segment) => {
            const tracePaths = buildTracePaths(segment, perpX, perpY, spacing);
            tracePaths.forEach((path) => paths.push(path));
          });

          const sizeFactor = dropSizeJitter > 0 ? 1 + (rng.nextFloat() * 2 - 1) * dropSizeJitter : 1;
          const dropScale = dropSize * sizeFactor * (1 + (widthMultiplier - 1) * 0.2);
          const dropBase = basePath[0];
          const dropCenter = dropUseNoise ? applyNoiseOffset(dropBase, dirX, dirY) : dropBase;
          const baseVec = basePath.length > 1
            ? { x: basePath[1].x - basePath[0].x, y: basePath[1].y - basePath[0].y }
            : { x: dirX, y: dirY };
          const baseLen = Math.hypot(baseVec.x, baseVec.y) || 1;
          const tx = baseVec.x / baseLen;
          const ty = baseVec.y / baseLen;
          const dropAngle = Math.atan2(tx, -ty) + ((p.dropRotate ?? 0) * Math.PI) / 180;
          buildDropShape(dropCenter, dropScale, dropAngle).forEach((path) => paths.push(path));
          created++;
        }

        return paths;
      },
      formula: (p) =>
        `dir = angle(${p.rainfallAngle}°) + wind(${p.windAngle}°, ${p.windStrength})\npos += dir * ${p.traceStep} + noise * ${p.turbulence}`,
    };
})();
