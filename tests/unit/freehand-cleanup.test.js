const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => {
  const V = loadFoundationModules(['src/config/freehand.js', 'src/core/freehand-cleanup.js']);
  return V.FreehandCleanup;
};

// Deterministic jitter so the tests are stable.
const jitter = (i, amp) => (Math.sin(i * 12.9898) * 43758.5453 % 1) * amp;

const circle = (n, r, amp = 0, cx = 100, cy = 100, sweep = Math.PI * 2) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i / n) * sweep;
  return { x: cx + Math.cos(a) * (r + jitter(i, amp)), y: cy + Math.sin(a) * (r + jitter(i + 7, amp)) };
});

const flatten = (anchors, closed, steps = 24) => {
  const out = [];
  const seg = (a, b) => {
    const c1 = a.out || a; const c2 = b.in || b;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps; const u = 1 - t;
      out.push({
        x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
        y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
      });
    }
  };
  for (let i = 0; i < anchors.length - 1; i++) seg(anchors[i], anchors[i + 1]);
  if (closed) seg(anchors[anchors.length - 1], anchors[0]);
  return out;
};

const maxDeviation = (samples, curve) => Math.max(...samples.map((s) => Math.min(...curve.map((c) => Math.hypot(c.x - s.x, c.y - s.y)))));

describe('FreehandCleanup', () => {
  test('a jittery hand-drawn circle becomes a few smooth bezier anchors and auto-closes', () => {
    const F = load();
    const samples = circle(120, 60, 1.2);
    const res = F.cleanupStroke(samples, { smoothing: 0.5, autoClose: true, scale: 1 });
    expect(res.closed).toBe(true);
    expect(res.anchors.length).toBeLessThanOrEqual(10);
    expect(res.anchors.length).toBeGreaterThanOrEqual(3);
    res.anchors.forEach((a) => {
      expect(Number.isFinite(a.x)).toBe(true);
      expect(a.in || a.out).toBeTruthy(); // curves, not a polygon
    });
    // The cleaned curve stays close to what the hand drew.
    expect(maxDeviation(samples, flatten(res.anchors, true))).toBeLessThan(6);
  });

  test('the seam of a closed loop has collinear handles (no kink)', () => {
    const F = load();
    const res = F.cleanupStroke(circle(120, 60, 0.6), { smoothing: 0.5, scale: 1 });
    const a = res.anchors[0];
    const cross = (a.out.x - a.x) * (a.y - a.in.y) - (a.out.y - a.y) * (a.x - a.in.x);
    expect(Math.abs(cross)).toBeLessThan(1e-6);
  });

  test('autoClose off, or an end far from the start, leaves the path open', () => {
    const F = load();
    const loop = circle(120, 60, 0.5);
    expect(F.cleanupStroke(loop, { smoothing: 0.5, autoClose: false, scale: 1 }).closed).toBe(false);
    const arc = circle(80, 60, 0.5, 100, 100, Math.PI * 1.2);
    expect(F.cleanupStroke(arc, { smoothing: 0.5, autoClose: true, scale: 1 }).closed).toBe(false);
  });

  test('a wobbly straight line collapses to two anchors with no handles', () => {
    const F = load();
    const samples = Array.from({ length: 60 }, (_, i) => ({ x: i * 4, y: 50 + jitter(i, 1.5) }));
    const res = F.cleanupStroke(samples, { smoothing: 0.5, scale: 1 });
    expect(res.anchors).toHaveLength(2);
    expect(res.closed).toBe(false);
  });

  test('more smoothing never produces more anchors, and 0 follows the stroke more closely', () => {
    const F = load();
    const samples = circle(200, 70, 2.5, 100, 100, Math.PI * 1.6);
    const counts = [0, 0.25, 0.5, 0.75, 1].map((s) => F.cleanupStroke(samples, { smoothing: s, autoClose: false, scale: 1 }).anchors.length);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
    expect(counts[0]).toBeGreaterThan(counts[4]);
    const lo = F.cleanupStroke(samples, { smoothing: 0, autoClose: false, scale: 1 });
    const hi = F.cleanupStroke(samples, { smoothing: 1, autoClose: false, scale: 1 });
    expect(maxDeviation(samples, flatten(lo.anchors, false))).toBeLessThan(maxDeviation(samples, flatten(hi.anchors, false)) + 1e-9);
  });

  test('thresholds are screen-space: zooming in tightens the world-space error', () => {
    const F = load();
    expect(F.errorForSmoothing(0.5, 4)).toBeCloseTo(F.errorForSmoothing(0.5, 1) / 4, 9);
  });

  test('an accidental tap or empty input yields nothing', () => {
    const F = load();
    expect(F.cleanupStroke([{ x: 5, y: 5 }, { x: 5.4, y: 5.2 }], { scale: 1 })).toBeNull();
    expect(F.cleanupStroke([], { scale: 1 })).toBeNull();
    expect(F.cleanupStroke(null, { scale: 1 })).toBeNull();
  });

  test('simplify keeps endpoints and drops collinear points', () => {
    const F = load();
    const out = F.simplify([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 5 }], 0.1);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[out.length - 1]).toEqual({ x: 3, y: 5 });
    expect(out).toHaveLength(3);
  });
});
