/*
 * Wave 4 image-c: DepthPng (16-bit PNG reader), depthportrait (depth-map contour portrait) and dithermarks.
 */
const zlib = require('zlib');
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js', 'src/core/fills/index-contour.js',
  'src/core/tone/depth-png.js',
  'src/core/tone/styles/depth-portrait.js', 'src/core/tone/styles/dither-marks.js',
];
const PEN = 0.3;
const W = 80; const H = 60;

// ---- PNG writer (test side). filterOf(y) picks the row filter: 0 none, 1 sub, 2 up, 4 paeth.
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const paeth = (a, b, c) => { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
const makePng = (w, h, depth, color, valueAt, filterOf = () => 0) => {
  const chans = { 0: 1, 2: 3, 4: 2, 6: 4 }[color]; const bytes = depth / 8; const bpp = chans * bytes; const stride = w * bpp;
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(stride);
    for (let x = 0; x < w; x++) for (let ch = 0; ch < chans; ch++) {
      const v = valueAt(x, y, ch);
      if (depth === 16) row.writeUInt16BE(v, (x * chans + ch) * 2); else row[x * chans + ch] = v;
    }
    rows.push(row);
  }
  const out = [];
  for (let y = 0; y < h; y++) {
    const f = filterOf(y); const filt = Buffer.alloc(stride + 1); filt[0] = f;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? rows[y][x - bpp] : 0; const up = y > 0 ? rows[y - 1][x] : 0; const cc = x >= bpp && y > 0 ? rows[y - 1][x - bpp] : 0;
      const pred = f === 1 ? a : f === 2 ? up : f === 4 ? paeth(a, up, cc) : 0;
      filt[x + 1] = (rows[y][x] - pred) & 255;
    }
    out.push(filt);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = color;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(out))), chunk('IEND', Buffer.alloc(0))]);
};
const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`;

let V;
beforeAll(() => { V = loadFoundationModules(FILES, { Buffer }); });
const tone = (img = gradientImage(96, 64), extra = {}) => V.ToneMap.fromImageData(img, { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
const run = (id, t, params = {}, seed = 5) => V.ToneStyles.generate(id, t, { penWidthMm: PEN, ...params }, new V.SeededRNG(seed));
const allPts = (paths) => paths.flatMap((p) => Array.from(p));
const isClosed = (p) => p.length > 3 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6;
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));
const plain = () => V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(255) }, { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5 });

// a radial cone map: peak in the middle
const cone = (w = 100, h = 75, peak = 1) => (x, y) => Math.round(peak * 65535 * Math.max(0, 1 - Math.hypot(x / (w - 1) - 0.5, (y / (h - 1) - 0.5) * (h / w)) / 0.5));

describe('DepthPng', () => {
  test('keeps 16-bit steps that an 8-bit read would merge', () => {
    const png = makePng(4, 2, 16, 0, (x) => 1000 + x);
    const m = V.DepthPng.decode(png);
    expect(m.bitDepth).toBe(16);
    expect(m.data[1] - m.data[0]).toBeCloseTo(1 / 65535, 6);
    expect(m.data[0]).toBeCloseTo(1000 / 65535, 6);
  });
  test.each([1, 2, 4])('undoes PNG row filter %i', (f) => {
    const val = (x, y) => (x * 997 + y * 4001) % 65536;
    const m = V.DepthPng.decode(makePng(9, 7, 16, 0, val, () => f));
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) expect(m.data[y * 9 + x]).toBeCloseTo(val(x, y) / 65535, 6);
  });
  test('reads 8-bit RGB as luma and accepts a data URL', () => {
    const m = V.DepthPng.decode(dataUrl(makePng(3, 3, 8, 2, () => 255)));
    expect(m.data[0]).toBeCloseTo(1, 4);
    expect(m.bitDepth).toBe(8);
  });
  test('reads grey+alpha 16-bit (alpha ignored)', () => {
    const m = V.DepthPng.decode(makePng(3, 2, 16, 4, (x, y, ch) => (ch === 0 ? 20000 + x : 65535)));
    expect(m.data[2]).toBeCloseTo(20002 / 65535, 6);
  });
  test('bilinear sample interpolates', () => {
    const m = V.DepthPng.decode(makePng(2, 2, 16, 0, (x) => (x ? 65535 : 0)));
    expect(V.DepthPng.sample(m, 0.5, 0.5)).toBeCloseTo(0.5, 5);
  });
  test('bad input fails with a readable message and cached() reports it', () => {
    expect(() => V.DepthPng.decode(Buffer.from('nope nope nope'))).toThrow(/not a PNG/);
    const bad = makePng(2, 2, 8, 0, () => 0); bad[28] = 1; // interlace flag
    expect(V.DepthPng.cached(dataUrl(bad))).toBeNull();
    expect(V.DepthPng.cached.lastError).toMatch(/Interlaced/);
  });
});

describe('depthportrait', () => {
  const coneUrl = dataUrl(makePng(100, 75, 16, 0, cone()));
  const base = { depthPng: coneUrl, levels: 10, seaLevel: 0.05, smoothMm: 0.8, detailMm: 0.6 };

  test('is registered, deterministic and stays inside the rectangle', () => {
    expect(V.ToneStyles.list()).toContain('depthportrait');
    const a = run('depthportrait', plain(), base);
    expect(a.length).toBeGreaterThan(5);
    expect(sig(a)).toBe(sig(run('depthportrait', plain(), base)));
    for (const q of allPts(a)) { expect(q.x).toBeGreaterThanOrEqual(10 - 1e-6); expect(q.x).toBeLessThanOrEqual(10 + W + 1e-6); expect(q.y).toBeGreaterThanOrEqual(20 - 1e-6); expect(q.y).toBeLessThanOrEqual(20 + H + 1e-6); }
  });
  test('a cone gives nested closed loops (the contours are closed)', () => {
    const paths = run('depthportrait', plain(), base);
    const loops = paths.filter(isClosed);
    expect(loops.length).toBeGreaterThanOrEqual(8);
    const coast = paths.filter((p) => p.meta.role === 'coast');
    expect(coast.length).toBeGreaterThanOrEqual(1);
    expect(paths.filter((p) => !p.meta.role).every((p) => Number.isInteger(p.meta.level))).toBe(true);
  });
  test('16-bit precision: a tiny height range still gets many contours; an 8-bit squash does not', () => {
    const tiny = dataUrl(makePng(100, 75, 16, 0, cone(100, 75, 0.012)));
    const q8 = dataUrl(makePng(100, 75, 8, 0, (x, y) => Math.round((cone(100, 75, 0.012)(x, y) / 65535) * 255)));
    const opts = { levels: 10, seaLevel: 0, smoothMm: 0, coastline: false };
    // distinct contour radii (1.5 mm buckets): 16-bit separates every level, the 8-bit squash has only a few steps
    const radii = (url) => new Set(allPts(run('depthportrait', plain(), { ...opts, depthPng: url })).map((q) => Math.round(Math.hypot(q.x - 50, q.y - 50) / 1.5))).size;
    const n16 = radii(tiny); const n8 = radii(q8);
    expect(n16).toBeGreaterThanOrEqual(10);
    expect(n8).toBeLessThanOrEqual(n16 / 2);
  });
  test('sea level leaves the low background blank', () => {
    const noSea = run('depthportrait', plain(), { ...base, seaLevel: 0.02, levels: 6 });
    const high = run('depthportrait', plain(), { ...base, seaLevel: 0.6, levels: 6 });
    const extent = (paths) => { const pts = allPts(paths); return Math.max(...pts.map((q) => Math.abs(q.x - 50))); };
    expect(extent(high)).toBeLessThan(extent(noSea) * 0.7);
    const cx = 50; const cy = 50;
    for (const q of allPts(high)) expect(Math.hypot(q.x - cx, (q.y - cy) * (W / H)) / W).toBeLessThan(0.3);
  });
  test('everything below sea level gives a note naming Sea Level', () => {
    const out = run('depthportrait', plain(), { ...base, seaLevel: 0.98 });
    expect(out.length).toBe(0);
    expect(out.notes.map((n) => n.control)).toContain('Sea Level');
  });
  test('relief limit flattens the top: fewer lines near the peak', () => {
    const full = run('depthportrait', plain(), { ...base, reliefLimit: 1 });
    const cut = run('depthportrait', plain(), { ...base, reliefLimit: 0.5 });
    const minR = (paths) => Math.min(...allPts(paths).map((q) => Math.hypot(q.x - 50, q.y - 50)));
    expect(minR(cut)).toBeGreaterThan(minR(full) + 1);
  });
  test('islands filter drops specks of land', () => {
    const speck = dataUrl(makePng(100, 75, 16, 0, (x, y) => (Math.hypot(x - 20, y - 20) < 1.5 ? 50000 : Math.hypot(x - 70, y - 40) < 18 ? 40000 : 0)));
    const countLoops = (minIslandMm2) => run('depthportrait', plain(), { depthPng: speck, levels: 2, seaLevel: 0.1, minIslandMm2, smoothMm: 0 }).filter(isClosed).length;
    expect(countLoops(0)).toBeGreaterThan(countLoops(30));
    expect(countLoops(30)).toBeGreaterThan(0);
  });
  test('every Nth contour and the coastline take a second pen', () => {
    V.SETTINGS = { pens: [{ id: 'pA' }, { id: 'pB' }] };
    const paths = run('depthportrait', plain(), { ...base, indexEvery: 3, indexPenSlot: 2, coastPenSlot: 1 });
    const idx = paths.filter((p) => p.meta.role === 'index');
    expect(idx.length).toBeGreaterThan(0);
    expect(idx.every((p) => p.meta.penId === 'pB' && (p.meta.level + 1) % 3 === 0)).toBe(true);
    expect(paths.filter((p) => p.meta.role === 'coast').every((p) => p.meta.penId === 'pA')).toBe(true);
    expect(paths.filter((p) => !p.meta.role).every((p) => !p.meta.penId)).toBe(true);
  });
  test('photo source follows brightness, no depth map gives a note, photo relief mixes darkness in', () => {
    const t = tone(discImage(96, 96));
    const photo = run('depthportrait', t, { source: 'photo', levels: 6, seaLevel: 0.05 });
    expect(photo.length).toBeGreaterThan(0);
    const none = run('depthportrait', t, { levels: 6, seaLevel: 0.05 });
    expect(none.notes.map((n) => n.control)).toContain('Depth Map');
    const flat = dataUrl(makePng(8, 8, 16, 0, () => 40000));
    const noMix = run('depthportrait', t, { depthPng: flat, levels: 6, seaLevel: 0.05, reliefMix: 0 });
    const mix = run('depthportrait', t, { depthPng: flat, levels: 6, seaLevel: 0.05, reliefMix: 1 });
    expect(noMix.filter((p) => !p.meta.role).length).toBe(0); // a flat map has no relief
    expect(mix.filter((p) => !p.meta.role).length).toBeGreaterThan(0);
  });
  test('shadow contours add extra lines in the darks, kept the pen clamp from the height lines', () => {
    const t = tone(gradientImage(96, 64));
    const o = { depthPng: coneUrl, levels: 4, seaLevel: 0.02 };
    const off = run('depthportrait', t, { ...o, shadowLines: 0 });
    const on = run('depthportrait', t, { ...o, shadowLines: 4, shadowTone: 0.5 });
    expect(on.filter((p) => p.meta.role === 'shadow').length).toBeGreaterThan(0);
    expect(off.filter((p) => p.meta.role === 'shadow').length).toBe(0);
    const height = on.filter((p) => p.meta.role !== 'shadow'); const sh = on.filter((p) => p.meta.role === 'shadow');
    const minGap = V.ToneStyles.minGapMm(PEN);
    let worst = Infinity;
    for (const s of sh) for (const q of s) for (const h of height) for (const r of h) worst = Math.min(worst, Math.hypot(q.x - r.x, q.y - r.y));
    expect(worst).toBeGreaterThan(minGap * 0.5);
  });
  test('Draw Coastline off removes the coast line', () => {
    const paths = run('depthportrait', plain(), { ...base, coastline: false });
    expect(paths.some((p) => p.meta.role === 'coast')).toBe(false);
  });
});

describe('dithermarks', () => {
  const minGap = () => V.ToneStyles.minGapMm(PEN);
  const centre = (p) => { const xs = p.map((q) => q.x); const ys = p.map((q) => q.y); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; };

  test.each(['ordered', 'diffusion', 'sized'])('mode %s: registered, deterministic, in the rectangle, darker side has more ink', (mode) => {
    expect(V.ToneStyles.list()).toContain('dithermarks');
    const a = run('dithermarks', tone(), { mode });
    expect(a.length).toBeGreaterThan(20);
    expect(sig(a)).toBe(sig(run('dithermarks', tone(), { mode })));
    for (const q of allPts(a)) { expect(q.x).toBeGreaterThanOrEqual(10 - 1e-6); expect(q.x).toBeLessThanOrEqual(10 + W + 1e-6); }
    if (mode === 'sized') return; // every cell is marked; the size test below covers tone response
    const left = a.filter((p) => centre(p).x < 10 + W / 3).length; const right = a.filter((p) => centre(p).x > 10 + (2 * W) / 3).length;
    expect(left).toBeGreaterThan(right * 1.5);
  });
  test('one mark per cell: no two mark centres share a cell and all keep the pen clamp apart', () => {
    for (const mode of ['ordered', 'diffusion', 'sized']) {
      const a = run('dithermarks', tone(), { mode, mark: 'circle', cellMm: 2.4, markMm: 3 });
      const cs = a.filter((p, i) => i === a.findIndex((q) => q.meta.cx === p.meta.cx && q.meta.cy === p.meta.cy)).map((p) => ({ x: p.meta.cx, y: p.meta.cy }));
      let worst = Infinity;
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) worst = Math.min(worst, Math.hypot(cs[i].x - cs[j].x, cs[i].y - cs[j].y));
      expect(worst).toBeGreaterThanOrEqual(2.4 - 1e-6);
      // marks clamp to cell - gap, so the circles themselves keep the gap
      const width = Math.max(...a.map((p) => Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x))));
      expect(width).toBeLessThanOrEqual(2.4 - minGap() + 1e-6);
    }
  });
  test('glyph shapes', () => {
    const mk = (mark, extra = {}) => run('dithermarks', tone(), { mode: 'sized', mark, cellMm: 4, markMm: 3, ...extra });
    const count = (mark) => mk(mark).length;
    const circles = mk('circle'); expect(circles.every(isClosed) && circles[0].length > 8).toBe(true);
    const squares = mk('square'); expect(squares.every((p) => isClosed(p) && p.length === 5)).toBe(true);
    // circles are circle primitives downstream (engine transform, SVG export), so they carry their radius
    expect(circles.every((p) => p.meta.kind === 'circle' && p.meta.r > 0 && Math.abs(Math.hypot(p[0].x - p.meta.cx, p[0].y - p.meta.cy) - p.meta.r) < 1e-9)).toBe(true);
    // a dot is a pen tap: a 0.1 mm tick, not a zero-length stroke (the SVG export drops those)
    const dots = mk('dot'); expect(dots.every((p) => p.length === 2 && Math.abs(Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) - 0.1) < 1e-9)).toBe(true);
    const lines = mk('line'); expect(lines.every((p) => p.length === 2)).toBe(true);
    expect(count('x')).toBe(2 * lines.length); expect(count('plus')).toBe(2 * lines.length);
    const a0 = mk('line', { markAngleDeg: 0 })[0]; expect(Math.abs(a0[1].y - a0[0].y)).toBeLessThan(1e-9);
  });
  test('sized mode: bigger marks where it is darker', () => {
    const a = run('dithermarks', tone(), { mode: 'sized', mark: 'square', cellMm: 4, markMm: 3, minMarkMm: 0.4 });
    const size = (p) => Math.abs(p[1].x - p[0].x);
    const left = a.filter((p) => centre(p).x < 10 + W / 3); const right = a.filter((p) => centre(p).x > 10 + (2 * W) / 3);
    const avg = (l) => l.reduce((s, p) => s + size(p), 0) / l.length;
    expect(avg(left)).toBeGreaterThan(avg(right) * 1.2);
  });
  test('plots row by row, serpentine', () => {
    const a = run('dithermarks', tone(), { mode: 'ordered', mark: 'dot', cellMm: 3 });
    const ys = a.map((p) => Math.round(p[0].y * 1000));
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
    const rowOf = (y) => y; const rows = new Map();
    a.forEach((p) => { const k = rowOf(Math.round(p[0].y * 1000)); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(p[0].x); });
    const lists = [...rows.values()].filter((l) => l.length > 3);
    expect(lists[0][1]).toBeGreaterThan(lists[0][0]);
    expect(lists[1][1]).toBeLessThan(lists[1][0]);
  });
  test('white picture gives no marks; mark cap names Cell Size', () => {
    expect(run('dithermarks', plain(), { mode: 'sized' }).length).toBe(0);
    const capped = run('dithermarks', tone(discImage(64, 64)), { cellMm: 0.5, maxMarks: 200, mode: 'sized' });
    expect(capped.notes.map((n) => n.control)).toContain('Cell Size');
    expect(capped.length).toBeLessThanOrEqual(200 * 2);
  });
  test('ordered threshold gives about tone x cells marks', () => {
    const grey = V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).map((v, i) => (i % 4 === 3 ? 255 : 128)) }, { x0: 0, y0: 0, widthMm: 48, heightMm: 48, cellSizeMm: 0.5 });
    const a = run('dithermarks', grey, { mode: 'ordered', mark: 'dot', cellMm: 3 });
    const frac = a.length / 256;
    expect(frac).toBeGreaterThan(0.4); expect(frac).toBeLessThan(0.6);
    const d = run('dithermarks', grey, { mode: 'diffusion', mark: 'dot', cellMm: 3 });
    expect(d.length / 256).toBeGreaterThan(0.4); expect(d.length / 256).toBeLessThan(0.6);
  });
});
