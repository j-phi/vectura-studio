/** w4-output-a: resumable plots. Simulated transports only; no real hardware. */
const T = require('../../../src/core/plotter/serial-transport.js');
const { PlotterController } = require('../../../src/core/plotter/plotter-controller.js');
const { EbbController } = require('../../../src/core/plotter/ebb-controller.js');
const { EbbSimulatorTransport } = require('../../../src/core/plotter/ebb-simulator.js');
const E = require('../../../src/core/plotter/ebb-protocol.js');
const J = require('../../../src/core/plotter/plot-job.js');
const R = require('../../../src/core/plotter/plot-resume.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');

const a3 = PLOTTER_PROFILES.find((p) => p.id === 'uunatek-3-a3');
const axi = PLOTTER_PROFILES.find((p) => p.id === 'axidraw-a3');
const pt = (x, y) => ({ x, y });
const S = { drawFeed: 3000, travelFeed: 9000, zFeed: 5000, down: 3, up: 0, downDelay: 0, upDelay: 0 };
// path 0: 100 mm, path 1: 100 mm, path 2: a long 300 mm line
const PATHS = () => [[pt(10, 10), pt(110, 10)], [pt(10, 30), pt(110, 30)], Array.from({ length: 31 }, (_, i) => pt(10 + i * 10, 60))];
const mkJob = () => ({ units: 'mm', returnToOrigin: false, pens: [{ pen: { id: 'p1', name: 'B', color: '#111' }, paths: PATHS(), settings: Object.assign({}, S) }] });
const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const onLine = (s) => Math.abs(s.from.y - 60) < 1e-3 && Math.abs(s.to.y - 60) < 1e-3;

describe('PlotResume (pure)', () => {
  test('describe names path, total and mm along', () => {
    expect(R.describe({ pathIndex: 36, alongMm: 42 }, 120)).toBe('path 37 of 120, 42 mm along');
  });

  test('planResume backs up inside a path', () => {
    const p = R.planResume(mkJob(), { pathIndex: 0, alongMm: 42 }, 5);
    expect(p).toMatchObject({ pathIndex: 0, backedUpMm: 5 });
    expect(p.alongMm).toBeCloseTo(37, 9);
  });

  test('planResume spills back into earlier paths of the same pen with no gap', () => {
    const p = R.planResume(mkJob(), { pathIndex: 1, alongMm: 3 }, 8);
    expect(p.pathIndex).toBe(0);
    expect(p.alongMm).toBeCloseTo(95, 9);
    expect(p.backedUpMm).toBeCloseTo(8, 9);
  });

  test('planResume stops at the start of the plot and never crosses a pen change', () => {
    expect(R.planResume(mkJob(), { pathIndex: 0, alongMm: 2 }, 50)).toMatchObject({ pathIndex: 0, alongMm: 0, backedUpMm: 2 });
    const two = mkJob(); two.pens.push({ pen: { id: 'p2' }, paths: [[pt(0, 0), pt(10, 0)]], settings: Object.assign({}, S) });
    const p = R.planResume(two, { pathIndex: 3, alongMm: 1 }, 50);
    expect(p.pathIndex).toBe(3); expect(p.alongMm).toBe(0);
  });

  test('sliceJob starts exactly at the plan point and keeps later paths whole', () => {
    const j = R.sliceJob(mkJob(), { pathIndex: 2, alongMm: 100 });
    expect(j.pens[0].paths).toHaveLength(1);
    expect(j.pens[0].paths[0][0].x).toBeCloseTo(110, 9);
    expect(j.pens[0].paths[0][1]).toEqual(pt(120, 60));
    const k = R.sliceJob(mkJob(), { pathIndex: 1, alongMm: 0 });
    expect(k.pens[0].paths).toEqual([PATHS()[1], PATHS()[2]]);
  });

  test('sliceJob keeps the job stats true for the trimmed copy', () => {
    const job = mkJob(); job.stats = { pathCount: 3, drawLength: 500, estSeconds: 99 };
    const j = R.sliceJob(job, { pathIndex: 2, alongMm: 100 });
    expect(j.stats.pathCount).toBe(1);
    expect(j.stats.drawLength).toBeCloseTo(200, 6);
    expect(job.stats.pathCount).toBe(3);
  });

  test('sliceJob drops earlier paths and re-indexes reload and wait marks', () => {
    const job = mkJob();
    job.pens[0].reloadBefore = [0, 2]; job.pens[0].waitBefore = { 1: 5, 2: 7 };
    const j = R.sliceJob(job, { pathIndex: 1, alongMm: 10 });
    expect(j.pens[0].reloadBefore).toEqual([1]);
    expect(j.pens[0].waitBefore).toEqual({ 1: 7 });
  });
});

