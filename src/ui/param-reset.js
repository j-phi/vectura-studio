/*
 * Param reset logic (wave 1, foundation). Pure helpers behind the per-control reset arrows and the
 * "Reset algorithm" button.
 *
 * Locks: a control is locked when `params.paramLocks[id] === true` (the generic hook) or, for the
 * pendulum family, when any `params.pendulumParamLocks[pendulumId][key]` is set (then the whole pendulum
 * list and its lock map are kept, because those padlocks protect values inside the list).
 */
(function registerParamReset(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  // Identity / placement keys are per-layer by nature; they are never "modified" and a reset never moves them.
  const NOT_A_LOOK = Object.freeze(['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation', 'preset', 'label', 'is3d']);

  const clone = (v) => (v && typeof v === 'object' ? Vectura.Utils.clone(v) : v);

  const valuesEqual = (a, b) => {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
    }
    return false;
  };

  const hasPendulumLocks = (params) => {
    const map = params && params.pendulumParamLocks;
    if (!map || typeof map !== 'object') return false;
    return Object.values(map).some((m) => m && typeof m === 'object' && Object.values(m).some((v) => v === true));
  };

  const isLocked = (params, id) => {
    if (!params) return false;
    if (params.paramLocks && params.paramLocks[id] === true) return true;
    if (hasPendulumLocks(params) && (id === 'pendulums' || id === 'pendulumParamLocks')) return true;
    return false;
  };

  const isModified = (params, factory, id) => {
    if (!id || NOT_A_LOOK.includes(id) || !factory || !(id in factory)) return false;
    return !valuesEqual(params ? params[id] : undefined, factory[id]);
  };

  const modifiedIds = (params, factory) => Object.keys(factory || {}).filter((id) => isModified(params, factory, id));

  /** The factory value for one control, as a fresh copy. */
  const resetValue = (factory, id) => clone(factory[id]);

  /**
   * Params after "Reset algorithm": every key goes to its default, except locked controls, which keep their
   * current value. `factory` is expected to already carry the layer's transform (position, scale, rotation).
   * Keys the factory does not know (e.g. the seed) are kept as they are.
   */
  const resetAll = (params, factory) => {
    const cur = params || {};
    const next = { ...clone(cur), ...clone(factory) };
    Object.keys(cur).forEach((id) => {
      if (isLocked(cur, id)) next[id] = clone(cur[id]);
    });
    if (!hasPendulumLocks(cur)) return next;
    next.pendulums = clone(cur.pendulums);
    next.pendulumParamLocks = clone(cur.pendulumParamLocks);
    return next;
  };

  Vectura.ParamReset = { NOT_A_LOOK, valuesEqual, isLocked, isModified, modifiedIds, resetValue, resetAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.ParamReset;
}(typeof window !== 'undefined' ? window : globalThis));
