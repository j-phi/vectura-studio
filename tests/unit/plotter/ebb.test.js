/**
 * EBB (EiBotBoard / AxiDraw) driver, w3-output-b. Everything runs against the SIMULATED transport on a manual
 * clock. Nothing here proves the driver works on real hardware.
 */
const T = require('../../../src/core/plotter/serial-transport.js');
const { EbbSimulatorTransport } = require('../../../src/core/plotter/ebb-simulator.js');
const { EbbController, PLOTTER_DRIVERS } = require('../../../src/core/plotter/ebb-controller.js');
const { PlotterController } = require('../../../src/core/plotter/plotter-controller.js');
const E = require('../../../src/core/plotter/ebb-protocol.js');
const safety = require('../../../src/core/plotter/plot-safety.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');

const profile = PLOTTER_PROFILES.find((p) => p.id === 'axidraw-a3');
const sq = (x, y, s) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }, { x, y }];
const settings = { drawFeed: 3000, travelFeed: 9000 };
const jobOf = (groups, over) => Object.assign({
  returnToOrigin: true,
  pens: groups.map((paths, i) => ({ penId: `p${i}`, pen: { id: `p${i}`, name: `Pen ${i + 1}` }, settings, paths })),
}, over || {});
const GROUPS = [[sq(10, 10, 40), [{ x: 70, y: 20 }, { x: 120, y: 30 }]], [[{ x: 100, y: 100 }, { x: 150, y: 120 }, { x: 200, y: 100 }]]];

const setup = async (o) => {
  const opts = o || {};
  const clock = T.createManualClock();
  const sim = new EbbSimulatorTransport({ profile, clock });
  const ctrl = new EbbController(profile, sim, { scheduler: clock });
  const events = [];
  ['state', 'error', 'done', 'penChange', 'progress', 'origin', 'estop'].forEach((n) => ctrl.on(n, (p) => events.push({ name: n, p })));
  const run = (p, so) => clock.settle(p, so);
  await run(ctrl.connect());
  if (!opts.unconfirmed) ctrl.confirmMachineCorner();
  return { clock, sim, ctrl, events, run };
};
const until = async (clock, pred, max) => { let t = 0; while (!pred() && t < (max || 600000)) { await clock.advance(50); t += 50; } if (!pred()) throw new Error('until timed out'); };
const drawn = (sim) => sim.getTrace().filter((t) => t.pen);
const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const wantLen = (groups) => groups.reduce((n, paths) => n + paths.reduce((m, p) => { for (let i = 1; i < p.length; i++) m += len(p[i - 1], p[i]); return m; }, 0), 0);

afterEach(() => { PlotterController.resetOwnership(); });

