/**
 * Wave Interference -> Topo migration.
 *
 * The Wave Interference generator was removed: Topo draws the same iso-contours of a summed
 * point-wave field (Noise Rack type "pointWave"). Old documents, stored presets and saved
 * user presets are rewritten here so they open as Topo layers that draw nearly the same lines.
 *
 *   waveInterferenceToTopo(params, bounds?)  old layer params -> Topo layer params
 *   migrateLegacyLayers(layers)              rewrite every waveInterference layer (and nested children)
 *   migrateStoredUserPresets(storage?)       move localStorage user presets of the old system to Topo
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  const SOURCE_KEYS = ['x', 'y', 'wavelength', 'phase', 'amplitude'];

  // Old preset ids that carry over to Topo under a new id; every other waveinterference-<name> -> topo-<name>.
  const mapPresetId = (id) => {
    if (typeof id !== 'string') return id;
    if (id === 'waveinterference-default') return 'topo-wave-interference';
    if (id.startsWith('waveinterference-')) return `topo-${id.slice('waveinterference-'.length)}`;
    return id;
  };

  const defaultBounds = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = num(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  const waveInterferenceToTopo = (params, bounds) => {
    const p = params || {};
    const rack = Vectura.NoiseRack;
    const table = rack.POINT_WAVE_DEFAULT_SOURCES;
    const count = clamp(Math.round(num(p.sourceCount, 3)), 2, 12);
    const sources = [];
    for (let i = 1; i <= count; i++) {
      const def = table[i - 1];
      const src = {};
      SOURCE_KEYS.forEach((k) => { src[k] = num(p[`s${i}${k}`], def[k]); });
      sources.push(src);
    }
    const seed = Math.round(num(p.seed, 0));
    const multiply = p.combine === 'multiply';
    const arrangement = ['manual', 'ring', 'line', 'grid', 'random'].includes(p.arrangement) ? p.arrangement : 'manual';
    const wave = {
      waveform: ['sine', 'triangle', 'square', 'saw'].includes(p.waveform) ? p.waveform : 'sine',
      waveAttenuation: clamp(num(p.attenuation, 0), 0, 100),
    };
    const arrange = {
      waveArrangement: arrangement,
      waveArrangeRadius: clamp(num(p.arrangeRadius, 60), 0, 150),
      waveArrangeRotation: num(p.arrangeRotation, 0),
      waveJitter: clamp(num(p.placementJitter, 0), 0, 50),
    };
    const needsPlacement = arrangement !== 'manual' || arrange.waveArrangeRotation !== 0 || arrange.waveJitter > 0;

    let noises;
    if (!multiply) {
      noises = [{
        id: 'noise-1', enabled: true, type: 'pointWave', blend: 'add', amplitude: 1, seed,
        waveSourceCount: count, waveSources: sources, ...arrange, ...wave,
      }];
    } else {
      // A product has no single-layer form: one point-wave layer per source, blended by multiply.
      // Placed positions (arrangement, rotation, jitter) are resolved to % of the drawable area now.
      let list = sources;
      if (needsPlacement) {
        const b = bounds || defaultBounds();
        const m = num(b.m, 20);
        const dW = num(b.dW, num(b.width, 210) - m * 2);
        const dH = num(b.dH, num(b.height, 297) - m * 2);
        const placed = rack.placePointWaveSources({ waveSourceCount: count, waveSources: sources, ...arrange }, seed, { m, dW, dH });
        list = sources.map((s, i) => ({
          ...s,
          x: ((placed.sources[i].px - m) / dW) * 100,
          y: ((placed.sources[i].py - m) / dH) * 100,
        }));
      }
      noises = list.map((s, i) => ({
        id: `noise-${i + 1}`, enabled: true, type: 'pointWave', blend: 'multiply', amplitude: 1, seed,
        waveSourceCount: 1, waveSources: [s],
        waveArrangement: 'manual', waveArrangeRadius: 60, waveArrangeRotation: 0, waveJitter: 0, ...wave,
      }));
    }

    const smoothing = Math.round(num(p.contourSmoothing, 2));
    const out = {
      levels: clamp(Math.round(num(p.contourCount, 14)), 1, 80),
      levelSpread: num(p.levelSpread, 90),
      levelOffset: num(p.levelOffset, 0),
      resolution: Math.round(num(p.resolution, 160)),
      mappingMode: smoothing <= 0 ? 'marching' : smoothing === 1 ? 'smooth' : 'bezier',
      clipShape: p.clipShape === 'circle' ? 'circle' : 'rect',
      clipRadius: num(p.clipRadius, 80),
      sensitivity: 1,
      thresholdOffset: 0,
      seed,
      curves: p.curves === undefined ? true : p.curves === true,
      noises,
    };
    if (p.smoothing !== undefined) out.smoothing = p.smoothing;
    if (p.simplify !== undefined) out.simplify = p.simplify;
    return out;
  };

  // Rewrite a stored layer list in place (groups too): waveInterference layers become topo layers whose
  // params are the Topo defaults under the migrated ones.
  const migrateLegacyLayers = (layers) => {
    const walk = (list) => {
      (Array.isArray(list) ? list : []).forEach((layer) => {
        if (!layer) return;
        if (layer.type === 'waveInterference') {
          const old = layer.params || {};
          const base = JSON.parse(JSON.stringify((Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS.topo) || {}));
          layer.type = 'topo';
          layer.params = { ...base, ...waveInterferenceToTopo(old), preset: mapPresetId(old.preset) || 'custom' };
          if (layer.name === 'Wave Interference') layer.name = 'Topo';
        }
        if (Array.isArray(layer.children)) walk(layer.children);
      });
    };
    walk(layers);
    return layers;
  };

  // A preset entry ({ params, id?, ... }) of the old system becomes a Topo preset entry. Returns the entry.
  const migratePresetEntry = (entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const old = entry.params || {};
    entry.params = waveInterferenceToTopo(old);
    entry.formatVersion = 6;
    if (typeof entry.id === 'string') entry.id = mapPresetId(entry.id);
    if (entry.preset_system) entry.preset_system = 'topo';
    if (entry.system) entry.system = 'topo';
    return entry;
  };

  const OLD_KEY = 'vectura.user_presets.waveInterference';
  const NEW_KEY = 'vectura.user_presets.topo';
  // Saved user presets of the old system move to the Topo list (idempotent; the old key is removed).
  const migrateStoredUserPresets = (storage) => {
    let store = storage;
    try { store = store || (typeof localStorage !== 'undefined' ? localStorage : null); } catch (_) { store = null; }
    if (!store) return 0;
    let moved = 0;
    try {
      const raw = store.getItem(OLD_KEY);
      if (raw === null || raw === undefined) return 0;
      const old = JSON.parse(raw);
      const cur = JSON.parse(store.getItem(NEW_KEY) || '[]');
      const next = Array.isArray(cur) ? cur : [];
      (Array.isArray(old) ? old : []).forEach((entry) => {
        const e = migratePresetEntry(entry);
        if (!e || next.some((x) => x && x.id === e.id)) return;
        next.push(e);
        moved += 1;
      });
      store.setItem(NEW_KEY, JSON.stringify(next));
      store.removeItem(OLD_KEY);
    } catch (_) { /* quota / bad JSON: leave the old key alone */ }
    return moved;
  };

  Vectura.WaveInterferenceMigrations = {
    waveInterferenceToTopo,
    migrateLegacyLayers,
    migratePresetEntry,
    migrateStoredUserPresets,
    mapPresetId,
  };
})();
