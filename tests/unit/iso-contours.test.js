/*
 * AlgorithmUtils.isoContours: the marching-squares + segment-linking kernel extracted from Topo.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const loadUtils = () => {
  const file = path.resolve(__dirname, '../../src/core/algorithm-utils.js');
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return context.window.Vectura.AlgorithmUtils;
};

const gridOf = (n, fn) => Array.from({ length: n + 1 }, (_, y) => Array.from({ length: n + 1 }, (_, x) => fn(x, y)));
const isClosed = (p) => p.length > 2 && p[0].x === p[p.length - 1].x && p[0].y === p[p.length - 1].y;

describe('AlgorithmUtils.isoContours', () => {
  const U = loadUtils();

  test('is exported next to clipToDisc', () => {
    expect(typeof U.isoContours).toBe('function');
    expect(typeof U.clipToDisc).toBe('function');
  });

  test('a radial field gives one closed ring per level at the right radius, in page space', () => {
    const n = 60;
    const cell = 2;
    const field = gridOf(n, (x, y) => Math.hypot(x * cell - 60, y * cell - 60));
    const sets = U.isoContours(field, [10.3, 25.7], { left: 0, top: 0, cellW: cell, cellH: cell });
    expect(sets).toHaveLength(2);
    [10.3, 25.7].forEach((r, k) => {
      expect(sets[k]).toHaveLength(1);
      expect(isClosed(sets[k][0])).toBe(true);
      sets[k][0].forEach((pt) => expect(Math.hypot(pt.x - 60, pt.y - 60)).toBeCloseTo(r, 0));
    });
  });

  test('left/top offset the grid; cellW/cellH scale it', () => {
    const field = gridOf(4, (x) => x); // value = column index
    const [lines] = U.isoContours(field, [1.5], { left: 100, top: 50, cellW: 10, cellH: 5 });
    expect(lines).toHaveLength(1);
    lines[0].forEach((pt) => expect(pt.x).toBeCloseTo(115, 9));
    const ys = lines[0].map((pt) => pt.y);
    expect(Math.min(...ys)).toBeCloseTo(50, 9);
    expect(Math.max(...ys)).toBeCloseTo(70, 9);
  });

  test('refine moves every segment end point before linking', () => {
    const field = gridOf(4, (x) => x);
    const seen = [];
    const [lines] = U.isoContours(field, [1.5], {
      cellW: 1, cellH: 1, refine: (pt, level) => { seen.push(level); return { x: pt.x + 0.25, y: pt.y }; },
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([1.5]));
    lines[0].forEach((pt) => expect(pt.x).toBeCloseTo(1.75, 9));
  });

  test('saddle cells are joined by the cell-centre mean (two arcs either way)', () => {
    // 2x2 cell: corners 1,0 / 0,1 around threshold 0.5 -> case 5; centre mean 0.5 is not > t.
    const lowCentre = U.isoContours([[1, 0], [0, 1]], [0.5], {});
    expect(lowCentre[0]).toHaveLength(2);
    const highCentre = U.isoContours([[1, 0.4], [0.4, 1]], [0.5], {}); // mean 0.7 > 0.5
    expect(highCentre[0]).toHaveLength(2);
    expect(lowCentre[0][0][0]).not.toEqual(highCentre[0][0][0]);
  });

  test('empty grids and level lists are safe', () => {
    expect(U.isoContours([], [1], {})).toEqual([[]]);
    expect(U.isoContours(gridOf(2, () => 0), [], {})).toEqual([]);
    expect(U.isoContours(gridOf(2, () => 0), [0.5], {})).toEqual([[]]);
  });
});
