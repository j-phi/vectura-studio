/* w3-output-b */
/**
 * EbbController: EiBotBoard (AxiDraw) driver for Send to Plotter. UNTESTED ON HARDWARE: it has only ever run against
 * EbbSimulatorTransport. It mirrors the surface of PlotterController (events, state names, run/pause/resume/stop,
 * jog, origin) so the Send to Plotter panel can drive either one. The GRBL controller is not touched.
 *
 * Position model: the EBB reports no absolute position. Power-on position is the machine corner (0, 0); the
 * controller sends CS on connect and dead-reckons from the steps it sent, re-reading QS after a stop. The work
 * origin is a machine offset (`wco`) the user sets with Set origin. The user must confirm the carriage was at its
 * start corner when connected (the same confirmation Send to Plotter asks for GRBL).
 */
(() => {
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const PS = () => (isNode ? require('./plot-safety.js') : window.Vectura.PlotSafety);
  const EP = () => (isNode ? require('./ebb-protocol.js') : window.Vectura.EbbProtocol);
  const PCtl = () => (isNode ? require('./plotter-controller.js') : window.Vectura);

  const ACTIVE = ['running', 'paused', 'penChange'];
  const MANUAL = ['idle', 'jogging'];
  const CORNER_MESSAGE = 'Confirm the carriage was at its start corner when you connected. The plotter measures its limits from that point.';
  const defaultScheduler = () => ({
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
  });
  const PlotterError = (code, message, details) => {
    const E = PCtl().PlotterError;
    return E ? new E(code, message, details) : Object.assign(new Error(message), { code, details });
  };
  const num = (v) => typeof v === 'number' && Number.isFinite(v);

  class EbbController {
    constructor(profile, transport, opts) {
      const o = opts || {};
      const v = PS().validateProfile(profile);
      if (!v.ok) throw PlotterError('invalid-profile', 'Invalid plotter profile: ' + v.errors.join(' '), v);
      this.profile = profile;
      this.transport = transport;
      this.sch = o.scheduler || defaultScheduler();
      this.opts = Object.assign({ cmdTimeoutMs: 5000, handshakeTimeoutMs: 2000, pollMs: 50, enforceSingleOwner: true }, o);
      this.ebb = EP().ebbOf(profile);
      this._handlers = {};
      this.state = 'disconnected';
      this.fw = {};
      this.firmware = null;
      this.status = null;
      this.wco = { x: 0, y: 0, z: 0 };
      this.originSet = false;
      this.originMachine = null;
      this.machineCornerConfirmed = false;
      this.pen = { state: 'unknown', z: null };
      this.penMustRaise = false;
      this.resumePoint = null;
      this.lastError = null;
      this._steps = { a1: 0, a2: 0 }; // dead-reckoned machine position in motor steps
      this._pending = null;
      this._chain = Promise.resolve();
      this._job = null;
      this._lastJob = null;
      this._swallowEs = false;
      this._paused = null;
      this._stopPromise = null;
      this._jogLoop = null;
      this._unsubs = [];
    }

    // ---- events ----
    on(evt, fn) { (this._handlers[evt] = this._handlers[evt] || new Set()).add(fn); return () => this.off(evt, fn); }

    off(evt, fn) { if (this._handlers[evt]) this._handlers[evt].delete(fn); }

    emit(evt, payload) { (this._handlers[evt] ? Array.from(this._handlers[evt]) : []).forEach((fn) => { try { fn(payload); } catch (e) { /* listener errors must not break the controller */ } }); }

    _setState(s) { if (s === this.state) return; const prev = this.state; this.state = s; this.emit('state', { state: s, prev }); }

    getState() {
      return { state: this.state, mpos: this.status ? this.status.mpos : null, wpos: this.status ? this.status.wpos : null, wco: Object.assign({}, this.wco), originSet: this.originSet, originMachine: this.originMachine ? Object.assign({}, this.originMachine) : null, pen: Object.assign({}, this.pen), settings: {}, firmware: this.firmware, resumePoint: this.resumePoint, workArea: this.getWorkArea() };
    }

    getWorkArea() { return Object.assign({}, this.profile.workArea); }

    getResumePoint() { return this.resumePoint; }

    _open() { return !!(this.transport && this.transport.isOpen); }

    // ---- units ----
    _mm() { const s = EP().stepsToMm(this._steps.a1, this._steps.a2, this.ebb.stepsPerMm); return { x: s.x, y: s.y }; }

    _publishStatus(stateName) {
      const m = this._mm();
      this.status = { state: stateName || (this.state === 'idle' ? 'Idle' : 'Run'), mpos: { x: m.x, y: m.y, z: 0 }, wpos: { x: m.x - this.wco.x, y: m.y - this.wco.y, z: 0 } };
      this.emit('status', this.status);
    }

    // ---- low level IO ----
    _onLine(raw) {
      const p = EP().parseReply(raw);
      if (!p.text && p.kind === 'data') return;
      this.emit('log', { dir: 'rx', text: String(raw) });
      if (this._swallowEs) { if (p.kind === 'ok' || p.kind === 'error') this._swallowEs = false; return; }
      const pend = this._pending;
      if (!pend) return;
      if (p.kind === 'error') { this._finishPending(null, PlotterError('ebb-error', `The plotter rejected "${pend.text}": ${p.text}`, p)); return; }
      if (p.kind === 'ok') { this._finishPending({ lines: pend.lines }); return; }
      pend.lines.push(p.text);
      if (pend.noOk) this._finishPending({ lines: pend.lines });
    }

    _finishPending(res, err) {
      const pend = this._pending;
      if (!pend) return;
      this._pending = null;
      this.sch.clearTimeout(pend.timer);
      if (err) pend.reject(err); else pend.resolve(res);
    }

    _failPending(err) { this._finishPending(null, err); }

    // One command in flight at a time. Resolves with { lines } once the board answers.
    _cmd(text, o) {
      const opt = o || {};
      const r = EP().classifyCommand(text, { ebb: this.ebb });
      if (!r.ok) return Promise.reject(PlotterError('blocked', `Blocked command "${text}": ${r.reason}`));
      const run = () => new Promise((resolve, reject) => {
        if (!this._open()) { reject(PlotterError('not-connected', 'The plotter is not connected.')); return; }
        const parts = text.split(',');
        const ms = (parts[0] === 'SM' || parts[0] === 'SP') ? Number(parts[parts[0] === 'SM' ? 1 : 2]) || 0 : 0;
        const timeoutMs = opt.timeoutMs || (this.opts.cmdTimeoutMs + ms * (this.ebb.fifoDepth + 1));
        const pend = { text, lines: [], resolve, reject, noOk: parts[0] === 'V', timer: null };
        pend.timer = this.sch.setTimeout(() => this._finishPending(null, PlotterError('timeout', `No answer from the plotter to "${text}".`)), timeoutMs);
        this._pending = pend;
        this.emit('log', { dir: 'tx', text });
        Promise.resolve(this.transport.writeLine(text)).catch((e) => this._finishPending(null, e));
      });
      const p = this._chain.then(run, run);
      this._chain = p.catch(() => {});
      return p;
    }

    _sleep(ms) { return new Promise((resolve) => this.sch.setTimeout(resolve, ms)); }

    // Wait until the motion FIFO is empty and nothing is moving.
    async _sync(timeoutMs) {
      const t0 = this.sch.now(); const limit = timeoutMs || 600000;
      for (;;) {
        const r = await this._cmd('QM');
        const f = String((r.lines && r.lines[0]) || '').split(',');
        if (f[0] === 'QM' && Number(f[1]) === 0 && Number(f[4]) !== 0 && Number(f[2]) === 0 && Number(f[3]) === 0) return;
        if (this.sch.now() - t0 > limit) throw PlotterError('timeout', 'The plotter did not finish moving.');
        await this._sleep(this.opts.pollMs);
      }
    }

    async _readSteps() {
      const r = await this._cmd('QS');
      const f = String((r.lines && r.lines[0]) || '').split(',').map(Number);
      if (f.length >= 2 && f.every(Number.isFinite)) this._steps = { a1: f[0], a2: f[1] };
      return this._steps;
    }

    // ---- lifecycle ----
    async connect() {
      if (this.state !== 'disconnected' && this.state !== 'error') throw PlotterError('already-connected', 'Already connected.');
      const PC = PCtl().PlotterController;
      if (this.opts.enforceSingleOwner && PC && PC._active && PC._active !== this) throw PlotterError('port-busy', 'Another plotter connection is already open in this tab.');
      if (PC) PC._active = this;
      this._setState('connecting');
      try {
        this._unsubs.push(this.transport.onLine((l) => this._onLine(l)));
        this._unsubs.push(this.transport.onDisconnect((r) => this._onTransportFatal(String(r || 'port closed'))));
        await this.transport.open();
        const v = await this._cmd('V', { timeoutMs: this.opts.handshakeTimeoutMs });
        const text = (v.lines && v.lines[0]) || '';
        if (!/EBB|EiBot|Firmware/i.test(text)) throw PlotterError('not-ebb', `This port did not answer like an EiBotBoard (got "${text.slice(0, 40)}"). Check the plotter type.`);
        this.firmware = { version: text };
        this.fw = { version: text };
        await this._cmd(EP().cmd.enableMotors(1));
        await this._cmd(EP().cmd.penUpPos(this.ebb.penUpPos));
        await this._cmd(EP().cmd.penDownPos(this.ebb.penDownPos));
        await this._cmd(EP().cmd.clearSteps());
        this._steps = { a1: 0, a2: 0 };
        this.originSet = false; this.originMachine = null; this.wco = { x: 0, y: 0, z: 0 };
        this._unconfirmCorner();
        this.penMustRaise = true; // pen position is unknown until we lift it
        await this._penUpRaw();
        this._publishStatus('Idle');
        this._setState('idle');
        return this.getState();
      } catch (err) {
        this._unsubscribe();
        try { await this.transport.close(); } catch (e) { /* ignore */ }
        this._release();
        this.lastError = err.message;
        this._setState('disconnected');
        this.emit('error', { message: err.message, fatal: true });
        throw err;
      }
    }

    _unsubscribe() { this._unsubs.splice(0).forEach((u) => { try { u(); } catch (e) { /* ignore */ } }); }

    _release() { const PC = PCtl().PlotterController; if (PC && PC._active === this) PC._active = null; }

    async disconnect() {
      if (this.state === 'disconnected') return;
      this._stopJog();
      if (this._job) this._abort('disconnected', 'Disconnected by user.');
      this._failPending(PlotterError('disconnected', 'Disconnected.'));
      try { if (this._open()) { this.transport.writeLine('SP,1,0'); await this._cmd('EM,0,0').catch(() => null); } } catch (e) { /* best effort */ }
      this._unsubscribe();
      try { await this.transport.close(); } catch (e) { /* ignore */ }
      this._release();
      this.originSet = false;
      this._setState('disconnected');
    }

    bestEffortHold() { try { if (this._open()) this.transport.writeLine('ES'); } catch (e) { /* ignore */ } }

    _onTransportFatal(reason) {
      if (this.state === 'disconnected') return;
      this._failPending(PlotterError('disconnected', reason));
      if (this._job) this._abort('disconnected', reason);
      this._unsubscribe();
      this._release();
      this.originSet = false;
      this.lastError = reason;
      this._setState('disconnected');
      this.emit('error', { message: reason, fatal: true });
    }

    confirmMachineCorner() {
      this.machineCornerConfirmed = true;
      this.emit('corner', { confirmed: true });
      return true;
    }

    _unconfirmCorner() { this.machineCornerConfirmed = false; this.emit('corner', { confirmed: false }); }

    _requireManual(what, penChangeOk) {
      if (penChangeOk && this._inPenChange()) return;
      if (!MANUAL.includes(this.state)) throw PlotterError('busy', `Cannot ${what} while the plotter is ${this.state}.`);
    }

    _inPenChange() { return this.state === 'penChange' && !!this._job && !!this._job.penWait && !this._job.finished; }

    // ---- pen ----
    async _penUpRaw() {
      await this._cmd(EP().cmd.pen(true, this.ebb.penUpMs));
      await this._sync();
      this.pen = { state: 'up', z: null };
      this.penMustRaise = false;
    }

    async penUp() { this._requireManual('raising the pen', true); await this._penUpRaw(); return this.pen; }

    async penDown() {
      this._requireManual('lowering the pen', true);
      await this._cmd(EP().cmd.pen(false, this.ebb.penDownMs));
      await this._sync();
      this.pen = { state: 'down', z: null };
      return this.pen;
    }

    async setPenHeight() { throw PlotterError('unsupported', 'This plotter lifts the pen with a servo. Set the servo up and down positions in the profile instead.'); }

    // ---- origin and travel ----
    _range() { const a = this.profile.workArea; return { minX: 0, minY: 0, maxX: a.width, maxY: a.height }; }

    _requireCorner(x, y) {
      // Motion away from the start corner is only trusted once the user confirmed where the carriage began.
      if (!this.machineCornerConfirmed && (Math.abs(x) > 15 || Math.abs(y) > 15)) throw PlotterError('corner-unconfirmed', CORNER_MESSAGE);
    }

    async setOrigin() {
      this._requireManual('setting the origin');
      await this._sync();
      const m = this._mm();
      this.originMachine = { x: m.x, y: m.y };
      this.wco = { x: m.x, y: m.y, z: 0 };
      this.originSet = true;
      this._publishStatus('Idle');
      this.emit('origin', { machine: Object.assign({}, this.originMachine) });
      return Object.assign({}, this.originMachine);
    }

    async _moveMachine(x, y, feed) {
      const spm = this.ebb.stepsPerMm;
      const t = EP().mmToSteps(x, y, spm);
      const d = { a1: t.a1 - this._steps.a1, a2: t.a2 - this._steps.a2 };
      if (!d.a1 && !d.a2) return;
      const here = this._mm();
      const f = Math.min(feed || this.profile.motion.travelFeed, this.profile.limits.maxFeedXY || Infinity);
      const ms = EP().durationFor(Math.hypot(x - here.x, y - here.y), f, d, this.ebb);
      await this._cmd(EP().cmd.move(ms, d.a1, d.a2));
      this._steps = t;
      this._publishStatus();
    }

    async goTo(x, y, feed) {
      this._requireManual('moving', true);
      if (!num(x) || !num(y)) throw PlotterError('invalid', 'Target must be numbers.');
      const r = this._range(); const mx = x + this.wco.x; const my = y + this.wco.y;
      const TOL = PS().BOUNDS_TOLERANCE_MM;
      if (mx < r.minX - TOL || mx > r.maxX + TOL || my < r.minY - TOL || my > r.maxY + TOL) throw PlotterError('out-of-bounds', `Target (${x}, ${y}) is outside the work area.`);
      this._requireCorner(mx, my);
      await this._penUpRaw();
      this._enterJogging();
      try { await this._moveMachine(Math.min(r.maxX, Math.max(r.minX, mx)), Math.min(r.maxY, Math.max(r.minY, my)), feed); await this._sync(); } finally { if (this.state === 'jogging') this._setState('idle'); }
    }

    async goToOrigin() {
      this._requireManual('moving', true);
      if (!this.originSet) throw PlotterError('origin-not-set', 'Set the origin first.');
      await this.goTo(0, 0);
    }

    _enterJogging() { if (!this._inPenChange()) this._setState('jogging'); }

    _clamp(dx, dy) {
      const r = this._range(); const m = this._mm();
      const tx = Math.min(r.maxX, Math.max(r.minX, m.x + dx)); const ty = Math.min(r.maxY, Math.max(r.minY, m.y + dy));
      return { x: tx, y: ty, atLimit: { x: tx !== m.x + dx ? (tx === r.minX ? 'min' : 'max') : null, y: ty !== m.y + dy ? (ty === r.minY ? 'min' : 'max') : null, any: tx !== m.x + dx || ty !== m.y + dy } };
    }

    _jogFeed(feed) { return Math.min(feed || this.profile.motion.jogFeed, this.profile.limits.maxJogFeed || Infinity, this.profile.limits.maxFeedXY || Infinity); }

    async jog(dx, dy, feed) {
      this._requireManual('jogging', true);
      if (!num(dx) || !num(dy)) throw PlotterError('invalid', 'Jog distances must be numbers.');
      if (this._jogBusy) return { sent: false, reason: 'busy', target: null, atLimit: { x: null, y: null, any: false }, feed: null };
      this._jogBusy = true;
      try {
        if (this.penMustRaise) await this._penUpRaw();
        const t = this._clamp(dx, dy);
        const f = this._jogFeed(feed);
        const m = this._mm();
        const moved = Math.abs(t.x - m.x) > 5e-4 || Math.abs(t.y - m.y) > 5e-4;
        if (moved) { this._requireCorner(t.x, t.y); this._enterJogging(); await this._moveMachine(t.x, t.y, f); await this._sync(); if (this.state === 'jogging') this._setState('idle'); }
        return { sent: moved, target: { x: t.x - this.wco.x, y: t.y - this.wco.y }, atLimit: t.atLimit, feed: f };
      } finally { this._jogBusy = false; }
    }

    // Press-and-hold jog: 0.15 s segments while keepAlive() arrives within 350 ms (8 s cap).
    async jogContinuousStart(dir, feed) {
      this._requireManual('jogging', true);
      const mag = Math.hypot(dir.x || 0, dir.y || 0);
      if (!mag) throw PlotterError('invalid', 'Jog direction is zero.');
      if (this.penMustRaise) await this._penUpRaw();
      this._stopJog();
      const f = this._jogFeed(feed); const seg = (f / 60) * 0.15;
      const u = { x: dir.x / mag, y: dir.y / mag };
      const loop = { stopped: false, deadman: null, maxTimer: null };
      this._jogLoop = loop;
      this._enterJogging();
      const stopFor = (reason) => { if (loop.stopped) return; this.emit('jogstop', { reason }); this.jogCancel().catch(() => {}); };
      const keepAlive = () => { if (loop.stopped) return; if (loop.deadman) this.sch.clearTimeout(loop.deadman); loop.deadman = this.sch.setTimeout(() => stopFor('deadman'), 350); };
      keepAlive();
      loop.maxTimer = this.sch.setTimeout(() => stopFor('max-hold'), 8000);
      (async () => {
        while (!loop.stopped) {
          const t = this._clamp(u.x * seg, u.y * seg);
          const m = this._mm();
          if (Math.abs(t.x - m.x) < 5e-4 && Math.abs(t.y - m.y) < 5e-4) { this.emit('limit', { atLimit: t.atLimit }); break; }
          try { await this._moveMachine(t.x, t.y, f); } catch (e) { break; }
          await this._sleep(20);
        }
        if (this._jogLoop === loop) this._stopJog();
        try { await this._sync(); } catch (e) { /* ignore */ }
        if (this.state === 'jogging') this._setState('idle');
      })();
      return { feed: f, keepAlive, stop: () => this.jogCancel() };
    }

    _stopJog() {
      const l = this._jogLoop; if (!l) return;
      l.stopped = true;
      if (l.deadman) this.sch.clearTimeout(l.deadman);
      if (l.maxTimer) this.sch.clearTimeout(l.maxTimer);
      this._jogLoop = null;
    }

    async jogCancel() {
      this._stopJog();
      if (this.state !== 'jogging') return false;
      try { await this._sync(); } catch (e) { /* ignore */ }
      if (this.state === 'jogging') this._setState('idle');
      return true;
    }

    jogContinuousStop() { return this.jogCancel(); }

    async unlock() { throw PlotterError('unsupported', 'An EBB plotter has no alarm lock to clear.'); }

    async home() { throw PlotterError('unsupported', 'An EBB plotter has no homing switch. Park the carriage at the start corner by hand.'); }

    async refreshWco() { return null; }

    // ---- jobs ----
    _pathOfLine(program, line) {
      const ps = program.pathStartIndices || []; let k = -1;
      for (let i = 0; i < ps.length; i++) { if (ps[i] <= line) k = i; else break; }
      return Math.max(0, k);
    }

    async run(program, o) {
      const opts = o || {};
      const lines = program && program.lines;
      if (!Array.isArray(lines) || !lines.length) throw PlotterError('invalid', 'There is no EBB program to send.');
      if (this.state === 'disconnected' || this.state === 'connecting') throw PlotterError('not-connected', 'Connect to the plotter first.');
      if (this.state !== 'idle') throw PlotterError('busy', `The plotter must be idle to start a job (it is ${this.state}).`);
      if (!this.originSet && !opts.useMachineZero) throw PlotterError('origin-not-set', 'Set the origin before plotting (or choose to use machine zero).');
      if (!this.machineCornerConfirmed && this.originSet && (Math.abs(this.wco.x) > 15 || Math.abs(this.wco.y) > 15)) throw PlotterError('corner-unconfirmed', CORNER_MESSAGE);
      const ps = program.pathStartIndices || [];
      const startPath = opts.startPath || 0;
      if (startPath > 0 && startPath >= ps.length) throw PlotterError('invalid', `Start path ${startPath} does not exist.`);
      // Refuse the whole job up front if any line is blocked: nothing reaches the board.
      for (let i = 0; i < lines.length; i++) {
        const r = EP().classifyCommand(lines[i], { ebb: this.ebb });
        if (!r.ok) throw PlotterError('blocked', `Job refused: line ${i + 1} (${lines[i]}): ${r.reason}`);
      }
      const job = { program, opts, ackedLine: -1, finished: false, penWait: null, penOrdinal: 0, aborted: null, startedAt: this.sch.now(), done: null };
      job.promise = new Promise((resolve) => { job.resolve = resolve; });
      this._job = job;
      this._lastJob = { gcode: program, opts };
      this.resumePoint = null;
      this._paused = null;
      this._setState('running');
      this._stream(job, startPath).catch((e) => { if (!job.finished) this._onJobError(job, e); });
      return job.promise;
    }

    // Build the entries to send: preamble, a pen-up travel to the start point, then the rest of the program.
    // Program moves are relative to the work origin, so the carriage must be at the start point before they run.
    _entries(job, startPath) {
      const P = job.program; const lines = P.lines;
      const spm = this.ebb.stepsPerMm;
      const preEnd = num(P.preambleEnd) ? P.preambleEnd : 0;
      const entries = [];
      for (let i = 0; i < preEnd; i++) entries.push({ text: lines[i], index: -1 });
      const target = startPath > 0 && P.pathStartSteps && P.pathStartSteps[startPath] ? P.pathStartSteps[startPath] : { a1: 0, a2: 0 };
      const originSteps = EP().mmToSteps(this.wco.x, this.wco.y, spm);
      const dest = { a1: originSteps.a1 + target.a1, a2: originSteps.a2 + target.a2 };
      const d = { a1: dest.a1 - this._steps.a1, a2: dest.a2 - this._steps.a2 };
      if (d.a1 || d.a2) {
        const here = this._mm(); const to = EP().stepsToMm(dest.a1, dest.a2, spm);
        const f = Math.min(this.profile.motion.travelFeed, this.profile.limits.maxFeedXY || Infinity);
        entries.push({ text: EP().cmd.move(EP().durationFor(Math.hypot(to.x - here.x, to.y - here.y), f, d, this.ebb), d.a1, d.a2), index: -1 });
      }
      const from = startPath > 0 && P.pathResumeFrom && num(P.pathResumeFrom[startPath]) ? P.pathResumeFrom[startPath] : preEnd;
      for (let i = from; i < lines.length; i++) entries.push({ text: lines[i], index: i });
      return entries;
    }

    async _stream(job, startPath) {
      if (this.penMustRaise) await this._penUpRaw();
      const entries = this._entries(job, startPath);
      const boundaries = new Set(job.opts.penChange === 'continue' ? [] : (job.program.penChangeIndices || []));
      const total = job.program.lines.length;
      for (let n = 0; n < entries.length; n++) {
        if (job.aborted || job.finished) return;
        if (this._paused) await this._paused.promise;
        if (job.aborted || job.finished) return;
        const e = entries[n];
        if (e.index > 0 && boundaries.has(e.index)) {
          await this._penChangeStop(job, e.index);
          if (job.aborted || job.finished) return;
        }
        await this._cmd(e.text);
        const parts = e.text.split(',');
        if (parts[0] === 'SM') {
          this._steps = { a1: this._steps.a1 + Number(parts[2]), a2: this._steps.a2 + Number(parts[3]) };
          this._publishStatus('Run');
        } else if (parts[0] === 'SP') this.pen = { state: parts[1] === '1' ? 'up' : 'down', z: null };
        if (e.index >= 0) {
          job.ackedLine = Math.max(job.ackedLine, e.index);
          this.emit('progress', { ackedLine: job.ackedLine, sentLines: n + 1, totalLines: total, pathIndex: this._pathOfLine(job.program, job.ackedLine), pathCount: (job.program.pathStartIndices || []).length, percent: total ? Math.min(100, Math.round(((job.ackedLine + 1) / total) * 100)) : 100, penOrdinal: job.penOrdinal });
        }
      }
      if (job.aborted || job.finished) return;
      await this._sync();
      if (job.aborted || job.finished) return;
      await this._penUpRaw();
      await this._readSteps().catch(() => null);
      this._publishStatus('Idle');
      job.finished = true; this._job = null; this.resumePoint = null;
      this._setState('idle');
      const result = { status: 'done', pathCount: (job.program.pathStartIndices || []).length, lines: total, elapsedMs: this.sch.now() - job.startedAt };
      this.emit('done', Object.assign({ aborted: false }, result));
      job.resolve(result);
    }

    async _penChangeStop(job, index) {
      this._setState('penChange');
      job.penOrdinal += 1;
      await this._penUpRaw();
      const pos = job.opts.penChangePosition;
      const target = pos && typeof pos === 'object' ? { x: pos.x, y: pos.y } : { x: 0, y: 0 };
      await this._moveMachine(target.x + this.wco.x, target.y + this.wco.y, this.profile.motion.travelFeed);
      await this._sync();
      if (job.aborted || job.finished) return;
      const waitP = new Promise((resolve, reject) => { job.penWait = { resolve, reject }; });
      this.emit('penChange', { index, ordinal: job.penOrdinal, pen: (job.opts.pens && job.opts.pens[job.penOrdinal]) || null });
      await waitP;
      job.penWait = null;
      if (job.aborted || job.finished) return;
      this._setState('running');
      // the program's next move is relative to where the job left off: travel back there first
      const prev = this._lastProgramPos(job, index);
      if (prev) { await this._moveMachine(prev.x + this.wco.x, prev.y + this.wco.y, this.profile.motion.travelFeed); await this._sync(); }
    }

    // Program position (work mm) just before line `index`: the position after the last SM before it.
    _lastProgramPos(job, index) {
      const spm = this.ebb.stepsPerMm; let a1 = 0; let a2 = 0;
      for (let i = 0; i < index; i++) { const p = job.program.lines[i].split(','); if (p[0] === 'SM') { a1 += Number(p[2]); a2 += Number(p[3]); } }
      return EP().stepsToMm(a1, a2, spm);
    }

    continuePenChange() {
      const job = this._job;
      if (!job || !job.penWait || job.penWait.continuing) throw PlotterError('invalid', 'The plotter is not waiting for a pen change.');
      const wait = job.penWait; wait.continuing = true;
      return (async () => { try { await this._penUpRaw(); wait.resolve(); } catch (e) { wait.continuing = false; if (!job.finished) this._onJobError(job, e); } })();
    }

    pause() {
      if (this.state !== 'running') throw PlotterError('busy', 'Nothing to pause.');
      let resolve; const promise = new Promise((r) => { resolve = r; });
      this._paused = { promise, resolve };
      this._setState('paused');
    }

    resume() {
      if (this.state !== 'paused') throw PlotterError('busy', 'Nothing to resume.');
      const p = this._paused; this._paused = null;
      this._setState('running');
      if (p) p.resolve();
    }

    _onJobError(job, e) {
      if (job.finished || job.aborted) return;
      const message = (e && e.message) || String(e);
      this.lastError = message;
      this.emit('error', { message, fatal: false });
      this._safeStop({ status: 'error', message }).catch(() => {});
    }

    _abort(status, message) {
      const job = this._job; if (!job) return null;
      job.aborted = status;
      const rp = this._computeResume(job);
      job.finished = true; this._job = null;
      this.resumePoint = rp;
      if (this._paused) { this._paused.resolve(); this._paused = null; }
      if (job.penWait) { try { job.penWait.reject(PlotterError('aborted', message)); } catch (e) { /* ignore */ } job.penWait = null; }
      const result = { status, aborted: true, message, pathCount: (job.program.pathStartIndices || []).length, resumePoint: rp };
      this.emit('done', result);
      job.resolve(result);
      return rp;
    }

    _computeResume(job) {
      const idx = this._pathOfLine(job.program, Math.max(0, job.ackedLine));
      /* w4-output-a */
      const R = isNode ? require('./plot-resume.js') : (window.Vectura && window.Vectura.PlotResume);
      const alongMm = R ? R.alongMm(job.program, idx, Math.max(0, job.ackedLine)) : 0;
      return { pathIndex: idx, lineIndex: Math.max(0, job.ackedLine), pathCount: (job.program.pathStartIndices || []).length, alongMm };
      /* end w4-output-a */
    }

    emergencyStop() {
      try {
        if (!this._open() || this.state === 'disconnected' || this.state === 'connecting') return Promise.resolve({ stopped: false });
        const prev = this.state;
        try { this._swallowEs = true; this.transport.writeLine('ES'); } catch (e) { /* port trouble surfaces below */ }
        this._stopJog();
        if (prev === 'stopping' && this._stopPromise) return this._stopPromise;
        this.emit('estop', { state: prev });
        this._failPending(PlotterError('stopped', 'Emergency stop.'));
        const p = this._safeStop({ status: 'estop', message: 'Emergency stop.', sentEs: true });
        p.catch(() => {});
        return p;
      } catch (e) { return Promise.resolve({ stopped: false, error: String((e && e.message) || e) }); }
    }

    async stop() {
      if (this.state === 'stopping') return this._stopPromise;
      if (this.state === 'jogging') { await this.jogCancel(); return { stopped: true, status: 'jog' }; }
      if (!ACTIVE.includes(this.state)) return { stopped: false };
      return this._safeStop({ status: 'stopped', message: 'Stopped by user.' });
    }

    _safeStop(info) {
      if (this._stopPromise && this.state === 'stopping') return this._stopPromise;
      this._stopPromise = this._doSafeStop(info).finally(() => { this._stopPromise = null; });
      return this._stopPromise;
    }

    async _doSafeStop(info) {
      this._setState('stopping');
      const job = this._job;
      if (!info.sentEs) { this._swallowEs = true; try { await this.transport.writeLine('ES'); } catch (e) { /* ignore */ } }
      this._failPending(PlotterError('stopped', info.message));
      if (job) this._abort(info.status, info.message);
      this._chain = Promise.resolve();
      await this._sleep(20);
      this._swallowEs = false;
      try {
        await this._readSteps();
        await this._penUpRaw();
      } catch (e) { this.penMustRaise = true; }
      this._publishStatus('Idle');
      this._setState('idle');
      return { stopped: true, status: info.status, message: info.message, resumePoint: this.resumePoint };
    }

    async resumeFrom(pathIndex) {
      if (!this._lastJob) throw PlotterError('invalid', 'There is no job to resume.');
      const idx = Number.isFinite(pathIndex) ? pathIndex : (this.resumePoint ? this.resumePoint.pathIndex : 0);
      return this.run(this._lastJob.gcode, Object.assign({}, this._lastJob.opts, { startPath: idx }));
    }
  }

  const api = { EbbController };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.EbbController = EbbController;
    Vectura.PLOTTER_DRIVERS = Object.assign(Vectura.PLOTTER_DRIVERS || {}, {
      ebb: { createController: (profile, transport, opts) => new EbbController(profile, transport, opts) },
    });
  }
  if (isNode) {
    module.exports = api;
    api.PLOTTER_DRIVERS = { ebb: { createController: (profile, transport, opts) => new EbbController(profile, transport, opts) } };
  }
})();
/* end w3-output-b */
