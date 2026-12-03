/** HP-GL export (w3-output-b): units, Y-up origin, pen selection, pen-stall limit, per-pen files. Files only. */
const G = require('../../../src/core/plotter/gcode-export.js');
const H = require('../../../src/core/plotter/hpgl-export.js');
const M = require('../../../src/config/output-machines.js');
const { pts, input } = require('./output-fixtures.js');

const build = (over, id, inp) => G.build(inp || input(), over || {}, M.modelOf(id || 'hpgl-a3'));

describe('HpglExport', () => {
  test('the HP-GL type and models are catalogued and marked untested', () => {
    const t = M.typeOf('hpgl');
    expect(t.kind).toBe('hpgl');
    const models = M.modelsOf('hpgl');
    expect(models.length).toBeGreaterThanOrEqual(2);
    models.forEach((m) => { expect(m.tested).toBe(false); expect(m.penCount).toBeGreaterThan(0); });
  });

  test('writes IN, SP, PU, PD with integer 0.025 mm units, Y up from the bottom-left', () => {
    const inp = { name: 't', docSize: { width: 100, height: 100 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts([[10, 90], [20, 90], [20, 80]])] }] };
    const r = build({ pathMode: 'exact', ordering: 'document', returnToOrigin: false }, 'hpgl-a3', inp);
    expect(r.blocked).toBe(false);
    expect(r.files).toHaveLength(1);
    expect(r.files[0].name).toMatch(/\.plt$/);
    // doc (10, 90) with a 100 mm page: bottom-left origin gives y = 10 mm = 400 units
    expect(r.files[0].text).toBe('IN;\nSP1;\nPU400,400;\nPD800,400,800,800;\nPU;\nSP0;\n');
  });

  test('every coordinate is an integer and there is one SP per ink in ink order', () => {
    const r = build();
    const text = r.files[0].text;
    expect(text).not.toMatch(/\d\.\d/);
    expect(text.match(/^SP\d;$/gm)).toEqual(['SP1;', 'SP2;', 'SP0;']);
    expect(text.startsWith('IN;')).toBe(true);
    expect(text.trim().endsWith('SP0;')).toBe(true);
  });

  test('a speed becomes VS and 0 omits it', () => {
    expect(build({ speedCmS: 20 }).files[0].text).toMatch(/^VS20;$/m);
    expect(build({ speedCmS: 0 }).files[0].text).not.toMatch(/VS/);
  });

  test('more inks than pen stalls is refused with a message, never wrapped', () => {
    const groups = [];
    for (let i = 0; i < 9; i++) groups.push({ penId: `p${i}`, pen: { name: `P${i}`, color: '#000' }, polylines: [pts([[5 + i, 5], [5 + i, 50]])] });
    const r = build({}, 'hpgl-a3', { name: 't', docSize: { width: 100, height: 100 }, groups });
    expect(r.blocked).toBe(true);
    expect(r.files).toHaveLength(0);
    expect(r.blockers.join(' ')).toMatch(/9 inks.*8 pen stalls/);
    // per-pen files lift the limit: each file uses SP1
    const per = build({ files: 'per-pen' }, 'hpgl-a3', { name: 't', docSize: { width: 100, height: 100 }, groups });
    expect(per.blocked).toBe(false);
    expect(per.files).toHaveLength(9);
    per.files.forEach((f) => expect(f.text).toMatch(/^SP1;$/m));
  });

  test('long strokes split into PD lines of at most 60 points', () => {
    const line = []; for (let i = 0; i < 200; i++) line.push([i * 0.5, 10 + (i % 2)]);
    const r = build({ pathMode: 'exact' }, 'hpgl-a3', { name: 't', docSize: { width: 120, height: 100 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts(line)] }] });
    const pd = r.files[0].text.split('\n').filter((l) => l.startsWith('PD'));
    expect(pd.length).toBeGreaterThan(2);
    pd.forEach((l) => expect(l.slice(2, -1).split(',').length / 2).toBeLessThanOrEqual(60));
  });

  test('no Z pen-height checks apply and the export is not blocked by them', () => {
    const r = build();
    expect(r.checks.some((c) => /^z-/.test(c.id))).toBe(false);
    expect(r.blocked).toBe(false);
  });

  test('refuses a drawing outside the HP-GL coordinate range', () => {
    const prep = { sections: [{ index: 1, paths: [[{ x: 0, y: 0 }, { x: 900, y: 0 }]] }], bbox: { minX: 0, minY: 0, maxX: 900, maxY: 0 }, options: {}, model: M.modelOf('hpgl-a3') };
    expect(H.problems(prep)).toMatch(/coordinate range/);
  });
});
