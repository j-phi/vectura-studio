/** w4-output-b: paper-alignment test sheet (pure geometry, JSON and SVG output). */
const AS = require('../../../src/core/plotter/alignment-sheet.js');
const JPI = require('../../../src/core/json-path-import.js');
const { ALIGN_SHEET: C } = require('../../../src/config/pen-speed.js');

// A tiny stand-in face: "A" and "T" as strokes; cap height 14 like the real faces.
const FONT = { id: 'ss-sans', metrics: { cap: 14, baseline: 14 }, glyphs: {
  A: { w: 10, s: [[0, 14, 5, 0, 10, 14], [2, 9, 8, 9]] },
  T: { w: 10, s: [[0, 0, 10, 0], [5, 0, 5, 14]] },
  ' ': { w: 6, s: [] },
} };
const bboxOf = (polys) => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  polys.forEach((p) => p.forEach((q) => { b.x0 = Math.min(b.x0, q.x); b.y0 = Math.min(b.y0, q.y); b.x1 = Math.max(b.x1, q.x); b.y1 = Math.max(b.y1, q.y); }));
  return b;
};

describe('AlignmentSheet.build', () => {
  test('marks sit at the four corners, four side midpoints and the centre', () => {
    const r = AS.build({ width: 210, height: 297, title: '' }, FONT);
    expect(r.error).toBeUndefined();
    const m = C.margin;
    const want = [
      [m, m], [105, m], [210 - m, m],
      [m, 148.5], [105, 148.5], [210 - m, 148.5],
      [m, 297 - m], [105, 297 - m], [210 - m, 297 - m],
    ];
    expect(r.marks.map((k) => [k.x, k.y])).toEqual(want);
    expect(r.marks.map((k) => k.id)).toEqual(['top-left', 'top', 'top-right', 'left', 'centre', 'right', 'bottom-left', 'bottom', 'bottom-right']);
  });

  test('every mark is a cross of two segments and all geometry stays on the page', () => {
    const r = AS.build({ width: 210, height: 297, title: 'TA' }, FONT);
    expect(r.markPaths.length).toBe(9 * 2 + 1); // 9 crosses (2 strokes each) + a ring on the centre
    const b = bboxOf([].concat(r.markPaths, r.titlePaths, r.borderPaths));
    expect(b.x0).toBeGreaterThanOrEqual(0); expect(b.y0).toBeGreaterThanOrEqual(0);
    expect(b.x1).toBeLessThanOrEqual(210); expect(b.y1).toBeLessThanOrEqual(297);
  });

  test('the border is optional and closed', () => {
    const on = AS.build({ width: 100, height: 80, border: true }, FONT);
    const off = AS.build({ width: 100, height: 80, border: false }, FONT);
    expect(on.borderPaths.length).toBe(1);
    expect(on.borderPaths[0].length).toBe(5);
    expect(on.borderPaths[0][0]).toEqual(on.borderPaths[0][4]);
    expect(off.borderPaths.length).toBe(0);
  });

  test('the title is centred, has the set cap height and fits narrow paper', () => {
    const r = AS.build({ width: 210, height: 297, title: 'TA', titleHeight: 7 }, FONT);
    const b = bboxOf(r.titlePaths);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(105, 3);
    expect(b.y1 - b.y0).toBeCloseTo(7, 3);
    const narrow = AS.build({ width: 70, height: 100, title: 'TATATATATATATATA', titleHeight: 7 }, FONT);
    const nb = bboxOf(narrow.titlePaths);
    expect(nb.x1 - nb.x0).toBeLessThanOrEqual(70 - 2 * C.margin);
    expect(nb.x0).toBeGreaterThanOrEqual(C.margin);
  });

  test('a long title is cut at the limit and a warning says so', () => {
    const r = AS.build({ width: 210, height: 297, title: 'T'.repeat(C.titleMaxChars + 20) }, FONT);
    expect(r.warnings.join(' ')).toMatch(/title/i);
  });

  test('bad sizes return a message and no geometry', () => {
    expect(AS.build({ width: 10, height: 297 }, FONT).error).toMatch(/at least/);
    expect(AS.build({ width: 210, height: NaN }, FONT).error).toMatch(/size/i);
    expect(AS.build({ width: 99999, height: 297 }, FONT).error).toMatch(/at most/);
  });

  test('toJson is valid JSON path import input with one layer per kind', () => {
    const r = AS.build({ width: 210, height: 297, title: 'TA', border: true }, FONT);
    const parsed = JPI.parse(JSON.stringify(AS.toJson(r)));
    expect(parsed.ok).toBe(true);
    expect(parsed.groups.map((g) => g.name)).toEqual([C.layerNames.marks, C.layerNames.title, C.layerNames.border]);
  });

  test('toSvg writes plain SVG 1.1 in mm', () => {
    const r = AS.build({ width: 210, height: 297, title: 'TA', border: true }, FONT);
    const svg = AS.toSvg(r);
    expect(svg).toMatch(/width="210mm" height="297mm" viewBox="0 0 210 297"/);
    expect(svg).toMatch(/SVG 1.1/);
    expect(svg).not.toMatch(/<style|transform=|clip-path/);
  });
});
