const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * w5: every noise stack hides the controls that cannot change the output (src/config/noise-relevance.js
 * `controlRelevant`). Blend is hidden on the first effective noise (nothing to combine with yet) unless the
 * algorithm combines onto a base value (flowfield Base Flow). Tile Mode / Tile Padding show only where an
 * algorithm applies them. Seed / Pattern Scale / ... show only for the types that read them.
 * Hidden values stay in params.noises: the panel never resets or deletes them.
 *
 * The roster is derived from CONTROL_DEFS (`noiseList` defs), so a new algorithm with a stack is covered.
 */
describe('Noise stacks hide controls that have no effect', () => {
  let runtime, window, document, app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const NR = () => window.Vectura.NoiseRelevance;
  const rosterTypes = () => {
    const defs = window.Vectura.UI.CONTROL_DEFS || {};
    const algos = window.Vectura.ALGO_DEFAULTS || {};
    return Object.keys(defs).filter((type) => algos[type]
      && Array.isArray(defs[type])
      && defs[type].some((d) => d && d.type === 'noiseList'));
  };

  const mount = (type) => {
    const id = app.engine.addLayer(type);
    app.engine.activeLayerId = id;
    if (app.renderer.setSelection) app.renderer.setSelection([id], id);
    Object.assign(app.engine.getActiveLayer().params, NR().activateParams(type));
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };
  const rebuild = () => app.ui.buildControls();
  const cards = (root) => Array.from((root || document.getElementById('dynamic-controls')).querySelectorAll('.noise-card'));
  const labelsOf = (card) => Array.from(card.querySelectorAll('.control-label')).map((el) => el.textContent.trim());
  // The rack shows sentence-case labels ("Blend mode"); compare case-insensitively.
  const has = (card, label) => labelsOf(card).some((l) => l.toLowerCase() === label.toLowerCase());
  const snapshot = (noises) => JSON.stringify(noises);

  // Normalise a stack: every noise a plain enabled simplex (no type-specific controls), then rebuild.
  const setStack = (layer, count, patch = {}) => {
    const noises = layer.params.noises;
    while (noises.length < count) {
      const next = JSON.parse(JSON.stringify(noises[0]));
      next.id = `noise-t${noises.length}`;
      noises.push(next);
    }
    noises.length = count;
    noises.forEach((n, i) => Object.assign(n, { enabled: true, type: 'simplex' }, patch[i] || {}));
    rebuild();
  };

  test('the roster is derived and covers the known stack algorithms', () => {
    const roster = rosterTypes();
    ['wavetable', 'flowfield', 'rasterPlane', 'topo', 'rainfall', 'spiral', 'isoVoxel'].forEach((t) => {
      expect(roster).toContain(t);
    });
  });

  test('no algorithm shows Blend Mode on its first noise; later noises show it', () => {
    const failures = [];
    rosterTypes().forEach((type) => {
      const layer = mount(type);
      if (!Array.isArray(layer.params.noises) || !layer.params.noises.length) return;
      const baseFlow = type === 'flowfield' ? 'none' : undefined;
      if (baseFlow) layer.params.baseFlow = baseFlow;
      setStack(layer, 1);
      if (!cards().length) { failures.push(`${type}: no card rendered`); return; }
      if (has(cards()[0], 'Blend Mode')) failures.push(`${type}: Blend on card 1 of 1`);
      setStack(layer, 2);
      const [c1, c2] = cards();
      if (!c2) { failures.push(`${type}: no 2nd card`); return; }
      if (has(c1, 'Blend Mode')) failures.push(`${type}: Blend on card 1 of 2`);
      if (!has(c2, 'Blend Mode')) failures.push(`${type}: no Blend on card 2`);
      // Disable card 1: card 2 becomes the first effective noise.
      layer.params.noises[0].enabled = false;
      rebuild();
      if (has(cards()[1], 'Blend Mode')) failures.push(`${type}: Blend on card 2 after card 1 disabled`);
      layer.params.noises[0].enabled = true;
      rebuild();
      if (!has(cards()[1], 'Blend Mode')) failures.push(`${type}: Blend did not return after re-enable`);
    });
    expect(failures).toEqual([]);
  });

  test('reorder, enable and add all rebuild the rack with the new relevance', () => {
    const layer = mount('wavetable');
    setStack(layer, 2, { 1: { blend: 'multiply' } });
    expect(has(cards()[0], 'Blend Mode')).toBe(false);
    expect(has(cards()[1], 'Blend Mode')).toBe(true);
    // Swap the order the way the drag handler does (a params write, then buildControls).
    layer.params.noises.reverse();
    rebuild();
    expect(has(cards()[0], 'Blend Mode')).toBe(false);
    expect(has(cards()[1], 'Blend Mode')).toBe(true);
    // The Add noise button rebuilds too: the new 3rd card shows Blend.
    document.querySelector('#dynamic-controls .noise-list:not(.fx-noise-list) .noise-add').click();
    expect(cards().length).toBe(3);
    expect(has(cards()[2], 'Blend Mode')).toBe(true);
    expect(has(cards()[0], 'Blend Mode')).toBe(false);
    // The eye toggle rebuilds.
    const eye = cards()[0].querySelector('[data-act="toggle"]');
    expect(eye).toBeTruthy();
    eye.click();
    expect(has(cards()[1], 'Blend Mode')).toBe(false);
    expect(has(cards()[2], 'Blend Mode')).toBe(true);
  });

  test('flowfield keeps Blend on the first noise while Base Flow is set', () => {
    const layer = mount('flowfield');
    setStack(layer, 1);
    layer.params.baseFlow = 'drift';
    rebuild();
    expect(has(cards()[0], 'Blend Mode')).toBe(true);
    layer.params.baseFlow = 'none';
    rebuild();
    expect(has(cards()[0], 'Blend Mode')).toBe(false);
  });

  test('Tile Mode / Tile Padding show only where an algorithm applies them (or for the image type)', () => {
    const tileAlgos = NR().TILE_ALGOS;
    const failures = [];
    rosterTypes().forEach((type) => {
      const layer = mount(type);
      if (!Array.isArray(layer.params.noises) || !layer.params.noises.length) return;
      setStack(layer, 1, { 0: { tileMode: 'grid', tilePadding: 0.1 } });
      const card = cards()[0];
      if (!card) { failures.push(`${type}: no card`); return; }
      const expectTile = tileAlgos.includes(type);
      if (has(card, 'Tile Mode') !== expectTile) failures.push(`${type}: Tile Mode shown=${has(card, 'Tile Mode')} expected ${expectTile}`);
      if (has(card, 'Tile Padding') !== expectTile) failures.push(`${type}: Tile Padding shown=${has(card, 'Tile Padding')} expected ${expectTile}`);
      if (has(card, 'Seed') || has(card, 'Pattern Scale') || has(card, 'Warp Strength')) failures.push(`${type}: type-specific control shown for simplex`);
    });
    expect(failures).toEqual([]);
    // isoVoxel is not a tile algorithm; wavetable is.
    const iso = mount('isoVoxel');
    setStack(iso, 1, { 0: { tileMode: 'grid', tilePadding: 0.1 } });
    expect(has(cards()[0], 'Tile Mode')).toBe(false);
    const wave = mount('wavetable');
    setStack(wave, 1, { 0: { tileMode: 'grid', tilePadding: 0.1 } });
    expect(has(cards()[0], 'Tile Mode')).toBe(true);
    expect(has(cards()[0], 'Tile Padding')).toBe(true);
    wave.params.noises[0].tileMode = 'off';
    rebuild();
    expect(has(cards()[0], 'Tile Padding')).toBe(false);
  });

  test('the image type keeps Tile Mode even on a non-tile algorithm (noise-rack wraps image)', () => {
    const iso = mount('isoVoxel');
    setStack(iso, 1, { 0: { type: 'image', tileMode: 'grid', tilePadding: 0.1 } });
    expect(has(cards()[0], 'Tile Mode')).toBe(true);
    expect(has(cards()[0], 'Tile Padding')).toBe(false);
  });

  test('type-specific controls follow the sampler (seed, scale, warp, cells, steps)', () => {
    const layer = mount('wavetable');
    const expectFor = (type, shown) => {
      layer.params.noises[0].type = type;
      rebuild();
      const card = cards()[0];
      const got = {
        Seed: has(card, 'Seed'), 'Pattern Scale': has(card, 'Pattern Scale'), 'Warp Strength': has(card, 'Warp Strength'),
        'Cell Scale': has(card, 'Cell Scale'), 'Step Count': has(card, 'Step Count'),
      };
      expect({ type, ...got }).toEqual({ type, ...shown });
    };
    const none = { Seed: false, 'Pattern Scale': false, 'Warp Strength': false, 'Cell Scale': false, 'Step Count': false };
    expectFor('simplex', none);
    expectFor('facet', { ...none, 'Step Count': true }); // facet ignores the seed
    expectFor('steps', { ...none, Seed: true, 'Step Count': true });
    expectFor('radial', { ...none, Seed: true, 'Pattern Scale': true, 'Warp Strength': true });
    expectFor('triangle', { ...none, 'Pattern Scale': true, 'Warp Strength': true });
    expectFor('polygon', { ...none, 'Pattern Scale': true });
    expectFor('voronoi', { ...none, 'Cell Scale': true });
    expectFor('warp', { ...none, 'Warp Strength': true });
  });

  test('hiding never changes the stored values', () => {
    const layer = mount('isoVoxel');
    setStack(layer, 2, { 0: { tileMode: 'grid', tilePadding: 0.3, seed: 77, patternScale: 3 }, 1: { blend: 'multiply' } });
    const before = snapshot(layer.params.noises);
    rebuild();
    layer.params.noises[0].type = 'simplex';
    rebuild();
    expect(snapshot(layer.params.noises)).toBe(before);
    // Randomize on a card must not touch hidden controls.
    const rand = cards()[0].querySelector('.noise-rand');
    expect(rand).toBeTruthy();
    rand.click();
    const after = app.engine.getActiveLayer().params.noises[0];
    expect(after.tileMode).toBe('grid');
    expect(after.tilePadding).toBe(0.3);
    expect(after.seed).toBe(77);
    expect(after.patternScale).toBe(3);
  });

  test('Fractal keys show on fbm in the Flowfield, Grid, Phylla and Petalis-drift racks (their samplers read them)', () => {
    const failures = [];
    ['flowfield', 'grid', 'phylla', 'petalisDesigner'].forEach((type) => {
      const layer = mount(type);
      const key = type === 'petalisDesigner' ? 'driftNoises' : 'noises';
      if (type === 'petalisDesigner' && (!Array.isArray(layer.params[key]) || !layer.params[key].length)) {
        layer.params[key] = [{ ...window.Vectura.NoiseRack.baseLayerShape(), id: 'noise-1', enabled: true, type: 'simplex' }];
      }
      layer.params[key].forEach((n) => { n.type = 'fbm'; });
      rebuild();
      const target = cards().filter((c) => has(c, 'Octaves'));
      if (!target.length) { failures.push(`${type}: no card shows Octaves on fbm`); return; }
      ['Octaves', 'Lacunarity', 'Gain'].forEach((label) => {
        if (!has(target[0], label)) failures.push(`${type}: ${label} missing on fbm`);
      });
    });
    expect(failures).toEqual([]);
  });

  test('Freq shows for the image type, labelled Scale; other types keep Frequency', () => {
    const layer = mount('wavetable');
    setStack(layer, 1, { 0: { type: 'image' } });
    expect(has(cards()[0], 'Scale')).toBe(true);
    expect(has(cards()[0], 'Frequency')).toBe(false);
    layer.params.noises[0].type = 'simplex';
    rebuild();
    expect(has(cards()[0], 'Frequency')).toBe(true);
    expect(has(cards()[0], 'Scale')).toBe(false);
  });

  describe('other racks', () => {
    const mountEffect = (noises) => {
      const id = app.engine.addLayer('wavetable');
      const owner = app.engine.layers.find((l) => l.id === id);
      const effect = { id: 'fx-1', type: 'noiseDisplace', params: { noises } };
      const host = document.createElement('div');
      document.body.appendChild(host);
      app.ui.mountEffectNoiseRack(owner, host, effect, { relevanceAlgo: 'noiseDisplace' });
      return { host, effect };
    };
    const mkNoise = (id, extra = {}) => ({ id, enabled: true, type: 'simplex', blend: 'add', amplitude: 1, zoom: 1, freq: 1, tileMode: 'grid', tilePadding: 0.2, seed: 5, ...extra });

    test('Noise displace: no Blend on the first noise, no tile or seed controls for simplex', () => {
      const { host, effect } = mountEffect([mkNoise('a'), mkNoise('b', { blend: 'multiply' })]);
      const [c1, c2] = cards(host);
      expect(has(c1, 'Blend Mode')).toBe(false);
      expect(has(c2, 'Blend Mode')).toBe(true);
      [c1, c2].forEach((c) => {
        expect(has(c, 'Tile Mode')).toBe(false);
        expect(has(c, 'Tile Padding')).toBe(false);
        expect(has(c, 'Seed')).toBe(false);
      });
      expect(effect.params.noises[0].tileMode).toBe('grid');
      expect(effect.params.noises[0].seed).toBe(5);
      host.remove();
    });

    test('Noise displace: the image type keeps Tile Mode', () => {
      const { host } = mountEffect([mkNoise('a', { type: 'image' })]);
      expect(has(cards(host)[0], 'Tile Mode')).toBe(true);
      host.remove();
    });

    test('Petalis modifier rack: no Blend on the first noise', () => {
      const id = app.engine.addLayer('petalisDesigner');
      const owner = app.engine.layers.find((l) => l.id === id);
      const modifier = { id: 'm1', type: 'noise', noises: [mkNoise('a'), mkNoise('b', { blend: 'multiply' })] };
      const host = document.createElement('div');
      document.body.appendChild(host);
      app.ui.mountPetalisModifierNoiseRack(owner, host, modifier, { label: 'Noise Rack' });
      const [c1, c2] = cards(host);
      expect(c1 && c2).toBeTruthy();
      expect(has(c1, 'Blend Mode')).toBe(false);
      expect(has(c2, 'Blend Mode')).toBe(true);
      expect(has(c1, 'Tile Mode')).toBe(false);
      host.remove();
    });
  });
});
