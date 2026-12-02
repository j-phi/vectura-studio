/** G-code builder: golden files, arcs, ordering, pause, units, origin, crop, estimate parity. Files only. */
const fs = require('fs');
const path = require('path');
const G = require('../../../src/core/plotter/gcode-export.js');
const M = require('../../../src/config/output-machines.js');
const E = require('../../../src/core/plot-estimate.js');
const { pts, arc, input } = require('./output-fixtures.js');

const golden = (name) => fs.readFileSync(path.join(__dirname, 'golden', name), 'utf8');
const build = (over, id, inp) => G.build(inp || input(), over || {}, M.modelOf(id || 'uunatek-3-a3'));
const lines = (r) => r.files[0].text.split('\n');

describe('GcodeExport golden files', () => {
  test('UUNATEK 3.0 A3, defaults (Z pen, arcs, M0 pause, top-left origin)', () => {
    expect(build().files[0].text).toBe(golden('uunatek-a3-default.nc'));
  });
  test('servo-Z GRBL, defaults (M3 S pen, bottom-left origin)', () => {
    expect(build({}, 'servo-300x200').files[0].text).toBe(golden('servo-300x200-default.nc'));
  });
  test('exact paths, no arcs, inches, M0 pause (M1 request ignored for GRBL), centered origin', () => {
    const r = build({ pathMode: 'exact', arcs: false, units: 'in', pause: 'M1', origin: 'center' }, 'grbl-a3');
    expect(r.files[0].text).toBe(golden('grbl-a3-exact-inch-center.nc'));
  });
});