describe('EBB protocol', () => {
  test('mixed-axis step mapping round-trips and signs are right', () => {
    expect(E.mmToSteps(10, 0, 80)).toEqual({ a1: 800, a2: 800 });
    expect(E.mmToSteps(0, 10, 80)).toEqual({ a1: 800, a2: -800 });
    const s = E.mmToSteps(12.5, -7.25, 80);
    const mm = E.stepsToMm(s.a1, s.a2, 80);
    expect(mm.x).toBeCloseTo(12.5, 2); expect(mm.y).toBeCloseTo(-7.25, 2);
  });

  test('duration follows the feed and never exceeds the 25 kHz step limit', () => {
    const e = E.ebbOf(profile);
    const slow = E.durationFor(100, 3000, E.mmToSteps(100, 0, 80), e);
    expect(slow).toBe(2000);
    // an absurd feed is held to the step rate: 8000 steps in at least 320 ms
    const fast = E.durationFor(100, 1e9, { a1: 8000, a2: 8000 }, e);
    expect(fast).toBeGreaterThanOrEqual(320);
    expect(8000 / (fast / 1000)).toBeLessThanOrEqual(25000);
  });

  test('command filter allows the driver set and refuses everything else', () => {
    ['V', 'EM,1,1', 'SC,4,18000', 'SC,5,14500', 'SP,1,250', 'SM,100,80,-80', 'CS', 'QS', 'QM', 'ES'].forEach((c) => expect(E.classifyCommand(c).ok).toBe(true));
    ['RB', 'BL', 'SC,1,5', 'SC,4,0', 'SM,10,5000,0', 'SM,0,1,1', 'SM,1.5,1,1', 'SP,2', 'EM,9,9', 'G1 X0', '$$', ''].forEach((c) => expect(E.classifyCommand(c).ok).toBe(false));
  });

  test('replies parse as ok, error or data', () => {
    expect(E.parseReply('OK').kind).toBe('ok');
    expect(E.parseReply('!8 Err: Unknown command')).toMatchObject({ kind: 'error', code: 8 });
    expect(E.parseReply('EBBv13_and_above EB Firmware Version 2.7.0').kind).toBe('data');
  });

  test('toEbb compiles a job: preamble, relative SM moves, pen up/down around each path, return to origin', () => {
    const p = E.toEbb(jobOf([[[{ x: 10, y: 0 }, { x: 10, y: 10 }]]]), profile);
    expect(p.lines.slice(0, 4)).toEqual(['EM,1,1', 'SC,4,18000', 'SC,5,14500', 'SP,1,250']);
    expect(p.pathCount).toBe(1);
    expect(p.lines[p.pathStartIndices[0]]).toMatch(/^SM,/);
    expect(p.lines[p.pathResumeFrom[0]]).toBe('SP,0,250');
    const sm = p.lines.filter((l) => l.startsWith('SM'));
    // travel (800,800), draw (+800,-800), return (-1600,0)
    expect(sm.map((l) => l.split(',').slice(2).join(','))).toEqual(['800,800', '800,-800', '-1600,0']);
    expect(p.lines[p.lines.length - 1]).toMatch(/^SM/);
    p.lines.forEach((l) => expect(E.classifyCommand(l).ok).toBe(true));
  });

  test('airPlot never lowers the pen; re-dip jobs are refused with a message', () => {
    const p = E.toEbb(jobOf([[sq(5, 5, 10)]]), profile, { airPlot: true });
    expect(p.lines.some((l) => l.startsWith('SP,0'))).toBe(false);
    const j = jobOf([[sq(5, 5, 10)]]); j.pens[0].reload = { every: 10 };
    expect(() => E.toEbb(j, profile)).toThrow(/re-dip/i);
  });

  test('feed is capped to the profile limit', () => {
    const j = jobOf([[[{ x: 0, y: 0 }, { x: 100, y: 0 }]]]); j.pens[0].settings = { drawFeed: 1e7, travelFeed: 1e7 };
    const p = E.toEbb(j, profile);
    p.lines.filter((l) => l.startsWith('SM')).forEach((l) => {
      const [, ms, a1] = l.split(',').map(Number);
      expect(Math.abs(a1) / 80 / (ms / 1000) * 60).toBeLessThanOrEqual(12000 * 1.02);
    });
  });
});

describe('EBB profiles', () => {
  test('are ebb-driver profiles, valid, untested, and the driver is registered', () => {
    const ebb = PLOTTER_PROFILES.filter((p) => p.driver === 'ebb');
    expect(ebb.map((p) => p.id)).toEqual(['ebb-generic', 'axidraw-v3', 'axidraw-a3']);
    ebb.forEach((p) => { expect(p.tested).toBe(false); expect(safety.validateProfile(p)).toEqual({ ok: true, errors: [] }); });
    expect(typeof PLOTTER_DRIVERS.ebb.createController).toBe('function');
  });
});

describe('EbbSimulatorTransport', () => {
  test('answers V, rejects unknown commands, rejects over-rate moves, needs EM before SM', async () => {
    const clock = T.createManualClock();
    const sim = new EbbSimulatorTransport({ profile, clock });
    const got = []; sim.onLine((l) => got.push(l));
    await sim.open();
    await sim.writeLine('V'); await sim.writeLine('XX'); await sim.writeLine('SM,100,80,80'); await sim.writeLine('EM,1,1'); await sim.writeLine('SM,1,5000,0');
    await clock.flush();
    expect(got[0]).toMatch(/EBB/);
    expect(got[1]).toMatch(/^!/);
    expect(got[2]).toMatch(/not enabled/);
    expect(got[3]).toBe('OK');
    expect(got[4]).toMatch(/above the 25000/);
  });

  test('holds the OK when the FIFO is full and runs motion on the clock', async () => {
    const clock = T.createManualClock();
    const sim = new EbbSimulatorTransport({ profile, clock });
    const got = []; sim.onLine((l) => got.push(l));
    await sim.open();
    await sim.writeLine('EM,1,1');
    for (let i = 0; i < 5; i++) await sim.writeLine('SM,1000,80,80');
    await clock.flush();
    expect(got.filter((l) => l === 'OK').length).toBe(1 + 3); // EM + FIFO depth 3
    await clock.advance(1000);
    expect(got.filter((l) => l === 'OK').length).toBe(1 + 4);
    await clock.advance(5000);
    expect(got.filter((l) => l === 'OK').length).toBe(1 + 5);
    expect(sim.getPosition().x).toBeCloseTo(5, 3);
  });
});

