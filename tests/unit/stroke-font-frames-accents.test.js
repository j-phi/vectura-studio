/*
 * w2-lettering items 2 + 3: box-drawing / dingbat frames and composed Latin-1 accents.
 *
 * Contract:
 *   - the dingbats face carries light, heavy and double box glyphs (lines, corners,
 *     tees, crosses) whose arms meet at identical edge points so boxes join, both
 *     across a row (advance = 10 units) and down a column (default line height);
 *   - box-drawing characters and geometric dingbats resolve in every stroke face
 *     (and the built-in face) by falling back to the dingbats face;
 *   - Latin-1 accented letters are composed from the base glyph + a mark placed by
 *     the base glyph's own bounds, for every face, with the base advance.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FACE_IDS = ['ss-sans', 'ss-smallcaps', 'ss-serif', 'ss-comic', 'ss-arch', 'ss-cursive', 'ss-ocr'];
const ALL = FACE_IDS.concat(['sans']); // 'sans' = the built-in Vectura face
const LIGHT = { h: '─', v: '│', tl: '┌', tr: '┐', bl: '└', br: '┘', tR: '├', tL: '┤', tD: '┬', tU: '┴', x: '┼' };
const HEAVY = { h: '━', v: '┃', tl: '┏', tr: '┓', bl: '┗', br: '┛', tR: '┣', tL: '┫', tD: '┳', tU: '┻', x: '╋' };
const DOUBLE = { h: '═', v: '║', tl: '╔', tr: '╗', bl: '╚', br: '╝', tR: '╠', tL: '╣', tD: '╦', tU: '╩', x: '╬' };
const SETS = { light: LIGHT, heavy: HEAVY, double: DOUBLE };
const W = 10; const TOP = -2.8; const BOT = 16.8;

describe('frames + accents', () => {
  let runtime; let SF;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); SF = runtime.window.Vectura.StrokeFont; });
  afterAll(() => runtime.cleanup());

  const pts = (g) => g.s.reduce((a, s) => a.concat(s), []);
  const edge = (g, side) => {
    const r = pts(g).filter((p) => (side === 'l' ? p[0] === 0 : side === 'r' ? p[0] === W : side === 't' ? p[1] === TOP : p[1] === BOT));
    return r.map((p) => (side === 'l' || side === 'r' ? p[1] : p[0])).sort((a, b) => a - b)
      .filter((v, i, a) => i === 0 || Math.abs(v - a[i - 1]) > 1e-6);
  };
  const dg = (ch) => SF.faceGlyph('ss-dingbats', ch);

  describe('box drawing set', () => {
    test.each(Object.keys(SETS))('%s: all eleven glyphs exist with advance 10', (name) => {
      Object.values(SETS[name]).forEach((ch) => {
        const g = dg(ch);
        expect(g && g.s.length).toBeGreaterThan(0);
        expect(g.w).toBe(W);
      });
    });

    test.each(Object.keys(SETS))('%s: arms meet at the same edge points as the straight lines', (name) => {
      const S = SETS[name];
      const hL = edge(dg(S.h), 'l'); const hR = edge(dg(S.h), 'r');
      const vT = edge(dg(S.v), 't'); const vB = edge(dg(S.v), 'b');
      expect(hL.length).toBe(name === 'light' ? 1 : 2);
      // left arm present on: tr br tL tD tU x h
      ['tr', 'br', 'tL', 'tD', 'tU', 'x', 'h'].forEach((k) => expect(edge(dg(S[k]), 'l')).toEqual(hL));
      // right arm: tl bl tR tD tU x h
      ['tl', 'bl', 'tR', 'tD', 'tU', 'x', 'h'].forEach((k) => expect(edge(dg(S[k]), 'r')).toEqual(hR));
      // down arm: tl tr tR tL tD x v
      ['tl', 'tr', 'tR', 'tL', 'tD', 'x', 'v'].forEach((k) => expect(edge(dg(S[k]), 'b')).toEqual(vB));
      // up arm: bl br tR tL tU x v
      ['bl', 'br', 'tR', 'tL', 'tU', 'x', 'v'].forEach((k) => expect(edge(dg(S[k]), 't')).toEqual(vT));
      // arms that are absent must not reach the edge
      expect(edge(dg(S.tl), 'l')).toEqual([]);
      expect(edge(dg(S.tl), 't')).toEqual([]);
      expect(edge(dg(S.bl), 'b')).toEqual([]);
    });

    test('heavy lines sit closer than double lines; light is a single stroke', () => {
      expect(edge(dg(LIGHT.h), 'l').length).toBe(1);
      const hv = edge(dg(HEAVY.h), 'l'); const db = edge(dg(DOUBLE.h), 'l');
      expect(hv[1] - hv[0]).toBeGreaterThan(0.5);
      expect(hv[1] - hv[0]).toBeLessThan(db[1] - db[0]);
    });

    test('a laid-out box has no gaps: row advance equals the glyph width and rows stack at the default line height', () => {
      const out = SF.layout('┌─┐\n│ │\n└─┘', { size: 14, font: 'ss-dingbats' });
      const adv = out.cells.filter((c) => !c.isSpace && c.lineIndex === 0).map((c) => c.x1 - c.x0);
      adv.forEach((a) => expect(a).toBeCloseTo(W, 6));
      const yMaxRow0 = Math.max(...out.paths.filter((_, i) => out.meta[i].lineIndex === 0).flat().map((p) => p.y));
      const yMinRow1 = Math.min(...out.paths.filter((_, i) => out.meta[i].lineIndex === 1).flat().map((p) => p.y));
      expect(yMinRow1).toBeCloseTo(yMaxRow0, 6);
    });

    test.each(ALL)('%s: box characters fall back to the dingbats glyphs', (id) => {
      const a = SF.layout('┌─┐╔╗┣╋', { size: 14, font: id });
      const b = SF.layout('┌─┐╔╗┣╋', { size: 14, font: 'ss-dingbats' });
      expect(a.paths.length).toBe(b.paths.length);
      expect(a.paths.length).toBeGreaterThan(6);
      a.paths.forEach((p, i) => p.forEach((pt, k) => { expect(pt.x).toBeCloseTo(b.paths[i][k].x, 6); expect(pt.y).toBeCloseTo(b.paths[i][k].y, 6); }));
    });
  });

  describe('geometric dingbats', () => {
    const SHAPES = '□■△▲▽▼◇◆○●☆★✓✗←→↑↓'.split('');
    test.each(SHAPES)('%s resolves in the dingbats face and in the text faces', (ch) => {
      expect(dg(ch) && dg(ch).s.length).toBeGreaterThan(0);
      expect(SF.layout(ch, { size: 14, font: 'ss-sans' }).paths.length).toBeGreaterThan(0);
    });
    test('filled shapes differ from outlines (extra strokes)', () => {
      expect(dg('■').s.length).toBeGreaterThan(dg('□').s.length);
      expect(dg('●').s.length).toBeGreaterThan(dg('○').s.length);
    });
    test('curves stay flagged smooth', () => {
      expect(dg('○').s.every((s) => s.curve === true)).toBe(true);
    });
  });

  describe('accent composition', () => {
    const LATIN1 = {
      'À': ['A', 'grave'], 'Á': ['A', 'acute'], 'Â': ['A', 'circ'], 'Ã': ['A', 'tilde'], 'Ä': ['A', 'diaer'], 'Å': ['A', 'ring'], 'Ç': ['C', 'cedil'],
      'È': ['E', 'grave'], 'É': ['E', 'acute'], 'Ê': ['E', 'circ'], 'Ë': ['E', 'diaer'], 'Ì': ['I', 'grave'], 'Í': ['I', 'acute'], 'Î': ['I', 'circ'], 'Ï': ['I', 'diaer'],
      'Ñ': ['N', 'tilde'], 'Ò': ['O', 'grave'], 'Ó': ['O', 'acute'], 'Ô': ['O', 'circ'], 'Õ': ['O', 'tilde'], 'Ö': ['O', 'diaer'],
      'Ù': ['U', 'grave'], 'Ú': ['U', 'acute'], 'Û': ['U', 'circ'], 'Ü': ['U', 'diaer'], 'Ý': ['Y', 'acute'],
      'à': ['a', 'grave'], 'á': ['a', 'acute'], 'â': ['a', 'circ'], 'ã': ['a', 'tilde'], 'ä': ['a', 'diaer'], 'å': ['a', 'ring'], 'ç': ['c', 'cedil'],
      'è': ['e', 'grave'], 'é': ['e', 'acute'], 'ê': ['e', 'circ'], 'ë': ['e', 'diaer'], 'ì': ['i', 'grave'], 'í': ['i', 'acute'], 'î': ['i', 'circ'], 'ï': ['i', 'diaer'],
      'ñ': ['n', 'tilde'], 'ò': ['o', 'grave'], 'ó': ['o', 'acute'], 'ô': ['o', 'circ'], 'õ': ['o', 'tilde'], 'ö': ['o', 'diaer'],
      'ù': ['u', 'grave'], 'ú': ['u', 'acute'], 'û': ['u', 'circ'], 'ü': ['u', 'diaer'], 'ý': ['y', 'acute'], 'ÿ': ['y', 'diaer'],
    };
    const lay = (ch, id) => SF.layout(ch, { size: 14, font: id });
    const minY = (o) => Math.min(...o.paths.flat().map((p) => p.y));
    const maxY = (o) => Math.max(...o.paths.flat().map((p) => p.y));

    test.each(ALL)('%s: every Latin-1 accented letter composes with the base advance, a mark above (or below for cedilla) and finite points', (id) => {
      Object.keys(LATIN1).forEach((ch) => {
        const [base, mark] = LATIN1[ch];
        const o = lay(ch, id); const b = lay(base, id);
        expect(o.paths.length).toBeGreaterThan(0);
        o.paths.flat().forEach((p) => { expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true); });
        expect(o.cells[0].advance).toBeCloseTo(b.cells[0].advance, 6);
        if (mark === 'cedil') { expect(maxY(o)).toBeGreaterThan(maxY(b) + 0.5); }
        else if (!/^[ìíîï]$/.test(ch)) {
          expect(o.paths.length).toBeGreaterThan(b.paths.length);
          expect(minY(o)).toBeLessThan(minY(b) - 1);
        } else { expect(o.paths.length).toBeGreaterThanOrEqual(b.paths.length); expect(minY(o)).toBeLessThan(6); }
      });
    });

    test.each(ALL)('%s: marks stay separated from the letter (gap above the base top)', (id) => {
      ['É', 'Ä', 'Å', 'Ã', 'é', 'ö', 'ñ', 'ü'].forEach((ch) => {
        const [base] = LATIN1[ch];
        const b = lay(base, id); const o = lay(ch, id);
        const baseTop = minY(b);
        const baseOnly = new Set(b.paths.map((p) => JSON.stringify(p)));
        const markPaths = o.paths.filter((p) => !baseOnly.has(JSON.stringify(p)));
        expect(markPaths.length).toBeGreaterThan(0);
        markPaths.forEach((p) => p.forEach((pt) => expect(pt.y).toBeLessThanOrEqual(baseTop - 0.2 + 1e-9)));
      });
    });

    test('lowercase i composes onto a dotless stem (no leftover dot under the mark)', () => {
      ['ss-sans', 'sans'].forEach((id) => {
        const i = lay('i', id); const ii = lay('ï', id); const iac = lay('í', id);
        expect(ii.paths.length).toBe(i.paths.length - 1 + 2);
        expect(iac.paths.length).toBe(i.paths.length - 1 + 1);
      });
    });

    test('different marks give different geometry and accents sit centred on the base', () => {
      const e = lay('É', 'ss-sans'); const g = lay('È', 'ss-sans');
      expect(JSON.stringify(e.paths)).not.toBe(JSON.stringify(g.paths));
      const b = lay('E', 'ss-sans');
      const markPath = e.paths.find((p) => !b.paths.some((q) => JSON.stringify(q) === JSON.stringify(p)));
      const cx = markPath.reduce((a, p) => a + p.x, 0) / markPath.length;
      const bx = b.paths.flat();
      const mid = (Math.min(...bx.map((p) => p.x)) + Math.max(...bx.map((p) => p.x))) / 2;
      expect(Math.abs(cx - mid)).toBeLessThan(2.5);
    });

    test('tilde and ring are smooth curves, circumflex and acute are straight', () => {
      const flags = (ch) => { const o = lay(ch, 'ss-sans'); const b = lay(ch.normalize('NFD')[0], 'ss-sans'); return o.meta.slice(b.meta.length).map((m) => m.curve); };
      expect(flags('Ã').every(Boolean)).toBe(true);
      expect(flags('Å').every(Boolean)).toBe(true);
      expect(flags('Á').some(Boolean)).toBe(false);
      expect(flags('Â').some(Boolean)).toBe(false);
    });

    test('a face that supplies its own glyph for the character wins over composition', () => {
      const V = runtime.window.Vectura;
      V.StrokeFont.registerFace({ id: 'ss-user-own-e', label: 'Own', glyphs: { E: { w: 8, s: [[0, 0, 0, 14]], c: [0] }, 'É': { w: 8, s: [[1, 1, 1, 13]], c: [0] } } });
      const g = SF.faceGlyph('ss-user-own-e', 'É');
      expect(g.s.length).toBe(1);
      expect(g.s[0][0][0]).toBe(1);
      V.StrokeFont.unregisterFace('ss-user-own-e');
    });
  });
});
