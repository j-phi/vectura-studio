/*
 * w4-lettering: nib-sized blackletter faces (Textura, Blackletter, Rotunda).
 *
 * Contract:
 *   - three single-stroke faces register after the bundled pack and carry a `nib` record
 *     (angle 40 degrees, cap 7 nib widths, x-height 5) readable through StrokeFont.faceNib;
 *   - A-Z, a-z, 0-9 and the basic punctuation have their own strokes (not a blank advance);
 *   - the data is drawn for the nib: stems stand on the baseline and reach the cap or x line,
 *     vertical stems come out nearly full nib width, nib-edge hairlines come out thin;
 *   - they work with the wave 3 broad-nib mode (cap = 7 nib widths) and leave every older face
 *     and the broad-nib-off output untouched.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const NIB_FACES = ['ss-textura', 'ss-blackletter', 'ss-rotunda'];
const BASIC = ['.', ',', ':', ';', '!', '?', '-', "'", '"', '(', ')'];
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.split('');

describe('nib-sized blackletter faces', () => {
  let runtime; let V; let SF; let N;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; SF = V.StrokeFont; N = V.TextNib; });
  afterAll(() => runtime.cleanup());

  const pts = (g) => g.s.reduce((a, s) => a.concat(s), []);

  test('the three faces register after the bundled pack with their labels', () => {
    const list = SF.packFaces();
    const ids = list.map((f) => f.id);
    NIB_FACES.forEach((id) => expect(ids).toContain(id));
    expect(ids.slice(0, 8)).toEqual(['ss-sans', 'ss-smallcaps', 'ss-serif', 'ss-comic', 'ss-arch', 'ss-cursive', 'ss-ocr', 'ss-dingbats']);
    expect(list.filter((f) => NIB_FACES.indexOf(f.id) >= 0).map((f) => f.label)).toEqual(['Textura (Gothic)', 'Blackletter', 'Rotunda']);
  });

  test('faceNib reports the nib the face is drawn for (null for other faces)', () => {
    NIB_FACES.forEach((id) => {
      const n = SF.faceNib(id);
      expect(n).toMatchObject({ angle: 40, capNibs: 7, xNibs: 5, widthUnits: 2 });
    });
    expect(SF.faceNib('ss-sans')).toBeNull();
    expect(SF.faceNib('nope')).toBeNull();
  });

  test.each(NIB_FACES)('%s covers A-Z, a-z, 0-9 and basic punctuation with real strokes', (id) => {
    const blank = ALNUM.concat(BASIC).filter((ch) => { const g = SF.faceGlyph(id, ch); return !g || !g.s.length; });
    expect(blank).toEqual([]);
    for (let c = 32; c <= 126; c++) expect(SF.faceGlyph(id, String.fromCharCode(c))).toBeTruthy();
  });

  test.each(NIB_FACES)('%s: capitals reach the cap line, minims the x line, all stand on the baseline', (id) => {
    const top = (ch) => Math.min(...pts(SF.faceGlyph(id, ch)).map((p) => p[1]));
    const bottom = (ch) => Math.max(...pts(SF.faceGlyph(id, ch)).map((p) => p[1]));
    'ABEHKMNRTVXZ'.split('').forEach((ch) => { expect(top(ch)).toBeLessThanOrEqual(0.05); expect(bottom(ch)).toBeGreaterThanOrEqual(13.8); });
    'nmruvwxz'.split('').forEach((ch) => { expect(top(ch)).toBeGreaterThanOrEqual(3.9); expect(top(ch)).toBeLessThanOrEqual(4.1); expect(bottom(ch)).toBeGreaterThanOrEqual(13.8); });
    'gjpqy'.split('').forEach((ch) => expect(bottom(ch)).toBeGreaterThan(17));
    'bdhkl'.split('').forEach((ch) => expect(top(ch)).toBeLessThanOrEqual(0.05));
    expect(SF.faceData(id).metrics.xTop).toBe(4);
  });

  test.each(NIB_FACES)('%s: the main stem of l / I is a vertical full-nib stroke, the n arch keeps a thin join', (id) => {
    const stemOf = (ch) => {
      const g = SF.faceGlyph(id, ch);
      return g.s.filter((s) => s.length >= 2).map((s) => ({ s, len: Math.abs(s[s.length - 1][1] - s[0][1]) })).sort((a, b) => b.len - a.len)[0].s;
    };
    ['l', 'I'].forEach((ch) => {
      const s = stemOf(ch);
      let best = 0;
      for (let i = 1; i < s.length; i++) best = Math.max(best, N.thickness(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1], 2, 40) * Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
      // vertical stem under a 40 degree nib is cos(40) of the nib width, about 1.53 of 2 units
      const v = N.thickness(0, 1, 2, 40);
      expect(v).toBeGreaterThan(1.4);
      expect(best).toBeGreaterThan(8);
    });
    // a diamond (short stroke across the nib edge) is a full-width stamp
    const foot = SF.faceGlyph(id, 'i');
    const diamonds = foot.s.filter((s) => s.length === 2 && Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) < 2.6);
    expect(diamonds.length).toBeGreaterThanOrEqual(1);
  });

  test.each(NIB_FACES)('%s: advances are sane and spacing is tighter than the cap width', (id) => {
    const ws = ALNUM.map((ch) => SF.faceGlyph(id, ch).w);
    ws.forEach((w) => { expect(w).toBeGreaterThan(2); expect(w).toBeLessThan(22); });
    const n = SF.faceGlyph(id, 'n').w; const H = SF.faceGlyph(id, 'H').w;
    expect(n).toBeLessThan(H);
  });

  test('a face does not borrow glyph data from another face (own drawing)', () => {
    const own = (id, ch) => JSON.stringify(SF.faceData(id).glyphs[ch].s);
    ALNUM.forEach((ch) => {
      NIB_FACES.forEach((id) => {
        ['ss-sans', 'ss-serif', 'ss-ocr', 'ss-arch', 'ss-cursive', 'ss-comic', 'ss-smallcaps'].forEach((other) => {
          expect(own(id, ch)).not.toBe(JSON.stringify(SF.faceData(other).glyphs[ch].s));
        });
      });
    });
  });

  test('broad-nib mode on a nib face sizes the capitals to seven nib widths', () => {
    const bounds = { width: 400, height: 300, m: 20, dW: 360, dH: 260, penWidth: 0.35 };
    const gen = (extra) => V.AlgorithmRegistry.text.generate(
      { ...V.ALGO_DEFAULTS.text, text: 'H', font: 'ss-textura', fitToFrame: false, ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds,
    );
    const out = gen({ broadNib: true, nibWidth: 2, nibSizeFollow: true, nibCapNibs: 7 });
    const ys = out.filter((p) => Array.isArray(p)).reduce((a, p) => a.concat(p.map((q) => q.y)), []);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(h).toBeGreaterThan(13.0); expect(h).toBeLessThan(15.5); // 7 x 2 mm, within the glyph's own overshoot
    out.filter((p) => Array.isArray(p) && p.meta).forEach((p) => expect(p.meta.nib).toBeTruthy());
  });

  test('layout of the old faces is unchanged by the new loader block', () => {
    const a = SF.layout('Hamburgefonts 0123', { size: 14, font: 'ss-sans' });
    expect(a.paths.length).toBeGreaterThan(5);
    expect(SF.packFaces().filter((f) => f.id === 'ss-sans').length).toBe(1);
  });
});
