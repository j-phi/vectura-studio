/** w3-output-a: drying-aware scheduling (src/core/plotter/drying-schedule.js) and its plot-estimate / G-code reflection. */
const D = require('../../../src/core/plotter/drying-schedule.js');
const E = require('../../../src/core/plot-estimate.js');
const J = require('../../../src/core/plotter/plot-job.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');

const a3 = PLOTTER_PROFILES.find((p) => p.id === 'uunatek-3-a3');
const pt = (x, y) => ({ x, y });
const line = (x0, y0, x1, y1) => [pt(x0, y0), pt(x1, y1)];
const OPT = { cellMm: 10, maxWet: 3, drySeconds: 20, drawFeed: 6000, travelFeed: 12000, liftSeconds: 0 };

// ten short strokes all inside one 10 mm cell
const stacked = () => Array.from({ length: 10 }, (_, i) => line(1, 1 + i * 0.5, 4, 1 + i * 0.5));

describe('DryingSchedule', () => {
  test('without scheduling the stacked strokes put 10 wet marks in one cell', () => {
    expect(D.replay(stacked(), null, OPT)).toBe(10);
  });

  test('waits keep every cell at or under the wet-pass cap', () => {
    const r = D.schedule(stacked(), OPT);
    expect(r.error).toBeUndefined();
    expect(r.peakBefore).toBe(10);
    expect(r.peakAfter).toBeLessThanOrEqual(3);
    expect(r.totalWait).toBeGreaterThan(0);
    // independent check by replaying the produced order
    const ordered = r.order.map((i) => stacked()[i]);
    expect(D.replay(ordered, r.waits, OPT)).toBeLessThanOrEqual(3);
  });

  test('reordering to a distant area avoids waiting that a fixed order would need', () => {
    const A = Array.from({ length: 6 }, (_, i) => line(1, 1 + i * 0.5, 4, 1 + i * 0.5));
    const B = Array.from({ length: 6 }, (_, i) => line(81, 81 + i * 0.5, 84, 81 + i * 0.5));
    const paths = A.concat(B);
    const fixed = D.schedule(paths, Object.assign({}, OPT, { window: 1 }));
    const smart = D.schedule(paths, Object.assign({}, OPT, { window: 64 }));
    expect(fixed.reordered).toBe(0);
    expect(smart.reordered).toBeGreaterThan(0);
    expect(smart.totalWait).toBeLessThan(fixed.totalWait);
    expect(smart.peakAfter).toBeLessThanOrEqual(3);
    // every path is still drawn exactly once
    expect(smart.order.slice().sort((a, b) => a - b)).toEqual(paths.map((_, i) => i));
  });

  test('a drawing that never exceeds the cap keeps its order and gets no waits', () => {
    const paths = [line(0, 0, 5, 0), line(50, 50, 55, 50), line(90, 10, 95, 10)];
    const r = D.schedule(paths, OPT);
    expect(r.order).toEqual([0, 1, 2]);
    expect(r.totalWait).toBe(0);
    expect(r.reordered).toBe(0);
  });

  test('empty input and short paths are safe', () => {
    expect(D.schedule([], OPT).order).toEqual([]);
    expect(D.schedule([[pt(0, 0)]], OPT).order).toEqual([]);
  });

  test('a job over the path limit is refused with a message that names the slider', () => {
    const r = D.schedule(stacked(), Object.assign({}, OPT, { maxPaths: 5 }));
    expect(r.error).toMatch(/Resolution|Density/);
    expect(r.error).toMatch(/10 paths/);
  });
});

describe('waits in the plot estimate and G-code', () => {
  const mk = (extra) => Object.assign({
    units: 'mm', returnToOrigin: false,
    pens: [{ pen: { id: 'p1', name: 'B', color: '#111' }, paths: [line(0, 0, 40, 0), line(0, 5, 40, 5)], settings: { drawFeed: 3000, travelFeed: 10000, zFeed: 5000, down: 3, up: 0, downDelay: 0, upDelay: 0 } }],
  }, extra || {});

  test('a wait adds exactly its seconds, as a wait segment, and nothing else changes', () => {
    const base = E.buildTimeline(mk(), a3, { accel: 2000 });
    const job = mk(); job.pens[0].waitBefore = { 1: 12.5 };
    const tl = E.buildTimeline(job, a3, { accel: 2000 });
    expect(tl.totalSeconds).toBeCloseTo(base.totalSeconds + 12.5, 9);
    expect(tl.waitSeconds).toBeCloseTo(12.5, 9);
    expect(tl.cols.kind.filter((k) => k === E.KIND.WAIT)).toHaveLength(1);
    expect(tl.drawLength).toBeCloseTo(base.drawLength, 9);
    expect(E.estimateJob(job, a3).waitSeconds).toBeCloseTo(12.5, 9);
    expect(base.waitSeconds).toBe(0);
  });

  test('no waits: the timeline columns are unchanged', () => {
    const a = E.buildTimeline(mk(), a3, { accel: 2000 });
    const job = mk(); job.pens[0].waitBefore = {};
    const b = E.buildTimeline(job, a3, { accel: 2000 });
    expect(JSON.stringify(b.cols)).toBe(JSON.stringify(a.cols));
  });

  test('toGcode writes a pen-up G4 dwell before the waiting path', () => {
    const job = mk(); job.pens[0].waitBefore = { 1: 12.5 };
    const lines = J.toGcode(job, a3).lines;
    const i = lines.findIndex((l) => /^G4 P12\.5/.test(l));
    expect(i).toBeGreaterThan(0);
    expect(lines.filter((l) => /^G4 P12\.5/.test(l))).toHaveLength(1);
    const plain = J.toGcode(mk(), a3).lines;
    expect(lines.filter((l) => !/^G4 P12\.5/.test(l))).toEqual(plain);
  });

  test('buildJob with drying on reorders, records waits and reports them; off leaves the job untouched', () => {
    const groups = [{ penId: 'p1', pen: { id: 'p1' }, polylines: stacked() }];
    const ctx = (drying) => ({ profile: a3, docSize: { width: 100, height: 100 }, settings: { optimize: { enabled: false }, drying } });
    const off = J.buildJob(groups, ctx(undefined));
    const off2 = J.buildJob(groups, ctx({ enabled: false, maxWet: 1 }));
    expect(JSON.stringify(off2)).toBe(JSON.stringify(off));
    const on = J.buildJob(groups, ctx({ enabled: true, maxWet: 3, drySeconds: 20, cellMm: 10 }));
    expect(on.drying.totalWait).toBeGreaterThan(0);
    expect(on.drying.peakAfter).toBeLessThanOrEqual(3);
    expect(Object.keys(on.pens[0].waitBefore).length).toBeGreaterThan(0);
    const est = E.estimateJob(on, a3);
    expect(est.waitSeconds).toBeCloseTo(on.drying.totalWait, 6);
    expect(est.seconds).toBeGreaterThan(E.estimateJob(off, a3).seconds + on.drying.totalWait - 1);
  });
});
