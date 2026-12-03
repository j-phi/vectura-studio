/**
 * Code layer core (w3-gen-c): the sketch runtime.
 *
 * Runs a user sketch (p5-style drawing calls and a turtle) and returns ordinary polylines. DOM-free.
 *
 * SECURITY: this file compiles user code. It must only ever run inside a dedicated Web Worker
 * (src/core/code-sketch/code-sketch-worker.js). `run()` refuses to execute anywhere else. The
 * worker calls `lockdown()` before the first job: network, timers, importScripts, workers,
 * eval and the Function constructors are removed from the worker scope and its prototype chain.
 * The page loads this file only so that tests and the panel can reach `CodeSketchCore.signature`
 * and `CodeSketchCore.isWorkerScope`; the main thread never calls `run()`.
 *
 * Sketch API (all lengths are millimetres, y grows downward, the origin is the top-left of the
 * work area inside the margin):
 *   p5 subset  line rect ellipse circle triangle quad arc bezier polygon point beginShape vertex endShape
 *              translate rotate scale push pop resetMatrix angleMode rectMode ellipseMode
 *              random randomSeed randomGaussian noise noiseSeed noiseDetail
 *              map constrain lerp dist norm mag radians degrees  and the usual math functions
 *              noFill fill stroke noStroke strokeWeight background createCanvas (accepted, ignored)
 *   turtle     forward back left right penUp penDown goto jump heading setHeading home save restore
 *   sketch     param(name, default, { min, max, step, label }) width height seed print
 * Top-level code runs first, then setup() and draw() once each when the sketch defines them.
 */
