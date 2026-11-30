const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/config/fields.js', 'src/core/fields/field-map.js']);
const make = (V, extra = {}) => new V.FieldMap({
  widthMm: 100, heightMm: 80, cellSizeMm: 1,
  channels: { density: { type: 'scalar' }, dir: { type: 'angle' } },
  ...extra,
});

describe('FieldMap', () => {
  test('registers on Vectura with config limits', () => {
    const V = load();
    expect(typeof V.FieldMap).toBe('function');
    expect(V.FIELD_CONFIG.maxCells).toBeGreaterThan(0);
  });

  test('bilinear sampling interpolates between nodes and clamps outside', () => {
    const V = load();
    const f = make(V);
    f.fill('density', 0);
    f.stamp('density', 10, 10, { radiusMm: 0.4, falloff: 'constant', softness: 0, mode: 'set', value: 1 });
    expect(f.sample('density', 10, 10)).toBeCloseTo(1, 5);
    expect(f.sample('density', 10.5, 10)).toBeCloseTo(0.5, 5);
    expect(f.sample('density', -50, -50)).toBe(0);
  });

  test('add/subtract/set/erase modes', () => {
    const V = load();
    const f = make(V);
    const o = { radiusMm: 5, falloff: 'constant', softness: 0 };
    f.stamp('density', 50, 40, { ...o, mode: 'add', value: 0.4 });
    expect(f.sample('density', 50, 40)).toBeCloseTo(0.4, 5);
    f.stamp('density', 50, 40, { ...o, mode: 'subtract', value: 0.1 });
    expect(f.sample('density', 50, 40)).toBeCloseTo(0.3, 5);
    f.stamp('density', 50, 40, { ...o, mode: 'set', value: 0.9 });
    expect(f.sample('density', 50, 40)).toBeCloseTo(0.9, 5);
    f.stamp('density', 50, 40, { ...o, mode: 'erase' });
    expect(f.sample('density', 50, 40)).toBeCloseTo(0, 5);
  });

  test('soft edge: centre strong, rim weaker, outside untouched', () => {
    const V = load();
    const f = make(V);
    f.stamp('density', 50, 40, { radiusMm: 10, mode: 'add', softness: 0.5, falloff: 'constant' });
    const centre = f.sample('density', 50, 40);
    const rim = f.sample('density', 59, 40);
    expect(centre).toBeCloseTo(1, 5);
    expect(rim).toBeLessThan(0.3);
    expect(rim).toBeGreaterThan(0);
    expect(f.sample('density', 62, 40)).toBe(0);
  });

  test('angle channel blends without wrap artefacts across +/-pi', () => {
    const V = load();
    const f = make(V);
    const o = { radiusMm: 3, falloff: 'constant', softness: 0, mode: 'set' };
    f.stamp('dir', 20, 20, { ...o, value: Math.PI - 0.1 });
    f.stamp('dir', 22, 20, { ...o, value: -Math.PI + 0.1 });
    const a = f.sample('dir', 21, 20);
    expect(Math.abs(Math.abs(a) - Math.PI)).toBeLessThan(0.2); // not ~0
    expect(f.sampleStrength('dir', 21, 20)).toBeGreaterThan(0.9);
    expect(f.sampleStrength('dir', 90, 70)).toBe(0);
  });

  test('stroke stamps along a polyline and followStroke paints direction', () => {
    const V = load();
    const f = make(V);
    const dabs = f.stroke('dir', [{ x: 10, y: 10 }, { x: 50, y: 10 }], { radiusMm: 3, mode: 'set', followStroke: true, softness: 0, falloff: 'constant' });
    expect(dabs).toBeGreaterThan(10);
    expect(f.sample('dir', 30, 10)).toBeCloseTo(0, 1);
    const g = make(V);
    g.stroke('density', [{ x: 10, y: 10 }, { x: 50, y: 10 }], { radiusMm: 3, mode: 'add', value: 1, falloff: 'constant', softness: 0 });
    expect(g.sample('density', 30, 10)).toBeGreaterThan(0.9);
    expect(g.sample('density', 30, 30)).toBe(0);
  });

  test('clear and fill', () => {
    const V = load();
    const f = make(V);
    f.fill('density', 0.7);
    expect(f.sample('density', 5, 5)).toBeCloseTo(0.7, 5);
    f.clear();
    expect(f.sample('density', 5, 5)).toBe(0);
  });

  test('serialize is deterministic, versioned, compact and round-trips within quantization', () => {
    const V = load();
    const f = make(V);
    f.stroke('density', [{ x: 10, y: 10 }, { x: 60, y: 40 }], { radiusMm: 6, mode: 'add', value: 0.8 });
    f.stroke('dir', [{ x: 10, y: 60 }, { x: 60, y: 60 }], { radiusMm: 6, mode: 'set', followStroke: true });
    const s1 = f.serialize(); const s2 = f.serialize();
    expect(JSON.stringify(s1)).toBe(JSON.stringify(s2));
    expect(s1.v).toBe(1);
    expect(JSON.stringify(s1).length).toBeLessThan(f.cols * f.rows * 4); // beats 4 bytes/cell raw
    const g = V.FieldMap.deserialize(JSON.parse(JSON.stringify(s1)));
    for (const [x, y] of [[10, 10], [35, 25], [60, 40], [30, 60]]) {
      expect(Math.abs(g.sample('density', x, y) - f.sample('density', x, y))).toBeLessThan(0.01);
      expect(Math.abs(g.sample('dir', x, y) - f.sample('dir', x, y))).toBeLessThan(0.03);
    }
    expect(JSON.stringify(g.serialize())).toBe(JSON.stringify(s1));
  });

  test('deserialize rejects unknown future versions', () => {
    const V = load();
    const doc = make(V).serialize();
    doc.v = 99;
    expect(() => V.FieldMap.deserialize(doc)).toThrow(/version/);
  });

  test('snapshot/restore gives exact undo', () => {
    const V = load();
    const f = make(V);
    f.stamp('density', 30, 30, { radiusMm: 8, mode: 'add' });
    const before = f.serialize();
    const snap = f.snapshot();
    f.stroke('density', [{ x: 0, y: 0 }, { x: 90, y: 70 }], { radiusMm: 9, mode: 'set', value: 1 });
    f.stamp('dir', 30, 30, { radiusMm: 8, mode: 'set', value: 1 });
    expect(JSON.stringify(f.serialize())).not.toBe(JSON.stringify(before));
    f.restore(snap);
    expect(JSON.stringify(f.serialize())).toBe(JSON.stringify(before));
  });

  test('huge documents enlarge the cell to respect maxCells', () => {
    const V = load();
    const f = new V.FieldMap({ widthMm: 10000, heightMm: 10000, cellSizeMm: 0.5 });
    expect(f.cols * f.rows).toBeLessThanOrEqual(V.FIELD_CONFIG.maxCells);
  });

  test('NaN guards: sampling at NaN returns the channel default; invalid stamps are ignored', () => {
    const V = load();
    const f = make(V, { channels: { density: { type: 'scalar', default: 0.25 }, dir: { type: 'angle' } } });
    expect(f.sample('density', NaN, 5)).toBe(0.25);
    expect(f.sample('density', 5, undefined)).toBe(0.25);
    expect(f.sample('dir', NaN, NaN)).toBe(0);
    expect(f.sampleStrength('dir', NaN, 1)).toBe(0);
    expect(f.stamp('density', 10, 10, { radiusMm: 3, value: NaN })).toBe(0);
    expect(f.stamp('density', 10, 10, { radiusMm: 3, value: 'abc' })).toBe(0);
    expect(f.stamp('density', NaN, 10, { radiusMm: 3 })).toBe(0);
    expect(f.stamp('dir', 10, 10, { radiusMm: 3, value: 'abc' })).toBe(0);
    expect(f.stamp('density', 10, 10, { radiusMm: 3, strength: 'abc' })).toBeGreaterThan(0);
    for (let j = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) expect(Number.isNaN(f.sample('density', i, j))).toBe(false);
    expect(Number.isNaN(f.sample('dir', 10, 10))).toBe(false);
  });

  test('deserialize throws on truncated or invalid channel data instead of zero-filling', () => {
    const V = load();
    const f = make(V);
    f.fill('density', 0.5);
    const good = f.serialize();
    const truncated = JSON.parse(JSON.stringify(good));
    truncated.channels.density.data = truncated.channels.density.data.slice(0, 8);
    expect(() => V.FieldMap.deserialize(truncated)).toThrow(/truncated|corrupt|invalid/i);
    const badChars = JSON.parse(JSON.stringify(good));
    badChars.channels.density.data = '!!!!' + badChars.channels.density.data.slice(4);
    expect(() => V.FieldMap.deserialize(badChars)).toThrow(/invalid|corrupt/i);
    const empty = JSON.parse(JSON.stringify(good));
    empty.channels.dir.data = '';
    expect(() => V.FieldMap.deserialize(empty)).toThrow(/truncated|corrupt|invalid/i);
    expect(() => V.FieldMap.deserialize(good)).not.toThrow();
  });

  test('serializing a large noisy field round-trips (RLE encodes into a typed array)', () => {
    const V = load();
    const f = new V.FieldMap({ widthMm: 300, heightMm: 300, cellSizeMm: 1, channels: { d: { type: 'scalar' } } });
    f.stroke('d', [{ x: 5, y: 5 }, { x: 290, y: 290 }], { radiusMm: 6, mode: 'set', value: 1 });
    const g = V.FieldMap.deserialize(JSON.parse(JSON.stringify(f.serialize())));
    expect(JSON.stringify(g.serialize())).toBe(JSON.stringify(f.serialize()));
  });
});
