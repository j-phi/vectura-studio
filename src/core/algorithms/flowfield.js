/**
 * flowfield algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  window.Vectura.AlgorithmRegistry.flowfield = {
      generate: (p, rng, noise, bounds) => {
        const { m, dW, dH, width, height } = bounds;
        const paths = [];
        const count = Math.max(1, Math.floor(p.density));
        const flowMode = p.flowMode || (p.noiseType === 'curl' ? 'curl' : 'angle');
        const angleOffset = ((p.angleOffset ?? 0) * Math.PI) / 180;
        const chaos = p.chaos ?? 0;
        const maxSteps = Math.max(1, Math.floor(p.maxSteps ?? 50));
        // A path holds at most maxSteps + 1 points, so a Minimum Steps above that could never be met
        // and silently blanked the layer (Randomize hit it in about a third of runs).
        const minSteps = Math.min(Math.max(2, Math.floor(p.minSteps ?? 2)), maxSteps + 1);
        const minLength = Math.max(0, p.minLength ?? 0);
        const rack = window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
        const legacyNoise = {
          enabled: true,
          type: p.noiseType === 'curl' ? 'simplex' : p.noiseType || 'simplex',
          blend: 'add',
          amplitude: 1,
          zoom: p.noiseScale ?? 0.01,
          freq: 1,
          angle: 0,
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
          octaves: Math.max(1, Math.floor(p.octaves ?? 2)),
          lacunarity: Math.max(1.1, p.lacunarity ?? 2),
          gain: Math.min(1, Math.max(0.1, p.gain ?? 0.5)),
          fieldMode: flowMode,
          noiseStyle: 'linear',
          noiseThreshold: 0,
          imageWidth: 1,
          imageHeight: 1,
          microFreq: 0,
          imageInvertColor: false,
          imageInvertOpacity: false,
          imageId: '',
          imageName: '',
          imagePreview: '',
          imageAlgo: 'luma',
          imageEffects: [],
          polygonZoomReference: p.noiseScale ?? 0.01,
          polygonRadius: 2,
          polygonSides: 6,
          polygonRotation: 0,
          polygonOutline: 0,
          polygonEdgeRadius: 0,
        };
        const activeNoiseLayers = (Array.isArray(p.noises) ? p.noises : [])
          .map((noiseLayer) => ({
            ...legacyNoise,
            ...(noiseLayer || {}),
            enabled: noiseLayer?.enabled !== false,
          }))
          .filter((noiseLayer) => noiseLayer.enabled !== false);
        // Base flow: the always-on foundation of the field. field = base * weight, then the active
        // noise stack is blended on top with each layer's own blend, base being the starting value
        // (so "add" layers add to it, "multiply" scales it, "max"/"min" clamp against it, etc.).
        // Field weight 0, hidden layers or an empty stack therefore leave just the base flow.
        // A missing baseFlow means 'none' (legacy presets and saved documents), which keeps the old
        // stack-only behaviour bit-identical; new layers are born with 'drift' (Vectura.factoryParams).
        const baseFlow = ['drift', 'waves', 'swirl'].includes(p.baseFlow) ? p.baseFlow : 'none';
        const baseScale = Math.max(0.05, p.baseFlowScale ?? 1);
        const baseWeight = Math.max(0, p.baseFlowWeight ?? 1);
        const baseZoom = (p.noiseScale ?? 0.01) * baseScale;
        const noiseLayers = activeNoiseLayers;
        const maxAmp = noiseLayers.reduce((sum, noiseLayer) => sum + Math.abs(noiseLayer.amplitude ?? 0), 0) || 1;
        // Drift: the same simplex engine as Noise 01 but at 0.45x the frequency, far off in the plane
        // (a different "seed") and slightly softened, so it never mirrors the default noise layer.
        const DRIFT_OFFSET = 3719.3;
        const driftLayer = { ...legacyNoise, zoom: baseZoom * 0.45, octaves: 1, gain: 0.5 };

        const TAU = Math.PI * 2;
        const sampleBase = (x, y) => {
          if (baseFlow === 'drift') {
            return 0.7 * rack.sampleScalar(x + DRIFT_OFFSET, y - DRIFT_OFFSET * 0.61, driftLayer, { worldX: x, worldY: y });
          }
          if (baseFlow === 'waves') {
            // Smooth diagonal bands with a slow cross-ripple so they never read as ruled lines.
            const u = (x * 0.8 + y * 0.6) * baseZoom * TAU * 0.5 + (p.seed ?? 0) * 0.37;
            const v = (y * 0.8 - x * 0.6) * baseZoom * TAU * 0.25;
            return 0.11 * Math.sin(u + 0.6 * Math.sin(v));
          }
          if (baseFlow === 'swirl') {
            // Tangent to circles around the canvas center (a clean vortex at Force 1, Weight 1).
            return Math.atan2(y - height / 2, x - width / 2) / TAU + 0.25;
          }
          return 0;
        };

        const sampleField = (x, y) => {
          let combined = baseFlow === 'none' ? undefined : sampleBase(x, y) * baseWeight;
          noiseLayers.forEach((noiseLayer) => {
            const sampleX = noiseLayer.type === 'polygon' ? x - width / 2 : x;
            const sampleY = noiseLayer.type === 'polygon' ? y - height / 2 : y;
            const value =
              rack.sampleScalar(sampleX, sampleY, noiseLayer, { worldX: x, worldY: y }) * (noiseLayer.amplitude ?? 1);
            combined = window.Vectura.NoiseRack.combineBlend({
              combined,
              value,
              blend: noiseLayer.blend || 'add',
              maxAmplitude: maxAmp,
            });
          });
          return combined ?? 0;
        };

        // Returns the curl angle (before Flow Force), or null where the gradient vanishes.
        const curlAngle = (x, y) => {
          const eps = 0.0005;
          const dx = sampleField(x + eps, y) - sampleField(x - eps, y);
          const dy = sampleField(x, y + eps) - sampleField(x, y - eps);
          if (Math.hypot(dx, dy) < 1e-12) return null;
          return Math.atan2(dy, -dx);
        };
        // Painted influence maps (Vectura.InfluenceMaps): null when the layer has none, which keeps the
        // generator byte-identical to before. An angle map bends the flow toward the painted direction
        // (weighted by paint strength); a density map adds extra seeds where it is painted.
        const influence = window.Vectura.InfluenceMaps ? window.Vectura.InfluenceMaps.forGenerator(p) : null;
        const traceFrom = (x, y) => {
          const path = [];
          path.push({ x, y });
          let length = 0;
          for (let s = 0; s < maxSteps; s++) {
            let angle = 0;
            if (flowMode === 'curl') {
              const curl = curlAngle(x, y);
              angle = curl === null ? angleOffset : curl * (p.force ?? 1) + angleOffset;
            } else {
              const n = sampleField(x, y);
              angle = n * Math.PI * 2 * (p.force ?? 1) + angleOffset;
            }
            if (influence && influence.angle) {
              const t = influence.angleStrength(x, y);
              if (t > 0) {
                const target = influence.sampleAngle(x, y);
                const vx = (1 - t) * Math.cos(angle) + t * Math.cos(target);
                const vy = (1 - t) * Math.sin(angle) + t * Math.sin(target);
                if (vx * vx + vy * vy > 1e-12) angle = Math.atan2(vy, vx);
                else angle = target;
              }
            }
            angle += (rng.nextFloat() - 0.5) * chaos;
            const dx = Math.cos(angle) * p.stepLen;
            const dy = Math.sin(angle) * p.stepLen;
            x += dx;
            y += dy;
            if (x < m || x > width - m || y < m || y > height - m) break;
            length += Math.hypot(dx, dy);
            path.push({ x, y });
          }
          if (path.length >= minSteps && length >= minLength) paths.push(path);
        };
        for (let i = 0; i < count; i++) {
          traceFrom(m + rng.nextFloat() * dW, m + rng.nextFloat() * dH);
        }
        if (influence && influence.density) {
          // Rejection-sample extra seeds: up to DENSITY_BOOST x the base count where density is 1, none where 0.
          const DENSITY_BOOST = 3;
          const attempts = count * DENSITY_BOOST;
          for (let i = 0; i < attempts; i++) {
            const x = m + rng.nextFloat() * dW;
            const y = m + rng.nextFloat() * dH;
            if (rng.nextFloat() < influence.sampleDensity(x, y)) traceFrom(x, y);
          }
        }
        return paths;
      },
      formula: (p) =>
        `Flow angle = field (${p.flowMode || (p.noiseType === 'curl' ? 'curl' : 'angle')}) * ${p.force} + offset\nfield = base flow (${p.baseFlow || 'none'}) * ${p.baseFlowWeight ?? 1}, then the Noise Rack stack blended on top\npos += [cos(θ), sin(θ)] * ${p.stepLen}`,
    };
})();
