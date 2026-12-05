/* w4-output-a */
/**
 * PlotLog: one entry per plot, kept in local storage (the last 200).
 * An entry holds outcome, progress, time, path count, draw length and a free note. The project as plotted is kept
 * in its own storage key so the list stays cheap to read. Large or old projects are dropped first (see
 * src/config/plot-resume.js); the entry always stays and says why it has no project.
 * Storage is injected (anything with getItem, setItem and removeItem), so tests need no browser.
 */
(() => {
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const cfgOf = () => (isNode ? require('../../config/plot-resume.js').PLOT_RESUME : (window.Vectura && window.Vectura.PLOT_RESUME));
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const OUTCOMES = ['complete', 'stopped', 'error', 'alarm', 'estop', 'dry-run'];

  const createLog = (storage, over) => {
    const C = Object.assign({}, cfgOf(), over || {});
    const metaKey = C.logKey;
    const snapKey = (id) => C.logSnapshotPrefix + id;
    const read = () => {
      try {
        const raw = storage && storage.getItem(metaKey);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    };
    const write = (arr) => { try { storage.setItem(metaKey, JSON.stringify(arr)); return true; } catch (e) { return false; } };
    const drop = (id) => { try { storage.removeItem(snapKey(id)); } catch (e) { /* ignore */ } };
    const sizeOf = (id) => { try { const v = storage.getItem(snapKey(id)); return v ? v.length : 0; } catch (e) { return 0; } };

    const list = () => read();

    const add = (entry, snapshot) => {
      const e = entry || {};
      const rec = {
        id: 'pl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        savedAt: new Date().toISOString(),
        name: String(e.name || 'Untitled').slice(0, 120),
        outcome: OUTCOMES.includes(e.outcome) ? e.outcome : 'stopped',
        pathIndex: Math.max(0, Math.round(num(e.pathIndex, 0))),
        pathCount: Math.max(0, Math.round(num(e.pathCount, 0))),
        alongMm: Math.round(Math.max(0, num(e.alongMm, 0)) * 10) / 10,
        elapsedS: Math.max(0, Math.round(num(e.elapsedS, 0))),
        drawMm: Math.max(0, Math.round(num(e.drawMm, 0))),
        profile: String(e.profile || '').slice(0, 80),
        note: '',
        hasSnapshot: false,
      };
      let arr = [rec].concat(read());
      arr.slice(C.logMax).forEach((old) => drop(old.id));
      arr = arr.slice(0, C.logMax);
      if (typeof snapshot === 'string' && snapshot) {
        if (snapshot.length > C.snapshotEntryMaxChars) {
          rec.snapshotNote = 'The project is too large to keep with the log.';
        } else {
          try { storage.setItem(snapKey(rec.id), snapshot); rec.hasSnapshot = true; } catch (err) {
            drop(rec.id);
            rec.snapshotNote = 'Browser storage is full, so the project was not kept.';
          }
        }
      } else {
        rec.snapshotNote = 'No project was kept for this entry.';
      }
      // total budget: the oldest snapshots go first
      let total = 0;
      arr.forEach((x) => { if (x.hasSnapshot) total += sizeOf(x.id); });
      for (let i = arr.length - 1; i >= 0 && total > C.snapshotTotalMaxChars; i--) {
        if (!arr[i].hasSnapshot) continue;
        total -= sizeOf(arr[i].id);
        drop(arr[i].id);
        arr[i].hasSnapshot = false;
        arr[i].snapshotNote = 'An older project was dropped to save browser storage.';
      }
      if (!write(arr)) {
        // storage full for the list itself: shed the oldest half of the snapshots, then retry once
        arr.forEach((x) => { if (x.hasSnapshot && x.id !== rec.id) { drop(x.id); x.hasSnapshot = false; x.snapshotNote = 'Dropped to save browser storage.'; } });
        write(arr);
      }
      return rec;
    };

    const update = (id, fn) => {
      const arr = read();
      const hit = arr.find((x) => x.id === id);
      if (!hit) return false;
      fn(hit);
      return write(arr);
    };
    const setNote = (id, note) => update(id, (x) => { x.note = String(note || '').slice(0, C.noteMax); });
    const snapshot = (id) => { try { return storage.getItem(snapKey(id)); } catch (e) { return null; } };
    const remove = (id) => { drop(id); write(read().filter((x) => x.id !== id)); };
    const clear = () => { read().forEach((x) => drop(x.id)); write([]); };

    return { list, add, setNote, snapshot, remove, clear };
  };

  const api = { createLog, OUTCOMES };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PlotLog = api;
  }
  if (isNode) module.exports = api;
})();
/* end w4-output-a */
