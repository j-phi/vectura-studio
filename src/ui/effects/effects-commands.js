/*
 * Vectura Studio - Layer Effects command layer (Vectura.UI.EffectsCommands).
 *
 * The single entry point every UI surface (menus, Layers rows, Effects tab,
 * shortcuts, drag controller) calls. It wraps Vectura.EffectsOps with:
 *   - undo: ONE app.pushHistory() per command (push-before-change); a slider
 *     drag is one entry per gestureKey (editParams);
 *   - regeneration: engine.regenerateEffects (falls back to generate +
 *     computeAllDisplayGeometry), then app.render() and ui.renderLayers();
 *   - toasts with Undo (and Copy/Move instead for drops), copy in EFFECTS_UI;
 *   - selection-aware targets and the layer/group lock rules;
 *   - events: window CustomEvents (below) plus cmds.on(type, fn) callbacks.
 *
 * Parameter edits: editParams(ownerId, effectId, (params, effect) => …, {preview, gestureKey})
 * and editEnvelope(ownerId, effectId, (envelope, effect) => …, {preview, gestureKey}). Both
 * dry-run the mutator on a full copy of the effect (params, envelope, seed), so envelope and
 * seed edits count as changes (one undo entry per gesture); the old probe-marker workaround
 * is no longer needed but still works.
 *
 * Events (detail):
 *   vectura:effects-changed  { ownerIds, effectIds, reason, preview? }
 *   vectura:effect-focus     { ownerId, effectId, flash }
 *   vectura:effect-select    { ownerId, effectId }
 *   vectura:effects-hidden   { hidden }
 * reason is the command name, 'params' for editParams or 'history' after an
 * undo/redo (detected from vectura:history when the effects data changed).
 *
 * Forward hooks: EffectsOps.wrapInMirrorGroup (3A), EffectsExpand.expandOwner
 * (engine, ownerId) (3D) and UI.ScaleEffectsDialog.open({ownerIds, onConfirm}) (3D).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const T = () => Vectura.EFFECTS_UI || {};
  const Ops = () => Vectura.EffectsOps || {};
  const fmt = (tpl, vars) => (T().format ? T().format(tpl, vars) : tpl);
  const plural = (n, noun) => (T().plural ? T().plural(n, noun) : `${n} ${noun}`);
  const typeName = (e) => (T().typeName ? T().typeName(e) : String(e && e.type));
  const GESTURE_IDLE_MS = 5000;

  const parseType = (type, subtype) => {
    if (typeof type === 'string' && type.includes(':')) {
      const [t, s] = type.split(':');
      return { type: t, subtype: subtype || s };
    }
    return { type, subtype };
  };

  class EffectsCommandsImpl {
    constructor(ui) {
      this.ui = ui;
      this.state = { clipboard: null, lastFx: null, hidden: false, selected: new Map() };
      this.lastToast = null;
      this._busy = 0;
      this._gestures = new Map();
      this._listeners = new Map();
      this._ownerSigs = new Map();
      this._onHistory = () => this._historyChanged();
      try { window.addEventListener('vectura:history', this._onHistory); } catch (_e) { /* no window */ }
    }

    // ---- plumbing --------------------------------------------------------------
    get app() { return this.ui && this.ui.app; }
    get engine() { return this.app && this.app.engine; }

    on(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
      return () => this._listeners.get(type)?.delete(fn);
    }

    _emit(type, detail) {
      for (const fn of this._listeners.get(type) || []) {
        try { fn(detail); } catch (err) { console.error(err); }
      }
      try { window.dispatchEvent(new window.CustomEvent(type, { detail })); } catch (_e) { /* no DOM */ }
    }

    _changed(ownerIds, effectIds, reason, extra = {}) {
      this._emit('vectura:effects-changed', { ownerIds: [...new Set(ownerIds)], effectIds: effectIds || [], reason, ...extra });
    }

    _lockedIds() { return (this.ui && this.ui.layerLockedIds) || new Set(); }
    _isLocked() { return Ops().makeIsLocked(this.engine, this._lockedIds()); }

    _selectionIds() {
      const sel = Array.from((this.app && this.app.renderer && this.app.renderer.selectedLayerIds) || []).filter(Boolean);
      if (sel.length) return sel;
      const active = this.engine && this.engine.activeLayerId;
      return active ? [active] : [];
    }

    // resolveTargets for a list of ids, or for the current selection.
    targets(source) {
      const ids = Array.isArray(source) ? source : this._selectionIds();
      return Ops().resolveTargets(this.engine, ids, { isLocked: this._isLocked() });
    }

    _owner(id) { return Ops().getOwner(this.engine, id); }
    _name(id) { const o = this._owner(id); return (o && o.name) || String(id); }
    _effect(ownerId, effectId) {
      const o = this._owner(ownerId);
      return o && Array.isArray(o.effects) ? o.effects.find((e) => e.id === effectId) || null : null;
    }

    _reasonFor(t) {
      const R = T().reasons || {};
      if (t.locked.length) return R.locked;
      if (t.unsupported.length) return R.unsupported;
      return R.noTarget;
    }

    // Targets for a command: explicit ownerIds / ownerId, else the selection.
    _resolve(args) {
      const explicit = args.ownerIds || (args.ownerId ? [args.ownerId] : null);
      return this.targets(explicit || undefined);
    }

    // Guard for effect-level commands on one owner.
    _guardOwner(ownerId, { allowLocked = false } = {}) {
      const R = T().reasons || {};
      if (!this._owner(ownerId)) return R.noTarget;
      const t = Ops().resolveTargets(this.engine, [ownerId], { isLocked: allowLocked ? null : this._isLocked() });
      if (t.unsupported.length) return R.unsupported;
      if (t.locked.length) return R.locked;
      return null;
    }

    _fail(reason, extra = {}) { return { ok: false, reason, ...extra }; }

    _regen(ownerIds, { preview = false, deferred = false } = {}) {
      const engine = this.engine;
      const app = this.app;
      if (!engine) return;
      if (!preview) this._cancelPreviewRegen(); // a full pass supersedes any queued drag frame
      // A gesture's release on a dense layer runs its full-quality pass in time slices: the drag preview stays
      // on screen and the input stays live until the finished geometry swaps in at once. Small layers (and any
      // environment that cannot slice) fall through to the synchronous pass.
      if (!preview && deferred && typeof engine.regenerateEffectsAsync === 'function') {
        const done = () => {
          if (app && typeof app.render === 'function') app.render();
          if (this.ui && typeof this.ui.renderLayers === 'function') this.ui.renderLayers();
        };
        if (engine.regenerateEffectsAsync(ownerIds, { onDone: done })) {
          if (app && typeof app.render === 'function') app.render();
          return;
        }
      }
      if (typeof engine.regenerateEffects === 'function') engine.regenerateEffects(ownerIds, { preview });
      else {
        const leaves = new Set();
        for (const id of ownerIds) {
          for (const o of Ops().subtreeOf(engine, id)) if (!o.isGroup) leaves.add(o.id);
        }
        leaves.forEach((id) => engine.generate && engine.generate(id));
        if (typeof engine.computeAllDisplayGeometry === 'function') engine.computeAllDisplayGeometry();
      }
      if (app && typeof app.render === 'function') app.render();
      if (!preview && this.ui && typeof this.ui.renderLayers === 'function') this.ui.renderLayers();
    }

    // Drag previews regenerate at most once per animation frame. The first call of a frame runs at
    // once; calls that arrive before the next frame only record what to run, and the frame callback
    // runs the latest one (intermediate slider positions are dropped). The release pass (a full
    // regeneration) cancels whatever is queued.
    _previewRegen(ownerId, effectId) {
      const raf = typeof window !== 'undefined' && window.requestAnimationFrame;
      if (!raf) { this._runPreviewRegen(ownerId, effectId); return; }
      if (this._previewFrame) { this._previewPending = { ownerId, effectId }; return; }
      this._runPreviewRegen(ownerId, effectId);
      this._previewFrame = window.requestAnimationFrame(() => {
        this._previewFrame = 0;
        const next = this._previewPending;
        this._previewPending = null;
        if (next) this._previewRegen(next.ownerId, next.effectId);
      });
    }

    _runPreviewRegen(ownerId, effectId) {
      this._busy += 1;
      try { this._regen([ownerId], { preview: true }); } finally { this._busy -= 1; }
      this._changed([ownerId], [effectId], 'params', { preview: true });
    }

    _cancelPreviewRegen() {
      this._previewPending = null;
      if (this._previewFrame && typeof window !== 'undefined' && window.cancelAnimationFrame) window.cancelAnimationFrame(this._previewFrame);
      this._previewFrame = 0;
    }

    _sigOwner(o) { return JSON.stringify([o.effectsEnabled, o.effects || []]); }
    _snapshotSigs() {
      const m = new Map();
      for (const o of (this.engine && this.engine.layers) || []) m.set(o.id, this._sigOwner(o));
      return m;
    }

    // One undo step around a mutation. mutate() returns the ops result.
    _commit({ ownerIds, effectIds = [], reason, mutate, toast }) {
      const app = this.app;
      this._busy += 1;
      let res;
      let token = null;
      try {
        if (app && typeof app.pushHistory === 'function') app.pushHistory();
        token = app && app.history ? app.history[app.history.length - 1] : null;
        res = mutate();
        this._regen(ownerIds);
      } finally {
        this._busy -= 1;
      }
      this._ownerSigs = this._snapshotSigs();
      this._pruneSelection();
      this._changed(ownerIds, typeof effectIds === 'function' ? effectIds(res) : effectIds, reason);
      if (toast) this._toast(toast.message, { token, extra: toast.extra, undoable: toast.undoable !== false });
      return res;
    }

    // History entry was created for a command that turned out to be a no-op: drop it.
    _dropNoop() {
      const h = this.app && this.app.history;
      if (Array.isArray(h) && h.length) { h.pop(); this.app._notifyHistory?.(); }
    }

    _pruneSelection() {
      for (const [ownerId, effectId] of [...this.state.selected]) {
        if (!this._effect(ownerId, effectId)) this.state.selected.delete(ownerId);
      }
    }

    _historyChanged() {
      if (this._busy || !this.engine) return;
      const next = this._snapshotSigs();
      if (!this._ownerSigs || !this._ownerSigs.size) { this._ownerSigs = next; return; }
      const changed = [];
      for (const [id, s] of next) if (this._ownerSigs.get(id) !== s) changed.push(id);
      for (const id of this._ownerSigs.keys()) if (!next.has(id)) changed.push(id);
      this._ownerSigs = next;
      if (!changed.length) return;
      this._pruneSelection();
      this._changed(changed, [], 'history');
    }

    // ---- toasts ----------------------------------------------------------------
    _undo() {
      const app = this.app;
      if (this.ui && typeof this.ui.triggerTopMenuAction === 'function') this.ui.triggerTopMenuAction('btn-undo');
      else if (app) app.undo();
    }

    _toast(message, { token = null, extra = [], undoable = true } = {}) {
      const Toast = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
      const timing = T().timing || {};
      const app = this.app;
      const hist = app && app.history;
      const canUndo = undoable && token && Array.isArray(hist) && hist.length >= 2 && hist[hist.length - 1] === token;
      this.lastToast = { message, undoable: !!canUndo, extra: extra.map((x) => x.label) };
      if (!Toast) return null;
      if (this._toastHandle) { this._toastHandle.dismiss(); this._toastHandle = null; }
      const hasActions = !!canUndo || extra.length > 0;
      const stale = () => !(app.history && app.history[app.history.length - 1] === token);
      const props = { placement: 'canvas-bottom', message, duration: hasActions ? (timing.toastWithActions || 8000) : (timing.toast || 3000) };
      if (canUndo) {
        props.action = {
          label: (T().toasts || {}).undo || 'Undo',
          ariaLabel: `Undo: ${message}`,
          onAction: ({ disableAction }) => { if (stale()) { disableAction(); return; } this._undo(); },
        };
      }
      const t = Toast.show(props);
      this._toastHandle = t;
      for (const x of extra) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vectura-toast-action';
        btn.setAttribute('data-toast-act', x.id);
        btn.textContent = x.label;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          t.dismiss();
          x.run();
        });
        t.el.classList.add('has-action', 'is-actionable');
        t.el.appendChild(btn);
      }
      if (canUndo) {
        const undoBtn = t.el.querySelector('[data-action="undo"]');
        if (undoBtn) undoBtn.addEventListener('pointerdown', () => { if (stale()) t.disableAction(); }, true);
      }
      return t;
    }

    // ---- dispatcher ------------------------------------------------------------
    run(name, args = {}) {
      switch (name) {
        case 'add': return this._add(args);
        case 'apply-last': return this._applyLast(args);
        case 'remove': return this._remove(args);
        case 'duplicate': return this._duplicate(args);
        case 'duplicate-all': return this._duplicateAll(args);
        case 'reorder': return this._reorder(args);
        case 'move': return this._move(args);
        case 'move-all': return this._moveAll(args);
        case 'move-to-parent': return this._moveToParent(args);
        case 'toggle': return this._toggle(args, 'enabled');
        case 'toggle-lock': return this._toggle(args, 'locked');
        case 'toggle-master': return this._master(args);
        case 'reset': return this._reset(args);
        case 'clear': return this._clear(args);
        case 'copy-list': return this._copyList(args);
        case 'copy-one': return this._copyOne(args);
        case 'paste': return this._paste(args);
        case 'scale': return this._scale(args);
        case 'hide-all': return this._hideAll(args);
        case 'expand': return this._expand(args);
        case 'change-type': return this._changeType(args);
        default: return this._fail(`Unknown effects command: ${name}`);
      }
    }

    // ---- commands ----------------------------------------------------------------
    _add(args) {
      const { type, subtype } = parseType(args.type, args.subtype);
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const ids = t.ok;
      const O = Ops();
      const primary = ids.includes(this.engine.activeLayerId) ? this.engine.activeLayerId : ids[0];
      const record = () => {
        if (args.record === false) return;
        this.state.lastFx = { type, subtype, params: args.params ? JSON.parse(JSON.stringify(args.params)) : undefined, name: typeName(type) };
      };
      if (type === 'mirror' && ids.length > 1 && typeof O.wrapInMirrorGroup === 'function') {
        const res = this._commit({
          ownerIds: ids, reason: 'add', mutate: () => O.wrapInMirrorGroup(this.engine, ids, subtype || 'line'),
        });
        record();
        const renderer = this.app && this.app.renderer;
        if (res && res.groupId && renderer && typeof renderer.setSelection === 'function') renderer.setSelection([res.groupId], res.groupId);
        return { ok: true, grouped: true, ...(res || {}) };
      }
      const res = this._commit({
        ownerIds: ids,
        reason: 'add',
        effectIds: (r) => r.added.map((a) => a.effectId),
        mutate: () => O.addEffect(this.engine, ids, type, { subtype, params: args.params, index: args.index }),
      });
      record();
      const effectIds = res.added.map((a) => a.effectId);
      if (ids.length > 1) {
        const nm = typeName(type);
        this._toast(fmt(T().toasts.added, { name: nm, count: plural(ids.length, 'layer') }), { undoable: false });
      }
      const mine = res.added.find((a) => a.ownerId === primary) || res.added[0];
      if (mine && args.focus !== false) this.focusEffect(mine.ownerId, mine.effectId, { flash: false });
      return { ok: true, ...res, skippedLocked: t.locked };
    }

    _applyLast(args) {
      const last = this.state.lastFx;
      if (!last) return this._fail((T().reasons || {}).noEffectApplied);
      return this._add({ ...args, type: last.type, subtype: last.subtype, params: last.params, record: false });
    }

    _remove({ ownerId, effectId }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const eff = this._effect(ownerId, effectId);
      if (!eff) return this._fail('No such effect');
      if (eff.locked) return this._fail((T().reasons || {}).effectLocked, { blocked: 'effect-locked' });
      const name = typeName(eff);
      const res = this._commit({
        ownerIds: [ownerId], effectIds: [effectId], reason: 'remove',
        mutate: () => Ops().removeEffect(this.engine, ownerId, effectId),
        toast: { message: fmt(T().toasts.deleted, { name }) },
      });
      return { ok: !!res.removed, ...res };
    }

    _duplicate({ ownerId, effectId }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      if (!this._effect(ownerId, effectId)) return this._fail('No such effect');
      const res = this._commit({
        ownerIds: [ownerId], effectIds: [effectId], reason: 'duplicate',
        mutate: () => Ops().duplicateEffect(this.engine, ownerId, effectId),
      });
      if (res.effectId) this.focusEffect(ownerId, res.effectId, { flash: false });
      return { ok: !!res.effectId, ...res };
    }

    _reorder({ ownerId, effectId, toIndex, delta }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const owner = this._owner(ownerId);
      const from = (owner.effects || []).findIndex((e) => e.id === effectId);
      if (from < 0) return this._fail('No such effect');
      if (owner.effects[from].locked) return this._fail((T().reasons || {}).effectLocked, { blocked: 'effect-locked' });
      const to = Math.max(0, Math.min(owner.effects.length - 1, toIndex !== undefined ? toIndex : from + (delta || 0)));
      if (to === from) return this._fail(null, { moved: false, from, to, cancelled: true });
      const res = this._commit({
        ownerIds: [ownerId], effectIds: [effectId], reason: 'reorder',
        mutate: () => Ops().reorderEffect(this.engine, ownerId, effectId, to),
      });
      this._emitAnnounce(res, owner, effectId);
      return { ok: res.moved, ...res };
    }

    _emitAnnounce(res, owner, effectId) {
      const e = this._effect(owner.id, effectId);
      if (!e || !res.moved) return;
      const msg = fmt((T().drag || {}).announceMoved || '{name} moved to position {to} of {total}', { name: typeName(e), to: res.to + 1, total: owner.effects.length });
      this.lastAnnouncement = msg;
    }

    _move({ fromOwner, effectId, toOwner, toIndex = null, copy = false, toast = true }) {
      const R = T().reasons || {};
      const gTo = this._guardOwner(toOwner);
      if (gTo) return this._fail(gTo, { target: 'locked' });
      const gFrom = this._guardOwner(fromOwner, { allowLocked: copy });
      if (gFrom) return this._fail(gFrom);
      const eff = this._effect(fromOwner, effectId);
      if (!eff) return this._fail('No such effect');
      if (!copy && eff.locked) return this._fail(R.effectLocked, { blocked: 'effect-locked' });
      if (fromOwner === toOwner && !copy) {
        const i = this._owner(fromOwner).effects.indexOf(eff);
        const slot = toIndex === null ? this._owner(fromOwner).effects.length : toIndex;
        if (slot === i || slot === i + 1) return this._fail(null, { moved: false, cancelled: true });
      }
      const name = typeName(eff);
      const dstName = this._name(toOwner);
      const same = fromOwner === toOwner;
      let msg = null;
      if (toast && !same) msg = fmt(copy ? T().toasts.copied : T().toasts.moved, { what: name, target: dstName });
      const again = (c) => () => {
        this._undoRaw();
        this._move({ fromOwner, effectId, toOwner, toIndex, copy: c });
      };
      const res = this._commit({
        ownerIds: [fromOwner, toOwner], effectIds: [effectId], reason: copy ? 'copy' : 'move',
        mutate: () => Ops().moveEffect(this.engine, { fromOwner, effectId, toOwner, toIndex, copy }),
        toast: msg ? {
          message: msg,
          extra: [{ id: copy ? 'move-instead' : 'copy-instead', label: copy ? T().toasts.moveInstead : T().toasts.copyInstead, run: again(!copy) }],
        } : null,
      });
      if (!res.moved) this._dropNoop();
      return { ok: !!res.moved, ...res };
    }

    _undoRaw() { if (this.app) this.app.undo(); }

    _moveAll({ fromOwner, toOwner, copy = false, replace = true, toast = true }) {
      const gTo = this._guardOwner(toOwner);
      if (gTo) return this._fail(gTo, { target: 'locked' });
      const gFrom = this._guardOwner(fromOwner, { allowLocked: copy });
      if (gFrom) return this._fail(gFrom);
      if (fromOwner === toOwner) return this._fail(null, { count: 0, cancelled: true });
      const src = this._owner(fromOwner);
      const n = (src.effects || []).length;
      if (!n) return this._fail((T().reasons || {}).noEffects, { count: 0 });
      const dst = this._owner(toOwner);
      const replacedN = replace ? (dst.effects || []).length : 0;
      const what = plural(n, 'effect');
      const key = copy ? (replacedN ? 'copiedReplacing' : 'copied') : (replacedN ? 'movedReplacing' : 'moved');
      const msg = fmt(T().toasts[key], { what, target: dst.name, replaced: plural(replacedN, 'effect') });
      const again = (c) => () => {
        this._undoRaw();
        this._moveAll({ fromOwner, toOwner, copy: c, replace });
      };
      const res = this._commit({
        ownerIds: [fromOwner, toOwner], reason: copy ? 'copy-all' : 'move-all',
        mutate: () => Ops().moveAllEffects(this.engine, fromOwner, toOwner, { copy, replace }),
        toast: toast ? {
          message: msg,
          extra: [{ id: copy ? 'move-instead' : 'copy-instead', label: copy ? T().toasts.moveInstead : T().toasts.copyInstead, run: again(!copy) }],
        } : null,
      });
      return { ok: res.count > 0, ...res };
    }

    _moveToParent({ ownerId, effectId = null }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const owner = this._owner(ownerId);
      const parent = owner.parentId ? this._owner(owner.parentId) : null;
      if (!parent) return this._fail((T().reasons || {}).noParent);
      const pg = this._guardOwner(parent.id);
      if (pg) return this._fail(pg);
      const eff = effectId ? this._effect(ownerId, effectId) : null;
      if (effectId && !eff) return this._fail('No such effect');
      if (!effectId && !(owner.effects || []).length) return this._fail((T().reasons || {}).noEffects);
      const what = eff ? typeName(eff) : 'effects';
      const res = this._commit({
        ownerIds: [ownerId, parent.id], effectIds: effectId ? [effectId] : [], reason: 'move-to-parent',
        mutate: () => Ops().moveEffectsToParent(this.engine, ownerId, effectId),
        toast: { message: fmt(T().toasts.movedToGroup, { what, group: parent.name }) },
      });
      if (!res.count) this._dropNoop();
      return { ok: res.count > 0, ...res };
    }

    _toggle({ ownerId, effectId, value }, key) {
      const guard = this._guardOwner(ownerId, { allowLocked: key === 'locked' });
      if (guard) return this._fail(guard);
      const eff = this._effect(ownerId, effectId);
      if (!eff) return this._fail('No such effect');
      const next = value === undefined ? !eff[key] : !!value;
      if (eff[key] === next) return { ok: true, changed: false };
      const fn = key === 'enabled' ? Ops().setEffectEnabled : Ops().setEffectLocked;
      const res = this._commit({
        ownerIds: [ownerId], effectIds: [effectId], reason: key === 'enabled' ? 'toggle' : 'toggle-lock',
        mutate: () => fn(this.engine, ownerId, effectId, next),
      });
      return { ok: true, ...res };
    }

    _master(args) {
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const owners = t.ok.filter((id) => (this._owner(id).effects || []).length);
      if (!owners.length) return this._fail((T().reasons || {}).noEffects);
      const on = args.on !== undefined ? !!args.on : !(this._owner(owners[0]).effectsEnabled !== false);
      const res = this._commit({ ownerIds: owners, reason: 'toggle-master', mutate: () => Ops().setMasterEnabled(this.engine, owners, on) });
      return { ok: true, on, ...res };
    }

    _reset({ ownerId, effectId }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const eff = this._effect(ownerId, effectId);
      if (!eff) return this._fail('No such effect');
      if (eff.locked) return this._fail((T().reasons || {}).effectLocked, { blocked: 'effect-locked' });
      if (Ops().isDefault(eff)) return this._fail((T().reasons || {}).alreadyDefaults, { changed: false });
      const res = this._commit({ ownerIds: [ownerId], effectIds: [effectId], reason: 'reset', mutate: () => Ops().resetEffect(this.engine, ownerId, effectId) });
      return { ok: res.changed, ...res };
    }

    _clear(args) {
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const some = t.ok.filter((id) => (this._owner(id).effects || []).length);
      if (!some.length) return this._fail((T().reasons || {}).noEffectsToClear);
      const n = some.reduce((s, id) => s + this._owner(id).effects.length, 0);
      const res = this._commit({
        ownerIds: some, reason: 'clear', mutate: () => Ops().clearEffects(this.engine, some),
        toast: { message: fmt(T().toasts.cleared, { effects: plural(n, 'effect') }) },
      });
      return { ok: true, ...res };
    }

    // Duplicate the whole stack: every effect is cloned (fresh ids, unlocked) and appended after the originals.
    _duplicateAll(args) {
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const some = t.ok.filter((id) => (this._owner(id).effects || []).length);
      if (!some.length) return this._fail((T().reasons || {}).noEffects);
      const res = this._commit({
        ownerIds: some, reason: 'duplicate-all',
        mutate: () => some.map((id) => {
          // A 'single' clip appends; a 'list' clip would replace the stack.
          const clip = Object.assign({}, Ops().copyList(this.engine, id), { kind: 'single' });
          return Ops().paste(this.engine, [id], clip);
        }),
      });
      return { ok: true, results: res };
    }

    _copyList({ ownerId, ownerIds } = {}) {
      const id = ownerId || (ownerIds && ownerIds[0]) || this._selectionIds()[0];
      const clip = Ops().copyList(this.engine, id);
      if (!clip) return this._fail((T().reasons || {}).noEffectsToCopy);
      this.state.clipboard = clip;
      return { ok: true, clip };
    }

    _copyOne({ ownerId, effectId }) {
      const clip = Ops().copyOne(this.engine, ownerId, effectId);
      if (!clip) return this._fail('No such effect');
      this.state.clipboard = clip;
      return { ok: true, clip };
    }

    _paste(args) {
      const clip = args.clip || this.state.clipboard;
      if (!clip) return this._fail((T().reasons || {}).nothingToPaste);
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const nm = t.ok.length === 1 ? this._name(t.ok[0]) : plural(t.ok.length, 'layer');
      const replacedN = clip.kind === 'list' ? t.ok.reduce((s, id) => s + (this._owner(id).effects || []).length, 0) : 0;
      let message;
      if (clip.kind === 'list') {
        message = replacedN
          ? fmt(T().toasts.replacedList, { effects: plural(replacedN, 'effect'), target: nm })
          : fmt(T().toasts.pastedList, { effects: plural(clip.effects.length, 'effect'), target: nm });
      } else message = fmt(T().toasts.pastedOne, { name: typeName(clip.effects[0]), target: nm });
      const res = this._commit({
        ownerIds: t.ok, reason: 'paste',
        mutate: () => Ops().paste(this.engine, t.ok, clip, { afterEffectId: args.afterEffectId, anchorOwner: args.anchorOwner }),
        toast: { message },
      });
      return { ok: res.pasted > 0, ...res };
    }

    _scale(args) {
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const some = t.ok.filter((id) => Ops().subtreeOf(this.engine, id).some((o) => (o.effects || []).length));
      if (!some.length) return this._fail((T().reasons || {}).noEffectsToScale);
      let percent = args.percent;
      if (percent === undefined && args.factor !== undefined) percent = args.factor * 100;
      if (percent === undefined) {
        const Dlg = Vectura.UI && Vectura.UI.ScaleEffectsDialog;
        if (Dlg && typeof Dlg.open === 'function') {
          Dlg.open({ ownerIds: some, onConfirm: (p) => this._scale({ ownerIds: some, percent: p }) });
          return { ok: true, pending: true };
        }
        return this._fail('No scale given');
      }
      const dlg = T().scaleDialog || {};
      percent = Math.min(dlg.max || 1000, Math.max(dlg.min || 1, Number(percent)));
      if (percent === 100) return { ok: true, count: 0, capped: 0 };
      // group targets also scale their descendants' lists
      const scope = [...new Set(some.flatMap((id) => Ops().subtreeOf(this.engine, id).map((o) => o.id)))];
      let capped = 0;
      const res = this._commit({
        ownerIds: scope, reason: 'scale', mutate: () => { const r = Ops().scaleEffects(this.engine, scope, percent / 100); capped = r.capped; return r; },
      });
      let message = fmt(T().toasts.scaled, { percent: Math.round(percent * 100) / 100 });
      if (capped) message += fmt(T().toasts.scaledCapped, { values: plural(capped, 'value'), their: capped === 1 ? 'its' : 'their' });
      this._toast(message, { token: this.app.history[this.app.history.length - 1] });
      return { ok: true, ...res };
    }

    _hideAll(args = {}) {
      const on = args.on !== undefined ? !!args.on : !this.state.hidden;
      this.state.hidden = on;
      const engine = this.engine;
      if (engine) {
        if (typeof engine.setEffectsHidden === 'function') engine.setEffectsHidden(on);
        else {
          engine.effectsHidden = on;
          const ids = (engine.layers || []).filter((l) => !l.isGroup).map((l) => l.id);
          this._regen(ids);
        }
        if (this.app && typeof this.app.render === 'function') this.app.render();
      }
      this._emit('vectura:effects-hidden', { hidden: on });
      return { ok: true, hidden: on };
    }

    _expand(args) {
      const X = Vectura.EffectsExpand;
      if (!X || typeof X.expandOwner !== 'function') return this._fail((T().reasons || {}).expandUnavailable);
      const t = this._resolve(args);
      if (!t.ok.length) return this._fail(this._reasonFor(t));
      const some = t.ok.filter((id) => Ops().hasEnabledEffects(this.engine, id) && this._owner(id).effectsEnabled !== false);
      if (!some.length) return this._fail((T().reasons || {}).noEffectsToExpand);
      const scope = [...new Set(some.flatMap((id) => Ops().subtreeOf(this.engine, id).map((o) => o.id)))];
      const res = this._commit({
        ownerIds: scope, reason: 'expand',
        mutate: () => some.map((id) => X.expandOwner(this.engine, id)),
        toast: { message: T().toasts.expanded },
      });
      // Expand effects also splits each baked algorithm into one child layer per line (same as Expand layer).
      // A single line or a primitive shape cannot be deconstructed and just stays baked.
      try {
        const ui = this.ui;
        const baked = [].concat(...res.filter(Boolean).map((r) => r.expanded || []));
        if (ui && typeof ui.expandLayer === 'function') {
          baked.forEach((leafId) => {
            const leaf = this.engine.getLayerById(leafId);
            if (!leaf || leaf.isGroup) return;
            if ((leaf.paths || []).length < 2) return;
            ui.expandLayer(leaf, { skipHistory: true, suppressRender: true, selectChildren: false });
          });
        }
      } catch (_e) { /* the bake already succeeded */ }
      try { this._regen(scope); } catch (_e) { /* ignore */ }
      // Layers changed type (algorithm -> shape): rebuild the left panel and the Effects tab.
      try { if (this.ui && typeof this.ui.buildControls === 'function') this.ui.buildControls(); } catch (_e) { /* ignore */ }
      return { ok: true, results: res };
    }

    _changeType({ ownerId, effectId, type, subtype }) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const eff = this._effect(ownerId, effectId);
      if (!eff) return this._fail('No such effect');
      if (eff.locked) return this._fail((T().reasons || {}).effectLocked, { blocked: 'effect-locked' });
      const res = this._commit({ ownerIds: [ownerId], effectIds: [effectId], reason: 'change-type', mutate: () => Ops().changeType(this.engine, ownerId, effectId, type, subtype) });
      return { ok: res.changed !== false, ...res };
    }

    // ---- parameter editing (gesture-aware) -----------------------------------------
    editParams(ownerId, effectId, mutator, { preview = false, gestureKey = null } = {}) {
      const guard = this._guardOwner(ownerId);
      if (guard) return this._fail(guard);
      const eff = this._effect(ownerId, effectId);
      if (!eff) return this._fail('No such effect');
      if (eff.locked) return this._fail((T().reasons || {}).effectLocked, { blocked: 'effect-locked' });
      const key = gestureKey || (preview ? `${ownerId}:${effectId}` : null);
      let g = key ? this._gestures.get(key) : null;
      if (!g) {
        // Dry run on a copy so a no-op edit never creates an undo entry.
        // The mutator sees a copy of the params as its first argument and a copy of the effect as
        // its second. The copy's own params object is a separate clone, so the legacy probe-marker
        // contract (closure mutators that check `params !== eff.params`) stays on its probe branch
        // and never touches live state. Edits through either object, the envelope or the seed count.
        const probe = JSON.parse(JSON.stringify({ params: eff.params, envelope: eff.envelope, seed: eff.seed }));
        const before = JSON.stringify(probe);
        const probeEff = Object.assign({}, eff, { params: JSON.parse(JSON.stringify(eff.params)), envelope: probe.envelope, seed: probe.seed });
        const ret = mutator(probe.params, probeEff);
        const snap = (pr) => JSON.stringify({ params: pr, envelope: probeEff.envelope, seed: probeEff.seed });
        const retP = ret && typeof ret === 'object' ? ret : probe.params;
        const after = snap(retP);
        const afterEffParams = snap(probeEff.params);
        const base0 = JSON.stringify({ params: JSON.parse(before).params, envelope: JSON.parse(before).envelope, seed: JSON.parse(before).seed });
        if (after === before && afterEffParams === base0) return { ok: true, changed: false };
        const app = this.app;
        this._busy += 1;
        try { if (app && typeof app.pushHistory === 'function') app.pushHistory(); } finally { this._busy -= 1; }
        g = { token: app && app.history ? app.history[app.history.length - 1] : null, timer: 0 };
        if (key) this._gestures.set(key, g);
      }
      if (g.timer) clearTimeout(g.timer);
      const res = Ops().editParams(this.engine, ownerId, effectId, mutator);
      if (preview) {
        g.timer = setTimeout(() => this._gestures.delete(key), GESTURE_IDLE_MS);
        g.previewed = true;
        this._previewRegen(ownerId, effectId);
        return { ok: true, ...res, preview: true };
      }
      const released = Boolean(g && g.previewed);
      if (key) this._gestures.delete(key);
      this._busy += 1;
      try { this._regen([ownerId], { deferred: released }); } finally { this._busy -= 1; }
      this._ownerSigs = this._snapshotSigs();
      this._changed([ownerId], [effectId], 'params', { preview: false });
      return { ok: true, ...res };
    }

    // Envelope (Strength, Falloffs) and seed edits. The mutator receives (envelope, effect);
    // it may also set effect.seed. One undo entry per gesture, same as editParams.
    editEnvelope(ownerId, effectId, mutator, opts = {}) {
      if (typeof mutator !== 'function') return this._fail('No mutator');
      return this.editParams(ownerId, effectId, (_params, eff) => {
        if (!eff.envelope) eff.envelope = { strength: 100, falloffs: [] };
        if (!Array.isArray(eff.envelope.falloffs)) eff.envelope.falloffs = [];
        mutator(eff.envelope, eff);
        return undefined;
      }, opts);
    }

    // ---- selection / focus --------------------------------------------------------
    select(ownerId, effectId) {
      if (effectId) this.state.selected.set(ownerId, effectId);
      else this.state.selected.delete(ownerId);
      this._emit('vectura:effect-select', { ownerId, effectId: effectId || null });
    }

    focusEffect(ownerId, effectId, { flash = true } = {}) {
      this.select(ownerId, effectId);
      this._emit('vectura:effect-focus', { ownerId, effectId, flash: !!flash });
    }

    // ---- can(): enabled / reason / label -------------------------------------------
    can(name, args = {}) {
      const L = T().labels || {};
      const R = T().reasons || {};
      const out = (enabled, reason, label, extra) => ({ enabled: !!enabled, reason: enabled ? null : (reason || null), label, ...(extra || {}) });
      const t = this._resolve(args);
      const owners = t.ok;
      const anyGroup = owners.some((id) => (this._owner(id) || {}).isGroup);
      const withEffects = owners.filter((id) => (this._owner(id).effects || []).length);
      const effLocked = args.ownerId && args.effectId ? !!(this._effect(args.ownerId, args.effectId) || {}).locked : false;
      const effectLevel = (extraCheck) => {
        const guard = args.ownerId ? this._guardOwner(args.ownerId, { allowLocked: false }) : R.noTarget;
        return guard || (extraCheck ? extraCheck() : null);
      };
      switch (name) {
        case 'add': case 'apply-last': {
          if (name === 'apply-last') {
            const last = this.state.lastFx;
            const label = last ? fmt(L.applyLastNamed, { name: last.name }) : L.applyLast;
            if (!last) return out(false, R.noEffectApplied, label);
            return out(owners.length, this._reasonFor(t), label);
          }
          const legacy = owners.some((id) => {
            const ow = this._owner(id);
            return !!(ow && ow.isGroup && ow.containerRole === 'modifier' && ow.modifier && ow.modifier.type === 'mirror');
          });
          if (legacy) return out(false, R.convertFirst || 'Convert to group effect first', anyGroup ? L.addGroupEffect : L.addEffect);
          return out(owners.length, this._reasonFor(t), anyGroup ? L.addGroupEffect : L.addEffect);
        }
        case 'remove': return out(!effectLevel(() => (effLocked ? R.effectLocked : null)), effectLevel(() => (effLocked ? R.effectLocked : null)), L.deleteEffect);
        case 'duplicate': return out(!effectLevel(), effectLevel(), L.duplicateEffect);
        case 'duplicate-all': return out(withEffects.length, owners.length ? R.noEffects : this._reasonFor(t), L.duplicateEffects || 'Duplicate effects');
        case 'copy-one': return out(!!args.effectId, R.noEffects, L.copyEffect);
        case 'toggle': {
          const e = this._effect(args.ownerId, args.effectId);
          const guard = effectLevel();
          return out(!guard && e, guard, e && e.enabled === false ? L.enableEffect : L.disableEffect);
        }
        case 'reorder': {
          const o = this._owner(args.ownerId);
          const i = o ? (o.effects || []).findIndex((e) => e.id === args.effectId) : -1;
          const up = args.direction === 'up';
          const guard = effectLevel(() => (effLocked ? R.effectLocked : null));
          const edge = up ? i <= 0 : i < 0 || i >= o.effects.length - 1;
          return out(!guard && !edge, guard || (up ? R.first : R.last), up ? L.moveUp : L.moveDown);
        }
        case 'move-to-parent': {
          const o = this._owner(args.ownerId);
          const parent = o && o.parentId ? this._owner(o.parentId) : null;
          const tpl = args.effectId ? L.moveToGroup : L.moveEffectsToGroup;
          // Never return a raw template: with no parent the label names "group" generically.
          const label = fmt(tpl || '', { group: parent ? parent.name : 'group' }).replace(/[“"]group[”"]$/, 'group');
          const guard = effectLevel(() => (!parent ? R.noParent : (!args.effectId && !(o.effects || []).length ? R.noEffects : null)));
          return out(!guard, guard, label);
        }
        case 'reset': {
          const e = this._effect(args.ownerId, args.effectId);
          const guard = effectLevel(() => (!e ? R.noEffects : (effLocked ? R.effectLocked : (Ops().isDefault(e) ? R.alreadyDefaults : null))));
          return out(!guard, guard, L.resetToDefaults);
        }
        case 'copy-list': {
          const id = args.ownerId || owners[0];
          const o = id ? this._owner(id) : null;
          const n = this._selectionIds().length;
          const label = n > 1 && o ? fmt(L.copyEffectsFrom, { name: o.name }) : L.copyEffects;
          return out(o && (o.effects || []).length, R.noEffectsToCopy, label);
        }
        case 'paste': {
          const clip = this.state.clipboard;
          const label = !clip ? L.pasteEffects
            : clip.kind === 'single' ? fmt(L.pasteNamed, { name: typeName(clip.effects[0]) })
              : (owners.length > 1 ? fmt(L.pasteEffectsTo, { count: plural(owners.length, 'layer') }) : L.pasteEffects);
          if (!clip) return out(false, R.nothingToPaste, label);
          return out(owners.length, this._reasonFor(t), label);
        }
        case 'clear': {
          const label = owners.length > 1 ? fmt(L.clearEffectsOn, { count: plural(owners.length, 'layer') }) : L.clearEffects;
          return out(withEffects.length, owners.length ? R.noEffectsToClear : this._reasonFor(t), label);
        }
        case 'toggle-master': {
          const first = withEffects[0] && this._owner(withEffects[0]);
          return out(withEffects.length, owners.length ? R.noEffects : this._reasonFor(t), first && first.effectsEnabled === false ? L.showEffects : L.hideEffects);
        }
        case 'hide-all': return out(true, null, L.hideAllEffects, { checked: !!this.state.hidden });
        case 'expand': {
          const X = Vectura.EffectsExpand;
          const label = anyGroup ? L.expandEffectsGroup : L.expandEffects;
          if (!X || typeof X.expandOwner !== 'function') return out(false, R.expandUnavailable, label);
          const some = owners.filter((id) => Ops().hasEnabledEffects(this.engine, id) && this._owner(id).effectsEnabled !== false);
          return out(some.length, owners.length ? R.noEffectsToExpand : this._reasonFor(t), label);
        }
        case 'scale': {
          const some = owners.filter((id) => Ops().subtreeOf(this.engine, id).some((o) => (o.effects || []).length));
          return out(some.length, owners.length ? R.noEffectsToScale : this._reasonFor(t), L.scaleEffects);
        }
        default: return out(true, null, name);
      }
    }

    dispose() {
      try { window.removeEventListener('vectura:history', this._onHistory); } catch (_e) { /* ignore */ }
      this._gestures.forEach((g) => g.timer && clearTimeout(g.timer));
      this._gestures.clear();
    }
  }

  const create = (ui) => new EffectsCommandsImpl(ui);

  // ui.effects: lazily created per UI instance.
  const installOn = (proto) => {
    Object.defineProperty(proto, 'effects', {
      configurable: true,
      get() {
        if (!this._effectsCommands) this._effectsCommands = create(this);
        return this._effectsCommands;
      },
      set(v) { this._effectsCommands = v; },
    });
  };

  UI.EffectsCommands = Object.assign(UI.EffectsCommands || {}, { installOn, create, Impl: EffectsCommandsImpl });
})();
