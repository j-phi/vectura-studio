const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/config/stroke-select.js', 'src/core/stroke-select.js']).StrokeSelect;

const line = (layerId, index, a, b) => ({ layerId, index, points: [a, b] });

describe('stroke selection helpers', () => {
  const SS = load();
  const strokes = [
    line('L', 0, { x: 0, y: 0 }, { x: 10, y: 0 }),
    line('L', 1, { x: 0, y: 5 }, { x: 10, y: 5 }),
    line('M', 0, { x: 20, y: 0 }, { x: 30, y: 0 }),
  ];

  test('hitTest returns the nearest stroke inside the tolerance, else null', () => {
    expect(SS.hitTest(strokes, { x: 5, y: 0.4 }, 1)).toBe(strokes[0]);
    expect(SS.hitTest(strokes, { x: 5, y: 4.7 }, 1)).toBe(strokes[1]);
    expect(SS.hitTest(strokes, { x: 5, y: 2.5 }, 1)).toBeNull();
    expect(SS.hitTest(strokes, { x: 25, y: -0.5 }, 1)).toBe(strokes[2]);
  });

  test('strokesInRect takes every stroke the box touches, including a crossing stroke', () => {
    const hit = SS.strokesInRect(strokes, { x: 4, y: -1, w: 2, h: 8 });
    expect(hit).toEqual([strokes[0], strokes[1]]);
    expect(SS.strokesInRect(strokes, { x: 12, y: -1, w: 5, h: 8 })).toEqual([]);
    // box inside the span of a long stroke, with no vertex inside it
    expect(SS.strokesInRect(strokes, { x: 4, y: -0.2, w: 1, h: 0.4 })).toEqual([strokes[0]]);
  });

  test('select replaces, additive unions, and toggle flips one stroke', () => {
    let sel = SS.select(new Map(), [strokes[0]]);
    expect(SS.count(sel)).toBe(1);
    sel = SS.select(sel, [strokes[2]], true);
    expect(SS.count(sel)).toBe(2);
    sel = SS.toggle(sel, strokes[0]);
    expect(SS.has(sel, strokes[0])).toBe(false);
    expect(SS.has(sel, strokes[2])).toBe(true);
    sel = SS.select(sel, [strokes[1]]);
    expect(SS.count(sel)).toBe(1);
  });

  test('collectStrokes keeps visible unlocked shape layers only and closes closed paths', () => {
    const open = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
    const closed = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
    closed.meta = { closed: true };
    const layers = [
      { id: 'a', type: 'shape', visible: true, sourcePaths: [open, closed] },
      { id: 'b', type: 'wavetable', visible: true, sourcePaths: null },
      { id: 'c', type: 'shape', visible: false, sourcePaths: [open] },
      { id: 'd', type: 'shape', visible: true, sourcePaths: [open] },
    ];
    const out = SS.collectStrokes(layers, (l, p) => p, (id) => id === 'd');
    expect(out.map((s) => `${s.layerId}${s.index}`)).toEqual(['a0', 'a1']);
    expect(out[1].points).toHaveLength(4);
  });
});
