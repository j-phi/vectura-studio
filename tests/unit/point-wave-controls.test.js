/*
 * Point Waves controls: relevance rule, control-def gating in every derived noise list, picker metadata,
 * thumbnail, and the info entries (Topo's new controls included).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('pointWave controls', () => {
  let runtime;
  let V;
  let D;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    D = V.UI.ControlDefsData;
  });
  afterAll(() => runtime.cleanup());

  const LISTS = ['WAVE_NOISE_DEFS', 'RINGS_NOISE_DEFS', 'TOPO_NOISE_DEFS', 'RASTER_PLANE_NOISE_DEFS',
    'FLOWFIELD_NOISE_DEFS', 'GRID_NOISE_DEFS', 'PHYLLA_NOISE_DEFS', 'PETALIS_DRIFT_NOISE_DEFS'];
  const NEW_KEYS = ['waveSourceCount', 'waveArrangement', 'waveArrangeRadius', 'waveArrangeRotation',
    'waveJitter', 'waveform', 'waveAttenuation', 'waveSources'];
  const shows = (defs, key, noise) => {
    const def = defs.find((d) => d.key === key);
    if (!def) return null;
    return !def.showIf || Boolean(def.showIf(noise));
  };

  test('pointWaveKeyRelevant: new keys only for pointWave, ignored keys never for pointWave', () => {
    const R = V.NoiseRelevance;
    expect(R.POINT_WAVE_KEYS.length).toBeGreaterThanOrEqual(NEW_KEYS.length);
    R.POINT_WAVE_KEYS.forEach((k) => {
      expect(R.pointWaveKeyRelevant(k, 'pointWave')).toBe(true);
      expect(R.pointWaveKeyRelevant(k, 'simplex')).toBe(false);
      expect(R.pointWaveKeyRelevant(k, undefined)).toBe(false);
    });
    R.POINT_WAVE_IGNORED_KEYS.forEach((k) => {
      expect(R.pointWaveKeyRelevant(k, 'pointWave')).toBe(false);
      expect(R.pointWaveKeyRelevant(k, 'simplex')).toBe(true);
    });
    expect(R.pointWaveKeyRelevant('blend', 'pointWave')).toBe(true);
    expect(R.pointWaveKeyRelevant('amplitude', 'pointWave')).toBe(true);
  });

  test.each(LISTS)('%s: new controls hidden for simplex, shown for pointWave; ignored ones hidden', (name) => {
    const defs = D[name];
    expect(Array.isArray(defs)).toBe(true);
    NEW_KEYS.forEach((key) => {
      expect(shows(defs, key, { type: 'simplex' })).toBe(false);
      expect(shows(defs, key, { type: 'pointWave', waveArrangement: 'ring' })).toBe(true);
    });
    ['zoom', 'freq', 'angle', 'shiftX', 'shiftY', 'tileMode', 'tilePadding', 'patternScale', 'warpStrength', 'octaves', 'lacunarity', 'gain']
      .forEach((key) => {
        const v = shows(defs, key, { type: 'pointWave', tileMode: 'grid' });
        if (v !== null) expect(v).toBe(false);
      });
    // Generic controls the type does read stay.
    ['type', 'blend', 'amplitude'].forEach((key) => {
      expect(shows(defs, key, { type: 'pointWave' })).toBe(true);
    });
    // Simplex keeps its generic controls.
    expect(shows(defs, 'zoom', { type: 'simplex' })).toBe(true);
  });

  test('layout size and seed follow the layout', () => {
    const defs = D.TOPO_NOISE_DEFS;
    expect(shows(defs, 'waveArrangeRadius', { type: 'pointWave', waveArrangement: 'manual' })).toBe(false);
    expect(shows(defs, 'waveArrangeRadius', { type: 'pointWave', waveArrangement: 'grid' })).toBe(true);
    expect(shows(defs, 'seed', { type: 'pointWave' })).toBe(false);
    expect(shows(defs, 'seed', { type: 'pointWave', waveArrangement: 'random' })).toBe(true);
    expect(shows(defs, 'seed', { type: 'pointWave', waveJitter: 10 })).toBe(true);
    expect(shows(defs, 'seed', { type: 'perlin' })).toBe(true);
  });

  test('type is pickable, grouped under Waves, described, and has a thumbnail window', () => {
    expect(D.WAVE_NOISE_OPTIONS.find((o) => o.value === 'pointWave').label).toBe('Point Waves');
    const waves = D.NOISE_TYPE_GROUPS.find((g) => g.id === 'waves');
    expect(waves.types).toContain('pointWave');
    expect(D.WAVE_NOISE_DESCRIPTIONS.pointWave).toBeTruthy();
    expect(D.NOISE_TYPE_THUMB.pointWave.waveSources.length).toBe(3);
    const thumbs = V.UI.NoiseTypeThumbs.paths();
    expect(typeof thumbs.pointWave).toBe('string');
    expect(thumbs.pointWave.length).toBeGreaterThan(50);
    expect(thumbs.pointWave).not.toBe(thumbs.simplex);
    // Not a flat line: the rows rise and fall.
    const ys = [...thumbs.pointWave.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].slice(0, 48).map((m) => Number(m[2]));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1);
  });

  test('every new control and Topo control has an info entry', () => {
    const INFO = V.UI.Modals?.InfoModals?.INFO;
    expect(INFO).toBeTruthy();
    [...NEW_KEYS.map((k) => ({ waveSourceCount: 'noise.waveSourceCount', waveSources: 'noise.waveSources' }[k] || `noise.${k}`)),
      'topo.levelSpread', 'topo.levelOffset', 'topo.clipShape', 'topo.clipRadius'].forEach((key) => {
      expect(INFO[key] && INFO[key].title).toBeTruthy();
    });
    const defs = D.WAVE_NOISE_DEFS.filter((d) => NEW_KEYS.includes(d.key));
    defs.forEach((d) => expect(INFO[d.infoKey]).toBeTruthy());
    const topo = V.UI.CONTROL_DEFS.topo;
    ['levelSpread', 'levelOffset', 'clipShape', 'clipRadius'].forEach((id) => {
      expect(topo.find((c) => c.id === id).infoKey).toBe(`topo.${id}`);
    });
  });
});
