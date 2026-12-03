/** Registry, machine safety checks, mask split, ink grouping and gap bridging. Pure; no device. */
const M = require('../../../src/config/output-machines.js');
const C = require('../../../src/core/plotter/machine-checks.js');
const P = require('../../../src/core/plotter/output-paths.js');
const G = require('../../../src/core/plotter/gcode-export.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');
const { pts, input } = require('./output-fixtures.js');

const page = { width: 100, height: 100 };
const chk = (modelId, opts, bbox) => C.check(M.modelOf(modelId), opts || {}, { bbox: bbox || { minX: 0, minY: 0, maxX: 50, maxY: 50 }, page });
const byId = (l, id) => l.find((c) => c.id === id);

describe('output machine registry', () => {
  test('has the six required machine types (five plus HP-GL, w3-output-b) and every model points at a type', () => {
    expect(M.OUTPUT_MACHINE_TYPES.map((t) => t.id).sort()).toEqual(['axidraw', 'grbl', 'hpgl', 'nextdraw', 'servo', 'uunatek']);
    M.OUTPUT_MACHINE_MODELS.forEach((m) => {
      expect(M.typeOf(m.typeId)).toBeTruthy();
      expect(m.verify.length).toBeGreaterThan(20); // a "what to verify" note per model
      expect(m.workArea.width).toBeGreaterThan(0);
    });
  });
  test('UUNATEK models share work area with the Send to Plotter profiles', () => {
    M.modelsOf('uunatek').forEach((m) => {
      const prof = PLOTTER_PROFILES.find((p) => p.id === m.profileId);
      expect(prof, m.id).toBeTruthy();
      expect(prof.workArea.width).toBe(m.workArea.width);
      expect(prof.workArea.height).toBe(m.workArea.height);
    });
  });
  test('defaultsFor returns an independent copy', () => {
    const a = M.defaultsFor('grbl-a3'); a.crop = false;
    expect(M.defaultsFor('grbl-a3').crop).toBe(true);
  });
});

