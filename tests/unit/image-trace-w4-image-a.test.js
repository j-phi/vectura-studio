/**
 * w4-image-a: Image Trace painted regions (tone bands, flat-colour map) and paper-aware tone inversion.
 */
const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const BASE_FILES = [
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
  'src/core/tone/styles/hatch.js', 'src/core/tone/styles/cross-hatch.js',
  'src/core/tone/styles/waves.js', 'src/core/tone/styles/contour.js',
];
const REGION = 'src/core/tone/region-map.js';
const TRACE = 'src/core/algorithms/image-trace.js';

const raster = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x / (w - 1), y / (h - 1)); const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 };
const PENS = [{ id: 'p1', name: 'P1', color: '#111111', width: 0.3 }, { id: 'p2', name: 'P2', color: '#cc3300', width: 0.3 }];

const load = (withRegion, paperColor = '#ffffff') => {
  const V = loadFoundationModules(withRegion ? [...BASE_FILES, REGION, TRACE] : [...BASE_FILES, TRACE]);
  V.SETTINGS = { pens: PENS.map((p) => ({ ...p })), paper: { color: paperColor } };
  V.IMAGE_SOURCES.grad = raster(48, 36, (u) => { const v = Math.round(255 * u); return [v, v, v]; });
  // left half red, right half blue, flat colours
  V.IMAGE_SOURCES.map2 = raster(40, 30, (u) => (u < 0.5 ? [220, 30, 30] : [30, 30, 220]));
  // three vertical colour bands
  V.IMAGE_SOURCES.map3 = raster(60, 30, (u) => (u < 0.33 ? [0, 0, 0] : u < 0.66 ? [255, 0, 0] : [255, 255, 255]));
  return V;
};
const entry = (id, style, params = {}, extra = {}) => ({ id, style, visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params, ...extra });
const params = (V, extra = {}) => ({ ...V.ALGO_DEFAULTS?.imageTrace, imageId: 'grad', imageSrc: '', stack: V.ImageTrace.defaultStack(), ...extra });
const gen = (V, p) => V.AlgorithmRegistry.imageTrace.generate(p, null, null, BOUNDS);
const flat = (paths) => JSON.stringify(paths.map((pa) => [pa.map((q) => [q.x, q.y]), pa.meta]));
const xs = (paths) => paths.flatMap((pa) => pa.map((q) => q.x));
const MID_X = BOUNDS.m + BOUNDS.dW / 2;

describe('Image Trace w4-image-a: regions', () => {
  test('RGR: with regions off and no paperInvert the output is identical to the build without the module', () => {
    const a = load(false); const b = load(true);
    const pa = gen(a, params(a)); const pb = gen(b, params(b));
    expect(pa.length).toBeGreaterThan(50);
    expect(flat(pb)).toBe(flat(pa));
    expect(flat(gen(b, params(b, { regionMode: 'off' })))).toBe(flat(pa));
  });

  test('quantize finds the flat colours, dark to light, and labels every pixel', () => {
    const V = load(true);
    const q = V.RegionMap.quantize(V.IMAGE_SOURCES.map3, 6);
    expect(q.palette).toHaveLength(3);
    expect(q.colors[0]).toBe('#000000');
    expect(q.colors[2]).toBe('#ffffff');
    expect(q.labels[0]).toBe(0);
    expect(q.labels[q.w - 1]).toBe(2);
  });

  test('quantize caps the palette at six regions', () => {
    const V = load(true);
    const img = raster(70, 10, (u) => { const k = Math.min(9, Math.floor(u * 10)); return [k * 25, 255 - k * 25, (k * 90) % 256]; });
    expect(V.RegionMap.quantize(img, 6).palette.length).toBeLessThanOrEqual(6);
  });

  test('tone bands: each region is drawn only in its own band, in its own style and pen', () => {
    const V = load(true);
    // grad: coverage = 1 - luminance, so ink coverage falls left to right (dark left)
    const stack = [
      entry('a', 'hatch', { angleDeg: 0, spacingMm: 2 }, { penId: 'p1' }),
      entry('b', 'hatch', { angleDeg: 90, spacingMm: 2 }, { penId: 'p2' }),
      entry('c', 'hatch', { angleDeg: 45, spacingMm: 2 }, { penId: 'p1' }),
    ];
    const paths = gen(V, params(V, { regionMode: 'tone', regionBand1: 35, regionBand2: 65, stack }));
    const by = (i) => paths.filter((pa) => pa.meta.region === i);
    expect(by(0).length).toBeGreaterThan(3);
    expect(by(1).length).toBeGreaterThan(3);
    expect(by(2).length).toBeGreaterThan(3);
    const x0 = BOUNDS.m; const w = BOUNDS.dW;
    // light region (coverage < 0.35) is the right-hand side, shadow region the left-hand side
    expect(Math.min(...xs(by(0)))).toBeGreaterThan(x0 + w * 0.6);
    expect(Math.max(...xs(by(2)))).toBeLessThan(x0 + w * 0.4);
    const mid = xs(by(1));
    expect(Math.min(...mid)).toBeGreaterThan(x0 + w * 0.3);
    expect(Math.max(...mid)).toBeLessThan(x0 + w * 0.7);
    by(1).forEach((pa) => expect(pa.meta.penId).toBe('p2'));
    by(0).forEach((pa) => expect(pa.meta.style).toBe('hatch'));
  });

  test('map mode: a flat-colour map clips each style to its colour area', () => {
    const V = load(true);
    V.IMAGE_SOURCES.mapx = V.IMAGE_SOURCES.map2;
    const stack = [entry('a', 'hatch', { spacingMm: 2 }, { penId: 'p1' }), entry('b', 'hatch', { angleDeg: 90, spacingMm: 2 }, { penId: 'p2' })];
    const paths = gen(V, params(V, { regionMode: 'map', regionMapId: 'mapx', stack }));
    const r0 = paths.filter((pa) => pa.meta.region === 0); const r1 = paths.filter((pa) => pa.meta.region === 1);
    expect(r0.length).toBeGreaterThan(5);
    expect(r1.length).toBeGreaterThan(5);
    // dark to light: blue (30,30,220) is darker than red (220,30,30) by luminance, so blue = region 0 (right half)
    expect(Math.min(...xs(r0))).toBeGreaterThanOrEqual(MID_X - 1.5);
    expect(Math.max(...xs(r1))).toBeLessThanOrEqual(MID_X + 1.5);
  });

  test('up to six regions are supported and extra styles beyond the region count are skipped', () => {
    const V = load(true);
    const stack = [0, 1, 2, 3, 4, 5].map((i) => entry(`s${i}`, 'hatch', { spacingMm: 3 }));
    const img = raster(60, 10, (u) => { const k = Math.min(5, Math.floor(u * 6)); return [k * 50, 255 - k * 50, 128]; });
    V.IMAGE_SOURCES.six = img;
    const paths = gen(V, params(V, { regionMode: 'map', regionMapId: 'six', stack }));
    const regions = new Set(paths.map((pa) => pa.meta.region));
    expect(regions.size).toBe(6);
    const V2 = load(true);
    const paths2 = gen(V2, params(V2, { regionMode: 'map', regionMapId: 'map2', stack }));
    expect(new Set(paths2.map((pa) => pa.meta.region)).size).toBe(2);
  });

  test('map mode without a picture draws nothing and names the Region Map control', () => {
    const V = load(true);
    const p = params(V, { regionMode: 'map', regionMapId: '' });
    expect(gen(V, p)).toHaveLength(0);
    const rep = V.ImageTrace.reportFor(p);
    expect(rep.messages.some((m) => /Region Map/.test(m.message))).toBe(true);
  });

  test('a region without a style gets a message that says to add styles', () => {
    const V = load(true);
    const p = params(V, { regionMode: 'map', regionMapId: 'map2', stack: [entry('a', 'hatch', { spacingMm: 3 })] });
    gen(V, p);
    expect(V.ImageTrace.reportFor(p).messages.some((m) => /add styles/.test(m.message))).toBe(true);
  });
});

