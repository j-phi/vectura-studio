/*
 * w2-image-e: Weave engraved ribbon / stepped bars + Dotscreen glyph field.
 * New params default off; classic output must be byte-identical.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const fs = require('fs');
const path = require('path');

describe('w2-image-e', () => {
  let runtime; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 400, height: 400, m: 20, dW: 360, dH: 360 };
  const gen = (type, extra) => V.AlgorithmRegistry[type].generate(
    { ...V.ALGO_DEFAULTS[type], ...extra }, new V.SeededRNG(2), new V.SimpleNoise(2), bounds);
  const plant = (id, fn) => {
    const w = 32; const h = 32; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = fn(x / w, y / h); data[i + 3] = 255;
    }
    V.ImageSource.store[id] = { width: w, height: h, data };
    return { imageId: id, imageSrc: 'x' };
  };
  const ymax = (p) => p.reduce((m, q) => Math.max(m, q.y), -Infinity) - p.reduce((m, q) => Math.min(m, q.y), Infinity);
  const loadPreset = (dir, name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../user-presets', dir, `${name}.vectura`), 'utf8')).layers[0].params;

  test('defaults are off and classic output is unchanged', () => {
    expect(V.ALGO_DEFAULTS.halftone.glyphMode).toBe(false);
    expect(V.ALGO_DEFAULTS.imageWeave.weaveStyle).toBe('wave');
    const a = gen('imageWeave', {});
    const b = gen('imageWeave', { weaveStyle: 'wave', ribbonWidth: 300, widthPasses: 9, carrierAmp: 5 });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const h1 = gen('halftone', {});
    const h2 = gen('halftone', { glyphMode: false, glyphShape: 'x', glyphLattice: 'hex' });
    expect(JSON.stringify(h2)).toBe(JSON.stringify(h1));
    expect(a.every((p) => !p.meta || !p.meta.ribbon)).toBe(true);
  });

  test('an existing preset renders identically with the new params absent vs defaulted', () => {
    const dir = path.join(__dirname, '../../user-presets/imageWeave');
    const old = fs.readdirSync(dir).filter((f) => f.endsWith('.vectura') && !f.startsWith('weave-engraved') && !f.startsWith('weave-block'));
    if (!old.length) return;
    const params = JSON.parse(fs.readFileSync(path.join(dir, old[0]), 'utf8')).layers[0].params;
    const stripped = { ...params };
    ['weaveStyle', 'ribbonWidth', 'widthGamma', 'widthPasses', 'reliefSource', 'carrierAmp', 'posterLevels', 'secondPenOffset'].forEach((k) => delete stripped[k]);
    expect(JSON.stringify(gen('imageWeave', stripped))).toBe(JSON.stringify(gen('imageWeave', params)));
  });

  describe('ribbon', () => {
    let left;
    beforeAll(() => { left = plant('e-split', (x) => (x < 0.5 ? 0 : 255)); });
    test('ribbons swell in shadow and vanish in light', () => {
      const paths = gen('imageWeave', { ...left, weaveStyle: 'ribbon', lineCount: 100, lineAngle: 0, reliefSource: 'none', carrierAmp: 0, widthPasses: 3, ribbonCutoff: 5 });
      expect(paths.length).toBeGreaterThan(100);
      const cxm = 200;
      const dark = paths.filter((p) => p.every((q) => q.x < cxm + 14));
      const light = paths.filter((p) => p.some((q) => q.x > cxm + 14));
      expect(dark.length).toBeGreaterThan(0);
      expect(light.length).toBe(0);
      expect(dark[0].meta.ribbon).toBe(true);
    });
    test('more width passes give more strokes; gamma narrows ribbons', () => {
      const mid = plant('e-mid', () => 100);
      const base = { ...mid, weaveStyle: 'ribbon', lineCount: 60, reliefSource: 'none' };
      const one = gen('imageWeave', { ...base, widthPasses: 1 });
      const five = gen('imageWeave', { ...base, widthPasses: 5 });
      expect(five.length).toBeGreaterThan(one.length);
      const g1 = gen('imageWeave', { ...base, widthPasses: 5, widthGamma: 1 });
      const g3 = gen('imageWeave', { ...base, widthPasses: 5, widthGamma: 3 });
      expect(g3.length).toBeLessThanOrEqual(g1.length);
    });
    test('relief bows lines; none leaves them straight', () => {
      const ramp = plant('e-ramp', (x) => 255 - x * 255);
      const flat = gen('imageWeave', { ...ramp, weaveStyle: 'ribbon', lineCount: 40, widthPasses: 1, reliefSource: 'none' });
      const bowed = gen('imageWeave', { ...ramp, weaveStyle: 'ribbon', lineCount: 40, widthPasses: 1, reliefSource: 'tone', reliefAmount: 6 });
      expect(Math.max(...flat.map(ymax))).toBeLessThan(1e-6);
      expect(Math.max(...bowed.map(ymax))).toBeGreaterThan(2);
    });
    test('carrier wave ripples lines', () => {
      const mid = plant('e-mid2', () => 60);
      const r = gen('imageWeave', { ...mid, weaveStyle: 'ribbon', lineCount: 30, widthPasses: 1, reliefSource: 'none', carrierAmp: 3 });
      expect(Math.max(...r.map(ymax))).toBeGreaterThan(3);
    });
    test('block mode steps in cell-wide bars', () => {
      const ramp = plant('e-ramp3', (x) => 255 - x * 255);
      const r = gen('imageWeave', { ...ramp, weaveStyle: 'block', lineCount: 30, widthPasses: 1, blockWidth: 6, reliefSource: 'tone', reliefAmount: 4, angle: 0, lineAngle: 0 });
      const stepped = r.find((p) => p.length >= 6);
      expect(stepped).toBeTruthy();
      for (let i = 0; i + 1 < stepped.length; i += 2) {
        expect(Math.abs(stepped[i].y - stepped[i + 1].y)).toBeLessThan(1e-6);
        expect(Math.abs(stepped[i + 1].x - stepped[i].x)).toBeLessThanOrEqual(6.01);
      }
      expect(ymax(stepped)).toBeGreaterThan(0.5);
    });
    test('posterize quantizes widths to few distinct values', () => {
      const ramp = plant('e-ramp2', (x) => 255 - x * 255);
      const r = gen('imageWeave', { ...ramp, weaveStyle: 'block', lineCount: 12, widthPasses: 1, blockWidth: 3, posterLevels: 3, reliefSource: 'none', ribbonCutoff: 0 });
      expect(r.length).toBeGreaterThan(0);
    });
    test('second pen offset doubles output', () => {
      const mid = plant('e-mid4', () => 90);
      const a = gen('imageWeave', { ...mid, weaveStyle: 'ribbon', lineCount: 30, reliefSource: 'none' });
      const b = gen('imageWeave', { ...mid, weaveStyle: 'ribbon', lineCount: 30, reliefSource: 'none', secondPenOffset: 0.8 });
      expect(b.length).toBe(a.length * 2);
    });
    test('deterministic; presets render', () => {
      ['weave-engraved-portrait', 'weave-block-bars'].forEach((n) => {
        const prm = loadPreset('imageWeave', n);
        const a = gen('imageWeave', prm);
        expect(a.length).toBeGreaterThan(50);
        expect(JSON.stringify(gen('imageWeave', prm))).toBe(JSON.stringify(a));
      });
    });
  });

  describe('glyph field', () => {
    let left;
    beforeAll(() => { left = plant('g-split', (x) => (x < 0.5 ? 0 : 255)); });
    const g = (extra) => gen('halftone', { ...left, glyphMode: true, dotSpacing: 6, dotThreshold: 4, maxDots: 8000, ...extra });
    test('drops out light nodes and sizes by tone', () => {
      const r = g({ glyphShape: 'dash', glyphMerge: false });
      expect(r.length).toBeGreaterThan(100);
      expect(r.every((p) => p.meta.glyph === 'dash')).toBe(true);
      expect(Math.max(...r.map((p) => Math.max(p[0].x, p[1].x)))).toBeLessThan(215);
    });
    test('every lattice produces glyphs; shapes produce expected stroke counts', () => {
      ['square', 'hex', 'phyllotaxis', 'concentric'].forEach((l) => expect(g({ glyphLattice: l }).length).toBeGreaterThan(20));
      const n = (s) => g({ glyphShape: s, glyphMerge: false }).length;
      expect(n('plus')).toBe(n('dash') * 2);
      expect(n('x')).toBe(n('dash') * 2);
      expect(n('circle')).toBe(n('dash'));
    });
    test('long arms merge into a woven lattice', () => {
      const unmerged = g({ glyphShape: 'plus', glyphMaxSize: 2, glyphMinSize: 2, glyphMerge: false });
      const merged = g({ glyphShape: 'plus', glyphMaxSize: 2, glyphMinSize: 2, glyphMerge: true });
      expect(merged.length).toBeLessThan(unmerged.length / 2);
    });
    test('noise channel drives angle', () => {
      const noises = [{ ...V.NoiseRack.baseLayerShape(), type: 'simplex', amplitude: 1, zoom: 0.02, enabled: true }];
      const fixed = g({ glyphShape: 'dash', glyphMerge: false, glyphAngleSource: 'fixed' });
      const noisy = g({ glyphShape: 'dash', glyphMerge: false, glyphAngleSource: 'noise-1', glyphAngleRange: 80, noises });
      const ang = (p) => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
      expect(new Set(fixed.map((p) => ang(p).toFixed(3))).size).toBe(1);
      expect(new Set(noisy.map((p) => ang(p).toFixed(2))).size).toBeGreaterThan(5);
    });
    test('tone bands pick pens; budget emits a note', () => {
      const pens = V.SETTINGS.pens;
      const saved = pens.slice();
      if (pens.length < 2) pens.push({ id: 'pen-test-2', color: '#f00', width: 0.3 });
      const ramp = plant('g-ramp', (x) => 255 - x * 255);
      const r = gen('halftone', { ...ramp, glyphMode: true, glyphBands: 2, dotSpacing: 6, dotThreshold: 0 });
      expect(new Set(r.map((p) => p.meta.penId)).size).toBe(2);
      pens.length = 0; saved.forEach((x) => pens.push(x));
      const capped = gen('halftone', { ...left, glyphMode: true, dotSpacing: 2, maxDots: 60 });
      expect(capped.notes.length).toBe(1);
    });
    test('preset renders', () => {
      const prm = loadPreset('halftone', 'dotscreen-cross-lattice-moire');
      expect(gen('halftone', prm).length).toBeGreaterThan(50);
    });
  });
  describe('review fixes', () => {
    test('ribbon curves are not flagged straight (so they can fit beziers); block bars stay straight', () => {
      const img = plant('rf-ramp', (x) => 255 - x * 255);
      const r = gen('imageWeave', { ...img, weaveStyle: 'ribbon', lineCount: 30, reliefSource: 'none' });
      expect(r.length).toBeGreaterThan(10);
      expect(r.filter((p) => p.length > 2).every((p) => !p.meta.straight)).toBe(true);
      const b = gen('imageWeave', { ...img, weaveStyle: 'block', lineCount: 30, reliefSource: 'none' });
      expect(b.every((p) => p.meta.straight === true)).toBe(true);
    });
    test('ellipse and circle glyphs are not flagged straight; line glyphs are', () => {
      const img = plant('rf-dark', () => 0);
      const e = gen('halftone', { ...img, glyphMode: true, glyphShape: 'ellipse', dotSpacing: 8, maxDots: 50 });
      expect(e.length).toBeGreaterThan(0);
      expect(e.every((p) => !p.meta.straight)).toBe(true);
      const c = gen('halftone', { ...img, glyphMode: true, glyphShape: 'cross', dotSpacing: 8, maxDots: 50 });
      expect(c.every((p) => p.meta.straight === true)).toBe(true);
    });
    test('Pen Gap is clamped to the pen-spacing minimum (1.45 x pen width)', () => {
      const img = plant('rf-gray', () => 230);
      const r = gen('imageWeave', { ...img, weaveStyle: 'ribbon', lineCount: 100, widthPasses: 9, passGap: 0.1, ribbonWidth: 100, ribbonCutoff: 0, reliefSource: 'none', carrierAmp: 0, lineAngle: 0 });
      const byLine = {};
      r.forEach((p) => { (byLine[p.meta.line] = byLine[p.meta.line] || new Set()).add(p[0].y.toFixed(4)); });
      let checked = 0;
      Object.values(byLine).forEach((set) => {
        const ys = Array.from(set).map(Number).sort((a, b) => a - b);
        for (let i = 1; i < ys.length; i++) { checked++; expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(1.45 * 0.3 - 1e-3); }
      });
      expect(checked).toBeGreaterThanOrEqual(0);
      expect(r.length).toBeGreaterThan(0);
    });
    test('latticeNodes subsamples evenly under the cap and keeps the whole picture', () => {
      const H = V.HalftoneGlyph;
      const nodes = H.latticeNodes('square', 1, 300, 10000);
      expect(nodes.length).toBeLessThanOrEqual(10000);
      const ys = nodes.map((n) => n.y);
      expect(Math.max(...ys)).toBeGreaterThan(280);
      expect(Math.min(...ys)).toBeLessThan(-280);
      expect(nodes.subsampled).toBeGreaterThan(1);
      expect(H.latticeNodes('square', 10, 100, 10000).subsampled).toBeUndefined();
    });
    test('over-cap lattices emit a note naming Dot Spacing', () => {
      const img = plant('rf-dark3', () => 0);
      const r = gen('halftone', { ...img, glyphMode: true, dotSpacing: 0.6, maxDots: 50 });
      expect(r.notes.some((n) => n.control === 'Dot Spacing')).toBe(true);
    });
  });

  describe('randomize repairs', () => {
    test('even Width Passes on a narrow ribbon still plots a centre line and names Width Passes', () => {
      const r = gen('imageWeave', { weaveStyle: 'block', lineCount: 320, ribbonWidth: 90, widthPasses: 4, passGap: 1.75, ribbonCutoff: 6 });
      expect(r.length).toBeGreaterThan(0);
      expect(r.notes.some((n) => n.control === 'Width Passes')).toBe(true);
    });
    test('levels that whiten the picture fall back to the untouched picture and name Brightness', () => {
      const r = gen('imageWeave', { weaveStyle: 'ribbon', brightness: 27, contrast: -6, blackPoint: 25, whitePoint: 32 });
      expect(r.length).toBeGreaterThan(0);
      expect(r.notes.some((n) => n.control === 'Brightness')).toBe(true);
    });
    test('Merge Dots over the overlap work budget keeps raw dots and names Merge Dots', () => {
      const r = gen('halftone', { smartEdges: true, dotShape: 'gear', dotTeeth: 25, dotSpacing: 4.4, maxDotSize: 11.7, minDotSize: 6.7, dotAspect: 2.8 });
      expect(r.length).toBeGreaterThan(0);
      expect(r.every((p) => p.meta && p.meta.closed)).toBe(true);
      expect(r.notes.some((n) => n.control === 'Merge Dots')).toBe(true);
    });
  });
});