describe('resume points carry mm along (GRBL, simulated)', () => {
  afterEach(() => { PlotterController.resetOwnership(); });
  const start = async () => {
    PlotterController.resetOwnership();
    const clock = T.createManualClock();
    const sim = new T.SimulatorTransport({ profile: a3, clock });
    const ctrl = new PlotterController(a3, sim, { scheduler: clock });
    await clock.settle(ctrl.connect());
    ctrl.confirmMachineCorner();
    await clock.settle(ctrl.setOrigin());
    return { clock, sim, ctrl };
  };

  test('toGcode reports where drawing starts for every path', () => {
    const g = J.toGcode(mkJob(), a3);
    expect(g.pathDrawStarts).toHaveLength(3);
    g.pathDrawStarts.forEach((d, i) => { expect(d).toBeGreaterThan(g.pathStartIndices[i]); });
    expect(R.alongMm(g, 2, g.pathDrawStarts[2] - 1)).toBe(0);
    expect(R.alongMm(g, 0, g.pathDrawStarts[0])).toBeCloseTo(100, 6);
  });

  test('stop mid-path records alongMm; resume with a back-up leaves no gap', async () => {
    const { clock, sim, ctrl } = await start();
    const job = mkJob();
    const p = ctrl.run(J.toGcode(job, a3), { penChange: 'continue' });
    let t = 0;
    while (sim.getTrace().filter(onLine).length < 6 && t < 600000) { await clock.advance(50); t += 50; }
    await clock.settle(ctrl.stop());
    const res = await clock.settle(p);
    const rp = res.resumePoint;
    expect(rp.pathIndex).toBe(2);
    expect(rp.alongMm).toBeGreaterThan(0);
    expect(rp.alongMm).toBeLessThanOrEqual(300);
    const plan = R.planResume(job, rp, 5);
    expect(plan.pathIndex).toBe(2);
    expect(plan.alongMm).toBeCloseTo(Math.max(0, rp.alongMm - 5), 6);
    const reached = Math.max(...sim.getTrace().filter(onLine).map((s) => s.to.x)) - 10;
    // the plan restarts at or before the furthest point the pen drew: no gap
    expect(plan.alongMm).toBeLessThanOrEqual(reached + 1e-6);
    sim.clearTrace();
    await clock.settle(ctrl.run(J.toGcode(R.sliceJob(job, plan), a3), { penChange: 'continue' }));
    const drawn = sim.getTrace().filter(onLine);
    expect(drawn.length).toBeGreaterThan(0);
    expect(Math.min(...drawn.map((s) => s.from.x))).toBeCloseTo(10 + plan.alongMm, 3);
    expect(Math.max(...drawn.map((s) => s.to.x))).toBeCloseTo(310, 3);
  });

  test('pause then resume returns to the exact spot: same drawing as an uninterrupted plot', async () => {
    const trace = async (pause) => {
      const { clock, sim, ctrl } = await start();
      const p = ctrl.run(J.toGcode(mkJob(), a3), { penChange: 'continue' });
      if (pause) {
        await clock.advance(3000);
        ctrl.pause();
        await clock.advance(20000);
        ctrl.resume();
      }
      await clock.settle(p);
      // merge touching segments: a pause may split one segment in two without changing the drawing
      const out = [];
      sim.getTrace().filter((s) => s.z > 1).forEach((s) => {
        const last = out[out.length - 1];
        if (last && Math.hypot(last.to.x - s.from.x, last.to.y - s.from.y) < 1e-3 && Math.abs((last.to.x - last.from.x) * (s.to.y - s.from.y) - (last.to.y - last.from.y) * (s.to.x - s.from.x)) < 1e-3) last.to = s.to;
        else out.push({ from: s.from, to: s.to });
      });
      return out.map((s) => [s.from.x, s.from.y, s.to.x, s.to.y].map((v) => Math.round(v * 100) / 100).join(','));
    };
    const plain = await trace(false);
    const paused = await trace(true);
    expect(plain.length).toBeGreaterThan(0);
    expect(paused).toEqual(plain);
  });
});

describe('resume points carry mm along (EBB, simulated)', () => {
  afterEach(() => { PlotterController.resetOwnership(); });

  test('stop mid-path records alongMm; the sliced job restarts at the planned point', async () => {
    const clock = T.createManualClock();
    const sim = new EbbSimulatorTransport({ profile: axi, clock });
    const ctrl = new EbbController(axi, sim, { scheduler: clock });
    await clock.settle(ctrl.connect());
    ctrl.confirmMachineCorner();
    await clock.settle(ctrl.setOrigin());
    const job = mkJob();
    const p = ctrl.run(E.toEbb(job, axi, {}), { penChange: 'continue' });
    let t = 0;
    while (sim.getTrace().filter((g) => g.pen && Math.abs(g.from.y - 60) < 1e-3).length < 6 && t < 600000) { await clock.advance(50); t += 50; }
    await clock.settle(ctrl.stop());
    const res = await clock.settle(p);
    const rp = res.resumePoint;
    expect(rp.pathIndex).toBe(2);
    expect(rp.alongMm).toBeGreaterThan(0);
    expect(rp.pathCount).toBe(3);
    const plan = R.planResume(job, rp, 5);
    const before = sim.getTrace().length;
    await clock.settle(ctrl.run(E.toEbb(R.sliceJob(job, plan), axi, {}), { penChange: 'continue' }));
    const drawn = sim.getTrace().slice(before).filter((g) => g.pen);
    expect(drawn[0].from.x).toBeCloseTo(10 + plan.alongMm, 1);
    expect(drawn.reduce((n, g) => n + len(g.from, g.to), 0)).toBeCloseTo(300 - plan.alongMm, 1);
  });
});
