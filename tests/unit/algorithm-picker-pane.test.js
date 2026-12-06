/*
 * Algorithm picker pane (src/ui/shell/algorithm-picker-pane.js): filtering, starter looks and live colours.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('algorithm picker pane', () => {
  let runtime;
  let window;
  let document;
  let V;
  let P;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    ({ window, document } = runtime);
    V = window.Vectura;
    P = V.UI.AlgorithmPickerPane;
  });
  afterAll(() => runtime.cleanup());
  afterEach(() => { P.close(); });

  const types = () => P.helpers.buildItems().map((i) => i.type);

  test('lists every visible algorithm with its real label, category and description', () => {
    const items = P.helpers.buildItems();
    expect(items.length).toBe(Object.keys(V.ALGO_DEFAULTS).filter((t) => !V.ALGO_DEFAULTS[t].hidden).length);
    const spiral = items.find((i) => i.type === 'spiral');
    expect(spiral.label).toBe(V.UI.utils.getDrawableAlgorithmOptions().find((o) => o.type === 'spiral').label);
    expect(spiral.desc).toBe(V.DESCRIPTIONS.spiral);
    expect(spiral.intent).toBe(V.ALGORITHM_TAGS.byType.spiral.intent);
  });

  test('tag filter is OR within a group and AND across groups', () => {
    const items = P.helpers.buildItems();
    const f = (o) => P.helpers.filterItems(items, { query: '', category: 'All', intents: new Set(), traits: new Set(), ...o }).map((i) => i.type);
    const organic = f({ intents: new Set(['Organic']) });
    const nature = f({ intents: new Set(['Nature']) });
    expect(f({ intents: new Set(['Organic', 'Nature']) }).sort()).toEqual([...organic, ...nature].sort());
    const tiles = f({ traits: new Set(['Tiles']) });
    const organicTiles = f({ intents: new Set(['Organic']), traits: new Set(['Tiles']) });
    expect(organicTiles.every((t) => organic.includes(t) && tiles.includes(t))).toBe(true);
    expect(organicTiles.length).toBeLessThan(organic.length);
    expect(f({ query: 'spir' }).every((t) => P.helpers.buildItems().find((i) => i.type === t).label.toLowerCase().includes('spir'))).toBe(true);
    expect(f({ category: '3D' }).length).toBeGreaterThan(0);
  });

  test('facet counts leave the facet itself out of its own filter', () => {
    const items = P.helpers.buildItems();
    const f = { query: '', category: 'All', intents: new Set(['Organic']), traits: new Set() };
    const counts = P.helpers.facetCounts(items, f);
    // With Organic on, the Nature chip still counts every Nature algorithm (it would be OR-ed in), not zero.
    expect(counts.intents.Nature).toBe(items.filter((i) => i.intent === 'Nature').length);
    // Trait chips count under the intent filter.
    expect(counts.traits.Tiles).toBe(items.filter((i) => i.intent === 'Organic' && i.traits.includes('Tiles')).length);
  });

  test('starter looks are real presets: at most three, library order, never the default marker', () => {
    const ids = new Set(V.PRESETS.map((p) => p.id));
    types().forEach((type) => {
      const looks = P.helpers.starterLooks(type);
      expect(looks.length).toBeLessThanOrEqual(3);
      looks.forEach((p) => {
        expect(ids.has(p.id)).toBe(true);
        expect(p.id).not.toBe(`${type}-default`);
        expect(p.preset_system).toBe(type);
      });
      const lib = (V.PresetLibraries[type] || []).filter((p) => p.id !== `${type}-default` && p.params);
      expect(looks.map((p) => p.id)).toEqual(lib.slice(0, 3).map((p) => p.id));
    });
    expect(P.helpers.starterLooks('pattern')).toEqual([]);
    expect(P.helpers.starterLooks('spiral').length).toBe(3);
    expect(P.helpers.starterLooks('nope')).toEqual([]);
  });

  test('the rail preview is the default preset, or an empty one that renders a new layer', () => {
    expect(P.helpers.defaultPreset('pattern')).toEqual(expect.objectContaining({ id: 'pattern-default', preset_system: 'pattern', params: {} }));
    const real = (V.PresetLibraries.spiral || []).find((p) => p.id === 'spiral-default');
    if (real) expect(P.helpers.defaultPreset('spiral')).toBe(real);
  });

  test('tile colours and icons come from the Add Layer menu helpers and follow the palette', () => {
    const utils = V.UI.utils;
    const tileColor = (type) => document.querySelector(`.algo-tile[data-type="${type}"]`).style.getPropertyValue('--algo-color');
    P.open({});
    expect(tileColor('spiral')).toBe(utils.getAlgoMenuColor('spiral'));
    // The icon is the same markup as the menu row.
    const probe = document.createElement('span');
    probe.innerHTML = utils.getAlgoMenuIcon('spiral');
    expect(document.querySelector('.algo-tile[data-type="spiral"] .algo-tile-ico').innerHTML).toBe(probe.innerHTML);
    P.close();

    // Change one colour in the active palette: the next open shows it.
    const palette = V.LAYER_PALETTES.find((p) => p.id === (V.SETTINGS.layerBarPaletteId || 'prism'));
    const before = palette.colors.spiral;
    palette.colors.spiral = '#123456';
    try {
      P.open({});
      expect(tileColor('spiral')).toBe('#123456');
      expect(tileColor('spiral')).toBe(utils.getAlgoMenuColor('spiral'));
    } finally { palette.colors.spiral = before; }
    P.close();

    // Switching the palette recolours the tiles too, and an algorithm with no entry takes the palette's _default.
    const other = V.LAYER_PALETTES.find((p) => p.id !== palette.id && p.colors && p.colors.spiral && p.colors.spiral !== before);
    if (other) {
      V.SETTINGS.layerBarPaletteId = other.id;
      try {
        P.open({});
        expect(tileColor('spiral')).toBe(other.colors.spiral);
      } finally { V.SETTINGS.layerBarPaletteId = palette.id; }
      P.close();
    }
  });

  test('copy comes from the onboarding config and there is no grey-default note', () => {
    P.open({});
    expect(document.querySelector('.algo-title').textContent).toBe(V.ONBOARDING.strings.pickerTitle);
    expect(document.querySelector('.algo-pane').textContent).not.toMatch(/default grey/i);
  });
});
