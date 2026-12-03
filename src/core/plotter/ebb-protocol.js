/* w3-output-b */
/**
 * EbbProtocol: command builders, reply parser, command filter and job compiler for EiBotBoard (EBB) plotters
 * (AxiDraw and compatible). Written from the public EBB command documentation. UNTESTED ON HARDWARE: it has only
 * ever talked to the simulated transport (ebb-simulator.js).
 *
 * Commands used (each is one ASCII line ending in CR; the board answers "OK" unless noted):
 *   V                      firmware version (one text line, no OK)
 *   EM,a,b                 enable motors; 1 = 16x microstepping (80 steps/mm on an AxiDraw), 0,0 = motors off
 *   SC,4,n / SC,5,n        servo pen-up / pen-down position (units of 83.3 ns)
 *   SP,v,ms                pen up (1) or down (0), then wait ms
 *   SM,ms,a1,a2            stepper move: duration in ms and signed steps for motor 1 and motor 2
 *   CS                     clear the step counters (sets the origin)
 *   QS / QP / QM / QB      queries: step counters, pen state, motion status, button
 *   ES                     emergency stop: halt motion and flush the queue
 *
 * AxiDraw motors are mixed (CoreXY style): a1 = dx + dy and a2 = dx - dy (steps). +x moves right; +y moves toward
 * the user, which is down the page when the carriage starts at the top-left corner.
 *
 *   toEbb(job, profile, opts) -> { lines, pathStartIndices, penChangeIndices, pathCount, bounds, bbox, ebb: true }
 */
