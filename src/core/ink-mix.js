/**
 * InkMix — ink sets with roles, pen-count fallback and the role resolver. window.Vectura.InkMix.
 *
 * An ink set names five roles (Key, Shadow, Accent, Tint, Paper; src/config/ink-sets.js). Choosing n
 * pens uses the first n roles; a role with no pen falls back along its chain (Tint -> Accent -> Shadow
 * -> Key), so 1 to 5 pens always give a coherent sheet. Pen i of the sheet carries role ROLES[i].
 *
 *   roles() / roleIds()                    the ordered roles
 *   clampCount(n)                          integer in [MIN_PENS, MAX_PENS]
 *   activeRoles(n)                         role ids that have their own pen at n pens
 *   resolveRole(role, n)                   the role id that actually supplies `role` at n pens
 *   penIndexForRole(role, n)               pen index (0-based) for a role at n pens
 *   resolvePen(role, { pens, count })      the document pen object for a role (pens[0] if none matches)
 *   resolvePenId(role, { pens, count })    same, id only (null with no pens)
 *   sheetCount(settings?)                  the sheet's pen count (SETTINGS.inkMix.count, else min(pens, MAX))
 *   setSheetCount(n, settings?)            store the sheet pen count
 *   screenAngles(n, baseDeg)               pen i angle = base + 180 * i / n
 *   normalizeSet(raw)                      whitelisted { id?, name, roles:{key..paper} } or null
 *   colorFor(set, role, n)                 hex a set assigns to a role at n pens (fallback applied)
 *   planApply(set, pens, n, { recolor })   pure plan: { colors:[hex per pen index], add:[indexes],
 *                                          recolor:[indexes] } for applying a set to a pen list
 */
