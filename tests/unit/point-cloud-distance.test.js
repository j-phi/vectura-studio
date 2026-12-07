const { resamplePath, resamplePaths, totalLength, cloudDistance, encodePaths, pathsFromFlat } = require('../helpers/point-cloud-distance');

const line = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y1 }];
const circle = (cx, cy, r, n = 400) => Array.from({ length: n + 1 }, (_, i) => ({
  x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n),
}));

describe('point-cloud-distance helper', () => {
  test('resamplePath spaces points and keeps both ends', () => {
    const out = resamplePath(line(0, 0, 10, 0), 1);
    expect(out).toHaveLength(11);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[10].x).toBeCloseTo(10, 9);
    const odd = resamplePath(line(0, 0, 10.4, 0), 1);
    expect(odd[odd.length - 1].x).toBeCloseTo(10.4, 9);
  });

  test('identical sets measure zero distance and length ratio 1', () => {
    const a = [circle(50, 50, 20)];
    const r = cloudDistance(a, a);
    expect(r.mean).toBeCloseTo(0, 9);
    expect(r.p95).toBeCloseTo(0, 9);
    expect(r.lengthRatio).toBeCloseTo(1, 9);
  });

  test('a shifted copy measures about the shift and a scaled copy the length ratio', () => {
    const a = [line(0, 0, 100, 0)];
    const shifted = cloudDistance(a, [line(0, 3, 100, 3)]);
    expect(shifted.mean).toBeCloseTo(3, 6);
    expect(shifted.p95).toBeCloseTo(3, 6);
    const longer = cloudDistance(a, [line(0, 0, 150, 0)]);
    expect(longer.lengthRatio).toBeCloseTo(1.5, 9);
    expect(longer.p95).toBeGreaterThan(10); // the extra half is far from the shorter line
  });

  test('is symmetric in distance and tolerates different sampling', () => {
    const a = [circle(50, 50, 20, 400)];
    const b = [circle(50, 50, 20.5, 37)];
    const ab = cloudDistance(a, b);
    const ba = cloudDistance(b, a);
    expect(ab.mean).toBeCloseTo(ba.mean, 9);
    expect(ab.mean).toBeLessThan(0.55);
    expect(ab.mean).toBeGreaterThan(0.3);
  });

  test('empty inputs: both empty is zero, one empty is infinite', () => {
    expect(cloudDistance([], []).mean).toBe(0);
    expect(cloudDistance([], [line(0, 0, 1, 1)]).mean).toBe(Infinity);
  });

  test('encode / decode round-trips at 0.1 mm and totalLength agrees', () => {
    const paths = [circle(50, 50, 20, 60), line(1, 2, 30.5, 40.1)];
    const back = pathsFromFlat(encodePaths(paths));
    expect(back).toHaveLength(2);
    back[1].forEach((pt, i) => {
      expect(Math.abs(pt.x - paths[1][i].x)).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(Math.abs(pt.y - paths[1][i].y)).toBeLessThanOrEqual(0.05 + 1e-9);
    });
    expect(Math.abs(totalLength(back) - totalLength(paths))).toBeLessThan(1);
    expect(resamplePaths(paths, 2).length).toBe(2);
  });
});
