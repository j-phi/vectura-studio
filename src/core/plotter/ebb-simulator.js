/* w3-output-b */
/**
 * EbbSimulatorTransport: in-memory EiBotBoard (EBB) emulator for the Send to Plotter "Simulator" port, unit tests
 * and e2e. It speaks the same transport interface as SimulatorTransport (isOpen, open, close, writeLine,
 * writeRealtime, onLine, onDisconnect) and models only what the driver uses: V, EM, SC, SP, SM, CS, QS, QP, QM,
 * QB, ES. Motion runs through a small FIFO on an injectable clock. A command the real board would reject for its
 * step rate is rejected here too, so a bad compiler shows up as an error instead of a silent pass.
 *
 * This is a simulation written from the public command documentation. It is NOT proof the driver works on hardware.
 */
(() => {
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const EP = () => (isNode ? require('./ebb-protocol.js') : window.Vectura.EbbProtocol);
  const defaultClock = () => ({ now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) });

  class EbbSimulatorTransport {
    constructor(opts) {
      const o = opts || {};
      this.profile = o.profile || null;
      this.clock = o.clock || defaultClock();
      this.speed = Number.isFinite(o.speed) && o.speed > 0 ? o.speed : 1;
      const e = EP().ebbOf(this.profile);
      this.spm = e.stepsPerMm;
      this.maxRate = e.maxStepRate;
      this.fifoDepth = e.fifoDepth;
      this.version = o.version || 'EBBv13_and_above EB Firmware Version 2.7.0 (simulated)';
      this.label = 'Simulator (EBB)';
      this.simulated = true;
      this._lineCbs = new Set();
      this._discCbs = new Set();
      this._open = false;
      this._outbox = [];
      this._draining = false;
      this._inbox = [];
      this._fifo = [];
      this._cur = null; // { cmd, startedAt, ms, timer }
      this.steps = { a1: 0, a2: 0 };
      this.motorsOn = false;
      this.penDown = false;
      this.penUpPos = 0; this.penDownPos = 0;
      this.log = [];
      this.trace = []; // { from, to, pen } in mm from the origin (after CS)
      this.stats = { motionCommands: 0, maxStepRateSeen: 0, penMoves: 0, rejected: 0 };
    }

    get isOpen() { return this._open; }

    isSupported() { return true; }

    async open() { this._open = true; }

    async close() { this._open = false; this._clearTimers(); }

    _clearTimers() { if (this._cur && this._cur.timer) this.clock.clearTimeout(this._cur.timer); this._cur = null; this._fifo = []; }

    onLine(cb) { this._lineCbs.add(cb); return () => this._lineCbs.delete(cb); }

    onDisconnect(cb) { this._discCbs.add(cb); return () => this._discCbs.delete(cb); }

    disconnect(reason) {
      if (!this._open) return;
      this._open = false;
      this._clearTimers();
      this._discCbs.forEach((cb) => { try { cb(reason || 'Simulated unplug'); } catch (e) { /* ignore */ } });
    }

    writeRealtime() { return Promise.resolve(); }

    writeLine(str) {
      if (!this._open) return Promise.reject(new Error('Serial port is not open.'));
      String(str).split(/[\r\n]+/).filter((l) => l.trim()).forEach((l) => {
        const t = l.trim();
        this.log.push(t);
        // ES is immediate: it aborts motion and drops anything still waiting, even a command held for FIFO space
        if (t.split(',')[0].toUpperCase() === 'ES') { this._inbox = this._inbox.filter((x) => !/^(SM|SP)\b/i.test(x)); this._exec(t, 'ES'); } else this._inbox.push(t);
      });
      this._pump();
      return Promise.resolve();
    }

    // ---- output (replies arrive asynchronously, like a serial port) ----
    _emit(line) {
      this._outbox.push(line);
      if (this._draining) return;
      this._draining = true;
      queueMicrotask(() => {
        this._draining = false;
        const items = this._outbox.splice(0);
        items.forEach((l) => this._lineCbs.forEach((cb) => { try { cb(l); } catch (e) { /* ignore */ } }));
      });
    }

    // ---- position ----
    _stepsNow() {
      const c = this._cur;
      if (!c || c.cmd.name !== 'SM') return { a1: this.steps.a1, a2: this.steps.a2 };
      const f = Math.min(1, Math.max(0, (this.clock.now() - c.startedAt) / (c.ms / this.speed)));
      return { a1: this.steps.a1 + Math.round(c.cmd.a1 * f), a2: this.steps.a2 + Math.round(c.cmd.a2 * f) };
    }

    getPosition() { const s = this._stepsNow(); return Object.assign({ penDown: this.penDown }, EP().stepsToMm(s.a1, s.a2, this.spm)); }

    // Drawn (pen-down) segments as polylines in mm from the origin.
    getPolylines() {
      const out = []; let cur = null;
      this.trace.forEach((t) => {
        if (!t.pen) { cur = null; return; }
        if (!cur) { cur = [t.from]; out.push(cur); }
        cur.push(t.to);
      });
      return out;
    }

    getTrace() { return this.trace.slice(); }

    // ---- command handling ----
    _fifoFull() { return this._fifo.length + (this._cur ? 1 : 0) >= this.fifoDepth; }

    _pump() {
      while (this._inbox.length) {
        const line = this._inbox[0];
        const name = line.split(',')[0].toUpperCase();
        const motion = name === 'SM' || name === 'SP';
        if (motion && this._fifoFull()) return; // the board holds its OK until a FIFO slot frees
        this._inbox.shift();
        this._exec(line, name);
      }
    }

    _bad(text) { this.stats.rejected += 1; this._emit(`!0 Err: ${text}`); }

    _exec(line, name) {
      const parts = line.split(',');
      const n = parts.slice(1).map((p) => Number(p));
      switch (name) {
        case 'V': this._emit(this.version); break;
        case 'EM': this.motorsOn = n[0] > 0 || n[1] > 0; this._emit('OK'); break;
        case 'SC':
          if (n[0] === 4) this.penUpPos = n[1]; else if (n[0] === 5) this.penDownPos = n[1];
          this._emit('OK'); break;
        case 'CS': this.steps = { a1: 0, a2: 0 }; this.trace = []; this._emit('OK'); break;
        case 'QS': { const s = this._stepsNow(); this._emit(`${s.a1},${s.a2}`); this._emit('OK'); break; }
        case 'QP': this._emit(this.penDown ? '0' : '1'); this._emit('OK'); break;
        case 'QB': this._emit('0'); this._emit('OK'); break;
        case 'QM': {
          const busy = this._cur ? 1 : 0; const m = this._cur && this._cur.cmd.name === 'SM' ? 1 : 0;
          this._emit(`QM,${busy},${m},${m},${this._fifo.length ? 0 : 1}`); this._emit('OK'); break;
        }
        case 'ES': this._estop(); break;
        case 'SM': {
          const [ms, a1, a2] = n;
          if (![ms, a1, a2].every(Number.isFinite) || ms < 1) { this._bad('Invalid SM arguments'); break; }
          const rate = Math.max(Math.abs(a1), Math.abs(a2)) / (ms / 1000);
          if (rate > this.maxRate + 1e-6) { this._bad(`Step rate ${Math.round(rate)}/s is above the ${this.maxRate}/s limit`); break; }
          if (!this.motorsOn) { this._bad('Motors are not enabled (send EM first)'); break; }
          this.stats.maxStepRateSeen = Math.max(this.stats.maxStepRateSeen, rate);
          this.stats.motionCommands += 1;
          this._fifo.push({ name, ms, a1, a2 });
          this._emit('OK'); this._next(); break;
        }
        case 'SP': {
          if (n[0] !== 0 && n[0] !== 1) { this._bad('Invalid SP argument'); break; }
          this.stats.penMoves += 1;
          this._fifo.push({ name, up: n[0] === 1, ms: Number.isFinite(n[1]) ? n[1] : 0 });
          this._emit('OK'); this._next(); break;
        }
        default: this._bad('Unknown command');
      }
    }

    _next() {
      if (this._cur || !this._fifo.length) return;
      const cmd = this._fifo.shift();
      const ms = Math.max(0, cmd.ms);
      const cur = { cmd, startedAt: this.clock.now(), ms };
      this._cur = cur;
      if (cmd.name === 'SP') { this.penDown = !cmd.up; }
      cur.timer = this.clock.setTimeout(() => this._finish(cur), ms / this.speed);
    }

    _finish(cur) {
      if (this._cur !== cur) return;
      const c = cur.cmd;
      if (c.name === 'SM') {
        const from = EP().stepsToMm(this.steps.a1, this.steps.a2, this.spm);
        this.steps = { a1: this.steps.a1 + c.a1, a2: this.steps.a2 + c.a2 };
        this.trace.push({ from, to: EP().stepsToMm(this.steps.a1, this.steps.a2, this.spm), pen: this.penDown });
      }
      this._cur = null;
      this._next();
      this._pump();
    }

    _estop() {
      const c = this._cur;
      if (c) {
        this.clock.clearTimeout(c.timer);
        if (c.cmd.name === 'SM') {
          const s = this._stepsNow();
          const from = EP().stepsToMm(this.steps.a1, this.steps.a2, this.spm);
          this.steps = s;
          this.trace.push({ from, to: EP().stepsToMm(s.a1, s.a2, this.spm), pen: this.penDown });
        }
      }
      this._cur = null; this._fifo = [];
      this._emit(`${c ? 1 : 0},${this.steps.a1},${this.steps.a2}`);
      this._emit('OK');
      this._pump();
    }
  }

  const api = { EbbSimulatorTransport };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PlotterTransports = Object.assign(Vectura.PlotterTransports || {}, api);
  }
  if (isNode) module.exports = api;
})();
/* end w3-output-b */