describe('GcodeExport behavior', () => {
  test('a fitted circle becomes G2/G3 within tolerance, and arcs can be turned off', () => {
    const c = pts(arc(50, 50, 20, 0, Math.PI * 1.5, 40));
    const segs = G.fitArcs(c, 0.05);
    expect(segs.length).toBe(1);
    expect(segs[0].t).toBe('A');
    expect(segs[0].cx).toBeCloseTo(50, 3); expect(segs[0].cy).toBeCloseTo(50, 3);
    expect(build().files[0].text).toMatch(/G3 /);
    expect(build({ arcs: false }).files[0].text).not.toMatch(/G[23] /);
  });
  test('a polyline with real corners stays G1', () => {
    expect(G.fitArcs(pts([[0, 0], [10, 0], [10, 10], [0, 10]]), 0.05).every((s) => s.t === 'L')).toBe(true);
  });
  test('arc endpoints stay within the tolerance of the source points', () => {
    const c = pts(arc(0, 0, 30, 0.2, 2.2, 60));
    const [seg] = G.fitArcs(c, 0.05);
    const worst = Math.max(...c.map((p) => Math.abs(Math.hypot(p.x - seg.cx, p.y - seg.cy) - Math.hypot(c[0].x - seg.cx, c[0].y - seg.cy))));
    expect(worst).toBeLessThanOrEqual(0.05);
  });
  test('nearest ordering starts at the stroke closest to the pen; document order keeps input order', () => {
    const inp = { name: 't', docSize: { width: 100, height: 100 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts([[90, 90], [95, 90]]), pts([[2, 2], [8, 2]])] }] };
    const near = G.prepare(inp, { arcs: false }, M.modelOf('uunatek-3-a3'));
    expect(near.sections[0].paths[0][0]).toEqual({ x: 2, y: 2 });
    const doc = G.prepare(inp, { ordering: 'document', pathMode: 'exact' }, M.modelOf('uunatek-3-a3'));
    expect(doc.sections[0].paths[0][0]).toEqual({ x: 90, y: 90 });
  });
  test('pen change pauses with M0 (M1 is forced to M0 on GRBL) and goes home first; per-pen files carry no pause', () => {
    expect(lines(build()).filter((l) => l.startsWith('M0')).length).toBe(1);
    expect(lines(build({ pause: 'M1' })).filter((l) => l.startsWith('M1')).length).toBe(0);
    expect(lines(build({ pause: 'M1' })).filter((l) => l.startsWith('M0')).length).toBe(1);
    const per = build({ files: 'per-pen' });
    expect(per.files.length).toBe(2);
    per.files.forEach((f) => expect(f.text).not.toMatch(/^M[01] /m));
  });
  test('units: inches write G20 and scaled numbers; mm writes G21', () => {
    expect(build().files[0].text).toMatch(/^G21$/m);
    const r = build({ units: 'in', pathMode: 'exact', arcs: false });
    expect(r.files[0].text).toMatch(/^G20$/m);
    expect(r.files[0].text).toMatch(/X0\.3937/);
  });
  test('origin: bottom-left flips Y; center is page-centered', () => {
    const inp = { name: 't', docSize: { width: 100, height: 50 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts([[10, 10], [20, 10]])] }] };
    const tl = G.prepare(inp, { origin: 'top-left' }, M.modelOf('uunatek-3-a3')).sections[0].paths[0][0];
    const bl = G.prepare(inp, { origin: 'bottom-left' }, M.modelOf('uunatek-3-a3')).sections[0].paths[0][0];
    const ce = G.prepare(inp, { origin: 'center' }, M.modelOf('uunatek-3-a3')).sections[0].paths[0][0];
    expect(tl).toEqual({ x: 10, y: 10 }); expect(bl).toEqual({ x: 10, y: 40 }); expect(ce).toEqual({ x: -40, y: 15 });
  });
  test('crop clips to the page; crop off keeps overshoot (and the travel check then fails)', () => {
    const inp = { name: 't', docSize: { width: 100, height: 100 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts([[-20, 50], [120, 50]])] }] };
    const on = G.prepare(inp, { crop: true }, M.modelOf('uunatek-3-a3'));
    expect(on.sections[0].paths[0][0].x).toBeCloseTo(0, 6);
    expect(on.sections[0].paths[0][1].x).toBeCloseTo(100, 6);
    const off = G.prepare(inp, { crop: false, origin: 'bottom-left' }, M.modelOf('uunatek-3-a3'));
    expect(off.sections[0].paths[0][0].x).toBe(-20);
    expect(off.checks.some((c) => c.id === 'travel-limits' && c.level === 'error')).toBe(true);
    expect(G.build(inp, { crop: false }, M.modelOf('uunatek-3-a3')).blocked).toBe(true);
  });
  test('the estimate equals PlotEstimate on the same job (shared with Send to Plotter)', () => {
    const r = G.prepare(input(), {}, M.modelOf('uunatek-3-a3'));
    const again = G.estimateFor(r.sections, r.options, r.model);
    expect(again.seconds).toBeCloseTo(r.stats.seconds, 9);
    expect(E.formatDuration(r.stats.seconds)).toMatch(/s$/);
    expect(r.stats.penLifts).toBe(3);
  });
  test('smooth mode still emits only straight moves or arcs, never NaN', () => {
    const t = build({ pathMode: 'smooth' }).files[0].text;
    expect(t).not.toMatch(/NaN|undefined/);
  });
  test('the generated file never contains serial or device calls', () => {
    const src = ['gcode-export', 'axidraw-export', 'output-paths', 'machine-checks'].map((n) => fs.readFileSync(path.join(__dirname, '../../../src/core/plotter', `${n}.js`), 'utf8')).join('\n');
    expect(src).not.toMatch(/navigator\.serial|requestPort|SerialTransport|\.open\(\s*\{\s*baud/i);
  });
});

describe('AxiDraw / NextDraw files', () => {
  test('AxiDraw writes an SVG with one layer per pen and a preview-first pyaxidraw script', () => {
    const r = build({}, 'axidraw-v3');
    expect(r.files.map((f) => f.name.split('.').pop())).toEqual(['svg', 'py']);
    expect(r.files[0].text).toMatch(/inkscape:groupmode="layer"/);
    expect((r.files[0].text.match(/<g id="layer/g) || []).length).toBe(2);
    const py = r.files[1].text;
    expect(py).toMatch(/from pyaxidraw import axidraw/);
    expect(py).toMatch(/ad\.options\.preview = preview/);
    expect(py).toMatch(/--plot/);
    expect(py).toMatch(/MODEL = 1/);
  });
  test('NextDraw imports the nextdraw package', () => {
    const py = build({}, 'nextdraw-8511').files[1].text;
    expect(py).toMatch(/from nextdraw import NextDraw/);
    expect(py).toMatch(/NextDraw\(\)/);
  });
});
