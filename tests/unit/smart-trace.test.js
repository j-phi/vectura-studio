/*
 * Smart Trace: synthetic bitmaps through the core (circle, ring, plus) plus the layer algorithm.
 */
const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const FILES = [
  'src/core/geometry-utils.js', 'src/config/smart-trace.js', 'src/core/trace/smart-trace-core.js',
  'src/core/algorithms/image-source-util.js', 'src/core/algorithms/smart-trace.js',
];

// Anti-aliased synthetic bitmap: fn(x,y) -> [r,g,b] in pixel coordinates (3x3 supersampling).
const bitmap = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0; let g = 0; let b = 0;
    for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
      const c = fn(x + (sx + 0.5) / 3, y + (sy + 0.5) / 3); r += c[0]; g += c[1]; b += c[2];
    }
    const i = (y * w + x) * 4; data[i] = r / 9; data[i + 1] = g / 9; data[i + 2] = b / 9; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
const BLACK = [0, 0, 0]; const WHITE = [255, 255, 255];
const base = { mode: 'shapes', colors: 2, dropBackground: true, threshold: 50, speckleMm2: 0.2, pruneMm: 2, cornerDeg: 55, smoothing: 0.4, pxPerMm: 4 };

const bez = (a, b, t) => {
  const o = a.out || a; const i = b.in || b;
  const u = 1 - t;
  return { x: u * u * u * a.x + 3 * u * u * t * o.x + 3 * u * t * t * i.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * o.y + 3 * u * t * t * i.y + t * t * t * b.y };
};
const sample = (ring) => {
  const pts = []; const n = ring.anchors.length;
  for (let k = 0; k < n; k++) for (let t = 0; t < 1; t += 0.1) pts.push(bez(ring.anchors[k], ring.anchors[(k + 1) % n], t));
  return pts;
};

describe('Smart Trace core', () => {
  let V; let Core;
  beforeAll(() => { V = loadFoundationModules(FILES); Core = V.SmartTraceCore; });

  test('filled circle becomes a near-circle with few nodes', () => {
    const img = bitmap(120, 120, (x, y) => (Math.hypot(x - 60, y - 60) < 40 ? BLACK : WHITE));
    const res = Core.trace(img, base);
    const rings = res.layers.flatMap((l) => l.shapes);
    expect(rings).toHaveLength(1);
    const ring = rings[0];
    expect(ring.closed).toBe(true);
    expect(ring.hole).toBeFalsy();
    expect(ring.anchors.length).toBeLessThanOrEqual(16);
    const sx = res.width / 120;
    sample(ring).forEach((q) => { expect(Math.abs(Math.hypot(q.x / sx - 60, q.y / sx - 60) - 40)).toBeLessThan(1.2); });
  });

  test('ring keeps its hole', () => {
    const img = bitmap(120, 120, (x, y) => { const r = Math.hypot(x - 60, y - 60); return r < 45 && r > 22 ? BLACK : WHITE; });
    const res = Core.trace(img, base);
    const rings = res.layers.flatMap((l) => l.shapes);
    expect(rings.filter((r) => !r.hole)).toHaveLength(1);
    expect(rings.filter((r) => r.hole)).toHaveLength(1);
  });

  test('filled plus keeps its 12 sharp corners and straight edges', () => {
    const img = bitmap(120, 120, (x, y) => ((Math.abs(x - 60) < 9 && Math.abs(y - 60) < 35) || (Math.abs(y - 60) < 9 && Math.abs(x - 60) < 35) ? BLACK : WHITE));
    const res = Core.trace(img, base);
    const ring = res.layers.flatMap((l) => l.shapes)[0];
    const corners = ring.anchors.filter((a) => a.corner);
    expect(corners.length).toBeGreaterThanOrEqual(12);
    expect(ring.anchors.length).toBeLessThanOrEqual(20);
  });

  test('colours map to separate layers', () => {
    const img = bitmap(120, 60, (x) => (x < 60 ? [220, 30, 30] : [30, 30, 220]));
    const res = Core.trace(img, { ...base, colors: 3, dropBackground: false });
    expect(res.layers.filter((l) => l.shapes.length).length).toBeGreaterThanOrEqual(2);
  });

  test('centre-line: plus sign gives 4 branches meeting at the centre', () => {
    const img = bitmap(120, 120, (x, y) => ((Math.abs(x - 60) < 4 && Math.abs(y - 60) < 40) || (Math.abs(y - 60) < 4 && Math.abs(x - 60) < 40) ? BLACK : WHITE));
    const res = Core.trace(img, { ...base, mode: 'centerline' });
    expect(res.strokes).toHaveLength(4);
    const k = res.width / 120;
    res.strokes.forEach((s) => {
      const ends = [s.anchors[0], s.anchors[s.anchors.length - 1]];
      const nearCentre = ends.filter((e) => Math.hypot(e.x / k - 60, e.y / k - 60) < 8);
      expect(nearCentre).toHaveLength(1);
    });
  });

  test('prune length removes short spurs', () => {
    const img = bitmap(120, 120, (x, y) => ((Math.abs(y - 60) < 3 && x > 10 && x < 110) || (Math.abs(x - 60) < 3 && y > 52 && y < 60 - 0 + 8) ? BLACK : WHITE));
    const loose = Core.trace(img, { ...base, mode: 'centerline', pruneMm: 0 });
    const tight = Core.trace(img, { ...base, mode: 'centerline', pruneMm: 6 });
    expect(tight.strokes.length).toBeLessThanOrEqual(loose.strokes.length);
    expect(tight.strokes.length).toBe(1);
  });
});

describe('Smart Trace layer', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const BOUNDS = { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 };
  const params = (extra = {}) => ({ imageId: '', mode: 'shapes', colors: 4, dropBackground: true, penPerColor: true, threshold: 50, speckle: 0.3, cornerThreshold: 55, traceSmoothing: 40, pruneLength: 2, ...extra });

  test('built-in logo yields closed bezier shapes with anchors and holes inside the frame', () => {
    const paths = V.AlgorithmRegistry.smartTrace.generate(params(), null, null, BOUNDS);
    expect(paths.length).toBeGreaterThan(2);
    paths.forEach((p) => {
      expect(p.meta.algorithm).toBe('smartTrace');
      expect(p.meta.closed).toBe(true);
      expect(p.meta.anchors.length).toBeGreaterThanOrEqual(3);
      p.forEach((pt) => { expect(pt.x).toBeGreaterThanOrEqual(20 - 1e-6); expect(pt.x).toBeLessThanOrEqual(277 + 1e-6); });
    });
    expect(paths.some((p) => p.meta.hole)).toBe(true);
    expect(V.SmartTrace.reportFor).toBeTypeOf('function');
  });

  test('separate pens per colour when several pens exist', () => {
    V.SETTINGS = V.SETTINGS || {};
    V.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
    const paths = V.AlgorithmRegistry.smartTrace.generate(params(), null, null, BOUNDS);
    expect(new Set(paths.map((p) => p.meta.penId).filter(Boolean)).size).toBeGreaterThan(1);
    V.SETTINGS.pens = [];
  });

  test('centre-line mode emits open strokes', () => {
    const paths = V.AlgorithmRegistry.smartTrace.generate(params({ mode: 'centerline' }), null, null, BOUNDS);
    expect(paths.length).toBeGreaterThan(0);
    paths.forEach((p) => { expect(p.meta.traceMode).toBe('centerline'); });
  });
});