describe('MachineChecks', () => {
  test('a drawing inside the travel area passes with ok items', () => {
    const l = chk('uunatek-3-a3');
    expect(C.summarize(l).ok).toBe(true);
    expect(byId(l, 'travel-limits').level).toBe('ok');
  });
  test('past the travel limit: error with a message and a fix hint', () => {
    const l = chk('grbl-300x200', { origin: 'bottom-left' }, { minX: -5, minY: 0, maxX: 310, maxY: 100 });
    const e = byId(l, 'travel-size') || byId(l, 'travel-limits');
    expect(e.level).toBe('error');
    expect(e.message.length).toBeGreaterThan(10); expect(e.fix.length).toBeGreaterThan(10);
    const l2 = chk('grbl-300x200', { origin: 'bottom-left' }, { minX: -5, minY: 0, maxX: 100, maxY: 100 });
    expect(byId(l2, 'travel-limits').level).toBe('error');
    expect(byId(l2, 'travel-limits').message).toMatch(/left limit/);
  });
  test('centered origin uses +/- half the travel', () => {
    expect(byId(chk('grbl-300x200', { origin: 'center' }, { minX: -140, minY: -90, maxX: 140, maxY: 90 }), 'travel-limits').level).toBe('ok');
    expect(byId(chk('grbl-300x200', { origin: 'center' }, { minX: -160, minY: -90, maxX: 100, maxY: 90 }), 'travel-limits').level).toBe('error');
  });
  test('a page larger than the machine warns', () => {
    const l = C.check(M.modelOf('grbl-300x200'), {}, { bbox: null, page: { width: 500, height: 100 } });
    expect(byId(l, 'travel-page').level).toBe('warn');
  });
  test('wrong-direction Z is an error (Z pen positive-down, and negative-down)', () => {
    expect(byId(chk('uunatek-3-a3', { penUp: 3.5, penDown: 0 }), 'z-direction').level).toBe('error');
    expect(byId(chk('grbl-a3', { penUp: 0, penDown: 2 }), 'z-direction').level).toBe('error');
    expect(byId(chk('grbl-a3', { penUp: 2, penDown: 0 }), 'z-direction')).toBeUndefined();
    expect(byId(chk('axidraw-v3', { penUp: 30, penDown: 60 }), 'z-direction').fix).toMatch(/Swap/);
  });
  test('no lift, tiny lift, out-of-range, plunge and end-of-travel contact', () => {
    expect(byId(chk('uunatek-3-a3', { penUp: 2, penDown: 2 }), 'z-travel').level).toBe('error');
    expect(byId(chk('uunatek-3-a3', { penUp: 0, penDown: 0.2 }), 'z-travel').level).toBe('warn');
    expect(byId(chk('uunatek-3-a3', { penUp: 0, penDown: 50 }), 'z-range').level).toBe('error');
    expect(byId(chk('uunatek-3-a3', { penUp: 0, penDown: 10 }), 'z-contact').level).toBe('warn'); // at zMax
    expect(byId(chk('uunatek-3-a3', { penUp: 0, penDown: 9 }), 'z-contact').level).toBe('warn'); // long plunge
    expect(byId(chk('uunatek-3-a3', {}), 'z-contact').level).toBe('ok');
  });
  test('every error and warning carries a message and a fix hint', () => {
    const l = chk('uunatek-3-a3', { penUp: 3.5, penDown: 0 }).concat(chk('uunatek-3-a3', { penUp: 2, penDown: 2 }));
    l.filter((c) => c.level !== 'ok').forEach((c) => { expect(c.message).toBeTruthy(); expect(c.fix).toBeTruthy(); });
  });
  test('export is blocked (no files) when an error-level check fails, and allowed with warnings', () => {
    const bad = G.build(input(), { penUp: 3.5, penDown: 0 }, M.modelOf('uunatek-3-a3'));
    expect(bad.blocked).toBe(true); expect(bad.files).toEqual([]); expect(bad.blockers.join(' ')).toMatch(/wrong side/);
    const warn = G.build(input(), { penUp: 0, penDown: 0.2 }, M.modelOf('uunatek-3-a3'));
    expect(warn.blocked).toBe(false); expect(warn.files.length).toBe(1);
  });
});

describe('ink-grouped export', () => {
  test('one section per ink in canvas order, with an ink table (name, color, paths, length)', () => {
    const inp = input();
    inp.groups[0].layers = [{ layerId: 'l1', name: 'Hills', layerIndex: 0, polylines: [inp.groups[0].polylines[0]] }, { layerId: 'l3', name: 'Sun', layerIndex: 2, polylines: [inp.groups[0].polylines[1]] }];
    inp.groups[1].layers = [{ layerId: 'l2', name: 'Sky', layerIndex: 1, polylines: inp.groups[1].polylines }];
    const per = G.prepare(inp, { grouping: 'per-pen' }, M.modelOf('uunatek-3-a3'));
    expect(per.inks.map((i) => i.name)).toEqual(['Black', 'Red']);
    expect(per.inks[0]).toMatchObject({ color: '#000000', paths: 2 });
    expect(per.inks[0].drawLength).toBeGreaterThan(100);
    const canvas = G.prepare(inp, { grouping: 'canvas-order' }, M.modelOf('uunatek-3-a3'));
    expect(canvas.inks.map((i) => i.name)).toEqual(['Black', 'Red', 'Black']); // pen changes follow layer order
    const ordered = G.prepare(inp, { penOrder: ['p2', 'p1'] }, M.modelOf('uunatek-3-a3'));
    expect(ordered.inks.map((i) => i.name)).toEqual(['Red', 'Black']);
  });
});