(function registerCodeSketchCore(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});

  // Captured before lockdown() removes them from the scope the sketch can reach.
  const FunctionCtor = Function;
  const MathRef = Math;

  const TAU = MathRef.PI * 2;
  const CAP = { capSignal: true };

  /* ------------------------------------------------------------------ guards */
  const isWorkerScope = (scope) => {
    const s = scope || root;
    return typeof s.WorkerGlobalScope === 'function' && s instanceof s.WorkerGlobalScope;
  };

  const BLOCKED = [
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'importScripts', 'Worker', 'SharedWorker',
    'BroadcastChannel', 'indexedDB', 'caches', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask',
    'requestAnimationFrame', 'eval', 'Function',
  ];

  const blockedStub = (name) => {
    const stub = function blocked() { throw new Error(`${name} is not available in sketches`); };
    return stub;
  };

  /**
   * Remove network, timers, worker creation, eval and the Function constructors from `scope` and its
   * prototype chain. Idempotent. Call once at worker start, before any job.
   */
  const lockdown = (scope) => {
    const target = scope || root;
    const lock = (obj, name) => {
      const desc = Object.getOwnPropertyDescriptor(obj, name);
      if (desc && desc.configurable === false) return;
      try { Object.defineProperty(obj, name, { value: blockedStub(name), writable: false, configurable: false, enumerable: false }); } catch (e) { /* frozen */ }
    };
    // Own properties first, then every prototype in the chain (importScripts and fetch live on prototypes).
    let obj = target;
    const seen = new Set();
    while (obj && !seen.has(obj)) {
      seen.add(obj);
      BLOCKED.forEach((name) => {
        if (obj === target || Object.prototype.hasOwnProperty.call(obj, name)) lock(obj, name);
      });
      if (obj === Object.prototype) break;
      obj = Object.getPrototypeOf(obj);
    }
    // Function constructors reachable from any function (`(() => {}).constructor`).
    const ctorHosts = [
      FunctionCtor.prototype,
      Object.getPrototypeOf(async function probe() {}),
      Object.getPrototypeOf(function* probe() {}),
      Object.getPrototypeOf(async function* probe() {}),
    ];
    ctorHosts.forEach((host) => {
      try { Object.defineProperty(host, 'constructor', { value: blockedStub('Function'), writable: false, configurable: false }); } catch (e) { /* ignore */ }
    });
    return true;
  };

  // Shadowed as undefined inside the sketch so the obvious ways back to the global are closed.
  const SHADOWS = ['self', 'globalThis', 'window', 'top', 'parent', 'document', 'location', 'postMessage', 'onmessage', 'navigator', 'global', 'require', 'process'];

  /* -------------------------------------------------------------- random/noise */
  const mulberry32 = (seed) => {
    let a = (Number.isFinite(seed) ? Math.floor(seed) : 1) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const makeNoise = (seed) => {
    const SIZE = 4095;
    const YWRAPB = 4; const YWRAP = 1 << YWRAPB; const ZWRAPB = 8; const ZWRAP = 1 << ZWRAPB;
    let table = null; let octaves = 4; let falloff = 0.5;
    const build = (s) => { const r = mulberry32(s); table = new Array(SIZE + 1); for (let i = 0; i <= SIZE; i++) table[i] = r(); };
    const cosine = (i) => 0.5 * (1 - MathRef.cos(i * MathRef.PI));
    build((seed || 0) + 0x9e3779b9);
    const noise = (x, y = 0, z = 0) => {
      x = MathRef.abs(Number(x) || 0); y = MathRef.abs(Number(y) || 0); z = MathRef.abs(Number(z) || 0);
      let xi = MathRef.floor(x); let yi = MathRef.floor(y); let zi = MathRef.floor(z);
      let xf = x - xi; let yf = y - yi; let zf = z - zi;
      let r = 0; let ampl = 0.5;
      for (let o = 0; o < octaves; o++) {
        let of = xi + (yi << YWRAPB) + (zi << ZWRAPB);
        const rxf = cosine(xf); const ryf = cosine(yf);
        let n1 = table[of & SIZE]; n1 += rxf * (table[(of + 1) & SIZE] - n1);
        let n2 = table[(of + YWRAP) & SIZE]; n2 += rxf * (table[(of + YWRAP + 1) & SIZE] - n2);
        n1 += ryf * (n2 - n1);
        of += ZWRAP;
        n2 = table[of & SIZE]; n2 += rxf * (table[(of + 1) & SIZE] - n2);
        const n3 = table[(of + YWRAP) & SIZE] + rxf * (table[(of + YWRAP + 1) & SIZE] - table[(of + YWRAP) & SIZE]);
        n2 += ryf * (n3 - n2);
        n1 += cosine(zf) * (n2 - n1);
        r += n1 * ampl; ampl *= falloff;
        xi <<= 1; xf *= 2; yi <<= 1; yf *= 2; zi <<= 1; zf *= 2;
        if (xf >= 1) { xi++; xf--; }
        if (yf >= 1) { yi++; yf--; }
        if (zf >= 1) { zi++; zf--; }
      }
      return r;
    };
    noise.seed = (s) => build(Number(s) || 0);
    noise.detail = (o, f) => { octaves = MathRef.max(1, MathRef.min(8, MathRef.floor(Number(o) || 4))); if (f != null) falloff = MathRef.max(0, MathRef.min(1, Number(f))); };
    return noise;
  };

  /* ------------------------------------------------------------------ source checks */
  const FORBIDDEN = /\bimport\b/;

  let lineOffset = null;
  const calibrate = () => {
    if (lineOffset != null) return lineOffset;
    try {
      compile([], 'throw new Error("probe");', true)();
    } catch (e) {
      const m = /sketch\.js:(\d+)/.exec(String((e && e.stack) || ''));
      lineOffset = m ? Number(m[1]) - 1 : 2;
      return lineOffset;
    }
    lineOffset = 2;
    return lineOffset;
  };

  // The sketch runs in its own inner function so its const/let may reuse API names (width, seed, ...).
  const ENTRY = "return { setup: typeof setup === 'function' ? setup : null, draw: typeof draw === 'function' ? draw : null };";
  const compile = (names, source, named) => new FunctionCtor(...names, `"use strict";return (function(){${source}\n;${ENTRY}})();${named ? '\n//# sourceURL=sketch.js' : ''}`);

  const INCOMPLETE = /end of input|Unterminated template/i;

  const locateSyntaxError = (names, source, message) => {
    const lines = source.split('\n');
    const lastLine = (() => { for (let i = lines.length - 1; i >= 0; i--) if (lines[i].trim()) return i + 1; return 1; })();
    if (INCOMPLETE.test(message)) return lastLine;
    const limit = MathRef.min(lines.length, 4000);
    for (let n = 1; n <= limit; n++) {
      try { compile(names, lines.slice(0, n).join('\n'), false); } catch (e) {
        if (e && e.name === 'SyntaxError' && e.message === message) return n;
      }
    }
    return lastLine;
  };

  const errorFrom = (err, source, names) => {
    const message = String((err && err.message) || err);
    if (err && err.name === 'SyntaxError') {
      return { kind: 'syntax', message, line: locateSyntaxError(names, source, message), col: null };
    }
    const m = /sketch\.js:(\d+):(\d+)/.exec(String((err && err.stack) || ''));
    const line = m ? MathRef.max(1, Number(m[1]) - calibrate()) : null;
    return { kind: 'runtime', message: `${(err && err.name) || 'Error'}: ${message}`, line, col: m ? Number(m[2]) : null };
  };

  /* ------------------------------------------------------------------ api */
  const buildApi = (opts, state) => {
    const { width, height } = state;
    let angleMode = 'radians'; let rectMode = 'corner'; let ellipseMode = 'center';
    let matrix = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let shape = null;
    let rnd = mulberry32(opts.seed);
    const noiseFn = makeNoise(opts.seed);
    const toRad = (a) => (angleMode === 'degrees' ? (a * MathRef.PI) / 180 : a);

    const tx = (x, y) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
    const emit = (pts, closed) => {
      if (pts.length < 2) return;
      if (state.paths.length >= state.limits.maxPaths) { state.capped = { kind: 'paths' }; throw CAP; }
      if (state.points + pts.length > state.limits.maxPoints) { state.capped = { kind: 'points' }; throw CAP; }
      const flat = new Array(pts.length * 2 + (closed ? 2 : 0));
      let k = 0;
      for (let i = 0; i < pts.length; i++) { const p = tx(pts[i][0], pts[i][1]); flat[k++] = p[0]; flat[k++] = p[1]; }
      if (closed) { flat[k++] = flat[0]; flat[k++] = flat[1]; }
      state.points += pts.length + (closed ? 1 : 0);
      state.paths.push({ pts: flat, closed: !!closed });
    };

    const num = (v, name) => {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new TypeError(`${name} needs a finite number`);
      return n;
    };
    const arcSegments = (rx, ry, sweep) => MathRef.max(8, MathRef.min(240, MathRef.ceil((MathRef.abs(sweep) / TAU) * MathRef.max(24, MathRef.sqrt(MathRef.max(rx, ry) * 400)))));

    // Turtle
    let tur = { x: width / 2, y: height / 2, h: 0, down: true };
    const turStack = [];
    let turLine = null;
    const turFlush = () => { if (turLine && turLine.length > 1) emit(turLine, false); turLine = null; };
    const turMove = (nx, ny) => {
      if (tur.down) {
        if (!turLine) turLine = [[tur.x, tur.y]];
        turLine.push([nx, ny]);
      } else turFlush();
      tur.x = nx; tur.y = ny;
    };

    const api = {
      width, height, seed: opts.seed,
      PI: MathRef.PI, TWO_PI: TAU, TAU, HALF_PI: MathRef.PI / 2, QUARTER_PI: MathRef.PI / 4,
      DEGREES: 'degrees', RADIANS: 'radians', CLOSE: 'close', CENTER: 'center', CORNER: 'corner',
      // ---- sketch
      param: (name, def, o) => {
        const key = String(name);
        const options = o && typeof o === 'object' ? o : {};
        const isBool = typeof def === 'boolean';
        const spec = isBool
          ? { name: key, type: 'checkbox', value: !!def, label: options.label || key }
          : { name: key, type: 'range', value: num(def, 'param default'), label: options.label || key,
            min: Number.isFinite(options.min) ? options.min : MathRef.min(0, def * 2), max: Number.isFinite(options.max) ? options.max : MathRef.max(1, def * 2),
            step: Number.isFinite(options.step) && options.step > 0 ? options.step : 'any' };
        if (!state.declared.some((d) => d.name === key) && state.declared.length < state.limits.maxDeclared) state.declared.push(spec);
        const given = opts.params ? opts.params[key] : undefined;
        if (isBool) return given == null ? !!def : !!given;
        const n = Number(given);
        if (given == null || given === '' || !Number.isFinite(n)) return spec.value;
        return MathRef.min(spec.max, MathRef.max(spec.min, n));
      },
      print: (...args) => {
        if (state.logs.length < state.limits.maxLogLines) state.logs.push(args.map((a) => { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch (e) { return String(a); } }).join(' '));
      },
      // ---- ignored p5 styling
      noFill() {}, fill() {}, stroke() {}, noStroke() {}, strokeWeight() {}, background() {}, frameRate() {}, noLoop() {}, loop() {},
      createCanvas: () => ({ width, height }), pixelDensity() {}, colorMode() {}, smooth() {}, noSmooth() {},
      // ---- modes
      angleMode: (m) => { if (m === 'degrees' || m === 'radians') angleMode = m; return angleMode; },
      rectMode: (m) => { rectMode = m === 'center' ? 'center' : 'corner'; },
      ellipseMode: (m) => { ellipseMode = m === 'corner' ? 'corner' : 'center'; },
      // ---- transforms
      push: () => { stack.push(matrix.slice()); },
      pop: () => { if (stack.length) matrix = stack.pop(); },
      resetMatrix: () => { matrix = [1, 0, 0, 1, 0, 0]; },
      translate: (x, y = 0) => { x = num(x, 'translate'); y = num(y, 'translate'); matrix[4] += matrix[0] * x + matrix[2] * y; matrix[5] += matrix[1] * x + matrix[3] * y; },
      rotate: (a) => {
        const r = toRad(num(a, 'rotate')); const c = MathRef.cos(r); const s = MathRef.sin(r);
        const [m0, m1, m2, m3] = matrix;
        matrix[0] = m0 * c + m2 * s; matrix[1] = m1 * c + m3 * s; matrix[2] = -m0 * s + m2 * c; matrix[3] = -m1 * s + m3 * c;
      },
      scale: (sx, sy) => { sx = num(sx, 'scale'); sy = sy == null ? sx : num(sy, 'scale'); matrix[0] *= sx; matrix[1] *= sx; matrix[2] *= sy; matrix[3] *= sy; },
      // ---- primitives
      line: (x1, y1, x2, y2) => emit([[num(x1, 'line'), num(y1, 'line')], [num(x2, 'line'), num(y2, 'line')]], false),
      point: () => {},
      rect: (x, y, w, h) => {
        x = num(x, 'rect'); y = num(y, 'rect'); w = num(w, 'rect'); h = h == null ? w : num(h, 'rect');
        if (rectMode === 'center') { x -= w / 2; y -= h / 2; }
        emit([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
      },
      triangle: (a, b, c, d, e, f) => emit([[num(a, 'triangle'), num(b, 'triangle')], [num(c, 'triangle'), num(d, 'triangle')], [num(e, 'triangle'), num(f, 'triangle')]], true),
      quad: (a, b, c, d, e, f, g, h) => emit([[num(a, 'quad'), num(b, 'quad')], [num(c, 'quad'), num(d, 'quad')], [num(e, 'quad'), num(f, 'quad')], [num(g, 'quad'), num(h, 'quad')]], true),
      ellipse: (x, y, w, h) => {
        x = num(x, 'ellipse'); y = num(y, 'ellipse'); w = num(w, 'ellipse'); h = h == null ? w : num(h, 'ellipse');
        if (ellipseMode === 'corner') { x += w / 2; y += h / 2; }
        const rx = MathRef.abs(w) / 2; const ry = MathRef.abs(h) / 2;
        const n = arcSegments(rx, ry, TAU);
        const pts = [];
        for (let i = 0; i < n; i++) { const t = (i / n) * TAU; pts.push([x + rx * MathRef.cos(t), y + ry * MathRef.sin(t)]); }
        emit(pts, true);
      },
      circle: (x, y, d) => api.ellipse(x, y, d, d),
      arc: (x, y, w, h, start, stop) => {
        x = num(x, 'arc'); y = num(y, 'arc'); w = num(w, 'arc'); h = num(h, 'arc');
        const a0 = toRad(num(start, 'arc')); const a1 = toRad(num(stop, 'arc'));
        const rx = MathRef.abs(w) / 2; const ry = MathRef.abs(h) / 2;
        const n = arcSegments(rx, ry, a1 - a0);
        const pts = [];
        for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; pts.push([x + rx * MathRef.cos(t), y + ry * MathRef.sin(t)]); }
        emit(pts, false);
      },
      bezier: (x1, y1, cx1, cy1, cx2, cy2, x2, y2) => {
        const v = [x1, y1, cx1, cy1, cx2, cy2, x2, y2].map((q) => num(q, 'bezier'));
        const len = MathRef.hypot(v[2] - v[0], v[3] - v[1]) + MathRef.hypot(v[4] - v[2], v[5] - v[3]) + MathRef.hypot(v[6] - v[4], v[7] - v[5]);
        const n = MathRef.max(12, MathRef.min(200, MathRef.ceil(len / 1.5)));
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n; const u = 1 - t;
          pts.push([u * u * u * v[0] + 3 * u * u * t * v[2] + 3 * u * t * t * v[4] + t * t * t * v[6], u * u * u * v[1] + 3 * u * u * t * v[3] + 3 * u * t * t * v[5] + t * t * t * v[7]]);
        }
        emit(pts, false);
      },
      polygon: (x, y, r, n) => {
        x = num(x, 'polygon'); y = num(y, 'polygon'); r = num(r, 'polygon'); n = MathRef.max(3, MathRef.min(500, MathRef.floor(num(n, 'polygon'))));
        const pts = [];
        for (let i = 0; i < n; i++) { const t = (i / n) * TAU - MathRef.PI / 2; pts.push([x + r * MathRef.cos(t), y + r * MathRef.sin(t)]); }
        emit(pts, true);
      },
      beginShape: () => { shape = []; },
      vertex: (x, y) => { if (!shape) shape = []; shape.push([num(x, 'vertex'), num(y, 'vertex')]); },
      endShape: (mode) => { const pts = shape || []; shape = null; emit(pts, mode === 'close'); },
      // ---- random / noise
      random: (a, b) => {
        if (Array.isArray(a)) return a.length ? a[MathRef.floor(rnd() * a.length)] : undefined;
        if (a == null) return rnd();
        if (b == null) return rnd() * num(a, 'random');
        return num(a, 'random') + rnd() * (num(b, 'random') - num(a, 'random'));
      },
      randomSeed: (s) => { rnd = mulberry32(num(s, 'randomSeed')); },
      randomGaussian: (m = 0, sd = 1) => {
        const u = MathRef.max(1e-12, rnd()); const v = rnd();
        return num(m, 'randomGaussian') + num(sd, 'randomGaussian') * MathRef.sqrt(-2 * MathRef.log(u)) * MathRef.cos(TAU * v);
      },
      noise: noiseFn, noiseSeed: noiseFn.seed, noiseDetail: noiseFn.detail,
      // ---- math
      map: (v, a, b, c, d, clampIt) => {
        const out = c + ((v - a) / (b - a)) * (d - c);
        if (!clampIt) return out;
        return c < d ? MathRef.min(d, MathRef.max(c, out)) : MathRef.min(c, MathRef.max(d, out));
      },
      constrain: (v, lo, hi) => MathRef.min(hi, MathRef.max(lo, v)),
      lerp: (a, b, t) => a + (b - a) * t,
      norm: (v, a, b) => (v - a) / (b - a),
      dist: (x1, y1, x2, y2) => MathRef.hypot(x2 - x1, y2 - y1),
      mag: (x, y) => MathRef.hypot(x, y),
      radians: (d) => (d * MathRef.PI) / 180,
      degrees: (r) => (r * 180) / MathRef.PI,
      sq: (v) => v * v,
      sin: (a) => MathRef.sin(toRad(a)), cos: (a) => MathRef.cos(toRad(a)), tan: (a) => MathRef.tan(toRad(a)),
      asin: MathRef.asin, acos: MathRef.acos, atan: MathRef.atan, atan2: MathRef.atan2,
      abs: MathRef.abs, floor: MathRef.floor, ceil: MathRef.ceil, round: MathRef.round, sqrt: MathRef.sqrt, pow: MathRef.pow,
      exp: MathRef.exp, log: MathRef.log, min: MathRef.min, max: MathRef.max,
      // ---- turtle (degrees; heading 0 is up, right turns clockwise)
      forward: (d) => { d = num(d, 'forward'); const r = (tur.h * MathRef.PI) / 180; turMove(tur.x + MathRef.sin(r) * d, tur.y - MathRef.cos(r) * d); },
      back: (d) => api.forward(-num(d, 'back')),
      left: (a) => { tur.h -= num(a, 'left'); },
      right: (a) => { tur.h += num(a, 'right'); },
      penUp: () => { turFlush(); tur.down = false; },
      penDown: () => { tur.down = true; },
      goto: (x, y) => turMove(num(x, 'goto'), num(y, 'goto')),
      jump: (x, y) => { turFlush(); tur.x = num(x, 'jump'); tur.y = num(y, 'jump'); },
      heading: () => tur.h,
      setHeading: (a) => { tur.h = num(a, 'setHeading'); },
      home: () => { turFlush(); tur.x = width / 2; tur.y = height / 2; tur.h = 0; },
      save: () => { turStack.push({ ...tur }); },
      restore: () => { if (turStack.length) { turFlush(); tur = turStack.pop(); } },
    };
    api.fd = api.forward; api.bk = api.back; api.lt = api.left; api.rt = api.right;
    api.pu = api.penUp; api.pd = api.penDown;
    api.__flush = () => { turFlush(); if (shape && shape.length > 1) { const pts = shape; shape = null; emit(pts, false); } };
    return api;
  };

  /* ------------------------------------------------------------------ run */
  const normalizeLimits = (l = {}) => ({
    maxPaths: MathRef.max(1, MathRef.min(50000, MathRef.floor(Number(l.maxPaths) || 5000))),
    maxPoints: MathRef.max(100, MathRef.min(1000000, MathRef.floor(Number(l.maxPoints) || 200000))),
    maxLogLines: 200,
    maxDeclared: 24,
  });

  /**
   * run({ source, params, seed, width, height, limits }) -> { ok, paths, declared, logs, error, capped, stats }
   * Throws if called outside a worker scope.
   */
  const run = (opts = {}) => {
    if (!isWorkerScope(root)) throw new Error('CodeSketchCore.run only runs inside the sketch Web Worker');
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const source = String(opts.source == null ? '' : opts.source);
    const state = {
      width: Number(opts.width) || 200, height: Number(opts.height) || 200,
      limits: normalizeLimits(opts.limits), paths: [], points: 0, declared: [], logs: [], capped: null,
    };
    const result = { ok: true, paths: state.paths, declared: state.declared, logs: state.logs, error: null, capped: null, stats: { paths: 0, points: 0, ms: 0 } };
    const finish = () => {
      result.capped = state.capped;
      result.stats = { paths: state.paths.length, points: state.points, ms: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) };
      return result;
    };
    if (FORBIDDEN.test(source)) {
      const line = source.split('\n').findIndex((l) => FORBIDDEN.test(l)) + 1;
      result.ok = false;
      result.error = { kind: 'forbidden', message: 'import is not available in sketches (no modules, no network). Rename the identifier.', line, col: null };
      return finish();
    }
    calibrate();
    const api = buildApi(opts, state);
    const names = Object.keys(api).concat(SHADOWS.filter((n) => !(n in api)));
    let fn;
    try {
      fn = compile(names, source, true);
    } catch (err) {
      result.ok = false;
      result.error = errorFrom(err, source, names);
      return finish();
    }
    const values = names.map((n) => (n in api ? api[n] : undefined));
    try {
      const entry = fn(...values);
      if (entry && entry.setup) entry.setup();
      if (entry && entry.draw) entry.draw();
      api.__flush();
    } catch (err) {
      if (err === CAP) { try { api.__flush(); } catch (e) { /* capped again */ } } else {
        try { api.__flush(); } catch (e) { /* keep what was drawn */ }
        result.ok = false;
        result.error = errorFrom(err, source, names);
      }
    }
    return finish();
  };

  /** Stable text key of everything that changes a result (used by the layer cache). */
  const signature = (parts) => JSON.stringify(parts);

  Vectura.CodeSketchCore = { run, lockdown, isWorkerScope, signature, normalizeLimits, BLOCKED, SHADOWS };
})(typeof self !== 'undefined' ? self : globalThis);