describe('EbbController', () => {
  test('connect: version handshake, motors on, pen up, origin not yet set, nothing drawn', async () => {
    const s = await setup({ unconfirmed: true });
    expect(s.ctrl.state).toBe('idle');
    expect(s.ctrl.firmware.version).toMatch(/EBB/);
    expect(s.ctrl.originSet).toBe(false);
    expect(s.sim.log.slice(0, 5)).toEqual(['V', 'EM,1,1', 'SC,4,18000', 'SC,5,14500', 'CS']);
    expect(s.sim.penDown).toBe(false);
    expect(drawn(s.sim)).toHaveLength(0);
    expect(s.ctrl.machineCornerConfirmed).toBe(false);
  });

  test('a port that does not answer like an EBB is refused', async () => {
    const clock = T.createManualClock();
    const sim = new EbbSimulatorTransport({ profile, clock, version: 'Grbl 1.1h' });
    const ctrl = new EbbController(profile, sim, { scheduler: clock });
    await expect(clock.settle(ctrl.connect())).rejects.toThrow(/did not answer like an EiBotBoard/);
    expect(ctrl.state).toBe('disconnected');
  });

  test('plots the job: drawn geometry matches the input, ends pen up at the origin', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const prog = E.toEbb(jobOf(GROUPS), profile, { penChange: 'continue' });
    const res = await s.run(s.ctrl.run(prog, { penChange: 'continue' }));
    expect(res.status).toBe('done');
    const d = drawn(s.sim);
    expect(d.reduce((n, g) => n + len(g.from, g.to), 0)).toBeCloseTo(wantLen(GROUPS), 1);
    expect(d[0].from.x).toBeCloseTo(10, 1); expect(d[0].from.y).toBeCloseTo(10, 1);
    expect(s.sim.penDown).toBe(false);
    const pos = s.sim.getPosition();
    expect(Math.hypot(pos.x, pos.y)).toBeLessThan(0.05);
    expect(s.sim.stats.rejected).toBe(0);
    expect(s.sim.stats.maxStepRateSeen).toBeLessThanOrEqual(25000);
    s.sim.log.forEach((l) => expect(E.classifyCommand(l).ok).toBe(true));
    expect(s.events.filter((e) => e.name === 'progress').pop().p.percent).toBe(100);
  });

  test('refuses a job when the origin is not set, when busy, and when any line is blocked', async () => {
    const s = await setup();
    const prog = E.toEbb(jobOf(GROUPS), profile, {});
    await expect(s.ctrl.run(prog, {})).rejects.toMatchObject({ code: 'origin-not-set' });
    await s.run(s.ctrl.setOrigin());
    const bad = Object.assign({}, prog, { lines: prog.lines.concat(['RB']) });
    await expect(s.ctrl.run(bad, {})).rejects.toMatchObject({ code: 'blocked' });
    expect(s.sim.log).not.toContain('RB');
  });

  test('pause holds new moves, resume finishes; the drawing is complete and not doubled', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const prog = E.toEbb(jobOf(GROUPS), profile, {});
    const p = s.ctrl.run(prog, { penChange: 'continue' });
    await s.clock.advance(1500);
    s.ctrl.pause();
    await s.clock.advance(5000); // queued moves finish; nothing new starts
    const before = s.sim.stats.motionCommands;
    await s.clock.advance(5000);
    expect(s.sim.stats.motionCommands).toBe(before);
    expect(s.ctrl.state).toBe('paused');
    s.ctrl.resume();
    await s.run(p);
    expect(drawn(s.sim).reduce((n, g) => n + len(g.from, g.to), 0)).toBeCloseTo(wantLen(GROUPS), 1);
  });

  test('stop sends ES, lifts the pen, re-reads steps and records a resume point', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const p = s.ctrl.run(E.toEbb(jobOf(GROUPS), profile, {}), { penChange: 'continue' });
    await s.clock.advance(4000);
    const r = await s.run(s.ctrl.stop());
    expect(r.stopped).toBe(true);
    const res = await s.run(p);
    expect(res.aborted).toBe(true);
    expect(s.sim.log).toContain('ES');
    expect(s.sim.penDown).toBe(false);
    expect(s.ctrl.state).toBe('idle');
    expect(s.ctrl.resumePoint).toMatchObject({ pathIndex: expect.any(Number) });
    // dead reckoning matches the board
    const pos = s.sim.getPosition(); const m = s.ctrl.status.mpos;
    expect(m.x).toBeCloseTo(pos.x, 2); expect(m.y).toBeCloseTo(pos.y, 2);
  });

  test('emergency stop writes ES before any await and ends idle with the pen up', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const p = s.ctrl.run(E.toEbb(jobOf(GROUPS), profile, {}), { penChange: 'continue' });
    await s.clock.advance(3000);
    const n = s.sim.log.length;
    const estop = s.ctrl.emergencyStop();
    expect(s.sim.log.length).toBe(n + 1);
    expect(s.sim.log[n]).toBe('ES');
    await s.run(estop);
    await s.run(p);
    expect(s.events.some((e) => e.name === 'estop')).toBe(true);
    expect(s.sim.penDown).toBe(false);
  });

  test('pen change parks at the origin with the pen up, waits, then continues where it left off', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const prog = E.toEbb(jobOf(GROUPS), profile, {});
    expect(prog.penChangeIndices).toHaveLength(1);
    const p = s.ctrl.run(prog, { penChange: 'pause', pens: [{}, {}] });
    await until(s.clock, () => s.ctrl.state === 'penChange');
    await s.clock.advance(3000);
    expect(s.sim.penDown).toBe(false);
    const pos = s.sim.getPosition();
    expect(Math.hypot(pos.x, pos.y)).toBeLessThan(0.05);
    await s.run(s.ctrl.continuePenChange());
    const res = await s.run(p);
    expect(res.status).toBe('done');
    expect(drawn(s.sim).reduce((n, g) => n + len(g.from, g.to), 0)).toBeCloseTo(wantLen(GROUPS), 1);
    expect(s.events.filter((e) => e.name === 'penChange')).toHaveLength(1);
  });

  test('resume from a path draws only the remaining paths', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const prog = E.toEbb(jobOf(GROUPS), profile, { penChange: 'continue' });
    const res = await s.run(s.ctrl.run(prog, { penChange: 'continue', startPath: 2 }));
    expect(res.status).toBe('done');
    const d = drawn(s.sim);
    expect(d[0].from.x).toBeCloseTo(100, 1); expect(d[0].from.y).toBeCloseTo(100, 1);
    expect(d.reduce((n, g) => n + len(g.from, g.to), 0)).toBeCloseTo(wantLen([GROUPS[1]]), 1);
  });

  test('a board error stops the job safely and reports it', async () => {
    const s = await setup();
    await s.run(s.ctrl.setOrigin());
    const orig = s.sim._exec.bind(s.sim);
    let n = 0;
    s.sim._exec = (line, name) => { if (name === 'SM' && ++n === 3) { s.sim._bad('forced fault'); return; } orig(line, name); };
    const res = await s.run(s.ctrl.run(E.toEbb(jobOf(GROUPS), profile, {}), { penChange: 'continue' }));
    expect(res.aborted).toBe(true);
    expect(res.status).toBe('error');
    await until(s.clock, () => s.ctrl.state === 'idle'); // the stop sequence (pen up) finishes after the job result
    expect(s.events.some((e) => e.name === 'error' && /forced fault/.test(e.p.message))).toBe(true);
    expect(s.sim.penDown).toBe(false);
  });

  test('jog stays inside the work area and goTo refuses a target outside it', async () => {
    const s = await setup();
    const r = await s.run(s.ctrl.jog(-50, -50, 3000));
    expect(r.sent).toBe(false);
    expect(r.atLimit.any).toBe(true);
    const ok = await s.run(s.ctrl.jog(10, 5, 3000));
    expect(ok.sent).toBe(true);
    expect(s.sim.getPosition().x).toBeCloseTo(10, 2);
    await expect(s.ctrl.goTo(9999, 0)).rejects.toMatchObject({ code: 'out-of-bounds' });
  });

  test('moves far from the start corner are refused until the corner is confirmed', async () => {
    const s = await setup({ unconfirmed: true });
    await expect(s.ctrl.goTo(200, 100)).rejects.toMatchObject({ code: 'corner-unconfirmed' });
  });

  test('an unplug while connected ends in disconnected with a fatal error event', async () => {
    const s = await setup();
    s.sim.disconnect('cable pulled');
    expect(s.ctrl.state).toBe('disconnected');
    expect(s.events.some((e) => e.name === 'error' && e.p.fatal)).toBe(true);
  });
});
