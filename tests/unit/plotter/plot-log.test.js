/** w4-output-a: plot log (outcome, progress, note, open-as-plotted). Storage is an in-memory stand-in. */
const L = require('../../../src/core/plotter/plot-log.js');
const { PLOT_RESUME } = require('../../../src/config/plot-resume.js');

const memStore = (limit) => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      let total = String(v).length; m.forEach((val, key) => { if (key !== k) total += val.length; });
      if (limit && total > limit) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
    keys: () => Array.from(m.keys()),
  };
};
const base = (i) => ({ name: 'Plot ' + i, outcome: 'complete', pathIndex: 119, pathCount: 120, alongMm: 0, elapsedS: 3600, drawMm: 5000, profile: 'AxiDraw' });

describe('PlotLog', () => {
  test('records outcome, progress, time, path count, draw length and a free note; newest first', () => {
    const log = L.createLog(memStore());
    const a = log.add(Object.assign(base(1), { outcome: 'stopped', pathIndex: 36, alongMm: 42.34 }));
    log.add(base(2));
    const list = log.list();
    expect(list.map((e) => e.name)).toEqual(['Plot 2', 'Plot 1']);
    expect(list[1]).toMatchObject({ outcome: 'stopped', pathIndex: 36, pathCount: 120, elapsedS: 3600, drawMm: 5000, note: '' });
    expect(list[1].alongMm).toBeCloseTo(42.3, 1);
    log.setNote(a.id, 'pen ran dry');
    expect(log.list()[1].note).toBe('pen ran dry');
  });

  test('the log survives a reload from the same storage', () => {
    const st = memStore();
    L.createLog(st).add(base(1));
    expect(L.createLog(st).list()).toHaveLength(1);
  });

  test('keeps the last 200 entries and deletes the snapshots of the ones it drops', () => {
    const st = memStore();
    const log = L.createLog(st);
    for (let i = 0; i < PLOT_RESUME.logMax + 5; i++) log.add(base(i), '{"i":' + i + '}');
    expect(log.list()).toHaveLength(PLOT_RESUME.logMax);
    expect(log.list()[0].name).toBe('Plot ' + (PLOT_RESUME.logMax + 4));
    expect(st.keys().filter((k) => k.startsWith(PLOT_RESUME.logSnapshotPrefix))).toHaveLength(PLOT_RESUME.logMax);
  });

  test('open-as-plotted returns the stored artwork exactly', () => {
    const log = L.createLog(memStore());
    const e = log.add(base(1), '{"type":"vectura","n":1}');
    expect(e.hasSnapshot).toBe(true);
    expect(log.snapshot(e.id)).toBe('{"type":"vectura","n":1}');
  });

  test('an oversize project is not kept and the entry says why', () => {
    const log = L.createLog(memStore(), { snapshotEntryMaxChars: 10 });
    const e = log.add(base(1), 'x'.repeat(50));
    expect(e.hasSnapshot).toBe(false);
    expect(e.snapshotNote).toMatch(/too large/i);
    expect(log.snapshot(e.id)).toBeNull();
  });

  test('the total snapshot budget drops the oldest snapshots first', () => {
    const log = L.createLog(memStore(), { snapshotTotalMaxChars: 25 });
    const a = log.add(base(1), 'a'.repeat(10));
    const b = log.add(base(2), 'b'.repeat(10));
    const c = log.add(base(3), 'c'.repeat(10));
    expect(log.snapshot(a.id)).toBeNull();
    expect(log.snapshot(b.id)).toBe('b'.repeat(10));
    expect(log.snapshot(c.id)).toBe('c'.repeat(10));
    expect(log.list().find((e) => e.id === a.id).hasSnapshot).toBe(false);
  });

  test('a full storage keeps the entry and drops only the snapshot', () => {
    const log = L.createLog(memStore(600));
    const e = log.add(base(1), 'z'.repeat(1000));
    expect(log.list()).toHaveLength(1);
    expect(e.hasSnapshot).toBe(false);
  });

  test('remove and clear', () => {
    const st = memStore();
    const log = L.createLog(st);
    const a = log.add(base(1), '{}'); log.add(base(2), '{}');
    log.remove(a.id);
    expect(log.list()).toHaveLength(1);
    log.clear();
    expect(log.list()).toHaveLength(0);
    expect(st.keys().filter((k) => k.startsWith(PLOT_RESUME.logSnapshotPrefix))).toHaveLength(0);
  });

  test('a note is clipped to the limit', () => {
    const log = L.createLog(memStore());
    const e = log.add(base(1));
    log.setNote(e.id, '<b>' + 'n'.repeat(1000));
    expect(log.list()[0].note.length).toBe(PLOT_RESUME.noteMax);
  });
});
