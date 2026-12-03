/**
 * Code layer runtime (w3-gen-c): API, determinism, error lines, caps and the worker sandbox.
 * Sketches run only inside the real worker script, loaded into a vm context shaped like a worker scope.
 */
const { createSandbox, sketch } = require('../helpers/code-sketch-sandbox');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const bbox = (paths) => {
  const xs = []; const ys = [];
  paths.forEach((p) => { for (let i = 0; i < p.pts.length; i += 2) { xs.push(p.pts[i]); ys.push(p.pts[i + 1]); } });
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

describe('code sketch runtime: drawing API', () => {
  let box;
  beforeEach(() => { box = createSandbox(); });
  const draw = (src, extra) => box.job(sketch(src, extra)).result;

  test('turtle draws a closed square as one path; heading 0 is up', () => {
    const r = draw('for (let i = 0; i < 4; i++) { forward(40); right(90); }');
    expect(r.ok).toBe(true);
    expect(r.paths).toHaveLength(1);
    expect(r.paths[0].pts).toHaveLength(10);
    const b = bbox(r.paths);
    expect(b.x1 - b.x0).toBeCloseTo(40, 6);
    expect(b.y1 - b.y0).toBeCloseTo(40, 6);
    // first segment goes up from the centre (y shrinks)
    expect(r.paths[0].pts[3]).toBeCloseTo(75 - 40, 6);
  });

  test('turtle penUp splits paths, save and restore return to a pose', () => {
    const r = draw('forward(10); penUp(); forward(10); penDown(); forward(10); save(); right(90); forward(5); restore(); forward(5);');
    // forward / penUp gap / forward+turn branch / restore resumes from the saved pose
    expect(r.paths).toHaveLength(3);
    expect(r.paths[1].pts).toHaveLength(6);
    expect(r.paths[2].pts.slice(0, 2)).toEqual(r.paths[1].pts.slice(2, 4));
  });

  test('p5 primitives: line, rect, ellipse, shape, bezier, arc, polygon', () => {
    const r = draw(`
      line(0, 0, 10, 10);
      rect(10, 10, 20, 5);
      ellipse(50, 50, 20, 10);
      beginShape(); vertex(0, 0); vertex(5, 0); vertex(5, 5); endShape(CLOSE);
      bezier(0, 0, 10, 20, 20, 20, 30, 0);
      arc(60, 60, 20, 20, 0, PI);
      polygon(100, 100, 10, 6);
    `);
    expect(r.ok).toBe(true);
    expect(r.paths.map((p) => p.closed)).toEqual([false, true, true, true, false, false, true]);
    const rect = r.paths[1].pts;
    expect(rect.slice(0, 2)).toEqual(rect.slice(-2)); // closed rings repeat the first point
    expect(r.paths[3].pts).toHaveLength(8);
    const ell = bbox([r.paths[2]]);
    expect(ell.x1 - ell.x0).toBeCloseTo(20, 1);
    expect(ell.y1 - ell.y0).toBeCloseTo(10, 1);
  });

  test('transforms: translate, rotate (radians and degrees), scale, push, pop', () => {
    const r = draw(`
      push(); translate(10, 20); scale(2); line(0, 0, 5, 0); pop();
      push(); rotate(HALF_PI); line(0, 0, 10, 0); pop();
      angleMode(DEGREES); push(); rotate(90); line(0, 0, 10, 0); pop();
      line(0, 0, 1, 0);
    `);
    const [a, b, c, d] = r.paths.map((p) => p.pts);
    expect(a).toEqual([10, 20, 20, 20]);
    expect(b[2]).toBeCloseTo(0, 6); expect(b[3]).toBeCloseTo(10, 6);
    expect(c[2]).toBeCloseTo(0, 6); expect(c[3]).toBeCloseTo(10, 6);
    expect(d).toEqual([0, 0, 1, 0]); // pop restored the identity
  });

  test('the sketch may reuse API names with const/let', () => {
    const r = draw('const width = 50; let seed = 3; const line2 = width + seed; line(0, 0, line2, 0);');
    expect(r.ok).toBe(true);
    expect(r.paths[0].pts[2]).toBe(53);
  });

  test('setup() and draw() run once each, after top-level code', () => {
    const r = draw('line(0,0,1,1); function setup() { line(0,0,2,2); } function draw() { line(0,0,3,3); }');
    expect(r.paths.map((p) => p.pts[2])).toEqual([1, 2, 3]);
  });

  test('width and height are the work area in millimetres', () => {
    const r = draw('line(0, 0, width, height);', { width: 123, height: 45 });
    expect(r.paths[0].pts).toEqual([0, 0, 123, 45]);
  });
});

describe('code sketch runtime: seed and parameters', () => {
  let box;
  beforeEach(() => { box = createSandbox(); });
  const SRC = 'for (let i = 0; i < 20; i++) line(random(100), random(100), noise(i * 0.3) * 100, noise(i, 2) * 100);';

  test('the layer seed makes random() and noise() repeat exactly, and a new seed changes them', () => {
    const a = box.job(sketch(SRC, { seed: 5 })).result;
    const b = createSandbox().job(sketch(SRC, { seed: 5 })).result;
    const c = box.job(sketch(SRC, { seed: 6 })).result;
    expect(a.paths).toEqual(b.paths);
    expect(a.paths).not.toEqual(c.paths);
    a.paths.forEach((p) => p.pts.forEach((v) => expect(Number.isFinite(v)).toBe(true)));
  });

  test('noise stays in 0..1 and is smooth', () => {
    const r = box.job(sketch('const v = []; for (let i = 0; i < 400; i++) v.push(noise(i * 0.01)); print(Math.min(...v), Math.max(...v), Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]))));')).result;
    const [lo, hi, step] = r.logs[0].split(' ').map(Number);
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThanOrEqual(1);
    expect(step).toBeLessThan(0.05);
  });

  test('param() declares a control, uses the supplied value and clamps it', () => {
    const src = "const n = param('n', 4, { min: 1, max: 10, step: 1, label: 'Count' }); const on = param('on', true); for (let i = 0; i < n; i++) line(0, i, 10, i); if (!on) line(0,0,0,0);";
    const dflt = box.job(sketch(src)).result;
    expect(dflt.paths).toHaveLength(4);
    expect(dflt.declared).toEqual([
      { name: 'n', type: 'range', value: 4, label: 'Count', min: 1, max: 10, step: 1 },
      { name: 'on', type: 'checkbox', value: true, label: 'on' },
    ]);
    expect(box.job(sketch(src, { params: { n: 7 } })).result.paths).toHaveLength(7);
    expect(box.job(sketch(src, { params: { n: 999 } })).result.paths).toHaveLength(10);
    expect(box.job(sketch(src, { params: { n: 'x' } })).result.paths).toHaveLength(4);
  });
});

describe('code sketch runtime: clear errors with line numbers', () => {
  let box;
  beforeEach(() => { box = createSandbox(); });
  const draw = (src) => box.job(sketch(src)).result;

  test('a runtime error names its line and keeps what was drawn before it', () => {
    const r = draw('line(0, 0, 1, 1);\nconst a = 2;\nundefinedFunction();\nline(0, 0, 2, 2);');
    expect(r.ok).toBe(false);
    expect(r.error.kind).toBe('runtime');
    expect(r.error.line).toBe(3);
    expect(r.error.message).toMatch(/ReferenceError.*undefinedFunction/);
    expect(r.paths).toHaveLength(1);
  });

  test('an error inside a helper function reports the line of the throw', () => {
    const r = draw('function f() {\n  null.x;\n}\nf();');
    expect(r.error.line).toBe(2);
    expect(r.error.message).toMatch(/TypeError/);
  });

  test('a syntax error names its line', () => {
    const r = draw('line(0, 0, 1, 1);\nline(0, 0, 1, 1);\nconst = 5;\nline(1, 1, 2, 2);');
    expect(r.ok).toBe(false);
    expect(r.error.kind).toBe('syntax');
    expect(r.error.line).toBe(3);
  });

  test('an unclosed block is reported at a line, not lost', () => {
    const r = draw('for (let i = 0; i < 3; i++) {\n  line(0, 0, 1, 1);\n');
    expect(r.ok).toBe(false);
    expect(r.error.kind).toBe('syntax');
    expect(r.error.line).toBeGreaterThanOrEqual(1);
  });

  test('bad API arguments fail with the function name', () => {
    const r = draw('line(0, 0, "a", NaN);');
    expect(r.error.message).toMatch(/line needs a finite number/);
    expect(r.error.line).toBe(1);
  });
});

describe('code sketch runtime: path and point caps', () => {
  test('the path cap stops the sketch, keeps the first paths and flags the cap', () => {
    const r = createSandbox().job(sketch('for (let i = 0; i < 1000; i++) line(0, i, 10, i);', { limits: { maxPaths: 25, maxPoints: 200000 } })).result;
    expect(r.ok).toBe(true);
    expect(r.paths).toHaveLength(25);
    expect(r.capped).toEqual({ kind: 'paths' });
  });

  test('the point cap stops the sketch and flags the cap', () => {
    const r = createSandbox().job(sketch('for (let i = 0; i < 1000; i++) ellipse(100, 75, 50 + i * 0.01, 30);', { limits: { maxPaths: 5000, maxPoints: 1000 } })).result;
    expect(r.capped).toEqual({ kind: 'points' });
    expect(r.stats.points).toBeLessThanOrEqual(1000);
    expect(r.paths.length).toBeGreaterThan(0);
  });

  test('caps are clamped to the hard ceilings whatever the caller sends', () => {
    const r = createSandbox().job(sketch('line(0,0,1,1);', { limits: { maxPaths: 1e12, maxPoints: 1e15 } })).result;
    expect(r.ok).toBe(true);
  });
});

describe('code sketch sandbox: no network, no escape', () => {
  let box;
  beforeEach(() => { box = createSandbox(); });
  const attempt = (src) => box.job(sketch(src)).result;

  test.each([
    ['fetch', "fetch('https://example.com/x')"],
    ['XMLHttpRequest', 'new XMLHttpRequest()'],
    ['WebSocket', "new WebSocket('wss://example.com')"],
    ['EventSource', "new EventSource('https://example.com')"],
    ['importScripts', "importScripts('https://example.com/a.js')"],
    ['Worker', "new Worker('a.js')"],
    ['setTimeout', 'setTimeout(() => {}, 0)'],
    ['eval', "eval('1 + 1')"],
    ['Function', "Function('return 1')()"],
  ])('%s is blocked', (name, code) => {
    const r = attempt(code);
    expect(r.ok).toBe(false);
    expect(r.error.message).toMatch(new RegExp(`${name} is not available in sketches`));
    expect(box.network.calls).toEqual([]);
  });

  test('the prototype-chain and constructor routes to fetch and eval are closed', () => {
    const routes = [
      "Object.getPrototypeOf(globalThis).fetch('https://example.com')",
      "(() => {}).constructor('return fetch')()('https://example.com')",
      "(async () => {}).constructor('return fetch')()",
      "(function* () {}).constructor('return 1')()",
      "Reflect.get(globalThis, 'fetch')('https://example.com')",
      "[].constructor.constructor('return fetch')()",
    ];
    routes.forEach((code) => {
      const r = attempt(code);
      expect(r.ok, code).toBe(false);
    });
    expect(box.network.calls).toEqual([]);
  });

  test('the global scope names are not reachable from the sketch', () => {
    const r = attempt('print(typeof self, typeof globalThis, typeof window, typeof postMessage, typeof document, typeof location);');
    expect(r.logs[0]).toBe('undefined undefined undefined undefined undefined undefined');
  });

  test('dynamic import and module syntax are rejected before they compile', () => {
    const dyn = attempt("line(0,0,1,1);\nimport('https://example.com/evil.js');");
    expect(dyn.ok).toBe(false);
    expect(dyn.error.kind).toBe('forbidden');
    expect(dyn.error.line).toBe(2);
    expect(attempt("import x from 'y';").error.kind).toBe('forbidden');
    expect(dyn.paths).toHaveLength(0);
  });

  test('lockdown also holds on the worker scope itself after a job', () => {
    attempt('line(0,0,1,1);');
    expect(() => box.exec("fetch('x')")).toThrow(/not available in sketches/);
    expect(() => box.exec("eval('1')")).toThrow(/not available in sketches/);
    // the originals on the prototype chain are stubs too (a sketch cannot reach them, the scope check proves it)
    expect(() => box.exec("Object.getPrototypeOf(globalThis).fetch('x')")).toThrow(/not available in sketches/);
    expect(() => box.exec("(() => {}).constructor('return 1')")).toThrow(/not available in sketches/);
    expect(() => box.exec("(async () => {}).constructor('return 1')")).toThrow(/not available in sketches/);
    expect(box.network.calls).toEqual([]);
  });

  test('a job announces start (the page starts its timeout clock there)', () => {
    const out = box.job(sketch('line(0,0,1,1);'));
    expect(out.messages.map((m) => m.type)).toEqual(['started', 'result']);
  });
});

describe('code sketch core on the main thread', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); });
  afterAll(() => runtime.cleanup());

  test('the page never evaluates user code: run() refuses outside a worker scope', () => {
    const Core = runtime.window.Vectura.CodeSketchCore;
    expect(Core).toBeTruthy();
    expect(Core.isWorkerScope(runtime.window)).toBe(false);
    expect(() => Core.run({ source: 'line(0,0,1,1)' })).toThrow(/only runs inside the sketch Web Worker/);
  });

  test('the default source in ALGO_DEFAULTS matches the config source', () => {
    const V = runtime.window.Vectura;
    expect(V.ALGO_DEFAULTS.codeSketch.source).toBe(V.CODE_SKETCH_CONFIG.defaultSource);
  });
});

describe('every bundled example runs clean', () => {
  test('examples and presets draw paths without error', async () => {
    const runtime = await loadVecturaRuntime();
    try {
      const V = runtime.window.Vectura;
      const sources = V.CODE_SKETCH_CONFIG.examples.map((e) => [e.id, e.source])
        .concat((V.PresetLibraries.codeSketch || []).map((p) => [p.id, p.params && p.params.source]).filter(([, s]) => s));
      expect(sources.length).toBeGreaterThanOrEqual(6);
      sources.forEach(([id, source]) => {
        const r = createSandbox().job(sketch(source)).result;
        expect(r.error, id).toBeNull();
        expect(r.paths.length, id).toBeGreaterThan(0);
      });
    } finally { runtime.cleanup(); }
  });
});
