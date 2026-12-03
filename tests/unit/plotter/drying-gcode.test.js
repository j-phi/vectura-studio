/** w3-output-a: Device Output G-code with drying scheduling. */
const GE = require('../../../src/core/plotter/gcode-export.js');
const M = require('../../../src/config/output-machines.js');
const fx = require('./output-fixtures.js');

const model = M.modelOf('grbl-a3');
const stacked = () => Array.from({ length: 10 }, (_, i) => [{ x: 1, y: 1 + i * 0.5 }, { x: 4, y: 1 + i * 0.5 }]);
const input = () => ({ name: 'Dry', docSize: { width: 100, height: 100 }, groups: [{ penId: 'p1', pen: { name: 'Black', color: '#000' }, polylines: stacked() }] });

describe('Device Output G-code with drying', () => {
  test('off by default: output equals the same options without any drying keys', () => {
    const a = GE.build(fx.input(), {}, model);
    const b = GE.build(fx.input(), { dryingOn: false, dryingMaxWet: 1 }, model);
    expect(b.files).toEqual(a.files);
    expect(a.drying).toBeNull();
  });

  test('on: G4 waits are written, the cap holds, and the estimate includes the waits', () => {
    const base = GE.build(input(), { ordering: 'document' }, model);
    const r = GE.build(input(), { ordering: 'document', dryingOn: true, dryingMaxWet: 3, dryingSeconds: 20, dryingCellMm: 10 }, model);
    expect(r.blocked).toBe(false);
    const text = r.files[0].text;
    expect(text).toMatch(/; Drying schedule: at most 3 wet strokes/);
    expect((text.match(/; Drying wait before path/g) || []).length).toBeGreaterThan(0);
    expect(text).toMatch(/G4 P\d/);
    expect(r.drying.peakAfter).toBeLessThanOrEqual(3);
    expect(r.stats.seconds).toBeGreaterThanOrEqual(base.stats.seconds + r.drying.totalWait - 0.5);
    expect(base.files[0].text).not.toMatch(/Drying/);
  });

  test('AxiDraw files skip drying and say so', () => {
    const r = GE.build(input(), { dryingOn: true }, M.modelOf('axidraw-v3'));
    expect(r.warnings.join(' ')).toMatch(/Drying waits are not written/);
    expect(r.drying).toBeNull();
  });
});
