const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const CORE = ['src/config/ink-heatmap.js', 'src/core/ink-heatmap.js'];
const line = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y1 }];
const B = { minX: 0, minY: 0, maxX: 20, maxY: 20 };

describe('InkHeatmap core', () => {
  let V; let IH;
  beforeEach(() => { V = loadFoundationModules(CORE); IH = V.InkHeatmap; });

  test('one line gives one pass along it and none away from it', () => {
    const h = IH.compute({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }], bounds: B, cellMm: 1 });
    expect(h.ok).toBe(true);
    expect(IH.countAt(h, 10, 10.1)).toBe(1);
    expect(IH.countAt(h, 10, 3)).toBe(0);
    expect(h.max).toBe(1);
  });

  test('crossing lines make two passes at the crossing only', () => {
    const h = IH.compute({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }, { points: line(10, 2, 10, 18), width: 0.4 }], bounds: B, cellMm: 1 });
    expect(IH.countAt(h, 10.2, 10.2)).toBe(2);
    expect(IH.countAt(h, 5, 10.2)).toBe(1);
    expect(h.max).toBe(2);
  });

  test('a path that doubles back counts once per cell, a second path counts again', () => {
    const back = [{ x: 2, y: 10 }, { x: 18, y: 10 }, { x: 2, y: 10 }];
    const one = IH.compute({ paths: [{ points: back, width: 0.4 }], bounds: B, cellMm: 1 });
    expect(one.max).toBe(1);
    const two = IH.compute({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }, { points: line(18, 10, 2, 10), width: 0.4 }], bounds: B, cellMm: 1 });
    expect(IH.countAt(two, 10, 10.1)).toBe(2);
  });

  test('a wide pen covers more cells than a thin pen', () => {
    const area = (w) => {
      const h = IH.compute({ paths: [{ points: line(2, 10, 18, 10), width: w }], bounds: B, cellMm: 0.5 });
      return h.counts.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
    };
    expect(area(3)).toBeGreaterThan(area(0.3) * 2);
  });

  test('the cell grows to fit the cell budget', () => {
    const h = IH.compute({ paths: [{ points: line(0, 0, 100, 100), width: 0.3 }], bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, cellMm: 0.01, maxCells: 2500 });
    expect(h.cols * h.rows).toBeLessThanOrEqual(2700);
    expect(h.cell).toBeGreaterThan(1.5);
  });

  test('too many segments refuses with a count, empty input says empty', () => {
    const pts = [];
    for (let i = 0; i < 50; i += 1) pts.push({ x: i % 10, y: i % 7 });
    const r = IH.compute({ paths: [{ points: pts, width: 0.3 }], bounds: B, maxSegments: 10 });
    expect(r).toMatchObject({ ok: false, error: 'too-many-segments', segments: 49 });
    expect(IH.compute({ paths: [], bounds: B })).toMatchObject({ ok: false, error: 'empty' });
  });

  test('fromJob reads pen widths and keeps repeated passes as separate paths', () => {
    const p = line(2, 10, 18, 10);
    const job = { pens: [{ pen: { width: 0.5 }, paths: [p, p, p] }] };
    const paths = IH.fromJob(job);
    expect(paths).toHaveLength(3);
    expect(paths[0].width).toBe(0.5);
    const h = IH.compute({ paths, cellMm: 1 });
    expect(h.max).toBe(3);
  });

  test('colour ramp: none is clear, one pass is grey, saturation is purple', () => {
    expect(IH.colorFor(0)[3]).toBe(0);
    const g = IH.colorFor(1); const p = IH.colorFor(6); const over = IH.colorFor(60);
    expect(Math.abs(g[0] - g[2])).toBeLessThan(12);
    expect(p[2]).toBeGreaterThan(p[1] + 100);
    expect(over).toEqual(p);
    const rgba = IH.toRGBA(IH.compute({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }], bounds: B, cellMm: 1 }));
    expect(rgba.length).toBe(20 * 20 * 4);
  });

  test('computeAsync falls back to the main thread without a Worker', async () => {
    const h = await IH.computeAsync({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }], bounds: B, cellMm: 1 });
    expect(h.ok).toBe(true);
    expect(h.max).toBe(1);
  });

  test('computeCore source runs on its own (worker safe)', () => {
    // eslint-disable-next-line no-new-func
    const standalone = new Function(`${IH.computeCore.toString()}; return computeCore;`)();
    const h = standalone({ paths: [{ points: line(2, 10, 18, 10), width: 0.4 }], bounds: B, cellMm: 1 });
    expect(h.ok).toBe(true);
  });
});
