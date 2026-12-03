/**
 * Acceleration-aware plot time estimate (pure, no DOM, no serial port).
 *
 * Works on the same PlotJob the Send to Plotter panel streams. Every move is a trapezoid in speed:
 * accelerate, cruise at the feed, decelerate. Inside a pen-down path the speed at each corner is limited
 * the way GRBL limits it (junction deviation), so a sharp corner is slower than a straight line. Pen-up
 * travel is one stop-to-stop trapezoid at the travel feed. Every path pays a pen-down and a pen-up
 * allowance (Z move plus dwell), which are full stops.
 *
 * buildTimeline() returns the segment-by-segment schedule that the plot simulation plays, so the
 * simulated clock and the estimate are the same number by construction.
 *
 * Exposes window.Vectura.PlotEstimate (and module.exports for tests).
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const num = (v, fb) => (isNum(v) ? v : fb);
  const nonNeg = (v, fb) => (isNum(v) && v >= 0 ? v : fb);

  const KIND = { DRAW: 0, TRAVEL: 1, PEN_DOWN: 2, PEN_UP: 3, DIP: 4, WAIT: 5 /* w3-output-a: drying wait */ };
  const KIND_NAMES = ['draw', 'travel', 'pen-down', 'pen-up', 'dip', 'wait'];

  const DEFAULT_ACCEL = 2000; // mm/s^2, the UUNATEK factory (Standard) mode
  const DEFAULT_JUNCTION_DEVIATION = 0.01; // mm, the GRBL default ($11)

  const EXCLUDED = [
    'Manual pen changes (the plot waits for you)',
    'Homing and setting the origin',
    'Pauses, and stalls when the serial link cannot keep up with very dense curves',
  ];
  const EXCLUDED_NOTE = `Not included: ${EXCLUDED.map((s) => s.charAt(0).toLowerCase() + s.slice(1)).join('; ')}.`;

  const pad2 = (n) => String(n).padStart(2, '0');

  // "42 s", "3 min 05 s", "1 h 02 min". Never "0 min" for a short job.
  const formatDuration = (sec) => {
    if (!isNum(sec) || sec < 0) return '–';
    if (sec > 0 && sec < 0.5) return 'under 1 s';
    const s = Math.round(sec);
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min ${pad2(s % 60)} s`;
    return `${Math.floor(s / 3600)} h ${pad2(Math.floor((s % 3600) / 60))} min`;
  };

  // Clock style for the simulation readout: 0:42, 3:05, 1:02:09.
  const formatClock = (sec) => {
    const s = Math.max(0, Math.floor(isNum(sec) ? sec : 0));
    const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${pad2(m)}:${pad2(s % 60)}` : `${m}:${pad2(s % 60)}`;
  };

  // Acceleration (mm/s^2) and junction deviation (mm) for a profile. Firmware $120/$121 win when known.
  const resolveMotion = (profile, opts) => {
    const o = opts || {};
    const p = profile || {};
    const fw = o.firmware || null;
    let accel = null;
    if (isNum(o.accel) && o.accel > 0) accel = o.accel;
    if (accel === null && fw && isNum(fw[120]) && fw[120] > 0) {
      accel = isNum(fw[121]) && fw[121] > 0 ? Math.min(fw[120], fw[121]) : fw[120];
    }
    if (accel === null && p.motion && isNum(p.motion.accel) && p.motion.accel > 0) accel = p.motion.accel;
    if (accel === null && p.specs && Array.isArray(p.specs.speedModes)) {
      const mode = p.specs.speedModes.find((m) => m.id === 'standard') || p.specs.speedModes[0];
      if (mode && mode.axes && mode.axes.x && mode.axes.y) accel = Math.min(mode.axes.x.maxAccel, mode.axes.y.maxAccel);
    }
    if (!isNum(accel) || accel <= 0) accel = DEFAULT_ACCEL;
    let jd = isNum(o.junctionDeviation) ? o.junctionDeviation : null;
    if (jd === null && p.motion && isNum(p.motion.junctionDeviation)) jd = p.motion.junctionDeviation;
    if (!isNum(jd) || jd <= 0) jd = DEFAULT_JUNCTION_DEVIATION;
    return { accel, junctionDeviation: jd };
  };

  // Time for one move of length L from speed v0 to v1 with nominal speed vn. Returns [duration, peak speed].
  const moveTime = (L, v0, v1, vn, a) => {
    if (L <= 0) return [0, 0];
    let vp = Math.sqrt((2 * a * L + v0 * v0 + v1 * v1) / 2);
    if (vp > vn) vp = vn;
    if (vp < v0) vp = v0;
    if (vp < v1) vp = v1;
    if (vp <= 0) return [0, 0];
    const dAcc = (vp * vp - v0 * v0) / (2 * a);
    const dDec = (vp * vp - v1 * v1) / (2 * a);
    const cruise = Math.max(0, L - dAcc - dDec);
    return [(vp - v0) / a + (vp - v1) / a + cruise / vp, vp];
  };

  // Entry/exit speeds for the segments of one pen-down polyline (GRBL junction deviation, then the
  // backward and forward planner passes). Returns the speed at each of the n+1 points.
  const planSpeeds = (xs, ys, lens, vn, a, jd) => {
    const n = lens.length;
    const v = new Array(n + 1).fill(0);
    for (let i = 1; i < n; i += 1) {
      const ux1 = (xs[i] - xs[i - 1]) / lens[i - 1]; const uy1 = (ys[i] - ys[i - 1]) / lens[i - 1];
      const ux2 = (xs[i + 1] - xs[i]) / lens[i]; const uy2 = (ys[i + 1] - ys[i]) / lens[i];
      const cosT = -(ux1 * ux2 + uy1 * uy2); // -1 is a straight line, +1 a full reversal
      if (cosT < -0.999999) v[i] = vn;
      else if (cosT > 0.999999) v[i] = 0;
      else {
        const sinHalf = Math.sqrt(0.5 * (1 - cosT));
        v[i] = Math.min(vn, Math.sqrt((a * jd * sinHalf) / (1 - sinHalf)));
      }
    }
    for (let i = n - 1; i >= 0; i -= 1) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * a * lens[i]));
    for (let i = 0; i < n; i += 1) v[i + 1] = Math.min(v[i + 1], Math.sqrt(v[i] * v[i] + 2 * a * lens[i]));
    return v;
  };

  /**
   * Build the full schedule for a job. Columns are parallel arrays indexed by segment:
   * t0 (start s), dur, kind (KIND), pen (index into job.pens), path (index within the pen, -1 for the
   * return move), x0 y0 x1 y1 (job coordinates), v0 vp v1 (mm/s, for position inside the move).
   */
  const buildTimeline = (job, profile, opts) => {
    const prof = profile || {};
    const motion = resolveMotion(prof, opts);
    const a = motion.accel; const jd = motion.junctionDeviation;
    const cols = { t0: [], dur: [], kind: [], pen: [], path: [], x0: [], y0: [], x1: [], y1: [], v0: [], vp: [], v1: [] };
    const paths = []; // one entry per drawn path: where its draw segments live
    const pens = [];
    let T = 0; let pos = { x: 0, y: 0 };
    let drawLength = 0; let travelLength = 0; let penLifts = 0;
    let drawSeconds = 0; let travelSeconds = 0; let penSeconds = 0; let waitSeconds = 0; /* w3-output-a */
    const fallbackTravel = num(prof.motion && prof.motion.travelFeed, 6000);

    const push = (kind, dur, penIdx, pathIdx, p0, p1, v0, vp, v1) => {
      cols.t0.push(T); cols.dur.push(dur); cols.kind.push(kind); cols.pen.push(penIdx); cols.path.push(pathIdx);
      cols.x0.push(p0.x); cols.y0.push(p0.y); cols.x1.push(p1.x); cols.y1.push(p1.y);
      cols.v0.push(v0); cols.vp.push(vp); cols.v1.push(v1);
      T += dur;
    };
    const travelTo = (pt, feed, penIdx, pathIdx) => {
      const L = Math.hypot(pt.x - pos.x, pt.y - pos.y);
      if (L > 0) {
        const vn = Math.max(1, feed) / 60;
        const [dur, vp] = moveTime(L, 0, 0, vn, a);
        push(KIND.TRAVEL, dur, penIdx, pathIdx, pos, pt, 0, vp, 0);
        travelLength += L; travelSeconds += dur;
      }
      pos = { x: pt.x, y: pt.y };
    };
    const hold = (kind, dur, penIdx, pathIdx) => {
      if (dur > 0) push(kind, dur, penIdx, pathIdx, pos, pos, 0, 0, 0);
      penSeconds += dur;
    };

    (job.pens || []).forEach((pen, penIdx) => {
      const s = pen.settings || {};
      const tf = num(s.travelFeed, fallbackTravel);
      const df = Math.max(1, num(s.drawFeed, 3000));
      const zf = Math.max(1, num(s.zFeed, num(prof.pen && prof.pen.zFeed, 5000)));
      const zMove = (Math.abs(num(s.down, 0) - num(s.up, 0)) / zf) * 60;
      const downT = zMove + nonNeg(s.downDelay, 0);
      const upT = zMove + nonNeg(s.upDelay, 0);
      const reloadSet = new Set(pen.reloadBefore || []);
      const waitMap = pen.waitBefore || null; // w3-output-a: { pathIndex: seconds } drying waits
      const penInfo = { index: penIdx, id: pen.pen && pen.pen.id, name: (pen.pen && pen.pen.name) || `Pen ${penIdx + 1}`, color: (pen.pen && pen.pen.color) || '#000000', t0: T, t1: T };
      pens.push(penInfo);
      (pen.paths || []).forEach((path, pathIdx) => {
        if (!path || path.length < 2) return;
        if (pen.reload && reloadSet.has(pathIdx)) {
          travelTo(pen.reload.position, tf, penIdx, pathIdx);
          const dz = (Math.abs(num(pen.reload.dipDepth, 0) - num(s.up, 0)) / zf) * 60 * 2 + nonNeg(s.downDelay, 0) + nonNeg(s.upDelay, 0) + nonNeg(pen.reload.dwell, 0);
          const total = dz * pen.reload.dips;
          if (total > 0) push(KIND.DIP, total, penIdx, pathIdx, pos, pos, 0, 0, 0);
          penSeconds += total; penLifts += pen.reload.dips;
        }
        /* w3-output-a */
        const waitSec = waitMap ? nonNeg(waitMap[pathIdx], 0) : 0;
        if (waitSec > 0) { push(KIND.WAIT, waitSec, penIdx, pathIdx, pos, pos, 0, 0, 0); waitSeconds += waitSec; }
        /* end w3-output-a */
        const tTravel0 = T; const segT0 = cols.t0.length;
        travelTo(path[0], tf, penIdx, pathIdx);
        hold(KIND.PEN_DOWN, downT, penIdx, pathIdx);
        // pen-down polyline, duplicates removed
        const xs = [path[0].x]; const ys = [path[0].y]; const lens = [];
        for (let i = 1; i < path.length; i += 1) {
          const L = Math.hypot(path[i].x - xs[xs.length - 1], path[i].y - ys[ys.length - 1]);
          if (L > 1e-9) { xs.push(path[i].x); ys.push(path[i].y); lens.push(L); }
        }
        const seg0 = cols.t0.length; const tDraw0 = T;
        if (lens.length) {
          const vn = df / 60;
          const v = planSpeeds(xs, ys, lens, vn, a, jd);
          for (let i = 0; i < lens.length; i += 1) {
            const [dur, vp] = moveTime(lens[i], v[i], v[i + 1], vn, a);
            push(KIND.DRAW, dur, penIdx, pathIdx, { x: xs[i], y: ys[i] }, { x: xs[i + 1], y: ys[i + 1] }, v[i], vp, v[i + 1]);
            drawLength += lens[i]; drawSeconds += dur;
          }
        }
        pos = { x: xs[xs.length - 1], y: ys[ys.length - 1] };
        paths.push({ pen: penIdx, path: pathIdx, segT0, seg0, seg1: cols.t0.length, t0: tTravel0, tDraw0, tDraw1: T });
        hold(KIND.PEN_UP, upT, penIdx, pathIdx);
        penLifts += 1;
        paths[paths.length - 1].t1 = T;
      });
      penInfo.t1 = T;
    });
    const tailSeg = cols.t0.length;
    if (job.returnToOrigin !== false && paths.length) travelTo({ x: 0, y: 0 }, fallbackTravel, -1, -1);

    return {
      totalSeconds: T,
      drawSeconds, travelSeconds, penSeconds, waitSeconds,
      drawLength, travelLength, penLifts,
      pathCount: paths.length,
      motion,
      cols, paths, pens, tailSeg,
      excluded: EXCLUDED.slice(),
      excludedNote: EXCLUDED_NOTE,
    };
  };

  const cache = new WeakMap();
  // The estimate (plain numbers) for a job. Cached per job object and motion settings.
  const estimateJob = (job, profile, opts) => {
    const tl = timelineFor(job, profile, opts);
    return {
      seconds: tl.totalSeconds,
      drawSeconds: tl.drawSeconds,
      travelSeconds: tl.travelSeconds,
      penSeconds: tl.penSeconds,
      waitSeconds: tl.waitSeconds, // w3-output-a
      drawLength: tl.drawLength,
      travelLength: tl.travelLength,
      penLifts: tl.penLifts,
      pathCount: tl.pathCount,
      accel: tl.motion.accel,
      junctionDeviation: tl.motion.junctionDeviation,
      excluded: tl.excluded,
      excludedNote: tl.excludedNote,
    };
  };
  const timelineFor = (job, profile, opts) => {
    const m = resolveMotion(profile, opts);
    const key = `${m.accel}|${m.junctionDeviation}|${profile && profile.id}`;
    const hit = cache.get(job);
    if (hit && hit.key === key) return hit.value;
    const value = buildTimeline(job, profile, opts);
    cache.set(job, { key, value });
    return value;
  };

  // Index of the segment active at time t (binary search on the start-time column).
  const segmentAt = (tl, t) => {
    const t0 = tl.cols.t0; const n = t0.length;
    if (!n) return -1;
    if (t <= 0) return 0;
    let lo = 0; let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (t0[mid] <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  };

  // Distance covered inside a move after tau seconds.
  const distanceIn = (L, dur, v0, vp, v1, a, tau) => {
    if (tau <= 0) return 0;
    if (tau >= dur) return L;
    const ta = (vp - v0) / a; const td = (vp - v1) / a;
    if (tau < ta) return v0 * tau + 0.5 * a * tau * tau;
    if (tau < dur - td) return (vp * vp - v0 * v0) / (2 * a) + vp * (tau - ta);
    const r = dur - tau;
    return L - (v1 * r + 0.5 * a * r * r);
  };

  // Where the pen is at time t. { x, y, kind, down, pen, path, seg, frac }
  const positionAt = (tl, t) => {
    const c = tl.cols;
    const clamped = Math.min(Math.max(0, t), tl.totalSeconds);
    const i = segmentAt(tl, clamped);
    if (i < 0) return { x: 0, y: 0, kind: -1, down: false, pen: -1, path: -1, seg: -1, frac: 0 };
    const kind = c.kind[i];
    const L = Math.hypot(c.x1[i] - c.x0[i], c.y1[i] - c.y0[i]);
    let frac = 1;
    if (L > 0 && c.dur[i] > 0) frac = distanceIn(L, c.dur[i], c.v0[i], c.vp[i], c.v1[i], tl.motion.accel, clamped - c.t0[i]) / L;
    return {
      x: c.x0[i] + (c.x1[i] - c.x0[i]) * frac,
      y: c.y0[i] + (c.y1[i] - c.y0[i]) * frac,
      kind, down: kind === KIND.DRAW, pen: c.pen[i], path: c.path[i], seg: i, frac,
    };
  };

  const api = {
    KIND, KIND_NAMES, EXCLUDED, EXCLUDED_NOTE, DEFAULT_ACCEL, DEFAULT_JUNCTION_DEVIATION,
    formatDuration, formatClock, resolveMotion, buildTimeline, timelineFor, estimateJob, positionAt, segmentAt, distanceIn,
  };

  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PlotEstimate = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
