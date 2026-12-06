/**
 * Format v5: SVG Import Fill Density migration (deep audit F6 follow-up).
 *
 * Fill Density used to be inverted twice, so a stored value `d` drew like a modern value of 64 / d.
 * Format 5 rewrites it. The hashes below were recorded on base commit 50c370d (before the fix) from
 * v4 documents, the built-in svgDistort presets and legacy stored presets; every one must still match.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const DOCS = {
  "hatch:2": "b57fbcf37235fe5d8b14b33a4bbe8bfd0ca667f26877cf9b98fee006b4dddc5f",
  "hatch:8": "a0ca440398f8f22246ffccd120490834e2879d6a55f26dc49cc7cb0d53321b4b",
  "hatch:20": "4e8120a41837ce344af229bac9d1668dcf21335dfe9aa3889827efa3fe7edd70",
  "crosshatch:2": "ccca134ef41e194a9f50b197e05b43c991c26bd3353d9dd9e6d1183e475a0a73",
  "crosshatch:8": "662675b908c9aade2341af97ce809b66cc20310948097cce58de1c9d279e6b13",
  "crosshatch:20": "cc0184c3d0311e5b768cb80c83d7de5e15007175769666b8ecb737458ea8583c",
  "wave:2": "62cff36e9394dc00dfc1c0af28fcaac47befec8913b1776450d25d1ced4ec4a8",
  "wave:8": "5ed3e63c8831c3a6396677b1efe0f1d59f6eae2f4de44da2ff0a61dd54066155",
  "wave:20": "138261019336de9cb48a58eb14d4cc923a2144044a28556d07f3d8057ed3d50f",
  "dots:2": "44b7fd6aab5281b100a422c932f486948dfa10cc59c1a9a5f8c8c467920296af",
  "dots:8": "6205e623397fb3e0933ac0818a0b406ad5eea6c284c69f050f70baa1d7e05e61",
  "dots:20": "97d217158cad147a21bf1bd3b2603ffb6f13b11eb2d2a5b1e02d1ee317459b4b",
  "contour:2": "292921fa407d3134f5042f05cb3105c7aaaed9053db653e3b581770eb252516c",
  "contour:8": "dc32d717e256de0a10cd129b996b45e72d66fb01d99d42aa5ff1ce5a32eb7383",
  "contour:20": "874fc5ae52e9f3836f1522f06395c918599b890088f1224de5d6e423c34d8cda",
  "spiral:2": "f91bb98593914c97e8ae78411542c1d56d4238c7e08cab8f221a08d1d653c705",
  "spiral:8": "f34c32096822c8dcc070fffe68f59031061f08e95d9a0554437ea4ad2c020da3",
  "spiral:20": "69ced33dfc85e5b8b2f158387b14ea33f4d5138af9c39a558e0776a7094cf0f4",
  "radial:2": "cd006e98e1361837bf512d663315b65cb394fbcdd57faa3665c66eb9d99ce302",
  "radial:8": "a4aa2506f18074e772a4e7c5f95f548b70dc268a4d7cac26a5f1b5f018e00572",
  "radial:20": "ec811b4655623028e0465dae63eaa4c8fa621ffa0150f2e8bab5c6046738fb4b",
  "voronoi:2": "c2c4fc02054a27483d03cc2f6d4faf3a882c1a5f5c5c05411a9059090d0c3c0b",
  "voronoi:8": "c2c4fc02054a27483d03cc2f6d4faf3a882c1a5f5c5c05411a9059090d0c3c0b",
  "voronoi:20": "c22b7802ff07ebc5e9327f4aa126d4d12c9303a055cc0abfdb1914f4f624bfa9",
  "halftone:2": "bd82e2292d1a7737a4b7c47f37db65cf86285e8a358546564b9b9cc8b56f506f",
  "halftone:8": "64bc15e9f520a17cb80d50d889269d7a135b9905f5d8dc5bcbb2a3c8c7a31ee5",
  "halftone:20": "92bfa07fb69f14a35aa51a326874582719243ac4eeb0bb2a553f835305abafd8",
  "weave:2": "5e2e6abf1f90afd4a110834750a583a819505ef8f01e64b4569cf647eb73b9b9",
  "weave:8": "5e2e6abf1f90afd4a110834750a583a819505ef8f01e64b4569cf647eb73b9b9",
  "weave:20": "5e2e6abf1f90afd4a110834750a583a819505ef8f01e64b4569cf647eb73b9b9"
};
const BUILT_IN_PRESETS = {
  "svgdistort-default": "ff8de8b7c68d1a8650e0dc949bec6d4d955a102ff5186714dd2190f27198cdfc",
  "svg-distort-cross-hatch": "ece5282cd48deb803587bbcafc31d9e516a3b5bcb2a380c60b7d67e79d720606",
  "svg-distort-loose-fill": "3da3d9880551d2e0bd08a15f77365c04b5040537283206c513ac7d4c95d6de39",
  "svg-distort-hatched": "bb9e5fa1f7c69dbc4f1f81a150d5729a46b2b48334fb4320b62a25b74e3f44bd",
  "svg-distort-plain": "586ee3eadad1a9f93548b2cafbdb689200239a3f1485f712f94779f08ef02a4b"
};
const STORED_LEGACY_PRESETS = {
  "svg-distort-cross-hatch": "ece5282cd48deb803587bbcafc31d9e516a3b5bcb2a380c60b7d67e79d720606",
  "svg-distort-loose-fill": "3da3d9880551d2e0bd08a15f77365c04b5040537283206c513ac7d4c95d6de39",
  "svg-distort-hatched": "bb9e5fa1f7c69dbc4f1f81a150d5729a46b2b48334fb4320b62a25b74e3f44bd"
};
const LEGACY_DENSITY = { 'svg-distort-cross-hatch': 4, 'svg-distort-loose-fill': 2, 'svg-distort-hatched': 6 };

describe('svgDistort Fill Density migration (format v5)', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const star = () => {
    const pts = [];
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? 20 : 50; const a = (i * Math.PI) / 5;
      pts.push({ x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a) });
    }
    return pts;
  };
  const groups = () => [
    { paths: [star()], isClosed: true },
    { paths: [[{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 80 }, { x: 0, y: 80 }]], isClosed: true },
  ];
  const render = (params, formatVersion) => {
    const e = new V.VectorEngine();
    e.importState({
      formatVersion,
      activeLayerId: 'l1',
      layers: [{ id: 'l1', type: 'svgDistort', name: 'S', isGroup: false, effects: [],
        params: { ...clone(V.ALGO_DEFAULTS.svgDistort), seed: 7, importedGroups: groups(), autoFit: false, ...params } }],
    });
    return { hash: pathSignature(e.layers.find((l) => l.id === 'l1').paths), engine: e };
  };

  test('format version is at least 5 and new saves are stamped with the current version', () => {
    expect(V.VECTURA_FORMAT_VERSION).toBeGreaterThanOrEqual(5);
    expect(render({ fillMode: 'hatch' }, 5).engine.exportState().formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
  });

  test.each(Object.keys(DOCS))('v4 document %s renders exactly as before the fix', (key) => {
    const [fillMode, density] = key.split(':');
    expect(render({ fillMode, fillDensity: Number(density), showOutlines: false }, 4).hash).toBe(DOCS[key]);
  });

  test('a v4 document is migrated in a copy and the payload is untouched', () => {
    const state = { formatVersion: 4, activeLayerId: 'l1', layers: [{ id: 'l1', type: 'svgDistort', name: 'S', isGroup: false, effects: [],
      params: { ...clone(V.ALGO_DEFAULTS.svgDistort), importedGroups: groups(), fillMode: 'hatch', fillDensity: 4 } }] };
    const frozen = clone(state);
    const e = new V.VectorEngine();
    e.importState(state);
    expect(state).toEqual(frozen);
    expect(e.layers[0].params.fillDensity).toBe(16);
  });

  test('a v5 document is not migrated again', () => {
    expect(render({ fillMode: 'hatch', fillDensity: 16, showOutlines: false }, 5).hash)
      .toBe(render({ fillMode: 'hatch', fillDensity: 4, showOutlines: false }, 4).hash);
  });

  test('group children are migrated too', () => {
    const layers = [{ type: 'group', children: [{ type: 'svgDistort', params: { fillDensity: 8 } }, { type: 'svgDistort', params: { fillDensity: 4 } }] }];
    V.SvgDistortMigrations.migrateLegacyFillDensity(layers);
    expect(layers[0].children.map((c) => c.params.fillDensity)).toEqual([8, 16]);
  });

  const lib = () => V.PresetLibraries.svgDistort;
  test.each(Object.keys(BUILT_IN_PRESETS))('built-in preset %s renders exactly as before the fix', (id) => {
    const preset = lib().find((p) => p.id === id);
    expect(render(clone(preset.params), 5).hash).toBe(BUILT_IN_PRESETS[id]);
  });

  test('every built-in svgDistort preset is covered', () => {
    expect(lib().map((p) => p.id).sort()).toEqual(Object.keys(BUILT_IN_PRESETS).sort());
  });

  test.each(Object.keys(STORED_LEGACY_PRESETS))('stored preset %s from before v5 migrates to the old look', (id) => {
    const preset = lib().find((p) => p.id === id);
    const entry = { id: `u-${id}`, params: { ...clone(preset.params), fillDensity: LEGACY_DENSITY[id] } };
    V.NoiseRack.migrateLegacyPresetEntry(entry, 'svgDistort');
    expect(entry.formatVersion).toBe(5);
    expect(render(entry.params, 5).hash).toBe(STORED_LEGACY_PRESETS[id]);
    // Migrating twice is a no-op.
    const again = clone(entry);
    V.NoiseRack.migrateLegacyPresetEntry(again, 'svgDistort');
    expect(again).toEqual(entry);
  });

  test('a stored preset of another algorithm keeps its fillDensity', () => {
    const entry = { id: 'u', params: { fillDensity: 4 } };
    V.NoiseRack.migrateLegacyPresetEntry(entry, 'rainfall');
    expect(entry.params.fillDensity).toBe(4);
    expect(entry.formatVersion).toBe(5);
  });

  test('PresetSync parseDoc and buildDoc migrate legacy svgDistort docs once', () => {
    const doc = { type: 'vectura', name: 'Old', layers: [{ type: 'svgDistort', params: { fillMode: 'hatch', fillDensity: 4 } }] };
    const parsed = V.PresetSync.parseDoc('svgDistort', doc, 'old', 0);
    expect(parsed.params.fillDensity).toBe(16);
    expect(parsed.formatVersion).toBe(5);
    const saved = V.PresetSync.buildDoc('svgDistort', parsed, () => 1);
    expect(saved.layers[0].params.fillDensity).toBe(16);
    expect(saved.formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
    const parsedNew = V.PresetSync.parseDoc('svgDistort', saved, 'old', 0);
    expect(parsedNew.params.fillDensity).toBe(16);
  });
});