describe('Image Trace w4-image-a: paper-aware inversion', () => {
  const count = (V, extra, paper) => {
    V.SETTINGS.paper = { color: paper };
    return gen(V, params(V, extra));
  };

  test('RGR: auto on black paper draws the bright side (light ink on dark paper)', () => {
    const V = load(true);
    const normal = count(V, { paperInvert: 'normal' }, '#000000');
    const auto = count(V, { paperInvert: 'auto' }, '#000000');
    const mean = (paths) => xs(paths).reduce((s, x) => s + x, 0) / xs(paths).length;
    expect(mean(normal)).toBeLessThan(MID_X); // dark side is the left
    expect(mean(auto)).toBeGreaterThan(MID_X); // flipped: the bright (right) side
  });

  test('auto on white paper changes nothing; auto matches the legacy checkbox on black paper', () => {
    const V = load(true);
    expect(flat(count(V, { paperInvert: 'auto' }, '#ffffff'))).toBe(flat(count(V, { paperInvert: 'normal' }, '#ffffff')));
    expect(flat(count(V, { paperInvert: 'auto' }, '#000000'))).toBe(flat(count(V, { autoInvert: true }, '#000000')));
  });

  test('coloured paper: a dark blue sheet flips, a pale yellow sheet does not', () => {
    const V = load(true);
    expect(flat(count(V, { paperInvert: 'auto' }, '#101a60'))).toBe(flat(count(V, { paperInvert: 'invert' }, '#101a60')));
    expect(flat(count(V, { paperInvert: 'auto' }, '#fff3a0'))).toBe(flat(count(V, { paperInvert: 'normal' }, '#fff3a0')));
  });

  test('override: Always invert flips on white paper; Never (normal) keeps the tone on black paper', () => {
    const V = load(true);
    const white = flat(count(V, { paperInvert: 'normal' }, '#ffffff'));
    expect(flat(count(V, { paperInvert: 'invert' }, '#ffffff'))).not.toBe(white);
    expect(flat(count(V, { paperInvert: 'normal' }, '#000000'))).toBe(white);
  });

  test('RGR: dark theme background with no paper chosen: Auto equals Never (no flip)', () => {
    const V = load(true);
    V.SETTINGS.paper = { type: 'none', color: '#121214' }; V.SETTINGS.bgColor = '#121214';
    const auto = flat(gen(V, params(V, { paperInvert: 'auto' })));
    expect(auto).toBe(flat(gen(V, params(V, { paperInvert: 'normal' }))));
    // the default layer (new layers get Auto) is the same too
    expect(flat(gen(V, params(V)))).toBe(auto);
    // a chosen stock, even with the same colour, is a real paper and flips
    V.SETTINGS.paper = { type: 'cold-press', color: '#121214' };
    expect(flat(gen(V, params(V, { paperInvert: 'auto' })))).not.toBe(auto);
  });

  test('paperFlags reports the net flip for the panel readout', () => {
    const V = load(true);
    const f = V.RegionMap.paperFlags;
    expect(f({ paperInvert: 'auto' }, 0.1).flipped).toBe(true);
    expect(f({ paperInvert: 'auto' }, 0.9).flipped).toBe(false);
    expect(f({ paperInvert: 'auto', invert: true }, 0.1).flipped).toBe(false);
    expect(f({}, 0.1).flipped).toBe(false);
  });
});