(() => {
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const PS = () => (isNode ? require('./plot-safety.js') : window.Vectura.PlotSafety);

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const MAX_DURATION_MS = 16777215;
  const ALLOWED = ['V', 'EM', 'SC', 'SP', 'SM', 'CS', 'QS', 'QP', 'QM', 'QB', 'ES'];

  // Defaults for an EBB profile; a profile's `ebb` block overrides these field by field.
  const EBB_DEFAULTS = {
    stepsPerMm: 80, // EM,1,1: 16x microstepping, 2032 steps per inch
    maxStepRate: 25000, // steps per second per motor (EBB limit is 25 kHz)
    penUpPos: 18000, // SC,4 value
    penDownPos: 14500, // SC,5 value
    penUpMs: 250,
    penDownMs: 250,
    fifoDepth: 3,
  };

  const ebbOf = (profile) => Object.assign({}, EBB_DEFAULTS, (profile && profile.ebb) || {});

  const cmd = {
    version: () => 'V',
    enableMotors: (mode) => (mode ? `EM,${mode},${mode}` : 'EM,0,0'),
    penUpPos: (n) => `SC,4,${Math.round(n)}`,
    penDownPos: (n) => `SC,5,${Math.round(n)}`,
    pen: (up, ms) => `SP,${up ? 1 : 0},${Math.max(0, Math.round(ms || 0))}`,
    move: (ms, a1, a2) => `SM,${Math.round(ms)},${Math.round(a1)},${Math.round(a2)}`,
    clearSteps: () => 'CS',
    querySteps: () => 'QS',
    queryPen: () => 'QP',
    queryMotion: () => 'QM',
    queryButton: () => 'QB',
    emergencyStop: () => 'ES',
  };

  // mm (machine x, y) <-> motor steps
  const mmToSteps = (x, y, spm) => ({ a1: Math.round((x + y) * spm), a2: Math.round((x - y) * spm) });
  const stepsToMm = (a1, a2, spm) => ({ x: (a1 + a2) / 2 / spm, y: (a1 - a2) / 2 / spm });

  // Duration in ms for a step move at a feed (mm/min), never faster than the step-rate limit.
  const durationFor = (distMm, feedMmMin, steps, e) => {
    const byFeed = feedMmMin > 0 ? (distMm / feedMmMin) * 60000 : 1;
    const peak = Math.max(Math.abs(steps.a1), Math.abs(steps.a2));
    const byRate = (peak / e.maxStepRate) * 1000;
    return Math.min(MAX_DURATION_MS, Math.max(1, Math.ceil(Math.max(byFeed, byRate))));
  };

  // Reply parsing. Returns { kind: 'ok' | 'error' | 'data', text, code? }.
  const parseReply = (line) => {
    const t = String(line === undefined || line === null ? '' : line).trim();
    if (t === 'OK') return { kind: 'ok', text: t };
    const err = /^!(\d+)?\s*(?:Err:?)?\s*(.*)$/i.exec(t);
    if (err) return { kind: 'error', text: err[2] || 'Unknown error', code: err[1] === undefined ? null : Number(err[1]) };
    return { kind: 'data', text: t };
  };

  // Command filter. Only the commands this driver needs may reach the board; SM and SC values are range checked.
  const classifyCommand = (line, opts) => {
    const o = opts || {};
    const e = Object.assign({}, EBB_DEFAULTS, o.ebb || {});
    const t = String(line === undefined || line === null ? '' : line).trim();
    if (!t) return { ok: false, reason: 'Empty command.' };
    const parts = t.split(',');
    const name = parts[0].toUpperCase();
    if (!ALLOWED.includes(name)) return { ok: false, reason: `The ${name} command is not allowed.` };
    const nums = parts.slice(1).map((p) => (p.trim() === '' ? NaN : Number(p)));
    if (nums.some((n) => !Number.isFinite(n) || Math.round(n) !== n)) {
      if (parts.length > 1) return { ok: false, reason: 'Arguments must be whole numbers.' };
    }
    if (name === 'SM') {
      if (nums.length !== 3) return { ok: false, reason: 'SM needs duration, motor 1 steps and motor 2 steps.' };
      const [ms, a1, a2] = nums;
      if (ms < 1 || ms > MAX_DURATION_MS) return { ok: false, reason: 'SM duration must be 1 to 16777215 ms.' };
      if (Math.max(Math.abs(a1), Math.abs(a2)) / (ms / 1000) > e.maxStepRate + 1e-6) return { ok: false, reason: 'SM would exceed the step rate limit.' };
    } else if (name === 'SC') {
      if (nums.length !== 2 || (nums[0] !== 4 && nums[0] !== 5)) return { ok: false, reason: 'Only SC,4 and SC,5 (pen positions) are allowed.' };
      if (nums[1] < 1 || nums[1] > 65535) return { ok: false, reason: 'Servo position must be 1 to 65535.' };
    } else if (name === 'SP') {
      if (nums.length < 1 || nums.length > 2 || (nums[0] !== 0 && nums[0] !== 1)) return { ok: false, reason: 'SP needs 0 (down) or 1 (up).' };
      if (nums.length === 2 && (nums[1] < 0 || nums[1] > 65535)) return { ok: false, reason: 'SP delay must be 0 to 65535 ms.' };
    } else if (name === 'EM') {
      if (nums.length < 1 || nums.length > 2 || nums.some((n) => n < 0 || n > 5)) return { ok: false, reason: 'EM mode must be 0 to 5.' };
    }
    return { ok: true };
  };

  const posOf = (p) => ({ x: p.x, y: p.y });

  /**
   * Compile a PlotJob (machine mm relative to the work origin) into EBB lines. The carriage starts at the origin.
   * opts: { airPlot, startPath }. Refuses anything it cannot do (ink dips) with a message.
   */
  const toEbb = (job, profile, opts) => {
    const o = opts || {};
    const S = PS();
    const prof = S.normalizeProfile(profile || {});
    const e = ebbOf(prof);
    const spm = e.stepsPerMm;
    const cap = (f) => Math.min(f > 0 ? f : 1, prof.limits && prof.limits.maxFeedXY ? prof.limits.maxFeedXY : Infinity);
    const lines = [];
    const penChangeIndices = [];
    const pathStartIndices = [];
    const pathStartSteps = [];
    const pathResumeFrom = [];
    const pathDrawStarts = []; // w4-output-a
    const add = (text) => {
      const r = classifyCommand(text, { ebb: e });
      if (!r.ok) throw new Error(`Refusing to emit blocked EBB command "${text}": ${r.reason}`);
      lines.push(text);
      return lines.length - 1;
    };
    const air = !!(o.airPlot || job.airPlot);
    let cur = { x: 0, y: 0 }; // exact (rounded) position in steps is tracked so rounding never accumulates
    let curSteps = { a1: 0, a2: 0 };
    let penDown = false;
    const up = () => { add(cmd.pen(true, e.penUpMs)); penDown = false; };
    const down = () => { add(cmd.pen(air ? true : false, e.penDownMs)); penDown = !air; };
    const moveTo = (pt, feed) => {
      const target = mmToSteps(pt.x, pt.y, spm);
      const d = { a1: target.a1 - curSteps.a1, a2: target.a2 - curSteps.a2 };
      if (d.a1 === 0 && d.a2 === 0) return -1;
      const dist = Math.hypot(pt.x - cur.x, pt.y - cur.y);
      const ms = durationFor(dist, cap(feed), d, e);
      const idx = add(cmd.move(ms, d.a1, d.a2));
      curSteps = target; cur = posOf(pt);
      return idx;
    };

    add(cmd.enableMotors(1));
    add(cmd.penUpPos(e.penUpPos));
    add(cmd.penDownPos(e.penDownPos));
    up();
    const preambleEnd = lines.length;
    let emitted = 0;
    (job.pens || []).forEach((pen) => {
      const paths = (pen.paths || []).filter((p) => p && p.length >= 2);
      if (!paths.length) return;
      if (pen.reload) throw new Error('Ink dips (re-dip) are not supported on EBB plotters. Turn off the re-dip option for this pen.');
      const s = pen.settings || {};
      const drawFeed = isNum(s.drawFeed) ? s.drawFeed : prof.motion.drawFeed;
      const travelFeed = isNum(s.travelFeed) ? s.travelFeed : prof.motion.travelFeed;
      if (emitted > 0 && job.penChange !== 'continue' && o.penChange !== 'continue') penChangeIndices.push(lines.length);
      emitted += 1;
      paths.forEach((path) => {
        const t = moveTo(path[0], travelFeed);
        pathStartIndices.push(t >= 0 ? t : lines.length);
        pathStartSteps.push({ a1: curSteps.a1, a2: curSteps.a2 });
        pathResumeFrom.push(lines.length);
        down();
        pathDrawStarts.push(lines.length); // w4-output-a
        for (let i = 1; i < path.length; i++) moveTo(path[i], drawFeed);
        up();
      });
    });
    if (job.returnToOrigin !== false && (cur.x !== 0 || cur.y !== 0)) {
      const last = (job.pens || []).filter((p) => p.paths && p.paths.length).slice(-1)[0];
      moveTo({ x: 0, y: 0 }, last && last.settings && isNum(last.settings.travelFeed) ? last.settings.travelFeed : prof.motion.travelFeed);
    }
    const bounds = job.bounds || null;
    return { lines, preambleEnd, pathStartSteps, pathResumeFrom, pathDrawStarts, stepsPerMm: spm, penChangeIndices, pathStartIndices, pathCount: pathStartIndices.length, bounds, bbox: job.bbox || null, ebb: true };
  };

  const api = { EBB_DEFAULTS, ebbOf, cmd, mmToSteps, stepsToMm, durationFor, parseReply, classifyCommand, toEbb, MAX_DURATION_MS, ALLOWED };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.EbbProtocol = api;
  }
  if (isNode) module.exports = api;
})();
/* end w3-output-b */
