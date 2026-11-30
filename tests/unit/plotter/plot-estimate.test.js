/** Acceleration-aware plot time estimate (src/core/plot-estimate.js). Pure: no serial port is opened. */
const E = require('../../../src/core/plot-estimate.js');
const J = require('../../../src/core/plotter/plot-job.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');

const a3 = PLOTTER_PROFILES.find((p) => p.id === 'uunatek-3-a3');
const pt = (x, y) => ({ x, y });
const mkJob = (paths, settings, extra) => ({
  units: 'mm',
  returnToOrigin: false,
  pens: [{ pen: { id: 'p1', name: 'Black', color: '#111111' }, paths, settings: Object.assign({ drawFeed: 3000, travelFeed: 10000, zFeed: 5000, down: 3, up: 0, downDelay: 0, upDelay: 0 }, settings || {}) }],
  ...(extra || {}),
});
const ACCEL = 2000;

describe('PlotEstimate', () => {
  test('a long straight line costs distance/speed plus the two acceleration ramps', () => {
    const L = 400; const v = 3000 / 60; // 50 mm/s
    const job = mkJob([[pt(0, 0), pt(L, 0)]], { down: 0, up: 0 });
    const tl = E.buildTimeline(job, a3, { accel: ACCEL });
    // travel is zero length (path starts at the origin), so total == the draw move
    const ramp = v / ACCEL; // seconds to reach speed
    const expected = L / v + ramp; // cruise + (accel + decel) - overlap = L/v + v/a
    expect(tl.drawSeconds).toBeCloseTo(expected, 6);
    expect(tl.drawLength).toBeCloseTo(L, 9);
    expect(tl.totalSeconds).toBeCloseTo(expected, 6);
  });

  test('a short move never reaches cruise speed (triangular profile)', () => {
    const job = mkJob([[pt(0, 0), pt(1, 0)]], { down: 0, up: 0 });
    const tl = E.buildTimeline(job, a3, { accel: ACCEL });
    expect(tl.drawSeconds).toBeCloseTo(2 * Math.sqrt(1 / ACCEL), 6); // 2*sqrt(L/a)
    expect(tl.drawSeconds).toBeGreaterThan(1 / (3000 / 60));
  });

  test('a sharp corner is slower than a straight run of the same length', () => {
    const straight = mkJob([[pt(0, 0), pt(50, 0), pt(100, 0)]], { down: 0, up: 0 });
    const corner = mkJob([[pt(0, 0), pt(50, 0), pt(50, 50)]], { down: 0, up: 0 });
    const hairpin = mkJob([[pt(0, 0), pt(50, 0), pt(0, 1)]], { down: 0, up: 0 });
    const ts = E.estimateJob(straight, a3, { accel: ACCEL }).drawSeconds;
    const tc = E.estimateJob(corner, a3, { accel: ACCEL }).drawSeconds;
    expect(tc).toBeGreaterThan(ts);
    const th = E.estimateJob(hairpin, a3, { accel: ACCEL }).drawSeconds;
    // the hairpin has about the same length as the straight and a full stop in the middle
    expect(th).toBeGreaterThan(ts);
  });

  test('a collinear split does not slow the line down', () => {
    const one = E.estimateJob(mkJob([[pt(0, 0), pt(100, 0)]], { down: 0, up: 0 }), a3, { accel: ACCEL }).drawSeconds;
    const split = E.estimateJob(mkJob([[pt(0, 0), pt(40, 0), pt(100, 0)]], { down: 0, up: 0 }), a3, { accel: ACCEL }).drawSeconds;
    expect(split).toBeCloseTo(one, 6);
  });

  test('pen cycle allowance is counted per path; pen-up travel runs at the travel feed', () => {
    const job = mkJob([[pt(0, 0), pt(10, 0)], [pt(10, 20), pt(20, 20)]], { down: 3, up: 0, zFeed: 3000, downDelay: 0.1, upDelay: 0.05 });
    const e = E.estimateJob(job, a3, { accel: ACCEL });
    const zMove = (3 / 3000) * 60; // 0.06 s each way
    expect(e.penSeconds).toBeCloseTo(2 * ((zMove + 0.1) + (zMove + 0.05)), 9);
    expect(e.penLifts).toBe(2);
    expect(e.travelLength).toBeCloseTo(20, 9); // (10,0)->(10,20)
    const vt = 10000 / 60;
    // sqrt(a*L) = 200 mm/s exceeds the 166.7 mm/s travel feed, so the move reaches cruise: L/v + v/a
    expect(e.travelSeconds).toBeCloseTo(20 / vt + vt / ACCEL, 6);
  });

  test('return to origin adds a travel move', () => {
    const base = E.estimateJob(mkJob([[pt(10, 0), pt(20, 0)]]), a3, { accel: ACCEL });
    const back = E.estimateJob(mkJob([[pt(10, 0), pt(20, 0)]], null, { returnToOrigin: true }), a3, { accel: ACCEL });
    expect(back.travelLength).toBeCloseTo(base.travelLength + 20, 9);
    expect(back.seconds).toBeGreaterThan(base.seconds);
  });

  test('acceleration comes from the firmware when known, then the profile specs', () => {
    expect(E.resolveMotion(a3, {}).accel).toBe(2000); // vendor Standard mode
    expect(E.resolveMotion(a3, { firmware: { 120: 500, 121: 800 } }).accel).toBe(500);
    expect(E.resolveMotion({}, {}).accel).toBe(E.DEFAULT_ACCEL);
    const slow = E.estimateJob(mkJob([[pt(0, 0), pt(100, 0)]]), a3, { accel: 200 }).seconds;
    const fast = E.estimateJob(mkJob([[pt(0, 0), pt(100, 0)]]), a3, { accel: 6000 }).seconds;
    expect(slow).toBeGreaterThan(fast);
  });

  test('formatDuration shows seconds for short jobs and never "0 min"', () => {
    expect(E.formatDuration(42)).toBe('42 s');
    expect(E.formatDuration(0.2)).toBe('under 1 s');
    expect(E.formatDuration(59.4)).toBe('59 s');
    expect(E.formatDuration(185)).toBe('3 min 05 s');
    expect(E.formatDuration(3720)).toBe('1 h 02 min');
    expect(E.formatDuration(5)).not.toMatch(/min/);
    expect(E.formatDuration(NaN)).toBe('–');
    expect(E.formatClock(65)).toBe('1:05');
  });

  test('the excluded note names manual pen changes and homing', () => {
    expect(E.EXCLUDED_NOTE).toMatch(/pen changes/i);
    expect(E.EXCLUDED_NOTE).toMatch(/homing/i);
    expect(E.estimateJob(mkJob([[pt(0, 0), pt(5, 5)]]), a3).excluded.length).toBeGreaterThanOrEqual(2);
  });

  test('works on a real built job and is cached per job', () => {
    const groups = [{ penId: 'p1', pen: { id: 'p1', name: 'P', color: '#000', width: 0.3 }, polylines: [[pt(10, 10), pt(60, 10), pt(60, 40)], [pt(5, 5), pt(15, 5)]] }];
    const job = J.buildJob(groups, { settings: { optimize: { enabled: false } }, profile: a3, docSize: { width: 100, height: 50 } });
    const e = E.estimateJob(job, a3);
    expect(e.seconds).toBeGreaterThan(0);
    expect(e.drawLength).toBeCloseTo(job.stats.drawLength, 6);
    expect(E.timelineFor(job, a3)).toBe(E.timelineFor(job, a3));
    // the simple legacy estimate stays available
    expect(typeof job.stats.estSeconds).toBe('number');
  });

  test('positionAt: starts at the origin, ends at the last point, and moves monotonically along a line', () => {
    const job = mkJob([[pt(0, 0), pt(100, 0)]], { down: 0, up: 0 });
    const tl = E.buildTimeline(job, a3, { accel: ACCEL });
    expect(E.positionAt(tl, 0).x).toBeCloseTo(0, 9);
    const end = E.positionAt(tl, tl.totalSeconds);
    expect(end.x).toBeCloseTo(100, 6);
    let prev = -1;
    for (let i = 0; i <= 20; i += 1) {
      const p = E.positionAt(tl, (tl.totalSeconds * i) / 20);
      expect(p.x).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = p.x;
    }
    // accelerating: the first tenth of the time covers less than a tenth of the distance
    expect(E.positionAt(tl, tl.totalSeconds * 0.05).x).toBeLessThan(5);
    expect(E.positionAt(tl, tl.totalSeconds * 0.5).down).toBe(true);
  });
});
