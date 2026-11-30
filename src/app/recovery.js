/**
 * Autosave recovery, atomic save helpers and collision-safe export naming — window.Vectura.Recovery.
 *
 * While the document is dirty a snapshot (the same JSON a Save writes) goes to IndexedDB (database `vectura-recovery`,
 * store `snapshots`, one record per document id), coalesced: at most one write per `coalesceMs`, plus an immediate write
 * when the page is hidden or unloaded. Nothing is written while the document is clean, and the snapshot is deleted after
 * a save, a New Canvas / Open, or an explicit Discard. At the next launch the newest snapshot that no live tab owns is
 * offered back (see src/ui/recovery-offer.js). Without IndexedDB the snapshots live in memory only.
 *
 *   const rec = Vectura.Recovery.create({ indexedDB: () => idb|null, now, setTimeout, clearTimeout, coalesceMs, maxBytes,
 *                                         isDirty: () => bool, serialize: () => ({ name, text }), onSkip(info), isOwnerAlive(id) })
 *   rec.notifyChange()          a change happened: schedule one coalesced write (no-op while clean)
 *   await rec.flush()           write now when dirty (page hidden / unload); clears instead when clean
 *   await rec.onClean()         the document was saved / replaced: drop this document's snapshot, cancel pending write
 *   await rec.pending()         newest snapshot of ANOTHER document that no live tab owns, or null
 *   await rec.get(id) / rec.discard(id) / rec.list()
 *   Vectura.Recovery.attach(app) -> controller wired to App (pushHistory, markDocumentClean, visibilitychange, pagehide)
 *
 * Atomic save (File System Access API): Recovery.writeToHandle(handle, serializeFn) serializes FIRST (a throw leaves the file
 * untouched), then writes through a writable and aborts it on any failure, so the existing file is never truncated.
 * Recovery.reportSaveFailure({ message, retry, error }) shows a persistent error toast with a Retry action.
 * Batch export: Recovery.nextFreeName('a.svg', ['a.svg']) -> 'a (2).svg'; Recovery.folderName(project).
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const DEFAULTS = { coalesceMs: 8000, maxBytes: 32 * 1024 * 1024, dbName: 'vectura-recovery' };
  const STORE = 'snapshots';

  /* ------------------------------------------------------------------ age text */
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  const ageText = (ms) => {
    const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    if (s < 45) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return `${plural(Math.max(1, m), 'minute')} ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${plural(h, 'hour')} ago`;
    return `${plural(Math.round(h / 24), 'day')} ago`;
  };

  /* ------------------------------------------------------------------ export naming (batch export helper) */
  const splitExt = (name) => {
    const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/.exec(String(name));
    return { stem: m[1], ext: m[2] || '' };
  };
  // 'a.svg' taken -> 'a (2).svg', then 'a (3).svg'. Case-insensitive, like the file systems the app targets.
  const nextFreeName = (name, taken) => {
    const used = new Set(Array.from(taken || [], (t) => String(t).toLowerCase()));
    if (!used.has(String(name).toLowerCase())) return name;
    const { stem, ext } = splitExt(name);
    for (let i = 2; i < 10000; i += 1) {
      const candidate = `${stem} (${i})${ext}`;
      if (!used.has(candidate.toLowerCase())) return candidate;
    }
    return `${stem} (${Date.now()})${ext}`;
  };
  // A project-named folder for a multi-file export: file-system safe, never empty.
  const folderName = (project) => {
    let n = `${project || ''}`.replace(/\.vectura$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/^[\s.]+/, '').replace(/[\s.]+$/, '').slice(0, 80).trim();
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(n)) n = `${n}-export`;
    return n || 'Vectura export';
  };

  /* ------------------------------------------------------------------ atomic save */
  // Serialize first: if this throws nothing has been opened, so the existing file is untouched. Only a complete string is
  // written; a failure mid-write aborts the writable (the browser discards the temp file and keeps the original).
  const writeToHandle = async (handle, serializeFn) => {
    const text = typeof serializeFn === 'function' ? serializeFn() : serializeFn;
    if (typeof text !== 'string' || !text.length) throw new Error('Nothing to save: the document serialized to no data.');
    if (!handle || typeof handle.createWritable !== 'function') throw new Error('No writable file handle.');
    const writable = await handle.createWritable({ keepExistingData: false });
    try {
      await writable.write(text);
      await writable.close();
    } catch (err) {
      try { if (typeof writable.abort === 'function') await writable.abort(); } catch (_e) { /* already closed */ }
      throw err;
    }
    return text.length;
  };

  const reportSaveFailure = ({ message = 'Could not save the project.', retry = null, error = null } = {}) => {
    if (error && G.console) G.console.error('[Vectura] save failed', error);
    const T = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
    if (!T || typeof T.show !== 'function') return null;
    const detail = error && error.message ? ` (${String(error.message).slice(0, 120)})` : '';
    try {
      return T.show({
        message: `${message} Your file was not changed.${detail}`,
        variant: 'danger',
        duration: 0,
        ...(typeof retry === 'function' ? { action: { label: 'Retry', ariaLabel: 'Retry saving', onAction: retry } } : {}),
      });
    } catch (_e) { return null; }
  };

  /* ------------------------------------------------------------------ controller */
  const create = (opts = {}) => {
    const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    const setT = opts.setTimeout || ((fn, ms) => G.setTimeout(fn, ms));
    const clearT = opts.clearTimeout || ((id) => G.clearTimeout(id));
    const coalesceMs = Number.isFinite(opts.coalesceMs) ? opts.coalesceMs : DEFAULTS.coalesceMs;
    const maxBytes = Number.isFinite(opts.maxBytes) ? opts.maxBytes : DEFAULTS.maxBytes;
    const dbName = opts.dbName || DEFAULTS.dbName;
    const getIdb = typeof opts.indexedDB === 'function' ? opts.indexedDB : () => { try { return G.indexedDB || null; } catch (_e) { return null; } };
    const isDirty = typeof opts.isDirty === 'function' ? opts.isDirty : () => false;
    const serialize = typeof opts.serialize === 'function' ? opts.serialize : () => null;
    const isOwnerAlive = typeof opts.isOwnerAlive === 'function' ? opts.isOwnerAlive : async () => false;
    const docId = opts.docId || `doc-${now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    let dbPromise = null;
    const mem = new Map();
    let timer = null;
    let gen = 0;
    let queue = Promise.resolve();
    let skippedNote = null;

    const open = () => {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve) => {
        let idb = null;
        try { idb = getIdb(); } catch (_e) { idb = null; }
        if (!idb || typeof idb.open !== 'function') { resolve(null); return; }
        let req;
        try { req = idb.open(dbName, 1); } catch (_e) { resolve(null); return; }
        req.onupgradeneeded = () => {
          try { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }); } catch (_e) { /* onerror */ }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      });
      return dbPromise;
    };

    const kv = async (mode, fn, memFn) => {
      const db = await open();
      if (!db) {
        try { return { ok: true, result: memFn(mem) }; } catch (_e) { return { ok: false }; }
      }
      return new Promise((resolve) => {
        let result;
        try {
          const t = db.transaction(STORE, mode);
          const req = fn(t.objectStore(STORE));
          if (req) req.onsuccess = () => { result = req.result; };
          t.oncomplete = () => resolve({ ok: true, result });
          t.onerror = () => resolve({ ok: false });
          t.onabort = () => resolve({ ok: false });
        } catch (_e) { resolve({ ok: false }); }
      });
    };
    const serial = (fn) => {
      const run = queue.then(fn, fn);
      queue = run.then(() => undefined, () => undefined);
      return run;
    };

    const del = (id) => serial(() => kv('readwrite', (s) => s.delete(id), (m) => { m.delete(id); }));

    const writeNow = async () => {
      if (timer) { clearT(timer); timer = null; }
      let dirty = false;
      try { dirty = !!isDirty(); } catch (_e) { dirty = false; }
      if (!dirty) { await del(docId); return false; }
      let snap = null;
      try { snap = serialize(); } catch (err) {
        if (G.console) G.console.warn('[Recovery] snapshot serialize failed', err);
        return false;
      }
      if (!snap || typeof snap.text !== 'string') return false;
      const bytes = snap.text.length;
      if (bytes > maxBytes) {
        // Too big to keep safely: say so once, and drop the older (now stale) snapshot so it cannot mislead.
        const info = { bytes, maxBytes };
        if (!skippedNote || skippedNote.bytes !== bytes) {
          skippedNote = info;
          if (G.console) G.console.info(`[Recovery] autosave skipped: document is ${(bytes / 1048576).toFixed(1)} MB, over the ${(maxBytes / 1048576).toFixed(0)} MB limit.`);
          try { if (typeof opts.onSkip === 'function') opts.onSkip(info); } catch (_e) { /* isolated */ }
        }
        await del(docId);
        return false;
      }
      const myGen = gen;
      const rec = { id: docId, name: `${snap.name || 'Untitled'}`.slice(0, 120), savedAt: now(), bytes, text: snap.text };
      return serial(async () => {
        if (myGen !== gen) return false; // saved / replaced / discarded while this write waited in the queue
        const res = await kv('readwrite', (s) => s.put(rec), (m) => { m.set(rec.id, rec); });
        return res.ok;
      });
    };

    const notifyChange = () => {
      if (timer) return; // a write is already scheduled; it will capture the latest state
      timer = setT(() => { timer = null; writeNow(); }, coalesceMs);
    };
    const flush = () => writeNow();
    const onClean = () => {
      gen += 1;
      if (timer) { clearT(timer); timer = null; }
      skippedNote = null;
      return del(docId);
    };
    const list = async () => {
      const res = await kv('readonly', (s) => s.getAll(), (m) => Array.from(m.values()));
      const all = res.ok && Array.isArray(res.result) ? res.result : [];
      return all.filter((r) => r && typeof r.id === 'string' && typeof r.text === 'string')
        .map((r) => ({ id: r.id, name: r.name, savedAt: r.savedAt, bytes: r.bytes }))
        .sort((a, b) => b.savedAt - a.savedAt);
    };
    const get = async (id) => {
      const res = await kv('readonly', (s) => s.get(id), (m) => m.get(id));
      return res.ok ? (res.result || null) : null;
    };
    const discard = (id) => { if (id === docId) gen += 1; return del(id); };
    // The newest snapshot another (dead) session left behind. A snapshot a live tab still owns is never offered.
    const pending = async () => {
      const metas = await list();
      for (const m of metas) {
        if (m.id === docId) continue;
        let alive = false;
        try { alive = !!(await isOwnerAlive(m.id)); } catch (_e) { alive = false; }
        if (!alive) return m;
      }
      return null;
    };

    return { docId, notifyChange, flush, onClean, list, get, discard, pending, hasTimer: () => !!timer, ageText };
  };

  /* ------------------------------------------------------------------ App wiring */
  // Under automation (navigator.webdriver) recovery stays off unless the URL carries ?recovery=on, so specs that edit and
  // reload never meet an offer banner (same rule as the Start Page launch).
  const enabled = () => {
    try {
      if (G.navigator && G.navigator.webdriver === true) return /[?&]recovery=on(&|$)/.test((G.location && G.location.search) || '');
    } catch (_e) { /* fall through */ }
    return true;
  };

  const ownerLocks = () => (G.navigator && G.navigator.locks && typeof G.navigator.locks.request === 'function' ? G.navigator.locks : null);

  const attach = (app, extra = {}) => {
    const locks = ownerLocks();
    const rec = create({
      isDirty: () => app.isDocumentDirty(),
      serialize: () => {
        const ui = app.ui;
        if (!ui || typeof ui.buildVecturaPayload !== 'function') return null;
        return { name: app.documentName || 'Untitled', text: JSON.stringify(ui.buildVecturaPayload()) };
      },
      isOwnerAlive: async (id) => {
        if (!locks || typeof locks.query !== 'function') return false;
        const q = await locks.query();
        return (q.held || []).some((l) => l.name === `vectura-recovery:${id}`);
      },
      ...extra,
    });
    // This tab owns its document id for as long as it lives; another tab starting up must not offer it.
    if (locks) {
      try { locks.request(`vectura-recovery:${rec.docId}`, () => new Promise(() => {})).catch(() => {}); } catch (_e) { /* no locks */ }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') rec.flush(); });
    }
    if (G.addEventListener) G.addEventListener('pagehide', () => { rec.flush(); });

    // Recover: load the snapshot as a DIRTY document (it is not saved anywhere yet).
    rec.recover = async (id) => {
      const snap = await rec.get(id);
      if (!snap) return false;
      if (app.isDocumentDirty() && typeof app.confirmDiscardChanges === 'function') {
        const ok = await app.confirmDiscardChanges({ title: 'Replace the current canvas?', message: 'Recovering replaces the changes on the canvas now.', confirmLabel: 'Recover' });
        if (!ok) return false;
      }
      let parsed = null;
      try { parsed = JSON.parse(snap.text); } catch (_e) { parsed = null; }
      if (!parsed || !app.ui || !app.ui.loadVecturaPayload(parsed, { quiet: true, name: snap.name })) return false;
      if (typeof app.markDocumentDirty === 'function') app.markDocumentDirty();
      await rec.discard(id);
      if (app.startPage && typeof app.startPage.hide === 'function') app.startPage.hide({ restoreFocus: false });
      await rec.flush(); // the recovered document is covered again before anything else can go wrong
      return true;
    };
    rec.offerIfPending = async () => {
      const meta = await rec.pending();
      const Offer = Vectura.UI && Vectura.UI.RecoveryOffer;
      if (!meta || !Offer) return null;
      return Offer.show(app, meta, rec);
    };
    app.recovery = rec;
    return rec;
  };

  Vectura.Recovery = { create, attach, enabled, ageText, nextFreeName, folderName, writeToHandle, reportSaveFailure, DEFAULTS };
})();
