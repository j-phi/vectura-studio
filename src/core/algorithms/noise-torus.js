/**
 * noiseTorus algorithm: "Noise Torus" (w3-gen-a).
 *
 * A lumpy donut drawn as a stack of rings. The torus surface is P(theta, phi) with a tube radius that the
 * Noise Rack pushes in and out. Rings are lines of constant theta ("Tube Rings": cross-section circles)
 * or constant phi ("Parallel Rings": loops that follow the big circle). The model is rotated in 3D and
 * projected orthographically. Hidden lines are removed with a depth buffer: the surface mesh is rasterised
 * once, every ring sample is compared with the buffer, and each ring is cut into its visible runs.
 *
 * The noise reads a point on a 4D-style embedding of the torus (two circles added), so it is seamless in
 * both angles. With an empty Noise Rack stack the layer uses one simplex layer whose zoom is Default Noise
 * Scale. Budget: Ring Count x Samples is capped (MAX_POINTS); the notice names the slider to lower.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const MAX_POINTS = 120000; // ring samples across the whole layer
  const PX_PER_MM = 6; // depth buffer resolution
  const MAX_BUFFER_SIDE = 1100;

  const normalize = (p) => ({
    majorRadius: clamp(finite(p.majorRadius, 55), 5, 200),
    minorRadius: clamp(finite(p.minorRadius, 22), 2, 150),
    ringCount: clamp(Math.round(finite(p.ringCount, 70)), 3, 400),
    ringSamples: clamp(Math.round(finite(p.ringSamples, 160)), 24, 480),
    ringDirection: p.ringDirection === 'parallel' ? 'parallel' : 'tube',
    noiseAmount: clamp(finite(p.noiseAmount, 0.35), 0, 1.5),
    noiseScale: clamp(finite(p.noiseScale, 0.03), 0.005, 0.5),
    rotX: finite(p.rotX, 62), rotY: finite(p.rotY, 0), rotZ: finite(p.rotZ, 20),
    size: clamp(finite(p.size, 92), 20, 100),
    hiddenBack: p.hiddenBack === 'show' ? 'show' : 'remove',
    seed: Math.round(finite(p.seed, 1)),
    // w4-creative
    twist: clamp(Math.round(finite(p.twist, 0)), -8, 8),
    tubeAspect: clamp(finite(p.tubeAspect, 1), 0.15, 1),
    lobes: clamp(Math.round(finite(p.lobes, 0)), 0, 12),
    lobeDepth: clamp(finite(p.lobeDepth, 0.25), 0, 0.6),
    crossRings: p.crossRings === true,
    centerX: clamp(finite(p.centerX, 0), -50, 50),
    centerY: clamp(finite(p.centerY, 0), -50, 50),
  });

  // Rotation about X, then Y, then Z (screen roll); degrees. Returns a function (x, y, z) -> [x, y, z].
  const rotator = (rx, ry, rz) => {
    const a = (rx * Math.PI) / 180; const b = (ry * Math.PI) / 180; const c = (rz * Math.PI) / 180;
    const ca = Math.cos(a); const sa = Math.sin(a);
    const cb = Math.cos(b); const sb = Math.sin(b);
    const cc = Math.cos(c); const sc = Math.sin(c);
    return (x, y, z) => {
      const y1 = y * ca - z * sa; const z1 = y * sa + z * ca;
      const x2 = x * cb + z1 * sb; const z2 = -x * sb + z1 * cb;
      return [x2 * cc - y1 * sc, x2 * sc + y1 * cc, z2];
    };
  };

  const buildNoise = (p, cfg, noise) => {
    if (cfg.noiseAmount <= 0 || !Vectura.NoiseRack) return () => 0;
    const stack = (Array.isArray(p.noises) ? p.noises : []).filter((nl) => nl && nl.enabled !== false);
    const rack = Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
    const base = { ...Vectura.NoiseRack.baseLayerShape(), zoom: cfg.noiseScale };
    const layers = stack.length ? stack.map((nl) => ({ ...base, ...nl, enabled: true })) : [base];
    const maxAmp = layers.reduce((sum, nl) => sum + Math.abs(nl.amplitude ?? 0), 0) || 1;
    const R = cfg.majorRadius; const r = cfg.minorRadius;
    return (theta, phi) => {
      const x = Math.cos(theta) * R + Math.cos(phi) * r * 0.6 + cfg.seed * 37.1;
      const y = Math.sin(theta) * R + Math.sin(phi) * r * 0.6 - cfg.seed * 23.7;
      let combined;
      layers.forEach((nl) => {
        const value = rack.sampleScalar(x, y, nl, { worldX: x, worldY: y }) * (nl.amplitude ?? 1);
        combined = Vectura.NoiseRack.combineBlend({ combined, value, blend: nl.blend || 'add', maxAmplitude: maxAmp });
      });
      return clamp((combined ?? 0) / maxAmp, -1, 1);
    };
  };

  // Rasterise triangles into a depth buffer (larger z is nearer the viewer).
  const makeDepthBuffer = (half, pxPerMm) => {
    const side = Math.max(8, Math.min(MAX_BUFFER_SIDE, Math.ceil(half * 2 * pxPerMm)));
    const buf = new Float32Array(side * side).fill(-Infinity);
    const k = side / (half * 2);
    const toPx = (v) => (v + half) * k;
    const tri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
      const x0 = toPx(ax); const y0 = toPx(ay); const x1 = toPx(bx); const y1 = toPx(by); const x2 = toPx(cx); const y2 = toPx(cy);
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))); const maxX = Math.min(side - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))); const maxY = Math.min(side - 1, Math.ceil(Math.max(y0, y1, y2)));
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(den) < 1e-9) return;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5; const py = y + 0.5;
          const w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den;
          const w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
          const z = w0 * az + w1 * bz + w2 * cz;
          const i = y * side + x;
          if (z > buf[i]) buf[i] = z;
        }
      }
    };
    const depthAt = (x, y) => {
      const ix = Math.floor(toPx(x)); const iy = Math.floor(toPx(y));
      if (ix < 0 || iy < 0 || ix >= side || iy >= side) return -Infinity;
      return buf[iy * side + ix];
    };
    return { tri, depthAt, side };
  };

  const generateTorus = (p, noise, bounds) => {
    const cfg = normalize(p);
    const m = finite(bounds.m, 0);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const cx = m + dW / 2 + (dW * cfg.centerX) / 100; const cy = m + dH / 2 + (dH * cfg.centerY) / 100;
    const lobeAmt = cfg.lobes > 0 ? cfg.lobeDepth : 0;
    const reach = cfg.majorRadius * (1 + lobeAmt) + cfg.minorRadius * (1 + cfg.noiseAmount);
    const scale = ((Math.min(dW, dH) / 2) * (cfg.size / 100)) / reach;
    const rot = rotator(cfg.rotX, cfg.rotY, cfg.rotZ);
    const noiseAt = buildNoise(p, cfg, noise);
    const R = cfg.majorRadius; const r0 = cfg.minorRadius;

    // Surface point, rotated and scaled; screen y is up, so negate when mapping to the page.
    const shaped = cfg.twist !== 0 || cfg.tubeAspect !== 1 || lobeAmt > 0;
    const surface = (theta, phi) => {
      const rr = r0 * (1 + cfg.noiseAmount * noiseAt(theta, phi));
      if (shaped) {
        // w4-creative: lobed centre line, elliptical cross-section turned `twist` full turns around the loop.
        const Rt = R * (1 + lobeAmt * Math.cos(cfg.lobes * theta));
        const u0 = Math.cos(phi) * rr; const v0 = Math.sin(phi) * rr * cfg.tubeAspect;
        const a = cfg.twist * theta; const ca = Math.cos(a); const sa = Math.sin(a);
        const u = u0 * ca - v0 * sa; const v = u0 * sa + v0 * ca;
        const ringS = Rt + u;
        const qs = rot(ringS * Math.cos(theta), ringS * Math.sin(theta), v);
        return [qs[0] * scale, qs[1] * scale, qs[2] * scale];
      }
      const ring = R + rr * Math.cos(phi);
      const q = rot(ring * Math.cos(theta), ring * Math.sin(theta), rr * Math.sin(phi));
      return [q[0] * scale, q[1] * scale, q[2] * scale];
    };

    // Budget: ring samples x rings.
    const crossCount = cfg.crossRings ? Math.max(3, Math.round(cfg.ringCount / 2)) : 0;
    const totalRings = cfg.ringCount + crossCount;
    let samples = cfg.ringSamples;
    let capped = false;
    if (totalRings * samples > MAX_POINTS) { samples = Math.max(24, Math.floor(MAX_POINTS / totalRings)); capped = true; }

    const tubeMain = cfg.ringDirection === 'tube';
    let depth = null;
    if (cfg.hiddenBack === 'remove') {
      const half = reach * scale * 1.02;
      depth = makeDepthBuffer(half, PX_PER_MM);
      const nT = 220; const nP = 90;
      const grid = new Array((nT + 1) * (nP + 1));
      for (let i = 0; i <= nT; i++) {
        for (let j = 0; j <= nP; j++) grid[i * (nP + 1) + j] = surface((i % nT) / nT * TAU, (j % nP) / nP * TAU);
      }
      for (let i = 0; i < nT; i++) {
        for (let j = 0; j < nP; j++) {
          const a = grid[i * (nP + 1) + j]; const b = grid[(i + 1) * (nP + 1) + j];
          const c = grid[(i + 1) * (nP + 1) + j + 1]; const d = grid[i * (nP + 1) + j + 1];
          depth.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
          depth.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        }
      }
    }
    const tol = Math.max(0.5, r0 * scale * 0.12);

    const paths = [];
    const toPage = (q) => ({ x: cx + q[0], y: cy - q[1] });
    for (let ii = 0; ii < totalRings; ii++) {
      // w4-creative: Cross Rings add the other ring family (half as many) for a woven grid.
      const cross = ii >= cfg.ringCount;
      const i = cross ? ii - cfg.ringCount : ii;
      const count = cross ? crossCount : cfg.ringCount;
      const tube = cross ? !tubeMain : tubeMain;
      const fixed = (i / count) * TAU;
      const pts = [];
      const vis = [];
      for (let s = 0; s < samples; s++) {
        const sweep = (s / samples) * TAU;
        const q = tube ? surface(fixed, sweep) : surface(sweep, fixed);
        pts.push(q);
        vis.push(depth ? q[2] >= depth.depthAt(q[0], q[1]) - tol : true);
      }
      const allVisible = vis.every(Boolean);
      if (allVisible) {
        const path = pts.map(toPage);
        path.push({ ...path[0] });
        path.meta = { closed: true };
        paths.push(path);
        continue;
      }
      const firstHidden = vis.indexOf(false);
      if (vis.every((v) => !v)) continue;
      let run = [];
      for (let s = 1; s <= samples; s++) {
        const idx = (firstHidden + s) % samples;
        if (vis[idx]) run.push(pts[idx]);
        else {
          if (run.length > 1) paths.push(run.map(toPage));
          run = [];
        }
      }
      if (run.length > 1) paths.push(run.map(toPage));
    }
    paths.forEach((path) => {
      path.meta = { ...(path.meta || {}), algorithm: 'noiseTorus', ...(p.curves === true ? {} : { straight: true }) };
    });
    return { paths, cfg, capped, samples };
  };

  const noticeCache = new Map();
  const signature = (p, bounds) => JSON.stringify([bounds && bounds.width, bounds && bounds.height, bounds && bounds.m, p.ringCount, p.ringSamples, p.crossRings === true]);
  const buildNotice = (cfg, capped, samples) => (capped ? {
    severity: 'warn',
    controls: ['ringCount', 'ringSamples'],
    message: `Point budget reached: ${fmt(cfg.ringCount)} rings use ${fmt(samples)} samples each instead of ${fmt(cfg.ringSamples)}. Lower Ring Count or Samples Per Ring to remove this limit.`,
  } : null);

  const boundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  window.Vectura.AlgorithmRegistry.noiseTorus = {
    generate: (p, rng, noise, bounds) => {
      const { paths, cfg, capped, samples } = generateTorus(p, noise, bounds);
      noticeCache.set(signature(p, bounds), buildNotice(cfg, capped, samples));
      if (noticeCache.size > 32) noticeCache.delete(noticeCache.keys().next().value);
      return paths;
    },
    noticeForParams: (p, bounds) => {
      const cfg = normalize(p || {});
      const total = cfg.ringCount + (cfg.crossRings ? Math.max(3, Math.round(cfg.ringCount / 2)) : 0);
      if (total * cfg.ringSamples <= MAX_POINTS) return null;
      return buildNotice(cfg, true, Math.max(24, Math.floor(MAX_POINTS / total)));
    },
    normalize,
    rotator,
    MAX_POINTS,
    formula: () => 'P(theta, phi) = ((R + r(1 + a*n) cos phi) cos theta, (R + r(1 + a*n) cos phi) sin theta, r(1 + a*n) sin phi)\nhidden rings removed with a depth buffer',
    boundsFromApp,
  };
})();
