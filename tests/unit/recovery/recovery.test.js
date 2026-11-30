/*
 * Unit tests for src/app/recovery.js — window.Vectura.Recovery (autosave snapshots, age text, atomic save, export naming).
 * Driven with the in-memory IndexedDB fake and injected timers.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { makeFakeIdb } = require('../../helpers/fake-indexeddb.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const load = () => {
  const win = {};
  win.window = win;
  const ctx = vm.createContext({ window: win, console, JSON, Promise, Map, Set, Date, Math, Error, Number, String, Array });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/app/recovery.js'), 'utf8'), ctx, { filename: 'recovery.js' });
  return win.Vectura.Recovery;
};
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

describe('Recovery controller', () => {
  let R; let idb; let clock; let dirty; let timers; let writes; let rec; let text;
  const fakeSet = (fn, ms) => { const t = { fn, ms, id: timers.length + 1 }; timers.push(t); return t.id; };
  const fakeClear = (id) => { const t = timers.find((x) => x.id === id); if (t) t.cancelled = true; };
  const fire = async () => { const t = timers.find((x) => !x.cancelled && !x.fired); if (t) { t.fired = true; t.fn(); } await settle(); };
  const mk = (over = {}) => R.create({
    indexedDB: () => idb, now: () => clock, setTimeout: fakeSet, clearTimeout: fakeClear, docId: 'doc-A',
    isDirty: () => dirty, serialize: () => ({ name: 'Study', text }), coalesceMs: 8000, ...over,
  });
  const stored = () => idb.dbs.has('vectura-recovery') ? idb.dump('vectura-recovery', 'snapshots') : new Map();

  beforeEach(() => {
    R = load(); idb = makeFakeIdb(); clock = 1_700_000_000_000; dirty = false; timers = []; writes = 0; text = '{"v":1}';
    rec = mk();
  });

  it('writes nothing while the document is clean', async () => {
    rec.notifyChange();
    await fire();
    expect(stored().size).toBe(0);
  });

  it('coalesces a burst of changes into one write after the interval', async () => {
    dirty = true;
    for (let i = 0; i < 20; i += 1) rec.notifyChange();
    expect(timers.length).toBe(1);
    expect(timers[0].ms).toBe(8000);
    expect(stored().size).toBe(0); // nothing yet: the write waits for the interval
    text = '{"v":"latest"}';
    await fire();
    expect(stored().size).toBe(1);
    expect(stored().get('doc-A')).toMatchObject({ id: 'doc-A', name: 'Study', text: '{"v":"latest"}', savedAt: clock });
    rec.notifyChange(); // the next burst schedules a fresh timer
    expect(timers.length).toBe(2);
  });

  it('flush() writes immediately when dirty (page hide) and clears instead when clean', async () => {
    dirty = true;
    await rec.flush();
    expect(stored().size).toBe(1);
    dirty = false;
    await rec.flush();
    expect(stored().size).toBe(0);
  });

  it('onClean (save / replace) deletes the snapshot and cancels the pending write', async () => {
    dirty = true;
    await rec.flush();
    rec.notifyChange();
    await rec.onClean();
    expect(stored().size).toBe(0);
    expect(timers[0].cancelled).toBe(true);
    dirty = true;
    await fire(); // a cancelled timer must not resurrect it
    expect(stored().size).toBe(0);
  });

  it('keeps the last snapshot per document id', async () => {
    dirty = true;
    await rec.flush();
    clock += 5000; text = '{"v":2}';
    await rec.flush();
    expect(stored().size).toBe(1);
    expect(stored().get('doc-A').text).toBe('{"v":2}');
  });

  it('skips a snapshot over the size cap, tells onSkip once and drops the stale one', async () => {
    const onSkip = vi.fn();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    rec = mk({ maxBytes: 10, onSkip });
    dirty = true; text = '{"a":1}';
    await rec.flush();
    expect(stored().size).toBe(1);
    text = '{"big":"0123456789"}';
    await rec.flush(); await rec.flush();
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(stored().size).toBe(0);
    info.mockRestore();
  });

  it('pending() offers the newest snapshot of another, ownerless document only', async () => {
    dirty = true;
    await rec.flush(); // doc-A (this session) never offers itself
    expect(await rec.pending()).toBeNull();
    const other = mk({ docId: 'doc-B', serialize: () => ({ name: 'Old work', text: '{"o":1}' }), now: () => clock - 240000 });
    await other.flush();
    const p = await rec.pending();
    expect(p).toMatchObject({ id: 'doc-B', name: 'Old work' });
    const owned = mk({ isOwnerAlive: async (id) => id === 'doc-B' });
    expect(await owned.pending()).toBeNull();
  });

  it('discard removes a snapshot', async () => {
    dirty = true;
    const other = mk({ docId: 'doc-B' });
    await other.flush();
    await rec.discard('doc-B');
    expect(await rec.list()).toEqual([]);
  });

  it('falls back to memory when IndexedDB is unavailable', async () => {
    rec = mk({ indexedDB: () => null });
    dirty = true;
    await rec.flush();
    expect((await rec.list()).length).toBe(1);
    expect((await rec.get('doc-A')).text).toBe(text);
  });
});

describe('Recovery.ageText', () => {
  const R = load();
  it.each([
    [10_000, 'just now'], [60_000, '1 minute ago'], [4 * 60_000, '4 minutes ago'],
    [90 * 60_000, '2 hours ago'], [60 * 60_000, '1 hour ago'], [3 * 86_400_000, '3 days ago'], [-5, 'just now'],
  ])('%i ms -> %s', (ms, expected) => { expect(R.ageText(ms)).toBe(expected); });
});

describe('Recovery.writeToHandle (atomic save)', () => {
  const R = load();
  const mkHandle = (failWrite = false) => {
    const h = { file: 'ORIGINAL', created: 0, aborted: 0, closed: 0 };
    h.createWritable = async () => {
      h.created += 1;
      let buf = '';
      return {
        write: async (t) => { if (failWrite) throw new Error('disk full'); buf += t; },
        close: async () => { h.closed += 1; h.file = buf; },
        abort: async () => { h.aborted += 1; },
      };
    };
    return h;
  };
  it('writes the full bytes and commits on close', async () => {
    const h = mkHandle();
    await R.writeToHandle(h, () => '{"ok":true}');
    expect(h.file).toBe('{"ok":true}');
  });
  it('a serialize error never opens the file (original untouched)', async () => {
    const h = mkHandle();
    await expect(R.writeToHandle(h, () => { throw new Error('cyclic'); })).rejects.toThrow('cyclic');
    expect(h.created).toBe(0);
    expect(h.file).toBe('ORIGINAL');
  });
  it('empty output is refused before the file is opened', async () => {
    const h = mkHandle();
    await expect(R.writeToHandle(h, () => '')).rejects.toThrow();
    expect(h.created).toBe(0);
  });
  it('a failing write aborts the writable and keeps the original', async () => {
    const h = mkHandle(true);
    await expect(R.writeToHandle(h, () => '{"x":1}')).rejects.toThrow('disk full');
    expect(h.aborted).toBe(1);
    expect(h.closed).toBe(0);
    expect(h.file).toBe('ORIGINAL');
  });
});

describe('export naming helpers', () => {
  const R = load();
  it('numbers a colliding name before the extension, case-insensitively', () => {
    expect(R.nextFreeName('pen.svg', [])).toBe('pen.svg');
    expect(R.nextFreeName('pen.svg', ['pen.svg'])).toBe('pen (2).svg');
    expect(R.nextFreeName('pen.svg', ['PEN.svg', 'pen (2).svg'])).toBe('pen (3).svg');
    expect(R.nextFreeName('pen', ['pen'])).toBe('pen (2)');
  });
  it('makes a safe project folder name', () => {
    expect(R.folderName('Riverbed.vectura')).toBe('Riverbed');
    expect(R.folderName('a/b:c')).toBe('abc');
    expect(R.folderName('CON')).toBe('CON-export');
    expect(R.folderName('')).toBe('Vectura export');
  });
});
