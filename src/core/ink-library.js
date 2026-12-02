/**
 * Ink set library — window.Vectura.InkLibrary.
 *
 * "My ink sets": named ink sets (Key, Shadow, Accent, Tint, Paper colors) saved in this browser,
 * outside any document, on a Vectura.UserLibraryStore like My papers and My pens. Applying a set to a
 * document is a separate, undoable step (see UI.InkSetPanel); saving here never touches the document.
 *
 *   library()                       the UserLibraryStore (key INK_SETS.LIBRARY.key)
 *   builtin()                       the read-only starter sets
 *   all()                           [{ ...set, builtin:boolean }] built-ins first, then mine
 *   find(id)                        a set by id from either list, or null
 *   saveFromPens(name, pens, n)     { ok, item } store the first n pens' colors as a set
 *   exportMine() / importText(text) thin wrappers over the store (export file = the store document)
 */
(function registerInkLibrary(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const C = () => Vectura.INK_SETS || {};
  const LC = () => C().LIBRARY || { key: 'vectura.inkSets', schema: 'vectura-ink-sets', version: 1, itemsKey: 'sets', idPrefix: 'myink-', max: 64, maxBytes: 128 * 1024, nameMax: 48, fileStem: 'vectura-ink-sets' };

  let store = null;
  const library = () => {
    if (store) return store;
    const U = Vectura.UserLibraryStore;
    const M = Vectura.InkMix;
    if (!U || !U.create || !M) return null;
    const L = LC();
    store = U.create({
      key: L.key,
      schema: L.schema,
      version: L.version,
      itemsKey: L.itemsKey,
      validate: (raw) => {
        const set = M.normalizeSet(raw);
        return set ? { name: set.name, roles: set.roles } : null;
      },
      max: L.max,
      maxBytes: L.maxBytes,
      idPrefix: L.idPrefix,
      nameMax: L.nameMax,
      fileStem: L.fileStem,
      appVersion: () => String(Vectura.APP_VERSION || Vectura.VERSION || ''),
    });
    return store;
  };

  const builtin = () => (C().BUILTIN || []).map((s) => ({ id: s.id, name: s.name, roles: { ...s.roles }, builtin: true }));
  const mine = () => {
    const lib = library();
    return lib ? lib.list().map((s) => ({ id: s.id, name: s.name, roles: { ...s.roles }, builtin: false })) : [];
  };
  const all = () => builtin().concat(mine());
  const find = (id) => all().find((s) => s.id === id) || null;

  const saveFromPens = (name, pens, n) => {
    const lib = library();
    const M = Vectura.InkMix;
    if (!lib || !M) return { ok: false, reason: 'unavailable' };
    const ids = M.roleIds();
    const count = M.clampCount(n);
    const roles = {};
    for (let i = 0; i < count && i < ids.length; i++) {
      const pen = pens && pens[i];
      if (pen && pen.color) roles[ids[i]] = pen.color;
    }
    const set = M.normalizeSet({ name: name || (C().UI || {}).DEFAULT_NAME || 'My ink set', roles });
    if (!set) return { ok: false, reason: 'invalid' };
    return lib.put({ name: set.name, roles: set.roles });
  };

  const exportMine = () => { const lib = library(); return lib ? lib.exportAll() : { ok: false, reason: 'unavailable' }; };
  const importText = (text) => { const lib = library(); return lib ? lib.importBundle(text, 'merge') : { ok: false, reason: 'unavailable' }; };

  Vectura.InkLibrary = { library, builtin, mine, all, find, saveFromPens, exportMine, importText };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.InkLibrary;
}(typeof window !== 'undefined' ? window : globalThis));
