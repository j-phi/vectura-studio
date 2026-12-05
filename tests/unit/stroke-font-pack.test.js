/*
 * Single-stroke font pack (src/core/text/fonts) + synthetic bold / italic /
 * monospace / vertical-align for stroke text.
 *
 * Contract:
 *   - 8 faces register on Vectura.StrokeFontData and are listed by
 *     StrokeFont.packFaces(); seven text faces cover printable ASCII 32-126, the
 *     dingbats face carries the box-drawing set + ornaments (+ ASCII aliases);
 *   - glyph data is valid: finite points, inside the face metrics, curve strokes
 *     densely sampled (no jagged polygonal curves);
 *   - bold duplicates every stroke at +offset x (default one pen width) and widens
 *     the advance; italic shears about the baseline by tan(angle) and REPLACES the
 *     face's own slant; monospace gives all glyphs one advance cell; vertical
 *     anchors resolve the five alignment lines;
 *   - with every new option at its default the historical output is unchanged.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FACE_IDS = ['ss-sans', 'ss-smallcaps', 'ss-serif', 'ss-comic', 'ss-arch', 'ss-cursive', 'ss-ocr', 'ss-dingbats', 'ss-textura', 'ss-blackletter', 'ss-rotunda']; // w4-lettering appends the nib faces
const TEXT_FACES = FACE_IDS.filter((id) => id !== 'ss-dingbats');
const BOX = '─│┌┐└┘├┤┬┴┼═║╔╗╚╝'.split('');

describe('Single-stroke font pack', () => {
  let runtime; let V; let SF;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    SF = V.StrokeFont;
  });
  afterAll(() => runtime.cleanup());

  const ascii = () => { const a = []; for (let c = 32; c <= 126; c++) a.push(String.fromCharCode(c)); return a; };

  describe('face registry + glyph data validity', () => {
    test('all eleven faces register, in picker order, with labels', () => {
      const faces = SF.packFaces();
      expect(faces.map((f) => f.id)).toEqual(FACE_IDS);
      expect(faces.map((f) => f.label)).toEqual(['Sans', 'Small Caps', 'Serif', 'Comic Block', 'Architectural Hand', 'Cursive', 'OCR', 'Geometric Dingbats', 'Textura (Gothic)', 'Blackletter', 'Rotunda']);
      faces.forEach((f) => { expect(f.group).toBe('Single-stroke'); expect(SF.isFace(f.id)).toBe(true); });
      expect(SF.isFace('sans')).toBe(false);
    });

    test.each(TEXT_FACES)('%s covers printable ASCII 32-126', (id) => {
      const missing = ascii().filter((ch) => !SF.faceGlyph(id, ch));
      expect(missing).toEqual([]);
    });

    test('dingbats carries the box-drawing set, ornaments and ASCII aliases', () => {
      BOX.forEach((ch) => { const g = SF.faceGlyph('ss-dingbats', ch); expect(g).toBeTruthy(); expect(g.s.length).toBeGreaterThan(0); });
      const data = SF.faceData('ss-dingbats');
      const orn = Object.keys(data.glyphs).filter((k) => k.indexOf('orn-') === 0);
      expect(orn.length).toBeGreaterThanOrEqual(12);
      // keyboard aliases resolve to real glyphs
      ['a', 'L', '-', '|', '=', '5', '['].forEach((ch) => expect(SF.faceGlyph('ss-dingbats', ch).s.length).toBeGreaterThan(0));
    });

    test.each(FACE_IDS)('%s: every point finite, inside metrics; metrics sane', (id) => {
      const data = SF.faceData(id);
      const m = data.metrics;
      expect(m.cap).toBe(14);
      expect(m.baseline).toBe(14);
      expect(m.yMin).toBeGreaterThanOrEqual(-3.5);
      expect(m.yMax).toBeLessThanOrEqual(22);
      expect(m.mono).toBeGreaterThan(4);
      Object.keys(data.glyphs).forEach((ch) => {
        const g = data.glyphs[ch];
        expect(Number.isFinite(g.w) && g.w > 0).toBe(true);
        expect(Array.isArray(g.s)).toBe(true);
        if (g.c) expect(g.c.length).toBe(g.s.length);
        g.s.forEach((flat) => {
          expect(flat.length % 2).toBe(0);
          expect(flat.length).toBeGreaterThanOrEqual(4);
          for (let i = 0; i < flat.length; i += 2) {
            const x = flat[i]; const y = flat[i + 1];
            expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
            expect(y).toBeGreaterThanOrEqual(m.yMin - 1e-6);
            expect(y).toBeLessThanOrEqual(m.yMax + 1e-6);
            // script descender tails may swing a little left of the entry point so the
            // baseline connectors stay at x = 0 / x = w; nothing may overhang right.
            expect(x).toBeGreaterThanOrEqual(id === 'ss-cursive' ? -2 : -0.01);
            expect(x).toBeLessThanOrEqual(g.w + 0.01);
          }
        });
      });
    });

    test.each(FACE_IDS)('%s: curve strokes are densely sampled and carry no jagged corners', (id) => {
      const data = SF.faceData(id);
      let curves = 0;
      Object.keys(data.glyphs).forEach((ch) => {
        const g = data.glyphs[ch];
        (g.c || []).forEach((flag, si) => {
          if (!flag) return;
          curves += 1;
          const f = g.s[si];
          let corners = 0;
          for (let i = 2; i + 1 < f.length - 2; i += 2) {
            const ax = f[i] - f[i - 2]; const ay = f[i + 1] - f[i - 1];
            const bx = f[i + 2] - f[i]; const by = f[i + 3] - f[i + 1];
            const la = Math.hypot(ax, ay); const lb = Math.hypot(bx, by);
            if (la < 1e-6 || lb < 1e-6) continue;
            // a "short" curve segment must not turn sharply (polygonal faceting)
            if (la < 1.3 && lb < 1.3) {
              const cos = (ax * bx + ay * by) / (la * lb);
              if (cos < Math.cos((55 * Math.PI) / 180)) corners += 1;
            }
          }
          // tight script hairpins (u/w/y tops) are the only allowed sharp turns
          expect(corners).toBeLessThanOrEqual(3);
        });
      });
      expect(curves).toBeGreaterThan(5);
    });

    test.each(FACE_IDS)('%s: layout emits finite geometry and flags curve strokes', (id) => {
      const text = id === 'ss-dingbats' ? 'abc ┌─┐' : 'Hamburgefonts 0123 &?';
      const out = SF.layout(text, { size: 14, font: id });
      expect(out.paths.length).toBeGreaterThan(3);
      expect(out.meta.length).toBe(out.paths.length);
      out.paths.forEach((p) => p.forEach((pt) => { expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true); }));
      expect(out.meta.some((m) => m.curve === true)).toBe(true);
    });

    test('unknown characters fall back to a blank advance and never throw', () => {
      expect(() => SF.layout('中\u{1F600}', { size: 14, font: 'ss-sans' })).not.toThrow();
    });
  });

  describe('synthetic bold', () => {
    const lay = (opt) => SF.layout('HO', Object.assign({ size: 14, font: 'ss-sans' }, opt));

    test('duplicates every stroke at +offset x (the copy is the original shifted)', () => {
      const plain = lay({});
      const bold = lay({ bold: true, boldOffset: 0.6 });
      expect(bold.paths.length).toBe(plain.paths.length * 2);
      // paths come in (original, copy) pairs; the copy equals the original + 0.6 in x
      for (let i = 0; i < bold.paths.length; i += 2) {
        const a = bold.paths[i]; const b = bold.paths[i + 1];
        expect(b.length).toBe(a.length);
        a.forEach((pt, k) => { expect(b[k].x - pt.x).toBeCloseTo(0.6, 9); expect(b[k].y).toBeCloseTo(pt.y, 9); });
      }
      expect(bold.meta.length).toBe(bold.paths.length);
    });

    test('default offset is one pen width and widens the advance by that amount', () => {
      const plain = lay({});
      const bold = lay({ bold: true, penWidth: 0.45 });
      expect(bold.paths[1][0].x - bold.paths[0][0].x).toBeCloseTo(0.45, 9);
      expect(bold.cells[1].x0 - plain.cells[1].x0).toBeCloseTo(0.45, 9);
    });

    test('off by default: unchanged path count', () => {
      expect(lay({ bold: false, boldOffset: 3 }).paths.length).toBe(lay({}).paths.length);
    });
  });

  describe('synthetic italic', () => {
    const topX = (out) => { let best = null; out.paths.forEach((p) => p.forEach((pt) => { if (!best || pt.y < best.y) best = pt; })); return best; };
    const baseX = (out) => { let best = null; out.paths.forEach((p) => p.forEach((pt) => { if (!best || pt.y > best.y) best = pt; })); return best; };

    test('shears about the baseline by tan(angle): baseline fixed, cap top shifts', () => {
      const plain = SF.layout('I', { size: 14, font: 'ss-sans' });
      const ital = SF.layout('I', { size: 14, font: 'ss-sans', italic: true, italicAngle: 20 });
      expect(baseX(ital).x).toBeCloseTo(baseX(plain).x, 6);
      const dx = topX(ital).x - topX(plain).x;
      expect(dx).toBeCloseTo(Math.tan((20 * Math.PI) / 180) * (baseX(plain).y - topX(plain).y), 6);
    });

    test('negative angle backslants; default angle equals the legacy Oblique shear', () => {
      const back = SF.layout('I', { size: 14, font: 'ss-sans', italic: true, italicAngle: -15 });
      const plain = SF.layout('I', { size: 14, font: 'ss-sans' });
      expect(topX(back).x).toBeLessThan(topX(plain).x);
      const synth = SF.layout('Hg', { size: 14, font: 'sans', italic: true });
      const legacy = SF.layout('Hg', { size: 14, font: 'italic' });
      synth.paths.forEach((p, i) => p.forEach((pt, k) => {
        expect(Math.abs(pt.x - legacy.paths[i][k].x)).toBeLessThan(0.04);
      }));
    });

    test('integrates with the existing slant styles instead of stacking on them', () => {
      const a = SF.layout('H', { size: 14, font: 'italic', italic: true, italicAngle: 10 });
      const b = SF.layout('H', { size: 14, font: 'sans', italic: true, italicAngle: 10 });
      a.paths.forEach((p, i) => p.forEach((pt, k) => { expect(pt.x).toBeCloseTo(b.paths[i][k].x, 9); }));
    });
  });

  describe('monospace', () => {
    test('every glyph gets the face mono advance (cells equal), proportional otherwise', () => {
      const prop = SF.layout('iMW.', { size: 14, font: 'ss-sans' });
      const mono = SF.layout('iMW.', { size: 14, font: 'ss-sans', monospace: true });
      const mw = SF.faceData('ss-sans').metrics.mono;
      mono.cells.forEach((c) => expect(c.advance).toBeCloseTo(mw, 6));
      expect(new Set(prop.cells.map((c) => c.advance.toFixed(3))).size).toBeGreaterThan(1);
    });

    test('scales with size and works for the built-in face', () => {
      const out = SF.layout('il', { size: 28, font: 'sans', monospace: true });
      expect(out.cells[0].advance).toBeCloseTo(out.cells[1].advance, 6);
      expect(out.cells[0].advance).toBeCloseTo(11 * 2, 6);
    });

    test('narrow glyphs centre in the cell, wide ones are squeezed inside it', () => {
      const mono = SF.layout('iW', { size: 14, font: 'ss-sans', monospace: true });
      const mw = SF.faceData('ss-sans').metrics.mono;
      mono.meta.forEach((m, i) => {
        const xs = mono.paths[i].map((p) => p.x);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(m.x0 - 1e-6);
        expect(Math.max(...xs)).toBeLessThanOrEqual(m.x0 + mw + 1e-6);
      });
    });
  });

  describe('vertical alignment anchors', () => {
    test('verticalAnchors resolves top / cap-middle / center / baseline / bottom', () => {
      const out = SF.layout('A\nB', { size: 14, font: 'ss-sans' });
      const va = SF.verticalAnchors(out.cells, 14);
      const first = out.cells[0].baselineY; const last = out.cells[out.cells.length - 1].baselineY;
      expect(va.baseline).toBeCloseTo(first, 9);
      expect(va.top).toBeCloseTo(first - 14, 9);
      expect(va['cap-middle']).toBeCloseTo(first - 7, 9);
      expect(va.bottom).toBeCloseTo(last + 5, 9);               // descender = 5 units at size 14
      expect(va.center).toBeCloseTo((first - 14 + last + 5) / 2, 9);
      expect(out.vAnchors).toEqual(va);
      expect(SF.verticalAnchors([], 14)).toBe(null);
      expect(SF.valignModes).toEqual(['auto', 'top', 'cap-middle', 'center', 'baseline', 'bottom']);
    });

    describe('text layer places the chosen line on the anchor', () => {
      const run = (extra) => {
        const bounds = { m: 0, dW: 200, dH: 200, penWidth: 0.35 };
        const params = Object.assign({ text: 'H', font: 'ss-sans', fontSize: 14, fitToFrame: false, textMode: 'point', align: 'center' }, extra);
        const paths = V.AlgorithmRegistry.text.generate(params, { nextFloat: () => 0.5 }, null, bounds);
        let minY = Infinity; let maxY = -Infinity;
        paths.forEach((p) => { if (p.meta && p.meta.isFrame) return; p.forEach((pt) => { if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y; }); });
        return { minY, maxY, cy: 100 };
      };
      test('top / cap-middle / baseline / bottom / center', () => {
        const t = run({ vAlign: 'top' });
        expect(t.minY).toBeCloseTo(100, 0);
        const c = run({ vAlign: 'cap-middle' });
        expect((c.minY + c.maxY) / 2).toBeCloseTo(100, 0);
        const b = run({ vAlign: 'baseline' });
        expect(b.maxY).toBeCloseTo(100, 0);
        const bo = run({ vAlign: 'bottom' });
        expect(bo.maxY + 5).toBeCloseTo(100, 0);
        const ce = run({ vAlign: 'center' });
        expect((ce.minY + ce.maxY + 5) / 2).toBeCloseTo(100, 0);
        // auto keeps the historical cap-middle pin in absolute mode
        const au = run({});
        expect((au.minY + au.maxY) / 2).toBeCloseTo(100, 0);
      });
    });
  });

  describe('existing documents are unchanged', () => {
    test('built-in layout is identical with every new option at its default', () => {
      ['sans', 'italic', 'condensed', 'wide', 'oblique'].forEach((font) => {
        const a = SF.layout('Hello, Wörld 42', { size: 20, font, tracking: 0.5 });
        const b = SF.layout('Hello, Wörld 42', { size: 20, font, tracking: 0.5, italic: false, bold: false, monospace: false, italicAngle: 30, boldOffset: 2 });
        expect(b.paths).toEqual(a.paths);
        expect(b.cells).toEqual(a.cells);
        expect(b.width).toBe(a.width);
      });
    });
  });
});
