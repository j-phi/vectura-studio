/**
 * wavetable algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  const { clamp01, lerp, frac, applyPad } = window.Vectura.AlgorithmUtils;
  window.Vectura.AlgorithmRegistry.wavetable = {
      generate: (p, rng, noise, bounds) => {
        const T = (window.Vectura.AlgorithmTuning && window.Vectura.AlgorithmTuning.wavetable) || {
          defaultZoom: 0.02,
        };
        const { m, height, width } = bounds;
        const paths = [];
        const inset = bounds.truncate ? m : 0;
        const innerW = width - inset * 2;
        const innerH = height - inset * 2;
        const lines = Math.max(1, Math.floor(p.lines));
        const rowSpan = Math.max(1, lines - 1);
        const baseSpace = innerH / rowSpan;
        const gap = Math.max(0.1, p.gap);
        let lSpace = baseSpace * gap;
        let totalHeight = lines > 1 ? lSpace * (lines - 1) : 0;
        if (lines > 1 && totalHeight > innerH) {
          lSpace = innerH / (lines - 1);
          totalHeight = lSpace * (lines - 1);
        }
        const startY = inset + (innerH - totalHeight) / 2;
        const pts = Math.max(2, Math.floor(innerW / 2));
        const xStep = innerW / pts;
        const dampenExtremes = Boolean(p.dampenExtremes);
        const overlapPadding = Math.max(0, p.overlapPadding ?? 0);
        const flatCaps = Boolean(p.flatCaps);
        let maxAmpForQuantize = () => 1;
        /* w2-gen-d: envelope pack. Every control defaults to off, so saved files render unchanged. */
        const fin = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
        const quantizeLevels = Math.round(Math.max(0, fin(p.quantizeLevels, 0)));
        const quantizeOn = quantizeLevels >= 2;
        const quantizeSoft = Math.max(0, Math.min(1, fin(p.quantizeSoftness, 0.25)));
        const spacingLaw = ['easeIn', 'easeOut', 'center', 'edges'].includes(p.spacingLaw) ? p.spacingLaw : 'even';
        const spacingK = Math.max(0, Math.min(1, fin(p.spacingAmount, 0.5)));
        const thicknessLaw = ['grow', 'shrink', 'center'].includes(p.thicknessLaw) ? p.thicknessLaw : 'off';
        const thicknessPasses = Math.round(Math.max(0, Math.min(6, fin(p.thicknessPasses, 0))));
        const thicknessGap = Math.max(0.05, fin(p.thicknessGap, 0.4));
        const envelopeShape = ['bump', 'notch'].includes(p.envelopeShape) ? p.envelopeShape : 'off';
        const envelopeCenter = 0.5 + Math.max(-50, Math.min(50, fin(p.envelopeCenter, 0))) / 100;
        const envelopeHalf = Math.max(0.025, Math.min(0.5, fin(p.envelopeWidth, 40) / 200));
        const envelopeLift = envelopeShape === 'bump' ? fin(p.envelopeLift, 0) : 0;
        const fanOn = p.fanMode === 'polar' && (p.lineStructure || 'horizontal') === 'horizontal';
        const fanSweepRad = (Math.max(20, Math.min(360, fin(p.fanSweep, 180))) * Math.PI) / 180;
        const fanInner = Math.max(0, Math.min(0.9, fin(p.fanInner, 15) / 100));
        const dropoutRamp = Math.max(0, Math.min(1, fin(p.dropoutRamp, 0)));
        const dropoutDirection = ['up', 'left', 'right'].includes(p.dropoutDirection) ? p.dropoutDirection : 'down';
        const dropoutDash = Math.max(1, fin(p.dropoutDash, 6));
        const jitterAmt = Math.max(0, Math.min(1, fin(p.jitter, 0)));
        const bumpAt = (xNorm) => {
          const u = (xNorm - envelopeCenter) / envelopeHalf;
          return Math.abs(u) >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u));
        };
        const envelopeAt = (xNorm) => {
          if (envelopeShape === 'off') return 1;
          const b = bumpAt(xNorm);
          return envelopeShape === 'bump' ? b : 1 - b;
        };
        const warpRow = (t) => {
          const k = spacingK;
          switch (spacingLaw) {
            case 'easeIn': return Math.pow(t, 1 + 3 * k);
            case 'easeOut': return 1 - Math.pow(1 - t, 1 + 3 * k);
            case 'center': return t + (0.95 * k * Math.sin(Math.PI * 2 * t)) / (Math.PI * 2);
            case 'edges': return t - (0.95 * k * Math.sin(Math.PI * 2 * t)) / (Math.PI * 2);
            default: return t;
          }
        };
        const shapeNoise = (off) => {
          if (!quantizeOn) return off;
          const step = (2 * maxAmpForQuantize()) / quantizeLevels;
          if (step <= 1e-9) return off;
          const v = off / step + 0.5;
          const fl = Math.floor(v);
          const fr = v - fl;
          const w = quantizeSoft;
          let ramp = 0;
          if (w > 0 && fr > 1 - w) {
            const u = (fr - (1 - w)) / w;
            ramp = u * u * (3 - 2 * u);
          }
          return (fl + ramp) * step;
        };
        // Raw simplex samples for dropout/jitter go through the shared Noise Rack evaluator (Arch-7),
        // via a unit layer (zoom 1, freq 1, no rotation or shift) that returns the plain field value.
        const UNIT_SIMPLEX = { enabled: true, type: 'simplex', zoom: 1, freq: 1, angle: 0, shiftX: 0, shiftY: 0, octaves: 1 };
        const unitRack = noise && typeof noise.noise2D === 'function'
          ? window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 })
          : null;
        const unitNoise = (x, y) => unitRack.sampleScalar(x, y, UNIT_SIMPLEX, { worldX: x, worldY: y });
        const lineJitter = (i, space) => {
          if (!(jitterAmt > 0) || !unitRack) return 0;
          return unitNoise(i * 13.37 + 0.5, 91.3) * jitterAmt * space * 0.5;
        };
        const gradientFor = (tRow, j) => {
          if (dropoutDirection === 'up') return 1 - tRow;
          if (dropoutDirection === 'right') return j / pts;
          if (dropoutDirection === 'left') return 1 - j / pts;
          return tRow;
        };
        // Splits a row into dashes where noise drops cells; the drop odds rise along the gradient.
        const fragmentRow = (path, rowIndex, tRow) => {
          if (!(dropoutRamp > 0) || !unitRack) return [path];
          const out = [];
          let run = [];
          for (let j = 0; j < path.length; j++) {
            const cell = Math.floor((j * xStep) / dropoutDash);
            const u = (unitNoise(cell * 3.17 + 0.25, rowIndex * 17.71 + 5.5) + 1) / 2;
            const keep = u >= dropoutRamp * gradientFor(tRow, j);
            if (keep) run.push(path[j]);
            else {
              if (run.length > 1) out.push(run);
              run = [];
            }
          }
          if (run.length > 1) out.push(run);
          return out;
        };
        /* end w2-gen-d */
        // Edge / Vertical Noise Dampening: computed by the shared Falloff core
        // (saved keys edgeFade*, verticalFade* are unchanged).
        const Falloff = window.Vectura.Falloff;
        const dampening = Falloff.fromWavetableParams(p);
        const edgeFn = Falloff.axisFn(dampening.edges);
        const verticalFn = Falloff.axisFn(dampening.vertical);
        const lineOffsetAngle = ((p.lineOffset ?? 180) * Math.PI) / 180;
        const lineOffsetX = Math.sin(lineOffsetAngle);
        const lineOffsetY = -Math.cos(lineOffsetAngle);
        const rack = window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
        const applyTile = (nx, ny, mode, padding = 0) => {
          const pad = Math.max(0, Math.min(0.45, padding));
          switch (mode) {
            case 'brick': {
              const row = Math.floor(ny);
              const fx = applyPad(frac(nx + (row % 2) * 0.5), pad);
              const fy = applyPad(frac(ny), pad);
              return { x: fx, y: fy };
            }
            case 'hex': {
              const hy = ny / 0.866;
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
              const spiral = r + a * 0.5;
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
          zoom: p.zoom ?? T.defaultZoom,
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
          polygonZoomReference: p.zoom ?? T.defaultZoom,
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
            const imageWidth = Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1);
            const imageWidthScale = 1 / imageWidth;
            const imageHeightScale = 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1);
            const store = window.Vectura?.NOISE_IMAGES || {};
            const imageSource = noiseLayer?.imageId ? store[noiseLayer.imageId] : null;
            const imageAspect =
              imageSource && imageSource.width > 0 && imageSource.height > 0
                ? imageSource.width / imageSource.height
                : 1;
            const canvasAspect = Math.max(1e-6, innerW / Math.max(1e-6, innerH));
            // Keep image sampling proportional at Noise Width=1 (no aspect stretch).
            const aspectScaleX = canvasAspect >= imageAspect ? 1 : canvasAspect / Math.max(1e-6, imageAspect);
            const aspectScaleY = canvasAspect >= imageAspect ? imageAspect / canvasAspect : 1;
            return {
              blend: noiseLayer.blend || 'add',
              amplitude,
              type: noiseLayer.type || 'simplex',
              sample: (x, y) => {
                if (noiseLayer.type === 'image' && tileMode === 'off') {
                  const imageZoom = Math.max(0.1, zoom * 50);
                  const u = (x - inset) / innerW - 0.5 + (noiseLayer.shiftX ?? 0);
                  const v = (y - inset) / innerH - 0.5 + (noiseLayer.shiftY ?? 0);
                  const ix = u * imageZoom * aspectScaleX * imageWidthScale;
                  const iy = v * imageZoom * aspectScaleY * imageHeightScale;
                  const rx = ix * cosA - iy * sinA;
                  const ry = ix * sinA + iy * cosA;
                  return rack.evaluate(rx, ry, noiseLayer, { worldX: x, worldY: y });
                }
                const widthScale = noiseLayer.type === 'image' ? imageWidthScale / Math.max(1e-6, imageAspect) : freq;
                const heightScale = noiseLayer.type === 'image' ? imageHeightScale : 1;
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
        maxAmpForQuantize = () => maxAmp;
        const lineStructure = [
          'horizontal',
          'vertical',
          'horizontal-vertical',
          'isometric',
          'lattice',
        ].includes(p.lineStructure)
          ? p.lineStructure
          : 'horizontal';
        const resolvedLineStructure = lineStructure;
        const sampleCombinedNoise = (
          baseX,
          baseY,
          sampleX = baseX,
          sampleY = baseY,
          imageSampleX = sampleX,
          imageSampleY = sampleY
        ) => {
          let combined;
          noiseSamplers.forEach((sampler) => {
            const sx = sampler.type === 'image' ? imageSampleX : sampleX;
            const sy = sampler.type === 'image' ? imageSampleY : sampleY;
            const value = sampler.sample(sx, sy) * sampler.amplitude;
            combined = window.Vectura.NoiseRack.combineBlend({
              combined,
              value,
              blend: sampler.blend,
              maxAmplitude: maxAmp,
            });
          });
          return shapeNoise(combined ?? 0);
        };
        const resolveVerticalNoiseAmplitude = (noiseValue, strength = 1) => -(noiseValue * strength);
        const getEdgeTaper = (xNorm) => (edgeFn ? edgeFn(xNorm) : 1) * (envelopeShape === 'off' ? 1 : envelopeAt(xNorm)); // w2-gen-d: envelope
        const getVerticalTaper = (yNorm) => (verticalFn ? verticalFn(yNorm) : 1);
        const displacePoint = (
          baseX,
          baseY,
          strengthScale = 1,
          sampleX = baseX,
          sampleY = baseY,
          imageSampleX = sampleX,
          imageSampleY = sampleY
        ) => {
          const xNorm = clamp01((baseX - inset) / Math.max(1e-6, innerW));
          const yNorm = clamp01((baseY - inset) / Math.max(1e-6, innerH));
          const off = sampleCombinedNoise(baseX, baseY, sampleX, sampleY, imageSampleX, imageSampleY);
          const amp = resolveVerticalNoiseAmplitude(
            off,
            getEdgeTaper(xNorm) * getVerticalTaper(yNorm) * strengthScale
          );
          const dx = amp * lineOffsetX;
          const dy = amp * lineOffsetY;
          let x = baseX + dx;
          let y = baseY + dy - (envelopeLift ? envelopeLift * bumpAt(xNorm) : 0); // w2-gen-d: envelope lift
          if (dampenExtremes) {
            const minY = inset;
            const maxY = height - inset;
            if (y < minY || y > maxY) {
              const limit = Math.max(0, y < minY ? baseY - minY : maxY - baseY);
              const denom = Math.max(0.001, Math.abs(amp));
              const scale = Math.min(1, limit / denom);
              y = baseY + dy * scale;
            }
          }
          return { x, y };
        };
        const pushSegmentPath = (x0, y0, x1, y1, strengthFn = null, samplePointFn = null, meta = null) => {
          const length = Math.hypot(x1 - x0, y1 - y0);
          const samples = Math.max(2, Math.floor(length / 2));
          const path = [];
          for (let i = 0; i <= samples; i++) {
            const t = i / samples;
            const baseX = x0 + (x1 - x0) * t;
            const baseY = y0 + (y1 - y0) * t;
            const strength = typeof strengthFn === 'function' ? strengthFn(t) : 1;
            const samplePoint =
              typeof samplePointFn === 'function' ? samplePointFn(baseX, baseY, t) : { x: baseX, y: baseY };
            const sampleX = samplePoint?.x ?? baseX;
            const sampleY = samplePoint?.y ?? baseY;
            const imageSampleX = samplePoint?.imageX ?? sampleX;
            const imageSampleY = samplePoint?.imageY ?? sampleY;
            path.push(displacePoint(baseX, baseY, strength, sampleX, sampleY, imageSampleX, imageSampleY));
          }
          if (path.length > 1) {
            if (meta) path.meta = meta;
            paths.push(path);
          }
        };
        const clipInfiniteLineToBounds = (point, dir) => {
          const xMin = inset;
          const xMax = width - inset;
          const yMin = inset;
          const yMax = height - inset;
          const dx = dir.x;
          const dy = dir.y;
          const eps = 1e-6;
          const hits = [];
          const pushHit = (t) => {
            if (!Number.isFinite(t)) return;
            const x = point.x + dx * t;
            const y = point.y + dy * t;
            if (x < xMin - eps || x > xMax + eps || y < yMin - eps || y > yMax + eps) return;
            if (hits.some((h) => Math.abs(h.x - x) < 0.001 && Math.abs(h.y - y) < 0.001)) return;
            hits.push({ x: Math.max(xMin, Math.min(xMax, x)), y: Math.max(yMin, Math.min(yMax, y)), t });
          };
          if (Math.abs(dx) > eps) {
            pushHit((xMin - point.x) / dx);
            pushHit((xMax - point.x) / dx);
          }
          if (Math.abs(dy) > eps) {
            pushHit((yMin - point.y) / dy);
            pushHit((yMax - point.y) / dy);
          }
          if (hits.length < 2) return null;
          hits.sort((a, b) => a.t - b.t);
          return { a: hits[0], b: hits[hits.length - 1] };
        };
        const splitLineBudget = (total, parts) => {
          const safeParts = Math.max(1, Math.floor(parts));
          const safeTotal = Math.max(safeParts, Math.floor(total));
          const base = Math.floor(safeTotal / safeParts);
          const rem = safeTotal - base * safeParts;
          return Array.from({ length: safeParts }, (_, i) => base + (i < rem ? 1 : 0));
        };
        const buildParallelLinesAtAngle = (angleDeg, countScale = 1, countOverride = null) => {
          const count =
            Number.isFinite(countOverride) && countOverride !== null
              ? Math.max(2, Math.floor(countOverride))
              : Math.max(2, Math.round(lines * Math.max(0.1, countScale)));
          const rad = (angleDeg * Math.PI) / 180;
          const dir = { x: Math.cos(rad), y: Math.sin(rad) };
          const normal = { x: -dir.y, y: dir.x };
          const corners = [
            { x: inset, y: inset },
            { x: width - inset, y: inset },
            { x: inset, y: height - inset },
            { x: width - inset, y: height - inset },
          ];
          const projections = corners.map((pt) => pt.x * normal.x + pt.y * normal.y);
          const minProj = Math.min(...projections);
          const maxProj = Math.max(...projections);
          const center = { x: inset + innerW / 2, y: inset + innerH / 2 };
          const centerProj = center.x * normal.x + center.y * normal.y;
          for (let i = 0; i < count; i++) {
            const t = count <= 1 ? 0.5 : i / (count - 1);
            const proj = minProj + (maxProj - minProj) * t;
            const point = {
              x: center.x + normal.x * (proj - centerProj),
              y: center.y + normal.y * (proj - centerProj),
            };
            const seg = clipInfiniteLineToBounds(point, dir);
            if (!seg) continue;
            pushSegmentPath(seg.a.x, seg.a.y, seg.b.x, seg.b.y);
          }
        };
        const buildHorizontalPaths = (lineCount = lines) => {
          const localRowSpan = Math.max(1, lineCount - 1);
          const localBaseSpace = innerH / localRowSpan;
          let localSpace = localBaseSpace * gap;
          let localTotalHeight = lineCount > 1 ? localSpace * (lineCount - 1) : 0;
          if (lineCount > 1 && localTotalHeight > innerH) {
            localSpace = innerH / (lineCount - 1);
            localTotalHeight = localSpace * (lineCount - 1);
          }
          const localStartY = inset + (innerH - localTotalHeight) / 2;
          let prevY = null;
          let prevOffset = 0;
          const rowOrder = overlapPadding > 0 ? [...Array(lineCount).keys()].reverse() : [...Array(lineCount).keys()];
          const rowPaths = new Array(lineCount);
          rowOrder.forEach((i) => {
            const path = [];
            const tRow = lineCount <= 1 ? 0.5 : i / (lineCount - 1);
            // w2-gen-d: spacing law + jitter (even / 0 reproduces the original row position exactly)
            const by =
              (spacingLaw === 'even' ? localStartY + i * localSpace : localStartY + warpRow(tRow) * localTotalHeight) +
              lineJitter(i, localSpace);
            const vTaper = getVerticalTaper(tRow);
            const xOffset = p.tilt * i;
            const currY = overlapPadding > 0 ? new Array(pts + 1) : null;
            for (let j = 0; j <= pts; j++) {
              const baseX = inset + j * xStep + xOffset;
              const off = sampleCombinedNoise(baseX, by);
              const amp = resolveVerticalNoiseAmplitude(off, getEdgeTaper(j / pts) * vTaper);
              const dx = amp * lineOffsetX;
              const dy = amp * lineOffsetY;
              let x = baseX + dx;
              let y = by + dy - (envelopeLift ? envelopeLift * bumpAt(j / pts) : 0); // w2-gen-d: envelope lift
              if (dampenExtremes) {
                const minY = inset;
                const maxY = height - inset;
                if (y < minY || y > maxY) {
                  const limit = Math.max(0, y < minY ? by - minY : maxY - by);
                  const denom = Math.max(0.001, Math.abs(amp));
                  const scale = Math.min(1, limit / denom);
                  y = by + dy * scale;
                }
              }
              if (overlapPadding > 0 && prevY) {
                const minGap = overlapPadding * 0.5;
                const prevIndex = (baseX - (inset + prevOffset)) / xStep;
                if (prevIndex >= 0 && prevIndex <= pts) {
                  const i0 = Math.floor(prevIndex);
                  const i1 = Math.min(pts, i0 + 1);
                  const t = prevIndex - i0;
                  const prevVal = prevY[i0] + (prevY[i1] - prevY[i0]) * t;
                  const ceiling = prevVal - minGap;
                  if (y > ceiling) y = ceiling;
                }
              }
              path.push({ x, y });
              if (currY) currY[j] = y;
            }
            rowPaths[i] = path.length > 1 ? path : null;
            if (currY) {
              prevY = currY;
              prevOffset = xOffset;
            }
          });
          const continuity = ['none', 'single', 'double'].includes(p.continuity) ? p.continuity : 'none';
          if (continuity === 'single') {
            const snake = [];
            rowPaths.forEach((path, idx) => {
              if (!path || path.length < 2) return;
              const segment = idx % 2 === 0 ? path : path.slice().reverse();
              if (snake.length) {
                const last = snake[snake.length - 1];
                const start = segment[0];
                if (last.x !== start.x || last.y !== start.y) snake.push({ x: start.x, y: start.y });
              }
              snake.push(...segment);
            });
            if (snake.length) paths.push(snake);
          } else {
            rowPaths.forEach((path, idx) => {
              if (!path) return;
              if (!(dropoutRamp > 0) && !(thicknessPasses > 0 && thicknessLaw !== 'off')) {
                paths.push(path);
                return;
              }
              // w2-gen-d: dropout dashes + thickness build-up (parallel passes)
              const tRow = lineCount <= 1 ? 0.5 : idx / (lineCount - 1);
              let extra = 0;
              if (thicknessPasses > 0 && thicknessLaw !== 'off') {
                const law = thicknessLaw === 'grow' ? tRow : thicknessLaw === 'shrink' ? 1 - tRow : 1 - Math.abs(tRow * 2 - 1);
                extra = Math.round(thicknessPasses * law);
              }
              for (let k = 0; k <= extra; k++) {
                const base = k === 0 ? path : path.map((pt) => ({ x: pt.x, y: pt.y + k * thicknessGap }));
                fragmentRow(base, idx, tRow).forEach((frag) => {
                  if (k > 0) frag.meta = { thicknessPass: k };
                  paths.push(frag);
                });
              }
            });
            if (continuity === 'double') {
              for (let i = 0; i < rowPaths.length - 1; i++) {
                const a = rowPaths[i];
                const b = rowPaths[i + 1];
                if (!a || !b) continue;
                const leftA = a[0];
                const rightA = a[a.length - 1];
                const leftB = b[0];
                const rightB = b[b.length - 1];
                if (leftA && leftB) paths.push([leftA, leftB]);
                if (rightA && rightB) paths.push([rightA, rightB]);
              }
            }
          }
          if (flatCaps) {
            const top = [];
            const bottom = [];
            const bottomOffset = p.tilt * (lineCount - 1);
            const topY = localStartY;
            const bottomY = localStartY + localSpace * (lineCount - 1);
            for (let j = 0; j <= pts; j++) {
              top.push({ x: inset + j * xStep, y: topY });
              bottom.push({ x: inset + j * xStep + bottomOffset, y: bottomY });
            }
            paths.push(top, bottom);
          }
        };
        // w2-gen-d: polar fan. x maps to angle, y to radius; points stay dense so the layer's curve fit stays smooth.
        const applyPolarFan = () => {
          const sweepNarrow = fanSweepRad <= Math.PI + 1e-6;
          const ox = inset + innerW / 2;
          const oy = sweepNarrow ? inset + innerH : inset + innerH / 2;
          const R = sweepNarrow
            ? Math.min(innerH, innerW / 2 / Math.max(0.05, Math.sin(Math.min(fanSweepRad / 2, Math.PI / 2))))
            : Math.min(innerW, innerH) / 2;
          const r0 = R * fanInner;
          paths.forEach((path) => {
            for (let k = 0; k < path.length; k++) {
              const xn = (path[k].x - inset) / Math.max(1e-6, innerW);
              const yn = (path[k].y - inset) / Math.max(1e-6, innerH);
              const th = -Math.PI / 2 + (xn - 0.5) * fanSweepRad;
              const rr = Math.max(0, r0 + yn * (R - r0));
              path[k] = { x: ox + Math.cos(th) * rr, y: oy + Math.sin(th) * rr };
            }
          });
        };
        if (resolvedLineStructure === 'horizontal') {
          buildHorizontalPaths();
          if (fanOn) applyPolarFan();
          return paths;
        }
        if (resolvedLineStructure === 'horizontal-vertical') {
          const [hCount, vCount] = splitLineBudget(lines, 2);
          buildHorizontalPaths(hCount);
          buildParallelLinesAtAngle(90, 1, vCount);
          return paths;
        }
        if (resolvedLineStructure === 'vertical') {
          buildParallelLinesAtAngle(90);
          return paths;
        }
        if (resolvedLineStructure === 'isometric') {
          const xMin = inset;
          const xMax = width - inset;
          const yMin = inset;
          const yMax = height - inset;
          const rowCount = Math.max(2, lines);
          const rowSpacing = Math.max(0.25, lSpace);
          const isoTotalH = rowSpacing * (rowCount - 1);
          const isoStartY = yMin + (innerH - isoTotalH) / 2;
          const isoCenterY = isoStartY + isoTotalH / 2;
          const rowShift = Number.isFinite(p.tilt) ? p.tilt : 0;
          const rowShiftShear = rowSpacing > 1e-6 ? rowShift / rowSpacing : 0;
          const corners = [
            { x: xMin, y: yMin },
            { x: xMax, y: yMin },
            { x: xMin, y: yMax },
            { x: xMax, y: yMax },
          ];
          const slope60 = Math.sqrt(3);
          const bStep = rowSpacing * 2; // equilateral triangular lattice spacing
          const bPhase = ((isoStartY % bStep) + bStep) % bStep; // phase-lock diagonals to horizontal rows
          const shearPoint = (point) => ({
            x: point.x + rowShiftShear * (point.y - isoCenterY),
            y: point.y,
          });
          const shearDirection = (dir) => ({
            x: dir.x + rowShiftShear * dir.y,
            y: dir.y,
          });
          const clipShearedInfiniteLineToBounds = (point, dir) => clipInfiniteLineToBounds(
            shearPoint(point),
            shearDirection(dir)
          );
          const buildSlopeFamily = (slopeSign = 1) => {
            const m = slope60 * slopeSign;
            const bVals = corners.map((pt) => pt.y - m * pt.x);
            const minB = Math.min(...bVals);
            const maxB = Math.max(...bVals);
            const bStart = Math.floor((minB - bPhase) / bStep) - 2;
            const bEnd = Math.ceil((maxB - bPhase) / bStep) + 2;
            const dirAngle = slopeSign > 0 ? 60 : -60;
            const rad = (dirAngle * Math.PI) / 180;
            const dir = { x: Math.cos(rad), y: Math.sin(rad) };
            for (let i = bStart; i <= bEnd; i++) {
              const b = bPhase + i * bStep;
              const point = { x: xMin, y: m * xMin + b };
              const seg = clipShearedInfiniteLineToBounds(point, dir);
              if (!seg) continue;
              pushSegmentPath(
                seg.a.x,
                seg.a.y,
                seg.b.x,
                seg.b.y,
                null,
                null,
                {
                  isometricRole: slopeSign > 0 ? 'positive-diagonal' : 'negative-diagonal',
                  isometricIndex: i,
                  isometricBaseIntercept: b,
                  isometricRowSpacing: rowSpacing,
                  isometricRowShift: rowShift,
                }
              );
            }
          };
          for (let i = 0; i < rowCount; i++) {
            const y = isoStartY + i * rowSpacing;
            const seg = clipShearedInfiniteLineToBounds({ x: xMin, y }, { x: 1, y: 0 });
            if (!seg) continue;
            pushSegmentPath(
              seg.a.x,
              seg.a.y,
              seg.b.x,
              seg.b.y,
              null,
              null,
              {
                isometricRole: 'horizontal',
                isometricIndex: i,
                isometricBaseY: y,
                isometricRowSpacing: rowSpacing,
                isometricRowShift: rowShift,
              }
            );
          }
          buildSlopeFamily(1);
          buildSlopeFamily(-1);
          paths.isometricMetrics = {
            rowCount,
            rowSpacing,
            rowShift,
            rowShiftShear,
            diagonalBaseStep: bStep,
            positiveSlope: slope60 / Math.max(1e-6, 1 + rowShiftShear * slope60),
            negativeSlope: -slope60 / Math.max(1e-6, 1 - rowShiftShear * slope60),
          };
          return paths;
        }
        if (resolvedLineStructure === 'lattice') {
          const [aCount, bCount] = splitLineBudget(lines, 2);
          buildParallelLinesAtAngle(45, 1, aCount);
          buildParallelLinesAtAngle(-45, 1, bCount);
          return paths;
        }
        return paths;
      },
      formula: (p) =>
        `structure = ${p.lineStructure || 'horizontal'}\ny = yBase + Σ noiseᵢ(rotate(x*zoomᵢ*freqᵢ, y*zoomᵢ)) * ampᵢ\nedge/vertical dampening scales noise`,
    };
})();
