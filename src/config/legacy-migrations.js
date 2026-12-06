/**
 * Legacy layer-type migrations.
 *
 * Noise Torus (`noiseTorus`) was removed in favour of Topoform: a torus primitive drawn as Ring Lines, deformed by
 * the mesh modifier stack (Noise Displace, Lobes, a transform scale for the tube aspect, a ring Twist).
 * `noiseTorusToTopoform` is the ONE mapping: the converted presets, the fitting script and the document migration
 * (engine STATE_MIGRATIONS 5 -> 6) all call it, so an old file and a converted preset agree.
 *
 * The old model: torus in its xy-plane (axis z), rotated about X, then Y, then Z, orthographic, scaled so the reach
 * fills `size` % of half the shorter drawable side. Topoform draws in millimetres and its torus axis is Y, so the
 * scale is baked into the primitive sizes and the orientation is a closed-form Euler solve:
 *   R_topoform = R_old * P, where P maps a Topoform point to the old frame ((X, Y, Z) -> (X, Z, -Y)).
 * Pure; works in the browser (window.Vectura.LegacyMigrations) and in Node (module.exports).
 */
(() => {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (root.Vectura = root.Vectura || {});

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  const RAD = Math.PI / 180;
  const round = (v, digits = 3) => { const k = 10 ** digits; return Math.round(v * k) / k + 0; }; // + 0 turns -0 into 0

  // The old generator's defaults and clamps (it is gone, so they live here).
  const OLD_DEFAULTS = Object.freeze({
    majorRadius: 55, minorRadius: 22, ringCount: 70, ringSamples: 160, ringDirection: 'tube',
    noiseAmount: 0.35, noiseScale: 0.03, rotX: 62, rotY: 0, rotZ: 20, size: 92, hiddenBack: 'remove', seed: 1,
    twist: 0, tubeAspect: 1, lobes: 0, lobeDepth: 0.25, crossRings: false, centerX: 0, centerY: 0,
  });
  const normalizeOld = (p = {}) => ({
    majorRadius: clamp(finite(p.majorRadius, 55), 5, 200),
    minorRadius: clamp(finite(p.minorRadius, 22), 2, 150),
    ringCount: clamp(Math.round(finite(p.ringCount, 70)), 3, 400),
    ringDirection: p.ringDirection === 'parallel' ? 'parallel' : 'tube',
    noiseAmount: clamp(finite(p.noiseAmount, 0.35), 0, 1.5),
    noiseScale: clamp(finite(p.noiseScale, 0.03), 0.005, 0.5),
    rotX: finite(p.rotX, 62), rotY: finite(p.rotY, 0), rotZ: finite(p.rotZ, 20),
    size: clamp(finite(p.size, 92), 20, 100),
    hiddenBack: p.hiddenBack === 'show' ? 'show' : 'remove',
    seed: Math.round(finite(p.seed, 1)),
    twist: clamp(Math.round(finite(p.twist, 0)), -8, 8),
    tubeAspect: clamp(finite(p.tubeAspect, 1), 0.15, 1),
    lobes: clamp(Math.round(finite(p.lobes, 0)), 0, 12),
    lobeDepth: clamp(finite(p.lobeDepth, 0.25), 0, 0.6),
    crossRings: p.crossRings === true,
    centerX: clamp(finite(p.centerX, 0), -50, 50),
    centerY: clamp(finite(p.centerY, 0), -50, 50),
  });

  // Rotation matrices in the Topoform / Noise Torus convention (row-major 3x3).
  const rx = (deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  const ry = (deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
  const rz = (deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  const mul = (a, b) => a.map((row, i) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
  const transpose = (m) => [0, 1, 2].map((i) => [m[0][i], m[1][i], m[2][i]]);
  const P = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];

  // Euler angles (deg) of M = Rz(roll) Rx(pitch) Ry(yaw), Topoform's yaw -> pitch -> roll order.
  const eulerYawPitchRoll = (m) => {
    const sp = clamp(m[2][1], -1, 1);
    const pitch = Math.asin(sp);
    if (Math.abs(sp) > 0.999999) { // gimbal: yaw and roll act about the same axis; put it all in roll
      return { yaw: 0, pitch: pitch / RAD, roll: Math.atan2(m[1][0], m[0][0]) / RAD };
    }
    return {
      yaw: Math.atan2(-m[2][0], m[2][2]) / RAD,
      pitch: pitch / RAD,
      roll: Math.atan2(-m[0][1], m[1][1]) / RAD,
    };
  };

  // Topoform torus chart: major = 0.75 * primitiveScaleX, minor = 0.28 * min(primitiveScaleY, primitiveScaleZ).
  const MAJOR_PER_SCALE = 0.75;
  const MINOR_PER_SCALE = 0.28;
  const MAX_DETAIL = 100;

  /**
   * Map Noise Torus params to the Topoform params that draw the same picture.
   * @param {object} oldParams Noise Torus layer params (any subset; defaults fill the rest).
   * @param {object} [bounds] { width, height, m }; defaults to A4 portrait with a 20 mm margin.
   * @param {object} [opts] { noiseSign: 1 } reserved for fitting experiments.
   * @returns {object} Topoform param overrides (sourceMode torus, Ring Lines, meshModifiers, view angles, seed).
   */
  const noiseTorusToTopoform = (oldParams = {}, bounds = {}, opts = {}) => {
    const c = normalizeOld(oldParams);
    const m = finite(bounds.m, 20);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const lobeAmt = c.lobes > 0 ? c.lobeDepth : 0;
    const reach = c.majorRadius * (1 + lobeAmt) + c.minorRadius * (1 + c.noiseAmount);
    const scale = ((Math.min(dW, dH) / 2) * (c.size / 100)) / reach; // old units -> mm
    const R = c.majorRadius * scale;
    const r = c.minorRadius * scale;
    const scaleX = R / MAJOR_PER_SCALE;
    const scaleYZ = r / MINOR_PER_SCALE;

    // Ring counts. Tube rings (family u) = 2 * detail / stride; loops (family v) = detail / stride.
    // Pick the stride that keeps the samples per ring (= detail for u rings, 2 * detail for v loops) high.
    let family = c.ringDirection === 'tube' ? 'u' : 'v';
    if (c.crossRings) family = 'both';
    const wanted = c.ringCount; // rings of the main family
    let detail; let stride;
    if (c.ringDirection === 'tube') {
      stride = 2; detail = wanted; // 2*detail/2 = wanted rings of detail samples
      if (detail > MAX_DETAIL) { detail = MAX_DETAIL; stride = clamp(Math.round((2 * detail) / wanted), 1, 8); }
    } else {
      stride = 2; detail = wanted * 2; // detail/2 = wanted loops
      if (detail > MAX_DETAIL) { stride = 1; detail = clamp(wanted, 4, MAX_DETAIL); }
    }
    detail = clamp(Math.round(detail), 4, MAX_DETAIL);

    const modifiers = [];
    let n = 0;
    const add = (mod) => { n += 1; modifiers.push({ id: `${mod.type}-${n}`, enabled: true, ...mod }); };
    if (c.noiseAmount > 0) {
      add({ type: 'displace', amount: round(r * c.noiseAmount), scale: round(c.noiseScale / scale, 5), seed: 0, noises: [] });
    }
    if (lobeAmt > 0) add({ type: 'radialWave', axis: 'y', count: c.lobes, amount: round(R * lobeAmt), phase: 0 });
    if (c.tubeAspect !== 1) add({ type: 'transform', translate: { x: 0, y: 0, z: 0 }, rotate: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: round(c.tubeAspect, 4), z: 1 } });
    if (c.twist !== 0) add({ type: 'twist', axis: 'y', mode: 'ring', angle: (opts.twistSign ?? -1) * c.twist * 360, ringRadius: round(R) });

    const Rold = mul(rz(c.rotZ), mul(ry(c.rotY), rx(c.rotX)));
    const Rnew = mul(Rold, P);
    const view = eulerYawPitchRoll(Rnew);

    if (c.centerX !== 0 || c.centerY !== 0) {
      // Page offset (right, down) in mm -> mesh space through the inverse view rotation.
      const dx = (dW * c.centerX) / 100; const dy = -(dH * c.centerY) / 100;
      const Rt = transpose(Rnew);
      const t = [0, 1, 2].map((i) => Rt[i][0] * dx + Rt[i][1] * dy);
      add({ type: 'transform', translate: { x: round(t[0]), y: round(t[1]), z: round(t[2]) }, rotate: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } });
    }

    const show = c.hiddenBack === 'show';
    return {
      sourceMode: 'torus',
      renderMode: 'rings',
      ringFamily: family,
      ringStride: stride,
      primitiveDetail: detail,
      primitiveScaleX: round(scaleX, 2),
      primitiveScaleY: round(scaleYZ, 2),
      primitiveScaleZ: round(scaleYZ, 2),
      hiddenLineMode: show ? 'backface' : 'remove',
      depthBias: round(Math.max(0.5, r * 0.12 * (opts.biasMul ?? 1)), 2), // the old depth test let a ring sit 0.12 tube radii behind the surface
      contourVisibility: show ? 'fullContour' : 'visibleOnly',
      showOutline: false,
      emphasizeOutline: false,
      projection: 'orthographic',
      // Pin every look-critical param: a preset applies over the Topoform factory layer, and the old picture had
      // no outline, creases, hatching, lighting, planes, smoothing or mesh simplification.
      showCreases: false,
      hatchEnable: false,
      sceneLighting: false,
      specularHighlight: false,
      depthCue: 'off',
      simplifyMesh: 0,
      contourSmoothing: 0,
      planeRotate: 0,
      planeTilt: 0,
      yaw: round(view.yaw, 2),
      pitch: round(view.pitch, 2),
      roll: round(view.roll, 2),
      seed: c.seed,
      meshModifiers: modifiers,
    };
  };

  const OLD_ONLY_KEYS = new Set([...Object.keys(OLD_DEFAULTS), 'ringSamples', 'label', 'is3d', 'preset']);

  // Rewrite every noiseTorus layer in `layers` (engine state layer data) in place: type -> topoform, params ->
  // Topoform params. Keeps the Noise Rack stack (`noises`) and any shared keys (smoothing, simplify, curves).
  // `bounds` defaults to A4 portrait: the old picture was fitted to the page at the time of drawing, and the
  // saved file does not record it.
  const migrateNoiseTorusLayers = (layers, bounds = {}) => {
    if (!Array.isArray(layers)) return layers;
    layers.forEach((layer) => {
      if (!layer || layer.type !== 'noiseTorus') return;
      const old = layer.params || {};
      const next = noiseTorusToTopoform(old, bounds);
      // Keep everything the two generators share (layer transform, output controls, Noise Rack rows, seed); drop the
      // Noise Torus-only keys. The old preset id no longer names the look, so the preset reads as custom.
      const rest = {};
      Object.keys(old).forEach((k) => { if (!OLD_ONLY_KEYS.has(k)) rest[k] = old[k]; });
      layer.type = 'topoform';
      layer.params = { ...rest, label: 'Topoform', is3d: true, preset: 'custom', ...next };
      if (typeof layer.name === 'string') layer.name = layer.name.replace(/^Noise Torus/, 'Topoform');
    });
    return layers;
  };

  // A saved Noise Torus user preset (system `noiseTorus`) becomes a Topoform preset: same id, name and group.
  const migrateNoiseTorusPresetEntry = (entry, bounds = {}) => {
    if (!entry || typeof entry !== 'object') return entry;
    const next = noiseTorusToTopoform(entry.params || {}, bounds);
    const out = { ...entry, params: { label: 'Topoform', is3d: true, ...next } };
    if (typeof entry.preset_system === 'string') out.preset_system = 'topoform';
    return out;
  };

  // Move `vectura.user_presets.noiseTorus` (localStorage) into `vectura.user_presets.topoform`, converting each
  // entry. Entries whose id already exists in the Topoform list are kept as they are. Idempotent: it removes the
  // old key. `store` is a localStorage-like object (getItem / setItem / removeItem).
  const migrateUserPresetStorage = (store, bounds = {}) => {
    if (!store || typeof store.getItem !== 'function') return 0;
    const OLD = 'vectura.user_presets.noiseTorus';
    const NEW = 'vectura.user_presets.topoform';
    let list;
    try { list = JSON.parse(store.getItem(OLD) || 'null'); } catch (_) { list = null; }
    if (!Array.isArray(list)) return 0;
    let current = [];
    try { const raw = JSON.parse(store.getItem(NEW) || '[]'); if (Array.isArray(raw)) current = raw; } catch (_) { current = []; }
    const ids = new Set(current.map((e) => e && e.id));
    let moved = 0;
    list.forEach((entry) => {
      if (!entry || typeof entry !== 'object' || ids.has(entry.id)) return;
      current.push(migrateNoiseTorusPresetEntry(entry, bounds));
      moved += 1;
    });
    try {
      if (moved) store.setItem(NEW, JSON.stringify(current));
      store.removeItem(OLD);
    } catch (_) { /* quota: leave the old key so the next start retries */ }
    return moved;
  };

  // A preset bundle ({ presets: { <system>: [...] } }) may still carry a `noiseTorus` system: fold it into topoform.
  const migrateBundlePresets = (presets, bounds = {}) => {
    if (!presets || typeof presets !== 'object' || !Array.isArray(presets.noiseTorus)) return presets;
    const out = { ...presets };
    const converted = presets.noiseTorus.map((e) => migrateNoiseTorusPresetEntry(e, bounds));
    delete out.noiseTorus;
    out.topoform = (Array.isArray(out.topoform) ? out.topoform : []).concat(converted);
    return out;
  };

  const api = { migrateNoiseTorusPresetEntry, migrateUserPresetStorage, migrateBundlePresets, OLD_DEFAULTS, normalizeOld, noiseTorusToTopoform, migrateNoiseTorusLayers, eulerYawPitchRoll };
  Vectura.LegacyMigrations = Object.assign(Vectura.LegacyMigrations || {}, api);
  if (typeof module !== 'undefined' && module.exports && module.exports !== api) module.exports = api;
})();
