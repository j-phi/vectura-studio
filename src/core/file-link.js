/**
 * FileLink - the DOM-free parts of "link a file and reload it when it changes".
 *
 *   matchGroups(entries, groups)   decide which existing layer takes which group of a reloaded file
 *   createWatcher(opts)            poll a getFile() source and report content changes
 *
 * `matchGroups` keeps Vectura's own layer settings by never replacing layers: a reload only swaps the
 * geometry of the layer that already represents a group. Groups are matched by their name in the file
 * first (so reordering layers in the file is harmless), then by position among the unmatched ones.
 * A watcher change is a different lastModified or size; a read that throws is reported and retried on
 * the next poll, so a file caught mid-write does not break it.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);

  /**
   * entries: [{ layerId, name }]  one per layer the link created, `name` = the group's name in the file
   * groups:  [{ name, ... }]     groups parsed from the new file text
   * returns  { updates: [{ layerId, group }], additions: [group], removed: [layerId] }
   */
  const matchGroups = (entries, groups) => {
    const list = Array.isArray(groups) ? groups : [];
    const old = Array.isArray(entries) ? entries : [];
    const usedGroup = new Set();
    const usedEntry = new Set();
    const updates = [];
    // Pass 1: same name (each name pairs up in order of appearance).
    old.forEach((entry, ei) => {
      const gi = list.findIndex((g, i) => !usedGroup.has(i) && g.name === entry.name);
      if (gi >= 0) { usedGroup.add(gi); usedEntry.add(ei); updates.push({ layerId: entry.layerId, group: list[gi] }); }
    });
    // Pass 2: leftovers pair by position, so a renamed layer in the file still lands on its layer.
    const freeGroups = list.map((g, i) => i).filter((i) => !usedGroup.has(i));
    const freeEntries = old.map((e, i) => i).filter((i) => !usedEntry.has(i));
    const pairs = Math.min(freeGroups.length, freeEntries.length);
    for (let k = 0; k < pairs; k++) {
      usedGroup.add(freeGroups[k]);
      usedEntry.add(freeEntries[k]);
      updates.push({ layerId: old[freeEntries[k]].layerId, group: list[freeGroups[k]] });
    }
    return {
      updates,
      additions: list.filter((g, i) => !usedGroup.has(i)),
      removed: old.filter((e, i) => !usedEntry.has(i)).map((e) => e.layerId),
    };
  };

  /**
   * opts: { getFile: () => Promise<{ lastModified, size, text: () => Promise<string> }>,
   *         intervalMs, onChange(text, file), onError(err), initial?: { lastModified, size },
   *         setInterval?, clearInterval? }
   * returns { start(), stop(), check() (one poll, resolves when done), isRunning() }
   */
  const createWatcher = (opts) => {
    // Resolved at call time: the host's timers may not exist when the module loads (tests, workers).
    const setI = (fn, ms) => (opts.setInterval || G.setInterval)(fn, ms);
    const clearI = (id) => (opts.clearInterval || G.clearInterval)(id);
    let timer = null;
    let busy = false;
    let last = opts.initial ? { lastModified: opts.initial.lastModified, size: opts.initial.size } : null;

    const check = async () => {
      if (busy) return false;
      busy = true;
      try {
        const file = await opts.getFile();
        const sig = { lastModified: file.lastModified, size: file.size };
        if (last && sig.lastModified === last.lastModified && sig.size === last.size) return false;
        const text = await file.text();
        // Only remember the signature once the read worked, so a failed read is retried.
        last = sig;
        await opts.onChange(text, file);
        return true;
      } catch (err) {
        if (opts.onError) opts.onError(err);
        return false;
      } finally {
        busy = false;
      }
    };

    return {
      check,
      start() { if (!timer) timer = setI(check, opts.intervalMs || 400); },
      stop() { if (timer) clearI(timer); timer = null; },
      isRunning: () => timer !== null,
      // Make the next poll treat the file as unchanged (used after a manual reload read it already).
      markSeen(sig) { last = { lastModified: sig.lastModified, size: sig.size }; },
    };
  };

  const api = { matchGroups, createWatcher };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.FileLink = { ...(Vectura.FileLink || {}), ...api };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
