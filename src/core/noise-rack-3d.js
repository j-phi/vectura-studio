/**
 * Noise Rack 3D: 3D simplex noise plus a 3D layer evaluator and stack sampler.
 *
 * Host-agnostic. It reads the 2D rack (src/core/noise-rack.js) and extends it. Load it right after noise-rack.js.
 * It does not edit noise.js or noise-rack.js:
 *   - `SimpleNoise.prototype.noise3D` is patched in here when absent.
 *   - `createEvaluator3`, `sampleStack3`, `createStackSampler3` and `NATIVE_3D_TYPES` are added to `Vectura.NoiseRack`.
 *     The same functions are also published on `Vectura.NoiseRack3D`, so a later rewrite of the rack object
 *     cannot lose them.
 *
 * Layer model: the same layer shape as the 2D rack (`baseLayerShape()`): type, zoom, freq, angle, shiftX, shiftY,
 * octaves, gain, lacunarity, seed, blend, amplitude. The evaluator returns the raw layer value in [-1, 1].
 * The caller applies `amplitude`, as in the 2D path. `angle` rotates the xy plane about the z axis.
 *
 * Native 3D types (true 3D fields; see NATIVE_3D_TYPES):
 *   simplex, fbm, ridged, billow, turbulence, perlin, value, value-smooth, warp, domain, cellular, voronoi, crackle.
 * Every other type is 2D-only (image, polygon, stripes, marble, steps, facet, sawtooth, triangle, swirl, radial,
 * checker, zigzag, ripple, spiral, grain, crosshatch, pulse, weave, moire, dunes). These use triplanar blending:
 * the 2D `sampleScalar` runs on the yz, xz and xy planes. The weights come from |normal| when `meta.normal`
 * is given, and are equal otherwise.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

  // ── 3D simplex noise (Gustavson). Uses the `perm` and `grad3` tables of SimpleNoise. ──
  const F3 = 1 / 3;
  const G3 = 1 / 6;
  const simplex3 = (perm, grad3, xin, yin, zin) => {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);
    let i1; let j1; let k1; let i2; let j2; let k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    const x1 = x0 - i1 + G3; const y1 = y0 - j1 + G3; const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3; const y2 = y0 - j2 + 2 * G3; const z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3; const y3 = y0 - 1 + 3 * G3; const z3 = z0 - 1 + 3 * G3;
    const ii = i & 255; const jj = j & 255; const kk = k & 255;
    const g0 = grad3[perm[ii + perm[jj + perm[kk]]] % 12];
    const g1 = grad3[perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]] % 12];
    const g2 = grad3[perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]] % 12];
    const g3 = grad3[perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]] % 12];
    let n = 0;
    let tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (tt > 0) { tt *= tt; n += tt * tt * (g0[0] * x0 + g0[1] * y0 + g0[2] * z0); }
    tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (tt > 0) { tt *= tt; n += tt * tt * (g1[0] * x1 + g1[1] * y1 + g1[2] * z1); }
    tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (tt > 0) { tt *= tt; n += tt * tt * (g2[0] * x2 + g2[1] * y2 + g2[2] * z2); }
    tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (tt > 0) { tt *= tt; n += tt * tt * (g3[0] * x3 + g3[1] * y3 + g3[2] * z3); }
    return clamp(32 * n, -1, 1);
  };

  if (Vectura.SimpleNoise && Vectura.SimpleNoise.prototype && !Vectura.SimpleNoise.prototype.noise3D) {
    Vectura.SimpleNoise.prototype.noise3D = function noise3D(x, y, z) {
      return simplex3(this.perm, this.grad3, x, y, z);
    };
  }

  const NATIVE_3D_TYPES = Object.freeze([
    'simplex', 'fbm', 'ridged', 'billow', 'turbulence', 'perlin', 'value', 'value-smooth', 'warp', 'domain',
    'cellular', 'voronoi', 'crackle',
  ]);
  const NATIVE_SET = new Set(NATIVE_3D_TYPES);

  const FRACTAL_OFFSETS = [17.31, 41.73, 29.17];

  // noise3D bound to the instance. A foreign noise object without noise3D uses its perm/grad3 tables.
  const resolveNoise3 = (noise) => {
    if (noise && typeof noise.noise3D === 'function') return (x, y, z) => noise.noise3D(x, y, z);
    if (noise && noise.perm && noise.grad3) return (x, y, z) => simplex3(noise.perm, noise.grad3, x, y, z);
    return () => 0;
  };

  const createEvaluator3 = ({ noise, seed = 0 } = {}) => {
    const rack = Vectura.NoiseRack;
    const ev2 = rack && typeof rack.createEvaluator === 'function' ? rack.createEvaluator({ noise, seed }) : null;
    const n3 = resolveNoise3(noise);
    const resolveZoom = (def) => (rack && rack.resolveEffectiveZoom
      ? rack.resolveEffectiveZoom(def, def?.zoom ?? 1)
      : finite(def?.zoom, 1));

    const hash3 = (x, y, z) => {
      const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 0.1) * 43758.5453;
      return n - Math.floor(n);
    };
    const smooth = (t) => t * t * (3 - 2 * t);
    const valueNoise3 = (x, y, z, localSeed, useSmooth) => {
      const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
      let fx = x - xi; let fy = y - yi; let fz = z - zi;
      if (useSmooth) { fx = smooth(fx); fy = smooth(fy); fz = smooth(fz); }
      const sx = localSeed * 0.17; const sy = localSeed * 0.11; const sz = localSeed * 0.13;
      const h = (a, b, c) => hash3(xi + a + sx, yi + b + sy, zi + c + sz);
      const lerp = (a, b, t) => a + (b - a) * t;
      const x00 = lerp(h(0, 0, 0), h(1, 0, 0), fx);
      const x10 = lerp(h(0, 1, 0), h(1, 1, 0), fx);
      const x01 = lerp(h(0, 0, 1), h(1, 0, 1), fx);
      const x11 = lerp(h(0, 1, 1), h(1, 1, 1), fx);
      return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz) * 2 - 1;
    };
    const cellular3 = (x, y, z, jitter) => {
      const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
      let f1 = Infinity; let f2 = Infinity;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const cx = xi + dx; const cy = yi + dy; const cz = zi + dz;
            const px = cx + hash3(cx, cy, cz) * jitter;
            const py = cy + hash3(cx + 7.21, cy + 3.17, cz + 1.3) * jitter;
            const pz = cz + hash3(cx + 2.9, cy + 9.4, cz + 5.1) * jitter;
            const d = Math.hypot(x - px, y - py, z - pz);
            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
          }
        }
      }
      return { f1, f2 };
    };
    const perlinLike = (x, y, z, localSeed) => n3(x + localSeed * 0.17 + 91.7, y + localSeed * 0.11 - 53.3, z + 12.9);

    // One 3D field value in [-1, 1] at already-scaled coordinates.
    const field = (x, y, z, def) => {
      const type = def?.type || 'simplex';
      const n = n3(x, y, z);
      if (type === 'simplex') return n;
      const warpStrength = Math.max(0, finite(def?.warpStrength, 1));
      const cellScale = Math.max(0.1, finite(def?.cellularScale, 1));
      const jitter = clamp(finite(def?.cellularJitter, 1), 0, 1);
      const localSeed = finite(def?.seed, 0);
      switch (type) {
        case 'ridged': return (1 - Math.abs(n)) * 2 - 1;
        case 'billow': return Math.abs(n) * 2 - 1;
        case 'turbulence': {
          const t = (Math.abs(n) + Math.abs(n3(x * 2, y * 2, z * 2)) * 0.5 + Math.abs(n3(x * 4, y * 4, z * 4)) * 0.25) / 1.75;
          return t * 2 - 1;
        }
        case 'perlin': return perlinLike(x, y, z, localSeed);
        case 'value': return valueNoise3(x, y, z, localSeed, false);
        case 'value-smooth': return valueNoise3(x, y, z, localSeed, true);
        case 'warp': {
          const w = n * 1.5 * warpStrength;
          return n3(x + w, y + w, z + w);
        }
        case 'domain': {
          const wx = n3(x * 1.7, y * 1.7, z * 1.7) * warpStrength;
          const wy = n3(x * 1.7 + 5.2, y * 1.7 + 1.3, z * 1.7 + 8.8) * warpStrength;
          const wz = n3(x * 1.7 + 3.1, y * 1.7 + 6.4, z * 1.7 + 2.2) * warpStrength;
          return n3(x + wx, y + wy, z + wz);
        }
        case 'cellular': {
          const { f1 } = cellular3(x * cellScale, y * cellScale, z * cellScale, jitter);
          return clamp(1 - f1, 0, 1) * 2 - 1;
        }
        case 'voronoi': {
          const { f1 } = cellular3(x * cellScale, y * cellScale, z * cellScale, jitter);
          return clamp(f1, 0, 1) * 2 - 1;
        }
        case 'crackle': {
          const { f1, f2 } = cellular3(x * cellScale, y * cellScale, z * cellScale, jitter);
          return (1 - clamp((f2 - f1) * 3, 0, 1)) * 2 - 1;
        }
        default: return n;
      }
    };

    const fieldFractal = (x, y, z, def) => {
      const octaves = Math.max(1, Math.floor(finite(def?.octaves, 1)));
      const gain = clamp(finite(def?.gain, 0.5), 0.05, 1);
      const lacunarity = Math.max(1.05, finite(def?.lacunarity, 2));
      let total = 0; let amp = 1; let freq = 1; let norm = 0;
      for (let i = 0; i < octaves; i++) {
        total += n3(
          x * freq + FRACTAL_OFFSETS[0] * (i + 1),
          y * freq + FRACTAL_OFFSETS[1] * (i + 1),
          z * freq + FRACTAL_OFFSETS[2] * (i + 1),
        ) * amp;
        norm += amp; amp *= gain; freq *= lacunarity;
      }
      return norm ? total / norm : total;
    };

    const triplanar = (x, y, z, def, meta) => {
      if (!ev2) return 0;
      const nrm = meta && meta.normal;
      let wx = 1; let wy = 1; let wz = 1;
      if (nrm) {
        wx = Math.abs(finite(nrm.x, 0)); wy = Math.abs(finite(nrm.y, 0)); wz = Math.abs(finite(nrm.z, 0));
        if (wx + wy + wz < 1e-9) { wx = 1; wy = 1; wz = 1; }
      }
      const sum = wx + wy + wz;
      const m = { worldX: x, worldY: y };
      let out = 0;
      if (wx) out += wx * ev2.sampleScalar(y, z, def, { ...m, worldX: y, worldY: z });
      if (wy) out += wy * ev2.sampleScalar(x, z, def, { ...m, worldX: x, worldY: z });
      if (wz) out += wz * ev2.sampleScalar(x, y, def, m);
      return out / sum;
    };

    const sampleScalar3 = (x, y, z, layer, meta = {}) => {
      const def = layer || {};
      const type = def.type || 'simplex';
      if (!NATIVE_SET.has(type)) return triplanar(x, y, z, def, meta);
      const zoom = resolveZoom(def);
      const baseFreq = Math.max(0.05, finite(def.freq, 1));
      const angle = (finite(def.angle, 0) * Math.PI) / 180;
      const ca = Math.cos(angle); const sa = Math.sin(angle);
      const shiftX = finite(def.shiftX, 0); const shiftY = finite(def.shiftY, 0);
      const gain = clamp(finite(def.gain, 0.5), 0.05, 1);
      const lacunarity = Math.max(1.05, finite(def.lacunarity, 2));
      const octaves = type === 'fbm' ? 1 : Math.max(1, Math.floor(finite(def.octaves, 1)));
      let total = 0; let amp = 1; let freq = 1; let norm = 0;
      for (let i = 0; i < octaves; i++) {
        const f = zoom * baseFreq * freq;
        const tx = x * f + shiftX; const ty = y * f + shiftY; const tz = z * f;
        const rx = tx * ca - ty * sa; const ry = tx * sa + ty * ca;
        total += (type === 'fbm' ? fieldFractal(rx, ry, tz, def) : field(rx, ry, tz, def)) * amp;
        norm += amp; amp *= gain; freq *= lacunarity;
      }
      return clamp(norm ? total / norm : total, -1, 1);
    };

    return { sampleScalar3 };
  };

  // Stack sampler. Mirrors the removed Noise Torus noise builder: empty stack = one default layer, blend with the rack's
  // combineBlend, normalise by the summed |amplitude|, clamp to [-1, 1].
  // opts: { noise, seed, zoom (default layer zoom, 0.03), normal }
  const createStackSampler3 = (layers, opts = {}) => {
    const rack = Vectura.NoiseRack;
    const seed = finite(opts.seed, 0);
    const noise = opts.noise || (Vectura.SimpleNoise ? new Vectura.SimpleNoise(seed) : null);
    const ev = createEvaluator3({ noise, seed });
    const base = { ...(rack.baseLayerShape ? rack.baseLayerShape() : {}), zoom: finite(opts.zoom, 0.03) };
    const enabled = (Array.isArray(layers) ? layers : []).filter((nl) => nl && nl.enabled !== false);
    const stack = enabled.length ? enabled.map((nl) => ({ ...base, ...nl, enabled: true })) : [base];
    const maxAmp = stack.reduce((sum, nl) => sum + Math.abs(finite(nl.amplitude, 0)), 0) || 1;
    const defaultNormal = opts.normal;
    return (x, y, z, normal) => {
      const meta = { normal: normal || defaultNormal };
      let combined;
      for (let i = 0; i < stack.length; i++) {
        const nl = stack[i];
        const value = ev.sampleScalar3(x, y, z, nl, meta) * finite(nl.amplitude, 1);
        combined = rack.combineBlend({ combined, value, blend: nl.blend || 'add', maxAmplitude: maxAmp });
      }
      return clamp((combined ?? 0) / maxAmp, -1, 1);
    };
  };

  const sampleStack3 = (layers, x, y, z, opts = {}) => createStackSampler3(layers, opts)(x, y, z, opts.normal);

  const api = { NATIVE_3D_TYPES, createEvaluator3, createStackSampler3, sampleStack3, simplex3 };
  Vectura.NoiseRack3D = api;
  Vectura.NoiseRack = Vectura.NoiseRack || { name: 'Noise Rack' };
  Object.assign(Vectura.NoiseRack, {
    NATIVE_3D_TYPES, createEvaluator3, createStackSampler3, sampleStack3,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
