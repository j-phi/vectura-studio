/**
 * harmonograph-migrations: the one place that turns retired Pendula and Lissajous layers, presets and
 * saved user presets into Harmonograph ones (format v5 -> v6).
 *
 * Pendula was Harmonograph with a Motion rack and a machine select, so its params carry over unchanged.
 * Lissajous becomes a two-pendulum Harmonograph (one pendulum per axis) through a time rescale:
 *   t_harmonograph = t_lissajous / (2 * pi)
 * so the frequencies stay as they were and the damping scales by 2 * pi. The retired Lissajous defaults
 * live here as constants, because ALGO_DEFAULTS.lissajous no longer exists after the merge.
 *
 * Exposes window.Vectura.HarmonographMigrations.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const TAU = Math.PI * 2;
  const LEGACY_TYPES = { pendula: 'harmonograph', lissajous: 'harmonograph' };
  const FALLBACK_PAPER = { width: 210, height: 297 }; // A4

  // The retired ALGO_DEFAULTS.lissajous values (used to fill params an old document did not store).
  const LISSAJOUS_DEFAULTS = Object.freeze({
    freqX: 3,
    freqY: 2,
    damping: 0.001,
    phase: 1.5,
    resolution: 200,
    scale: 0.8,
    truncateStart: 0,
    truncateEnd: 0,
    smoothing: 0,
    simplify: 0,
    curves: true,
    closeLines: false,
  });
  // Params that only the Lissajous generator read. They are dropped (and so are their param states).
  const LISSAJOUS_ONLY_KEYS = ['freqX', 'freqY', 'phase', 'damping', 'resolution', 'truncateStart', 'truncateEnd'];

  // Old preset id -> new Harmonograph preset id.
  const PRESET_ID_MAP = Object.freeze({
    'pendula-default': 'harmonograph-pendula-classic',
    'pendula-breathing-orbit': 'harmonograph-breathing-orbit',
    'pendula-drift-star': 'harmonograph-drift-star',
    'pendula-pulsing-web': 'harmonograph-pulsing-web',
    'pendula-tidal-lissajous': 'harmonograph-tidal-lissajous',
    'lissajous-default': 'harmonograph-lissajous-classic',
    'lissajous-clover': 'harmonograph-clover',
    'lissajous-damped-knot': 'harmonograph-damped-knot',
    'lissajous-figure-eight': 'harmonograph-figure-eight',
    'lissajous-star': 'harmonograph-lissajous-star',
    'lissajous-trefoil': 'harmonograph-trefoil',
  });

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const isLegacyPresetId = (id) => typeof id === 'string' && /^(pendula|lissajous)-/.test(id);

  // Preset id of a migrated layer or preset: mapped when known, 'custom' for another legacy id (an
  // unknown id would claim a preset that no longer exists), untouched otherwise.
  const remapPresetId = (id) => {
    if (typeof id !== 'string' || !id) return id;
    if (Object.prototype.hasOwnProperty.call(PRESET_ID_MAP, id)) return PRESET_ID_MAP[id];
    return isLegacyPresetId(id) ? 'custom' : id;
  };

  // Paper the figure was drawn on: an explicit {width, height}, else the current document settings
  // resolved through the machine profiles, else A4. Only the shorter side matters (the old amplitude
  // was 0.4 of it), so orientation is irrelevant.
  const resolvePaper = (paper) => {
    if (paper && Number(paper.width) > 0 && Number(paper.height) > 0) {
      return { width: Number(paper.width), height: Number(paper.height) };
    }
    try {
      const settings = Vectura.SETTINGS || {};
      const machines = Vectura.MACHINES || {};
      const key = settings.paperSize || 'a4';
      const base = machines[key] || machines.a4;
      let width = base && base.width;
      let height = base && base.height;
      if (key === 'custom') {
        if (Number(settings.paperWidth) > 0) width = Number(settings.paperWidth);
        if (Number(settings.paperHeight) > 0) height = Number(settings.paperHeight);
      }
      if (Number(width) > 0 && Number(height) > 0) return { width, height };
    } catch (_) { /* fall through to A4 */ }
    return { ...FALLBACK_PAPER };
  };

  const harmonographDefaults = () => {
    const defs = Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS.harmonograph;
    return defs ? clone(defs) : {};
  };

  // Lissajous params -> Harmonograph params. Missing params come from the retired Lissajous defaults.
  // Keys the Lissajous generator never read (seed, position, pen, label, ...) ride along untouched.
  const lissajousToHarmonograph = (params, paper) => {
    const src = params && typeof params === 'object' ? params : {};
    const L = { ...LISSAJOUS_DEFAULTS };
    Object.keys(L).forEach((key) => { if (src[key] !== undefined) L[key] = src[key]; });
    const freqX = num(L.freqX, LISSAJOUS_DEFAULTS.freqX);
    const freqY = num(L.freqY, LISSAJOUS_DEFAULTS.freqY);
    const damping = Math.max(0, num(L.damping, LISSAJOUS_DEFAULTS.damping));
    const phase = num(L.phase, LISSAJOUS_DEFAULTS.phase);
    const resolution = num(L.resolution, LISSAJOUS_DEFAULTS.resolution);
    const scale = num(L.scale, LISSAJOUS_DEFAULTS.scale);
    const { width, height } = resolvePaper(paper);
    const amp = Math.min(width, height) * 0.4;

    // The old curve ran until e^(-damping t) < 0.01, or 200 rad.
    const tEnd = damping > 0 ? Math.min(200, Math.log(100) / damping) : 200;
    const duration = tEnd / TAU;
    // The old generator took resolution * 0.4 samples per cycle of the faster axis (24..240).
    const fastest = Math.max(Math.abs(freqX), Math.abs(freqY), 0.05);
    const perCycle = clamp(Math.floor(resolution) * 0.4, 24, 240);
    const samples = clamp(Math.ceil(duration * fastest * perCycle), 400, 12000);

    // Truncate start/end are percents of the arc length; the end applies to what the start left.
    const ts = clamp(num(L.truncateStart, 0), 0, 100);
    const te = clamp(num(L.truncateEnd, 0), 0, 100);
    const plotStart = ts;
    const plotEnd = ts + (100 - ts) * (1 - te / 100);

    const out = { ...harmonographDefaults(), ...clone(src) };
    LISSAJOUS_ONLY_KEYS.forEach((key) => { delete out[key]; });
    Object.assign(out, {
      label: 'Harmonograph',
      machineType: 'lateral',
      renderMode: 'line',
      samples,
      duration,
      scale,
      paperRotation: 0,
      loopDrift: 0,
      settleThreshold: 0,
      plotStart,
      plotEnd,
      pendulums: [
        { id: 'pend-1', enabled: true, ampX: amp, ampY: 0, phaseX: (phase * 180) / Math.PI, phaseY: 0, freq: freqX, micro: 0, damp: damping * TAU },
        { id: 'pend-2', enabled: true, ampX: 0, ampY: amp, phaseX: 0, phaseY: 0, freq: freqY, micro: 0, damp: damping * TAU },
      ],
      motion: { sources: [], edges: [] },
      smoothing: num(L.smoothing, 0),
      simplify: num(L.simplify, 0),
      curves: L.curves !== false,
      closeLines: Boolean(L.closeLines),
    });
    if (typeof src.preset === 'string') out.preset = remapPresetId(src.preset);
    else out.preset = 'harmonograph-lissajous-classic';
    return out;
  };

  // Pendula params are Harmonograph params: only the label and the preset id change.
  const pendulaToHarmonograph = (params) => {
    const out = clone(params && typeof params === 'object' ? params : {});
    if (typeof out.preset === 'string') out.preset = remapPresetId(out.preset);
    if (out.label === 'Pendula') out.label = 'Harmonograph';
    if (!out.motion || typeof out.motion !== 'object') out.motion = { sources: [], edges: [] };
    return out;
  };

  // Rewrite, in place, every layer of a (copied) engine state whose type was retired.
  const migrateLegacyHarmonographTypes = (layers, paper) => {
    if (!Array.isArray(layers)) return layers;
    layers.forEach((layer) => {
      if (!layer || typeof layer !== 'object') return;
      if (layer.type === 'pendula') {
        layer.type = 'harmonograph';
        layer.params = pendulaToHarmonograph(layer.params);
      } else if (layer.type === 'lissajous') {
        layer.type = 'harmonograph';
        layer.params = lissajousToHarmonograph(layer.params, paper);
        if (layer.paramStates && typeof layer.paramStates === 'object') {
          LISSAJOUS_ONLY_KEYS.forEach((key) => { delete layer.paramStates[key]; });
        }
      }
    });
    return layers;
  };

  // A saved user preset (gallery / folder pull entry) of a retired system -> a Harmonograph preset entry.
  // Returns a new entry, or the input untouched when it is not a retired system.
  const migrateUserPresetEntry = (system, entry) => {
    if (!Object.prototype.hasOwnProperty.call(LEGACY_TYPES, system) || !entry || typeof entry !== 'object') return entry;
    const out = clone(entry);
    out.params = system === 'lissajous' ? lissajousToHarmonograph(entry.params, null) : pendulaToHarmonograph(entry.params);
    out.preset_system = LEGACY_TYPES[system];
    if (typeof out.id === 'string') {
      out.id = Object.prototype.hasOwnProperty.call(PRESET_ID_MAP, out.id)
        ? PRESET_ID_MAP[out.id]
        : out.id.replace(/^(pendula|lissajous)-/, 'harmonograph-$1-');
    }
    if (out.params && typeof out.params.preset === 'string') out.params.preset = out.id || out.params.preset;
    return out;
  };

  // Move user presets saved under the retired localStorage keys into the Harmonograph key, converted.
  // Idempotent: the retired keys are removed, and an id already present is not overwritten.
  const migrateUserPresetStores = (storage) => {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const PREFIX = 'vectura.user_presets.';
    let moved = 0;
    if (!store) return moved;
    try {
      Object.keys(LEGACY_TYPES).forEach((system) => {
        const raw = store.getItem(PREFIX + system);
        if (!raw) return;
        let list = [];
        try { list = JSON.parse(raw); } catch (_) { list = []; }
        if (!Array.isArray(list)) list = [];
        const targetKey = PREFIX + LEGACY_TYPES[system];
        let target = [];
        try { target = JSON.parse(store.getItem(targetKey) || '[]'); } catch (_) { target = []; }
        if (!Array.isArray(target)) target = [];
        list.forEach((entry) => {
          const next = migrateUserPresetEntry(system, entry);
          if (!next || target.some((t) => t && t.id === next.id)) return;
          target.push(next);
          moved += 1;
        });
        store.setItem(targetKey, JSON.stringify(target));
        store.removeItem(PREFIX + system);
      });
    } catch (_) { /* storage unavailable: nothing to migrate */ }
    return moved;
  };

  Vectura.HarmonographMigrations = {
    PRESET_ID_MAP,
    LEGACY_TYPES,
    LISSAJOUS_DEFAULTS,
    resolvePaper,
    remapPresetId,
    lissajousToHarmonograph,
    pendulaToHarmonograph,
    migrateLegacyHarmonographTypes,
    migrateUserPresetEntry,
    migrateUserPresetStores,
  };
})();
