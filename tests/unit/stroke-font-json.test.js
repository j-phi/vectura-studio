/*
 * Polyline JSON single-stroke font import / export (docs/stroke-font-json.md).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Stroke font JSON import / export', () => {
  let runtime; let V; let SF; let J;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura; SF = V.StrokeFont; J = V.StrokeFontJson;
  });
  afterAll(() => runtime.cleanup());

  // A tiny 10-unit-cap grid font, y-up, baseline 0 (like most font editors).
  const mini = (over = {}) => Object.assign({
    format: 'vectura-stroke-font', version: 1, id: 'Mini Grid', label: 'Mini Grid', yAxis: 'up',
    metrics: { capHeight: 10, baseline: 0, xHeight: 6, descender: 3 },
    glyphs: {
      ' ': { advance: 4, strokes: [] },
      'L': { advance: 6, strokes: [[[1, 10], [1, 0], [5, 0]]] },
      'o': { advance: 6, strokes: [[[3, 3], [5, 6], [3, 6], [1, 3], [3, 0], [5, 3]]], curves: [1] },
    },
  }, over);

  test('the module registers on Vectura', () => {
    expect(J).toBeTruthy();
    expect(J.FORMAT).toBe('vectura-stroke-font');
  });

  describe('validation (polite errors)', () => {
    test('non-JSON text', () => {
      const r = J.parse('not json {');
      expect(r.ok).toBe(false);
      expect(r.errors[0]).toMatch(/not valid JSON/);
    });
    test('wrong top-level shape', () => {
      expect(J.parse('[1,2]').ok).toBe(false);
      expect(J.parse('null').errors[0]).toMatch(/does not look like a Vectura stroke font/);
    });
    test('missing capHeight and glyphs explain what to add', () => {
      const r = J.parse(JSON.stringify({ format: 'vectura-stroke-font', metrics: {} }));
      expect(r.ok).toBe(false);
      expect(r.errors.join(' ')).toMatch(/capHeight/);
      expect(r.errors.join(' ')).toMatch(/glyphs/);
    });
    test('bad stroke points name the glyph, stroke and point', () => {
      const bad = mini({ glyphs: { A: { advance: 5, strokes: [[[0, 0], [1, 'x']]] } } });
      const r = J.parse(JSON.stringify(bad));
      expect(r.ok).toBe(false);
      expect(r.errors[0]).toMatch(/Glyph "A", stroke 1, point 2/);
    });
    test('single-point strokes and negative advances are rejected', () => {
      const r = J.parse(JSON.stringify(mini({ glyphs: { A: { advance: -1, strokes: [[[0, 0]]] } } })));
      expect(r.errors.length).toBe(2);
    });
    test('wrong format and newer version', () => {
      expect(J.parse(JSON.stringify(mini({ format: 'other' }))).errors[0]).toMatch(/format/);
      expect(J.parse(JSON.stringify(mini({ version: 9 }))).errors[0]).toMatch(/newer/);
    });
    test('alias to a missing glyph and error list is capped', () => {
      expect(J.parse(JSON.stringify(mini({ alias: { x: 'nope' } }))).errors[0]).toMatch(/Alias "x"/);
      const many = {};
      for (let i = 0; i < 30; i++) many[String.fromCharCode(65 + i)] = { advance: 'a', strokes: [] };
      const r = J.parse(JSON.stringify(mini({ glyphs: many })));
      expect(r.errors.length).toBe(9);
      expect(r.errors[8]).toMatch(/more issues/);
    });
    test('oversized input is refused', () => {
      expect(J.parse('x'.repeat(J.LIMITS.bytes + 1)).errors[0]).toMatch(/2 MB/);
    });
  });

  describe('import normalizes the grid to engine units', () => {
    test('y-up grid scales to cap 14 / baseline 14 and registers a user face', () => {
      const r = J.importFont(JSON.stringify(mini()));
      expect(r.ok).toBe(true);
      expect(r.id).toBe('ss-user-mini-grid');
      expect(SF.isFace(r.id)).toBe(true);
      expect(SF.isUserFace(r.id)).toBe(true);
      const g = SF.faceGlyph(r.id, 'L');
      // scale 1.4: (1,10)->(1.4, 0) top, (1,0)->(1.4, 14) baseline, (5,0)->(7, 14)
      expect(g.w).toBeCloseTo(8.4, 5);
      expect(g.s[0][0][0]).toBeCloseTo(1.4, 5); expect(g.s[0][0][1]).toBeCloseTo(0, 5);
      expect(g.s[0][1][1]).toBeCloseTo(14, 5);
      expect(g.s[0][2][0]).toBeCloseTo(7, 5);
      expect(SF.faceGlyph(r.id, 'o').s[0].curve).toBe(true);
      expect(SF.faceGlyph(r.id, 'L').s[0].curve).toBeUndefined();
      const m = SF.faceData(r.id).metrics;
      expect(m.xTop).toBeCloseTo(14 - 6 * 1.4, 5);
      expect(m.descent).toBeCloseTo(14 + 3 * 1.4, 5);
    });
    test('y-down grid with a non-zero baseline', () => {
      const doc = mini({ id: 'dn', yAxis: 'down', metrics: { capHeight: 7, baseline: 8 }, glyphs: { H: { advance: 5, strokes: [[[1, 1], [1, 8]]] } } });
      const r = J.importFont(JSON.stringify(doc));
      const s = SF.faceGlyph(r.id, 'H').s[0];
      expect(s[0][1]).toBeCloseTo(0, 5);   // cap top
      expect(s[1][1]).toBeCloseTo(14, 5);  // baseline
    });
    test('the imported face lays out like any pack face', () => {
      const r = J.importFont(JSON.stringify(mini()));
      const lay = SF.layout('Lo L', { font: r.id, size: 14 });
      expect(lay.paths.length).toBe(3);
      expect(lay.cells.length).toBe(4);
      expect(lay.paths[0][0].y).toBeCloseTo(0, 4);
    });
    test('the face is listed after the bundled pack, flagged user', () => {
      J.importFont(JSON.stringify(mini()));
      const list = SF.packFaces();
      // Bundled pack: 8 faces plus the 3 w4-lettering nib faces.
      expect(list.slice(0, 11).every((f) => !f.user)).toBe(true);
      expect(list.find((f) => f.id === 'ss-user-mini-grid')).toMatchObject({ user: true, label: 'Mini Grid' });
      expect(list.slice(11).every((f) => f.user)).toBe(true);
    });
  });

  describe('export', () => {
    test('a bundled face exports and re-imports with identical geometry', () => {
      const doc = J.exportFont('ss-sans');
      expect(doc.format).toBe('vectura-stroke-font');
      expect(doc.yAxis).toBe('down');
      expect(doc.metrics.capHeight).toBe(14);
      expect(Object.keys(doc.glyphs).length).toBeGreaterThan(90);
      const re = J.importFont(JSON.stringify(doc));
      expect(re.ok).toBe(true);
      expect(re.id).toBe('ss-user-sans');
      ['A', 'g', '8', '@'].forEach((ch) => {
        const a = SF.faceGlyph('ss-sans', ch); const b = SF.faceGlyph(re.id, ch);
        expect(b.w).toBeCloseTo(a.w, 3);
        expect(b.s.length).toBe(a.s.length);
        b.s.forEach((st, i) => {
          expect(!!st.curve).toBe(!!a.s[i].curve);
          st.forEach((pt, k) => { expect(pt[0]).toBeCloseTo(a.s[i][k][0], 2); expect(pt[1]).toBeCloseTo(a.s[i][k][1], 2); });
        });
      });
    });
    test('the built-in Vectura face exports its glyph table and curve flags', () => {
      const doc = J.exportFont('vectura');
      expect(doc.glyphs.A.strokes.length).toBe(2);
      expect(doc.glyphs.O.curves).toEqual([1]);
      expect(J.validate(doc).ok).toBe(true);
    });
    test('dingbats export keeps aliases and validates', () => {
      const doc = J.exportFont('ss-dingbats');
      expect(doc.alias['-']).toBe('─');
      expect(J.validate(doc).ok).toBe(true);
    });
  });

  describe('project portability', () => {
    test('ensure() re-registers a face from the layer-stored source', () => {
      const r = J.importFont(JSON.stringify(mini({ id: 'Portable' })));
      SF.unregisterFace(r.id);
      expect(SF.isFace(r.id)).toBe(false);
      expect(J.ensure(r.id, r.source)).toBe(true);
      expect(SF.isFace(r.id)).toBe(true);
    });
    test('the text algorithm restores an imported face from params.customFontData', () => {
      const r = J.importFont(JSON.stringify(mini({ id: 'Persist' })));
      SF.unregisterFace(r.id);
      const out = V.AlgorithmRegistry.text.generate(
        Object.assign({}, V.ALGO_DEFAULTS.text, { text: 'L', font: r.id, customFontData: r.source, fontSize: 14 }),
        null, null, { width: 200, height: 200, penWidth: 0.35 },
      );
      expect(SF.isFace(r.id)).toBe(true);
      expect(out.length).toBeGreaterThan(0);
    });
    test('ensure() ignores ids it does not own and sources with a different id', () => {
      expect(J.ensure('ss-sans', null)).toBe(false);
      expect(J.ensure('ss-user-ghost', null)).toBe(false);
      const r = J.parse(JSON.stringify(mini({ id: 'Other' })));
      expect(J.ensure('ss-user-ghost2', r.source)).toBe(false);
    });
  describe('review fixes', () => {
    const withL = (id, adv) => mini({ id, label: id, glyphs: { 'L': { advance: adv, strokes: [[[1, 10], [1, 0], [5, 0]]] } } });
    test('two different fonts with the same name keep separate faces; re-import does not change the first', () => {
      const a = J.importFont(JSON.stringify(withL('Twin Font', 6)));
      const b = J.importFont(JSON.stringify(withL('Twin Font', 9)));
      expect(a.ok && b.ok).toBe(true);
      expect(b.id).not.toBe(a.id);
      expect(SF.faceData(a.id).glyphs.L.w).not.toBe(SF.faceData(b.id).glyphs.L.w);
      // The same file again is idempotent.
      expect(J.importFont(JSON.stringify(withL('Twin Font', 6))).id).toBe(a.id);
    });
    test('ensure() puts a layer\'s own source back when its id now holds a different font', () => {
      const a = J.importFont(JSON.stringify(withL('Clash', 6)));
      const other = J.parse(JSON.stringify(withL('Clash', 9)));
      expect(J.ensure(a.id, other.source)).toBe(true);
      expect(SF.faceData(a.id).glyphs.L.w).toBe(SF.faceData(J.importFont(JSON.stringify(withL('Clash', 9))).id).glyphs.L.w);
      expect(J.ensure(a.id, a.source)).toBe(true);
      expect(SF.faceData(a.id).source.glyphs.L.advance).toBe(6);
    });
    test('capHeight must be a bounded scale (1e-320 would give NaN coordinates)', () => {
      ['1e-320', 1e-9, 1e300].forEach((c) => {
        const bad = mini(); bad.metrics.capHeight = typeof c === 'string' ? Number(c) : c;
        const v = J.validate(bad);
        expect(v.ok, String(c)).toBe(false);
        expect(v.errors.join(' ')).toMatch(/capHeight/);
      });
      const huge = mini(); huge.glyphs.L.advance = 1e308;
      expect(J.validate(huge).ok).toBe(false);
      expect(J.validate(mini()).ok).toBe(true);
    });
  });
  });
});
