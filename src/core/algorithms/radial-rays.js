/**
 * Radial Rays and Burst algorithm (w2-gen-c).
 *
 * Hairline spokes in staggered, dashed rings around a (tiltable) hole. Every ring has its own
 * spoke count, inner/outer radius, angular stagger and gap law; the outer end of the outermost
 * rings is modulated by the shared Noise Rack, rays can carry a perpendicular wave that grows
 * along their length, an arch mode limits the angular sweep, an optional halo of ragged rays
 * surrounds the burst, and several annuli instances can be stacked with offsets.
 *
 * Straight spokes are exact 2-point lines (meta.straight); wavy rays are densely sampled
 * sinusoids that the layer's Curves option fits to beziers.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const DEG = Math.PI / 180;
  const TAU = Math.PI * 2;
  // Path budget over every ray of every ring and instance (dashes included).
  const MAX_PATHS = 24000;
  // Point budget over every sample of every wavy ray. ~4.5 ms CPU per 1000 points on the CI box, so this
  // keeps the worst Randomize under the 3 s regenerate budget (24000 paths x 96 samples took 8 s).
  const MAX_POINTS = 360000;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // w4-creative (batch d): stable seeded value in [0, 1) for (seed, a, b), independent of draw order.
  const hash01 = (seed, a, b) => {
    let h = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a | 0, 0xc2b2ae35) ^ Math.imul((b | 0) + 0x27d4eb2f, 0x165667b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };

  const ringSpokes = (p, k) => {
    const base = Math.round(clamp(num(p.spokeCount, 72), 3, 720));
    const step = Math.round(clamp(num(p.spokeStep, 0), -60, 120));
    let n = Math.max(3, base + k * step);
    if (p.archMode) n = Math.max(1, Math.round((n * clamp(num(p.archSweep, 180), 10, 360)) / 360));
    return n;
  };

  // Rays one parameter set would draw before budget thinning (also read by the control hint).
  const estimatePaths = (p = {}) => {
    const rings = Math.round(clamp(num(p.ringCount, 6), 1, 24));
    let spokes = 0;
    for (let k = 0; k < rings; k++) spokes += ringSpokes(p, k);
    const halo = Math.round(clamp(num(p.haloRings, 0), 0, 8));
    const lastN = ringSpokes(p, rings - 1);
    spokes += halo * Math.round((lastN * clamp(num(p.haloDensity, 100), 20, 400)) / 100);
    const dashes = Math.round(clamp(num(p.dashCount, 1), 1, 8));
    const instances = Math.round(clamp(num(p.instances, 1), 1, 8));
    return spokes * dashes * instances;
  };

  // Samples one ray of nominal length `len` is cut into (mirrors the sampler in generate).
  const raySamples = (p, len) => {
    if (!(num(p.waveAmp, 0) > 0)) return 1;
    const dashes = Math.round(clamp(num(p.dashCount, 1), 1, 8));
    const dashGap = clamp(num(p.dashGap, 0), 0, 90) / 100;
    const cell = 1 / dashes;
    const span = cell - dashGap * cell;
    if (span < 1e-4) return 0;
    const cycles = clamp(num(p.waveCycles, 2), 0.25, 12);
    const per = clamp(Math.max(Math.ceil((len * span) / 0.8), Math.ceil(cycles * span * 24)), 6, 96) + 1;
    return per * dashes;
  };

  // Points one parameter set would draw before budget thinning (nominal ray lengths, noise ignored).
  const estimatePoints = (p = {}) => {
    const rings = Math.round(clamp(num(p.ringCount, 6), 1, 24));
    const rayLength = clamp(num(p.rayLength, 9), 0.5, 120);
    const growth = num(p.lengthGrowth, 0) / 100;
    let points = 0;
    for (let k = 0; k < rings; k++) points += ringSpokes(p, k) * raySamples(p, rayLength * Math.pow(1 + growth, k));
    const halo = Math.round(clamp(num(p.haloRings, 0), 0, 8));
    const lastN = ringSpokes(p, rings - 1);
    const haloRays = Math.round((lastN * clamp(num(p.haloDensity, 100), 20, 400)) / 100);
    points += halo * haloRays * raySamples(p, clamp(num(p.haloLength, 14), 1, 120));
    return points * Math.round(clamp(num(p.instances, 1), 1, 8));
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const baseCx = width / 2 + num(p.centerX, 0);
    const baseCy = height / 2 + num(p.centerY, 0);
    const rings = Math.round(clamp(num(p.ringCount, 6), 1, 24));
    const hole = clamp(num(p.holeRadius, 22), 0, 200);
    const rayLength = clamp(num(p.rayLength, 9), 0.5, 120);
    const lengthGrowth = num(p.lengthGrowth, 0) / 100;
    const gap = clamp(num(p.ringGap, 3), 0, 60);
    const gapLaw = p.gapLaw || 'constant';
    const gapGrowth = num(p.gapGrowth, 0);
    const stagger = clamp(num(p.stagger, 50), 0, 100) / 100;
    const dashes = Math.round(clamp(num(p.dashCount, 1), 1, 8));
    const dashGap = clamp(num(p.dashGap, 0), 0, 90) / 100;
    const tilt = clamp(num(p.tilt, 0), 0, 80) * DEG;
    const aspect = Math.cos(tilt);
    const tiltDir = num(p.tiltDirection, 0) * DEG;
    const arch = !!p.archMode;
    const sweep = clamp(num(p.archSweep, 180), 10, 360);
    const archCenter = num(p.archCenter, 0);
    const waveAmp = clamp(num(p.waveAmp, 0), 0, 60);
    const waveCycles = clamp(num(p.waveCycles, 2), 0.25, 12);
    const waveGrow = clamp(num(p.waveGrow, 1), 0, 4);
    const waveSpread = num(p.waveSpread, 0) * DEG;
    const instances = Math.round(clamp(num(p.instances, 1), 1, 8));
    const noiseRings = Math.round(clamp(num(p.noiseRings, 2), 0, 24));
    const haloRings = Math.round(clamp(num(p.haloRings, 0), 0, 8));
    const haloLength = clamp(num(p.haloLength, 14), 1, 120);
    const haloJitter = clamp(num(p.haloJitter, 60), 0, 100) / 100;
    const haloDensity = clamp(num(p.haloDensity, 100), 20, 400) / 100;
    /* w4-creative (batch d) */
    const lengthJitter = clamp(num(p.lengthJitter, 0), 0, 100) / 100;
    const angleJitter = clamp(num(p.angleJitter, 0), 0, 100) / 100;
    const rayDropout = clamp(num(p.rayDropout, 0), 0, 95) / 100;
    const wedge = p.rayShape === 'wedge';
    const wedgeWidth = clamp(num(p.wedgeWidth, 1.5), 0.1, 30);
    const lobeCount = Math.round(clamp(num(p.lobeCount, 0), 0, 36));
    const lobeDepth = clamp(num(p.lobeDepth, 50), 0, 100) / 100;
    const rseed = Math.round(num(p.seed, 0));
    /* end w4-creative (batch d) */

    // Budget: skip rays by a fixed stride (never an empty result) and name the control to lower.
    let notice = null;
    const want = estimatePaths(p);
    let stride = 1;
    const wantPoints = estimatePoints(p);
    if (want > MAX_PATHS || wantPoints > MAX_POINTS) {
      stride = Math.ceil(Math.max(want / MAX_PATHS, wantPoints / MAX_POINTS));
      notice = {
        control: 'spokeCount',
        message: `Radial Rays would draw ${want} rays (${wantPoints} points); showing about ${Math.round(want / stride)}. Lower Spokes, Rings, Dashes or Instances, or set Wave Amplitude to 0.`,
      };
    }

    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = noiseLayers.length && NoiseRack && noise ? NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;
    const noiseAt = (x, y) => {
      if (!rack) return 0;
      let combined;
      const meta = { worldX: x, worldY: y };
      for (let i = 0; i < noiseLayers.length; i++) {
        const layer = noiseLayers[i];
        const v = rack.sampleScalar(x, y, layer, meta) * (layer.amplitude ?? 1);
        combined = combined === undefined ? v : NoiseRack.combineBlend({ combined, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
      }
      return combined ?? 0;
    };

    // Ring radial layout: [inner, outer] per ring following the gap law.
    const layout = [];
    let r = hole;
    for (let k = 0; k < rings; k++) {
      const len = rayLength * Math.pow(1 + lengthGrowth, k);
      layout.push([r, r + len]);
      const g = gapLaw === 'linear' ? Math.max(0, gap + gapGrowth * (k + 1)) : gapLaw === 'geometric' ? gap * Math.pow(1 + gapGrowth / 100, k + 1) : gap;
      r += len + g;
    }
    const lastOuter = layout[rings - 1][1];

    const paths = [];
    const ca = Math.cos(tiltDir);
    const sa = Math.sin(tiltDir);
    // Parametric (circle) coords -> squashed (ellipse) page coords for one instance.
    const toPage = (x, y, cx, cy) => {
      const rx = x * ca + y * sa;
      const ry = (-x * sa + y * ca) * aspect;
      return { x: cx + rx * ca - ry * sa, y: cy + rx * sa + ry * ca };
    };

    for (let inst = 0; inst < instances; inst++) {
      const cx = baseCx + inst * num(p.instanceOffsetX, 0);
      const cy = baseCy + inst * num(p.instanceOffsetY, 0);
      const scale = Math.max(0.05, 1 + (inst * num(p.instanceScale, 0)) / 100);
      const instRot = inst * num(p.instanceRotation, 0);

      const emitRing = (k, rin, rout, count, isHalo, haloIndex) => {
        const pitch = 360 / (arch ? Math.max(1, Math.round((count * 360) / sweep)) : count);
        const off = (k * stagger) % 1;
        const a0 = arch ? archCenter - sweep / 2 : 0;
        const total = arch ? Math.ceil(sweep / pitch) + 2 : count;
        for (let i = arch ? -1 : 0; i < total; i++) {
          let deg = a0 + (i + off) * pitch;
          if (arch && (deg < a0 - 1e-9 || deg > a0 + sweep + 1e-9)) continue;
          const spokeIndex = i + (arch ? 1 : 0);
          if (stride > 1 && spokeIndex % stride !== 0) continue;
          // w4-creative (batch d): seeded dropout and angular jitter, keyed on (instance, ring, spoke).
          const rayKey = (inst * 64 + k) * 7919;
          if (rayDropout > 0 && hash01(rseed + 11, rayKey, spokeIndex) < rayDropout) continue;
          if (angleJitter > 0) deg += (hash01(rseed + 23, rayKey, spokeIndex) - 0.5) * angleJitter * pitch;
          const th = (deg + instRot) * DEG;
          const er = { x: Math.sin(th), y: -Math.cos(th) };
          const et = { x: Math.cos(th), y: Math.sin(th) };
          let a = rin * scale;
          let b = rout * scale;
          if (isHalo) {
            b = a + haloLength * scale * (1 - haloJitter * rng.nextFloat());
          }
          // w4-creative (batch d): lobed length envelope and seeded length jitter (both only shorten).
          if (lobeCount > 0) b = a + (b - a) * (1 - lobeDepth * (0.5 - 0.5 * Math.cos(lobeCount * deg * DEG)));
          if (lengthJitter > 0) b = a + (b - a) * (1 - lengthJitter * hash01(rseed + 37, rayKey, spokeIndex));
          const modulate = isHalo || k >= rings - noiseRings;
          if (modulate && rack) {
            const probe = toPage(er.x * b, er.y * b, cx, cy);
            b = Math.max(a + 0.3, b + noiseAt(probe.x, probe.y));
          }
          if (b - a < 0.05) continue;
          const phase = (k + (haloIndex || 0)) * 0.9 + spokeIndex * waveSpread;
          for (let d = 0; d < dashes; d++) {
            const cell = 1 / dashes;
            const t0 = d * cell + (dashGap * cell) / 2;
            const t1 = (d + 1) * cell - (dashGap * cell) / 2;
            if (t1 - t0 < 1e-4) continue;
            const wavy = waveAmp > 0;
            if (wedge && !wavy) {
              // w4-creative (batch d): closed spike, base across the ray at t0, tip at t1.
              const rb = a + (b - a) * t0;
              const rt = a + (b - a) * t1;
              const h = (wedgeWidth * scale) / 2;
              const q0 = toPage(er.x * rb - et.x * h, er.y * rb - et.y * h, cx, cy);
              const tri = [q0, toPage(er.x * rt, er.y * rt, cx, cy), toPage(er.x * rb + et.x * h, er.y * rb + et.y * h, cx, cy), { x: q0.x, y: q0.y }];
              tri.meta = { algorithm: 'radialRays', kind: isHalo ? 'halo' : 'ray', ring: isHalo ? rings + haloIndex : k, instance: inst, closed: true, straight: true };
              paths.push(tri);
              continue;
            }
            const samples = wavy ? clamp(Math.max(Math.ceil(((b - a) * (t1 - t0)) / 0.8), Math.ceil(waveCycles * (t1 - t0) * 24)), 6, 96) : 1;
            const pts = [];
            for (let s = 0; s <= samples; s++) {
              const t = t0 + ((t1 - t0) * s) / samples;
              const rad = a + (b - a) * t;
              const w = wavy ? waveAmp * scale * Math.pow(t, waveGrow) * Math.sin(TAU * waveCycles * t + phase) : 0;
              pts.push(toPage(er.x * rad + et.x * w, er.y * rad + et.y * w, cx, cy));
            }
            pts.meta = { algorithm: 'radialRays', kind: isHalo ? 'halo' : 'ray', ring: isHalo ? rings + haloIndex : k, instance: inst };
            if (!wavy) pts.meta.straight = true;
            paths.push(pts);
          }
        }
      };

      for (let k = 0; k < rings; k++) emitRing(k, layout[k][0], layout[k][1], ringSpokes(p, k), false, 0);
      const lastCount = ringSpokes(p, rings - 1);
      for (let h = 0; h < haloRings; h++) {
        const rin = lastOuter + gap * (h + 1) + haloLength * h * 0.5;
        emitRing(rings + h, rin, rin + haloLength, Math.max(3, Math.round(lastCount * haloDensity)), true, h);
      }

      if (p.showHole && hole > 0) {
        const n = 96;
        const ring = [];
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU;
          ring.push(toPage(Math.cos(a) * hole * scale, Math.sin(a) * hole * scale, cx, cy));
        }
        ring[n] = { x: ring[0].x, y: ring[0].y };
        ring.meta = { algorithm: 'radialRays', kind: 'hole', closed: true, instance: inst };
        paths.push(ring);
      }
    }
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.RadialRaysMath = { estimatePaths, estimatePoints, MAX_PATHS, MAX_POINTS };
  window.Vectura.AlgorithmRegistry.radialRays = {
    generate,
    formula: (p = {}) => `${Math.round(clamp(num(p.ringCount, 6), 1, 24))} staggered rings of ${Math.round(num(p.spokeCount, 72))} hairline spokes around a hole.`,
  };
})();