(function registerInkMix(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.INK_SETS || {
    ROLES: [{ id: 'key' }, { id: 'shadow' }, { id: 'accent' }, { id: 'tint' }, { id: 'paper' }],
    FALLBACK: { key: [], shadow: ['key'], accent: ['shadow', 'key'], tint: ['accent', 'shadow', 'key'], paper: ['tint', 'accent', 'shadow', 'key'] },
    MIN_PENS: 1, MAX_PENS: 5, DEFAULT_COUNT: 3,
  };
  const roles = () => cfg().ROLES;
  const roleIds = () => roles().map((r) => r.id);
  const clampCount = (n) => {
    const c = cfg();
    const v = Math.round(Number(n));
    if (!Number.isFinite(v)) return c.DEFAULT_COUNT || c.MIN_PENS;
    return Math.max(c.MIN_PENS, Math.min(c.MAX_PENS, v));
  };
  const roleIndex = (role) => roleIds().indexOf(role);
  const activeRoles = (n) => roleIds().slice(0, clampCount(n));

  /** The role that actually supplies `role` at n pens; unknown roles resolve to the first role. */
  const resolveRole = (role, n) => {
    const ids = roleIds();
    const count = clampCount(n);
    const own = ids.indexOf(role);
    if (own < 0) return ids[0];
    if (own < count) return role;
    const chain = (cfg().FALLBACK || {})[role] || [];
    for (let i = 0; i < chain.length; i++) {
      const idx = ids.indexOf(chain[i]);
      if (idx >= 0 && idx < count) return chain[i];
    }
    return ids[0];
  };
  const penIndexForRole = (role, n) => roleIndex(resolveRole(role, n));

  const penList = (ctx) => (ctx && Array.isArray(ctx.pens) ? ctx.pens : (Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : []));
  const sheetCount = (settings) => {
    const S = settings || Vectura.SETTINGS || {};
    if (S.inkMix && Number.isFinite(Number(S.inkMix.count))) return clampCount(S.inkMix.count);
    const pens = Array.isArray(S.pens) ? S.pens.length : 0;
    return clampCount(pens || cfg().DEFAULT_COUNT);
  };
  const setSheetCount = (n, settings) => {
    const S = settings || Vectura.SETTINGS;
    if (!S) return clampCount(n);
    S.inkMix = { ...(S.inkMix || {}), count: clampCount(n) };
    return S.inkMix.count;
  };

  // A pen index can be missing when the document has fewer pens than the count: keep walking the chain.
  const resolvePen = (role, ctx) => {
    const pens = penList(ctx);
    if (!pens.length) return null;
    const count = clampCount(ctx && ctx.count != null ? ctx.count : sheetCount());
    const ids = roleIds();
    const chain = [role, ...(((cfg().FALLBACK || {})[role]) || [])];
    for (let i = 0; i < chain.length; i++) {
      const idx = ids.indexOf(chain[i]);
      if (idx >= 0 && idx < count && pens[idx]) return pens[idx];
    }
    return pens[0];
  };
  const resolvePenId = (role, ctx) => {
    const pen = resolvePen(role, ctx);
    return pen && pen.id ? pen.id : null;
  };

  /** Screen angles for n pens: pen i at base + 180 * i / n degrees (evenly spread over a half turn). */
  const screenAngles = (n, baseDeg) => {
    const count = clampCount(n);
    const base = Number.isFinite(Number(baseDeg)) ? Number(baseDeg) : 0;
    const out = [];
    for (let i = 0; i < count; i++) out.push(base + (180 * i) / count);
    return out;
  };

  const HEX = /^#[0-9a-f]{6}$/i;
  const normHex = (v) => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (HEX.test(s)) return s.toLowerCase();
    const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
    return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase() : null;
  };
  const cleanName = (v, max) => {
    const U = Vectura.UserLibraryStore;
    if (U && U.cleanName) return U.cleanName(typeof v === 'string' ? v : '', max);
    return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  };
  /** Whitelist an ink set. Needs at least a valid Key color; other roles may be missing (they fall back). */
  const normalizeSet = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const src = raw.roles && typeof raw.roles === 'object' ? raw.roles : {};
    const out = Object.create(null);
    let any = false;
    roleIds().forEach((id) => {
      const hex = Object.prototype.hasOwnProperty.call(src, id) ? normHex(src[id]) : null;
      if (hex) { out[id] = hex; any = true; }
    });
    if (!any || !out.key) return null;
    const name = cleanName(raw.name, (cfg().LIBRARY && cfg().LIBRARY.nameMax) || 48);
    if (!name) return null;
    const set = { name, roles: { ...out } };
    if (typeof raw.id === 'string') set.id = raw.id;
    return set;
  };

  /** Color a set gives a role at n pens: the role's own color, else the fallback role's. */
  const colorFor = (set, role, n) => {
    const r = set && set.roles ? set.roles : {};
    const chain = [role, ...(((cfg().FALLBACK || {})[role]) || [])];
    for (let i = 0; i < chain.length; i++) if (r[chain[i]]) return r[chain[i]];
    return r.key || null;
  };

  /**
   * Plan applying `set` to a pen list at n pens (pure). colors[i] is the hex for pen i (i < n);
   * add = pen indexes that do not exist yet (to be created); recolor = existing pen indexes whose color
   * should change (empty unless opts.recolor).
   */
  const planApply = (set, pens, n, opts) => {
    const count = clampCount(n);
    const list = Array.isArray(pens) ? pens : [];
    const ids = roleIds();
    const colors = [];
    const add = [];
    const recolor = [];
    for (let i = 0; i < count; i++) {
      colors.push(colorFor(set, ids[i], count));
      if (!list[i]) add.push(i);
      else if (opts && opts.recolor) recolor.push(i);
    }
    return { colors, add, recolor };
  };

  Vectura.InkMix = {
    roles, roleIds, clampCount, activeRoles, resolveRole, penIndexForRole, resolvePen, resolvePenId,
    sheetCount, setSheetCount, screenAngles, normalizeSet, colorFor, planApply,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.InkMix;
}(typeof window !== 'undefined' ? window : globalThis));