describe('split by mask into numbered pen layers', () => {
  const square = pts([[20, 20], [60, 20], [60, 60], [20, 60], [20, 20]]);
  test('cuts a line at the mask edge into inside and outside parts', () => {
    const r = P.splitByMask([pts([[0, 40], [100, 40]])], [square.slice(0, -1)]);
    expect(r.cuts).toBe(2);
    expect(r.inside.length).toBe(1); expect(r.outside.length).toBe(2);
    expect(r.inside[0][0].x).toBeCloseTo(20, 6); expect(r.inside[0][1].x).toBeCloseTo(60, 6);
  });
  test('refuses with a message when the mask has no closed outline or is too heavy', () => {
    expect(P.splitByMask([pts([[0, 0], [1, 1]])], []).error).toMatch(/closed/);
  });
  test('prepare produces numbered inside/outside layers and keeps the mask outline', () => {
    const inp = { name: 't', docSize: page, groups: [{ penId: 'p1', pen: { name: 'Black', color: '#000' }, polylines: [square, pts([[0, 40], [100, 40]])],
      layers: [{ layerId: 'm', name: 'Mask', layerIndex: 0, polylines: [square] }, { layerId: 's', name: 'Lines', layerIndex: 1, polylines: [pts([[0, 40], [100, 40]])] }] }] };
    const r = G.prepare(inp, { splitMask: { layer: 'Mask' }, arcs: false }, M.modelOf('uunatek-3-a3'));
    expect(r.errors).toEqual([]);
    expect(r.sections.map((s) => `${s.index}:${s.name}`)).toEqual(['1:Black (mask outline)', '2:Black (inside mask)', '3:Black (outside mask)']);
    const bad = G.prepare(inp, { splitMask: { layer: 'Nope' } }, M.modelOf('uunatek-3-a3'));
    expect(bad.errors[0]).toMatch(/Nope/);
    expect(G.build(inp, { splitMask: { layer: 'Nope' } }, M.modelOf('uunatek-3-a3')).blocked).toBe(true);
  });
});

describe('pen-down gap bridging', () => {
  const paths = [pts([[0, 0], [10, 0]]), pts([[10.4, 0], [20, 0]]), pts([[50, 0], [60, 0]])];
  test('joins only gaps at or under the limit', () => {
    const r = P.bridgeGaps(paths, 0.5);
    expect(r.bridged).toBe(1); expect(r.paths.length).toBe(2);
    expect(r.paths[0].length).toBe(4);
    expect(P.bridgeGaps(paths, 0).paths.length).toBe(3);
  });
  test('before/after table: fewer lifts, less travel, less or equal time', () => {
    const t = P.compareBridging(paths, 0.5, { drawFeed: 3000, travelFeed: 8000, zFeed: 5000, down: 3, up: 0 }, { estimator: require('../../../src/core/plot-estimate.js') });
    expect(t.after.lifts).toBe(t.before.lifts - 1);
    expect(t.after.travel).toBeLessThan(t.before.travel);
    expect(t.after.seconds).toBeLessThan(t.before.seconds);
  });
  test('prepare reports before and after through the same estimator', () => {
    const inp = { name: 't', docSize: page, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: paths }] };
    const r = G.prepare(inp, { bridgeGap: 0.5, arcs: false }, M.modelOf('uunatek-3-a3'));
    expect(r.before.penLifts).toBe(3); expect(r.stats.penLifts).toBe(2);
  });
});

describe('closed shapes and smoothing', () => {
  test('closed shapes start at the vertex nearest the pen', () => {
    const sq = pts([[10, 10], [20, 10], [20, 20], [10, 20], [10, 10]]);
    const r = P.rotateClosedToNearest([sq], { x: 20, y: 20 });
    expect(r[0][0]).toEqual({ x: 20, y: 20 }); expect(r[0][r[0].length - 1]).toEqual({ x: 20, y: 20 });
  });
  test('smoothing keeps sharp corners and endpoints', () => {
    const l = pts([[0, 0], [10, 0], [10, 10]]);
    const s = P.smoothPolylines([l], { passes: 1 })[0];
    expect(s[0]).toEqual({ x: 0, y: 0 }); expect(s[s.length - 1]).toEqual({ x: 10, y: 10 });
    expect(s.some((p) => p.x === 10 && p.y === 0)).toBe(true);
  });
});
