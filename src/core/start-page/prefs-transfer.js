/**
 * Start Page preferences transfer — window.Vectura.StartPagePrefsTransfer.
 *
 * Pure serialize / parse layer for the Start Page settings export and import.
 * It has no DOM and no storage access.
 *
 * serialize() writes a small JSON file. It holds only the values that differ
 * from the defaults, plus showOnLaunch and motionStill (they change launch
 * behavior). Identity text is included. The file is the user's own.
 *
 * parse() checks the text and returns a complete, valid prefs object made by
 * START_PAGE.sanitize(). It never throws. It reports a note when the file held
 * keys or values that this version skipped or reset.
 *
 * START_PAGE is looked up at call time, so load order does not matter.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const FORMAT = 'vectura-start-page';
  const VERSION = 1;
  const MAX_BYTES = 256 * 1024;
  const ALWAYS_KEEP = ['showOnLaunch', 'motionStill'];

  const MSG = Object.freeze({
    tooLarge: 'This file is too large to be Start Page settings.',
    badJson: 'This file is not valid JSON.',
    notOurs: 'This is not a Vectura Start Page settings file.',
    newer: 'This file was made by a newer version of Vectura Studio. Update the app to import it.',
    empty: 'This file holds no Start Page settings.',
    missing: 'Start Page settings are not available.',
    unknownKeys: 'Some settings in this file are not used by this version and were skipped.',
    reset: 'Some values were out of range and were reset.',
  });

  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const byteLength = (text) => {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
    return text.length;
  };
  const pad = (n) => String(n).padStart(2, '0');
  // Accepts a Date, a time in ms, or nothing (now).
  const toDate = (v) => (v instanceof Date ? v : new Date(v == null ? Date.now() : v));

  const serialize = (prefs, opts = {}) => {
    const SP = Vectura.START_PAGE;
    if (!SP || typeof SP.sanitize !== 'function') throw new Error(MSG.missing);
    const { appVersion, now } = opts || {};
    const clean = SP.sanitize(prefs);
    const compact = {};
    Object.keys(clean).forEach((k) => {
      if (ALWAYS_KEEP.includes(k) || !same(clean[k], SP.DEFAULTS[k])) compact[k] = clean[k];
    });
    return JSON.stringify({
      format: FORMAT,
      version: VERSION,
      app: appVersion || Vectura.APP_VERSION || '',
      exportedAt: toDate(now).toISOString(),
      startPage: compact,
    }, null, 2);
  };

  const filename = (now) => { const d = toDate(now); return `vectura-start-page-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`; };

  const parse = (text) => {
    const SP = Vectura.START_PAGE;
    if (!SP || typeof SP.sanitize !== 'function' || !SP.DEFAULTS) return { ok: false, error: MSG.missing };
    if (typeof text === 'string') text = text.replace(/^\uFEFF/, ''); // editors may save a UTF-8 BOM
    if (typeof text !== 'string' || byteLength(text) > MAX_BYTES) return { ok: false, error: MSG.tooLarge };
    let doc;
    try { doc = JSON.parse(text); } catch (e) { return { ok: false, error: MSG.badJson }; }
    if (!isPlain(doc) || doc.format !== FORMAT) return { ok: false, error: MSG.notOurs };
    if (!Number.isInteger(doc.version) || doc.version < 1) return { ok: false, error: MSG.notOurs };
    if (doc.version > VERSION) return { ok: false, error: MSG.newer };
    if (!isPlain(doc.startPage)) return { ok: false, error: MSG.empty };

    // Copy own keys onto a null-prototype object. sanitize() reads own keys only.
    const raw = Object.create(null);
    Object.keys(doc.startPage).forEach((k) => { raw[k] = doc.startPage[k]; });
    const prefs = SP.sanitize(raw);

    const notes = [];
    const add = (n) => { if (!notes.includes(n)) notes.push(n); };
    Object.keys(raw).forEach((k) => {
      if (!own(SP.DEFAULTS, k)) add(MSG.unknownKeys);
      else if (!same(prefs[k], raw[k])) add(MSG.reset);
    });
    return { ok: true, prefs, notes };
  };

  Vectura.StartPagePrefsTransfer = Object.freeze({ FORMAT, VERSION, MAX_BYTES, MSG, serialize, parse, filename });
})();
