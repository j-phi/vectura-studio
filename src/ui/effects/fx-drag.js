/*
 * Vectura Studio - Layer Effects drag controller (Vectura.UI.FxDrag).
 *
 * ONE controller for every effects drag:
 *   - the fx badge and the "Effects" sub-row  -> move or copy ALL of a layer's effects;
 *   - an effect row                           -> reorder, move or copy ONE effect;
 *   - (attachReorder) Effects-tab cards       -> reorder within the owner.
 *
 * Built to the spec section 5.3 design, because the earlier mockup failed for real users:
 *   - pointerdown pulls keyboard focus into this document (so Alt keydown/keyup arrive) and
 *     never calls preventDefault (CSS user-select:none instead);
 *   - pointermove/up/cancel are bound on document and keydown/keyup/blur on window for the
 *     life of the drag only, then all removed;
 *   - copy is recomputed from e.altKey on every pointermove; Alt keydown/keyup re-mark at once;
 *     the pointerup event's altKey is authoritative; the flag resets at every drag start;
 *   - the target is found with document.elementFromPoint + closest('[data-drop-layer]'), the
 *     ghost has pointer-events:none;
 *   - Esc, window blur, pointercancel and lostpointercapture cancel;
 *   - a mouse drop commits one undo step through ui.effects and a toast offers Copy instead /
 *     Move instead; a touch drop opens a Move here / Copy here / Cancel chooser;
 *   - a draggable ancestor (the layer card) is made non-draggable for the gesture so native
 *     HTML5 drag never steals the pointer.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.UI = Vectura.UI || {};
  const UI = Vectura.UI;

  const T = () => Vectura.EFFECTS_UI || {};
  const D = () => T().drag || {};
  const fmt = (tpl, vars) => (T().format ? T().format(tpl, vars) : tpl);
  const plural = (n, noun) => (T().plural ? T().plural(n, noun) : `${n} ${noun}`);
  const typeName = (e) => (T().typeName ? T().typeName(e) : String(e && e.type));

  const THRESH = 5;
  const MARK = ['fx-drop-ok', 'fx-drop-warn', 'fx-drop-bad'];
  let ST = null; // the active drag session
  let SUP = false; // swallow the click that follows a drag
  let chooserEl = null;

  const html = () => document.documentElement;
  // Modifier reads go through the shared reader (TUX-045): a touch Duplicate latch then counts as Option.
  const mods = (e) => (Vectura.InputModifiers ? Vectura.InputModifiers.readModifiers(e) : { alt: false, ctrl: false });

  // ---- helpers ---------------------------------------------------------------------------
  const scrollParent = (node) => {
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  };

  const announce = (msg) => {
    if (!msg) return;
    let live = document.getElementById('fx-live');
    if (!live) {
      live = document.createElement('div');
      live.id = 'fx-live';
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('role', 'status');
      live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
      document.body.appendChild(live);
    }
    live.textContent = '';
    setTimeout(() => { live.textContent = msg; }, 20);
  };

  // ---- sources ---------------------------------------------------------------------------
  const findSource = (target, pointerType) => {
    if (!target || !target.closest) return null;
    if (target.closest('input,select,textarea')) return null;
    const touch = pointerType === 'touch';
    const badge = target.closest('.l6-fx');
    if (badge) {
      const host = badge.closest('[data-lvl-id]');
      return host ? { kind: 'all', ownerId: host.dataset.lvlId, el: badge } : null;
    }
    const row = target.closest('.l6-fxr');
    if (row) {
      if (target.closest('.l6-eye')) return null;
      if (touch && !target.closest('.l6-grip')) return null;
      return { kind: 'one', ownerId: row.dataset.dropLayer, effectId: row.dataset.effectId, el: row };
    }
    const sub = target.closest('[data-fx-subrow]');
    if (sub) {
      if (target.closest('.l6-eye') || touch) return null;
      return { kind: 'all', ownerId: sub.dataset.dropLayer, el: sub };
    }
    return null;
  };

  // ---- target resolution -------------------------------------------------------------------
  const resolve = (st, e) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const t = hit && hit.closest ? hit.closest('[data-drop-layer]') : null;
    if (!t || !st.list.contains(t)) return null;
    const ui = st.ui;
    const fx = ui.effects;
    const engine = fx.engine;
    const ownerId = t.dataset.dropLayer;
    const dst = engine.getLayerById(ownerId);
    if (!dst) return null;
    const R = T().reasons || {};
    const src = st.src;
    const srcOwner = engine.getLayerById(src.ownerId);
    const out = { el: t, ownerId, ok: true, warn: false, label: () => '', idx: null, line: null, same: false };
    const tg = fx.targets([ownerId]);
    if (tg.unsupported.length) return { ...out, ok: false, reason: R.unsupported };
    if (tg.locked.length) return { ...out, ok: false, reason: D().locked };
    const srcTg = fx.targets([src.ownerId]);
    out.srcLocked = srcTg.locked.length > 0;
    const isRow = t.classList.contains('l6-fxr');
    if (src.kind === 'all') {
      if (ownerId === src.ownerId) return null;
      const n = (dst.effects || []).length;
      const eff = plural(n, 'effect');
      out.warn = n > 0;
      out.label = (c) => (n
        ? fmt(c ? D().copyReplace : D().moveReplace, { effects: eff })
        : (c ? D().copyAll : D().moveAll));
      return out;
    }
    const effect = (srcOwner.effects || []).find((x) => x.id === src.effectId);
    if (!effect) return null;
    out.effLocked = !!effect.locked;
    const nm = typeName(effect);
    if (isRow) {
      const r = t.getBoundingClientRect();
      const i = Number(t.dataset.dropIndex);
      const after = e.clientY > r.top + r.height / 2;
      out.idx = after ? i + 1 : i;
      out.line = { y: after ? r.bottom : r.top, rect: r };
    }
    if (ownerId === src.ownerId) {
      const from = srcOwner.effects.indexOf(effect);
      const slot = out.idx === null ? srcOwner.effects.length : out.idx;
      if (slot === from || slot === from + 1) return null;
      out.same = true;
      out.finalIndex = slot > from ? slot - 1 : slot;
      out.label = () => D().moveHere;
      return out;
    }
    out.label = (c) => (isRow
      ? (c ? D().copyHere : D().moveHere)
      : fmt(c ? D().copyOne : D().moveOne, { name: nm }));
    return out;
  };

  // ---- marking -----------------------------------------------------------------------------
  const clearMarks = (st) => {
    document.querySelectorAll(`.${MARK.join(', .')}`).forEach((n) => {
      n.classList.remove(...MARK);
      n.removeAttribute('data-drop');
    });
    if (st && st.insEl) st.insEl.hidden = true;
  };

  const effCopy = (st) => st.copy && st.type !== 'touch';

  const mark = (st) => {
    if (!st.drag || st.src.kind === 'card') return;
    clearMarks(st);
    const copy = effCopy(st);
    html().classList.toggle('fx-copying', copy);
    if (st.ghost) st.ghost.textContent = copy ? D().ghostCopy : D().ghostMove;
    const t = st.tgt;
    if (!t) return;
    const bad = !t.ok || (t.srcLocked && !copy && !t.same ? true : false) || (t.effLocked && !copy);
    if (bad) {
      t.el.classList.add('fx-drop-bad');
      const R = T().reasons || {};
      t.el.setAttribute('data-drop', t.reason || (t.effLocked && !copy ? R.effectLocked : D().locked));
      return;
    }
    t.el.classList.add(t.warn ? 'fx-drop-warn' : 'fx-drop-ok');
    t.el.setAttribute('data-drop', t.label(copy));
    if (t.line) {
      if (!st.insEl) {
        st.insEl = document.createElement('div');
        st.insEl.className = 'l6-ins';
        document.body.appendChild(st.insEl);
      }
      const r = t.line.rect;
      st.insEl.style.cssText = `position:fixed;left:${r.left + 24}px;width:${Math.max(0, r.width - 28)}px;top:${t.line.y - 1}px`;
      st.insEl.hidden = false;
    }
  };

  // ---- session lifecycle ----------------------------------------------------------------------
  const place = (st, e) => {
    if (st.ghost && st.src.kind !== 'card') {
      st.ghost.style.left = `${e.clientX}px`;
      st.ghost.style.top = `${e.clientY}px`;
    } else if (st.ghost) {
      st.ghost.style.left = `${e.clientX - st.gx}px`;
      st.ghost.style.top = `${e.clientY - st.gy}px`;
    }
  };

  const placeCard = (st, e) => {
    const { container, itemSelector } = st.src;
    const cards = [...container.querySelectorAll(itemSelector)].filter((c) => c !== st.src.el);
    let before = null;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (r.top + r.height / 2 > e.clientY) { before = c; break; }
    }
    const ph = st.ph;
    if (before) { if (ph.nextSibling !== before) before.parentNode.insertBefore(ph, before); }
    else if (cards.length) { const last = cards[cards.length - 1]; if (last.nextSibling !== ph) last.after(ph); }
    const order = [...container.querySelectorAll(`${itemSelector}, .fx-ph`)].filter((c) => c === ph || c !== st.src.el);
    st.toIdx = order.indexOf(ph);
  };

  const tick = () => {
    const st = ST;
    if (!st || !st.drag) return;
    const sc = st.scroller;
    const e = st.last;
    if (sc && e) {
      const r = sc.getBoundingClientRect();
      const z = 28;
      let v = 0;
      if (e.clientY < r.top + z) v = -(2 + 8 * Math.min(1, (r.top + z - e.clientY) / z));
      else if (e.clientY > r.bottom - z) v = 2 + 8 * Math.min(1, (e.clientY - (r.bottom - z)) / z);
      if (v) {
        const b = sc.scrollTop;
        sc.scrollTop += v;
        if (sc.scrollTop !== b) {
          if (st.src.kind === 'card') placeCard(st, e);
          else { st.tgt = resolve(st, e); mark(st); }
        }
      }
    }
    st.raf = requestAnimationFrame(tick);
  };

  const startDrag = (st, e) => {
    st.drag = true;
    st.copy = !!mods(e).alt;
    html().classList.add('fx-dragging');
    try { st.src.el.setPointerCapture(st.id); } catch (_e) { /* capture is best effort */ }
    st.src.el.addEventListener('lostpointercapture', onLost);
    const src = st.src;
    if (src.kind === 'card') {
      const card = src.el;
      const r = card.getBoundingClientRect();
      const g = card.cloneNode(true);
      g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      g.classList.add('fx-ghost');
      g.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;pointer-events:none;z-index:9999;margin:0`;
      document.body.appendChild(g);
      st.ghost = g;
      st.gx = e.clientX - r.left;
      st.gy = e.clientY - r.top;
      const ph = document.createElement('div');
      ph.className = 'fx-ph';
      ph.style.height = `${r.height}px`;
      card.after(ph);
      card.style.display = 'none';
      st.ph = ph;
      const all = [...src.container.querySelectorAll(src.itemSelector)];
      st.fromIdx = all.indexOf(card);
      st.toIdx = st.fromIdx;
    } else {
      const g = document.createElement('div');
      g.className = 'fx-ghost-chip';
      g.setAttribute('aria-hidden', 'true');
      g.textContent = D().ghostMove;
      document.body.appendChild(g);
      st.ghost = g;
      src.el.classList.add('fx-src');
    }
    st.scroller = scrollParent(st.list || src.container);
    st.raf = requestAnimationFrame(tick);
  };

  const clean = () => {
    const st = ST;
    if (!st) return;
    ST = null;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onEnd);
    document.removeEventListener('pointercancel', onEnd);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    window.removeEventListener('blur', onBlur);
    try { st.src.el.removeEventListener('lostpointercapture', onLost); } catch (_e) { /* gone */ }
    try { st.src.el.releasePointerCapture(st.id); } catch (_e) { /* not captured */ }
    cancelAnimationFrame(st.raf);
    if (st.ghost) st.ghost.remove();
    if (st.ph) st.ph.remove();
    if (st.insEl) st.insEl.remove();
    if (st.src.kind === 'card' && st.src.el) st.src.el.style.display = '';
    if (st.src.el && st.src.el.classList) st.src.el.classList.remove('fx-src');
    clearMarks(null);
    // touch-alt: TUX-044 via startDrag - this only restores the layer card's draggable flag; the finger drag is the pointer path
    (st.restore || []).forEach((n) => { n.draggable = true; });
    html().classList.remove('fx-dragging', 'fx-copying');
  };

  const onMove = (e) => {
    const st = ST;
    if (!st || e.pointerId !== st.id) return;
    st.last = e;
    st.copy = !!mods(e).alt; // authoritative on every move
    if (!st.drag) {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < THRESH) return;
      startDrag(st, e);
    }
    place(st, e);
    if (st.src.kind === 'card') placeCard(st, e);
    else { st.tgt = resolve(st, e); mark(st); }
  };

  const onEnd = (e) => {
    const st = ST;
    if (!st || e.pointerId !== st.id) return;
    const up = e.type === 'pointerup';
    const wasDrag = st.drag;
    const copy = up && !!mods(e).alt && st.type !== 'touch'; // pointerup is authoritative
    const tgt = up && wasDrag && st.src.kind !== 'card' ? resolve(st, e) : null;
    const { src, type, ui } = st;
    const toIdx = st.toIdx;
    const fromIdx = st.fromIdx;
    const pt = { x: e.clientX, y: e.clientY };
    clean();
    if (wasDrag) { SUP = true; setTimeout(() => { SUP = false; }, 0); }
    if (!up || !wasDrag) return;
    if (src.kind === 'card') {
      if (toIdx !== fromIdx && typeof src.onReorder === 'function') src.onReorder(src.effectId, toIdx);
      return;
    }
    if (!tgt || !tgt.ok) return;
    if (!copy && tgt.srcLocked && !tgt.same) return;
    if (tgt.effLocked && !copy) return;
    if (type === 'touch' && !tgt.same) openChooser(pt, (c) => commit(ui, src, tgt, c));
    else commit(ui, src, tgt, copy);
  };

  const onKey = (e) => {
    const st = ST;
    if (!st) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      clean();
      return;
    }
    if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
      st.copy = e.type === 'keydown';
      e.preventDefault(); // Windows: Alt keyup would otherwise focus the browser menu
      if (st.drag) mark(st);
    }
  };
  const onBlur = () => { if (ST) clean(); };
  const onLost = (e) => { const st = ST; if (st && st.drag && e.pointerId === st.id && e.target === st.src.el) clean(); };

  // ---- commit ----------------------------------------------------------------------------------
  const commit = (ui, src, tgt, copy) => {
    const fx = ui.effects;
    let res;
    if (src.kind === 'all') {
      res = fx.run('move-all', { fromOwner: src.ownerId, toOwner: tgt.ownerId, copy });
    } else if (tgt.ownerId === src.ownerId) {
      res = fx.run('reorder', { ownerId: src.ownerId, effectId: src.effectId, toIndex: tgt.finalIndex });
      if (res && res.ok && fx.lastAnnouncement) announce(fx.lastAnnouncement);
    } else {
      res = fx.run('move', { fromOwner: src.ownerId, effectId: src.effectId, toOwner: tgt.ownerId, toIndex: tgt.idx, copy });
    }
    if (res && res.ok && tgt.ownerId !== src.ownerId) {
      const Rows = UI.LayersEffectRows;
      if (Rows) { Rows.markHintDone(); Rows.selectOwner(ui, tgt.ownerId); }
    }
    return res;
  };

  // ---- touch chooser -----------------------------------------------------------------------------
  const closeChooser = () => {
    if (chooserEl) { chooserEl.remove(); chooserEl = null; }
    document.removeEventListener('pointerdown', onChooserOutside, true);
    window.removeEventListener('keydown', onChooserKey, true);
  };
  const onChooserOutside = (e) => { if (chooserEl && !chooserEl.contains(e.target)) closeChooser(); };
  const onChooserKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChooser(); } };

  const openChooser = (pt, run) => {
    closeChooser();
    const c = document.createElement('div');
    c.className = 'fx-chooser';
    c.setAttribute('role', 'menu');
    const mk = (id, label, cb) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.setAttribute('data-choice', id);
      b.textContent = label;
      b.addEventListener('click', (ev) => { ev.stopPropagation(); closeChooser(); if (cb) cb(); });
      c.appendChild(b);
      return b;
    };
    const first = mk('move', D().moveHere, () => run(false));
    mk('copy', D().copyHere, () => run(true));
    mk('cancel', D().cancel, null);
    document.body.appendChild(c);
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    const x = Math.max(6, Math.min(window.innerWidth - w - 6, pt.x - w / 2));
    const y = Math.max(6, Math.min(window.innerHeight - h - 6, pt.y - h - 12));
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    chooserEl = c;
    document.addEventListener('pointerdown', onChooserOutside, true);
    window.addEventListener('keydown', onChooserKey, true);
    first.focus({ preventScroll: true });
  };

  // ---- entry ----------------------------------------------------------------------------------------
  const begin = (e, st, root) => {
    // Pull keyboard focus into this document so Alt keydown/keyup arrive (iframe, unfocused page).
    try { window.focus(); } catch (_e) { /* ignore */ }
    try { if (root && root.focus) root.focus({ preventScroll: true }); } catch (_e) { /* ignore */ }
    st.restore = [];
    for (let n = st.src.el; n && n !== document.body; n = n.parentElement) {
      if (n.draggable === true) { n.draggable = false; st.restore.push(n); }
    }
    ST = st;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
  };

  const newState = (e, ui, src, list) => ({
    ui, list, src, id: e.pointerId, x: e.clientX, y: e.clientY, drag: false, copy: false,
    last: e, type: e.pointerType, tgt: null,
  });

  const install = (ui, list) => {
    if (!list || list._fxDragWired) return;
    list._fxDragWired = true;
    list.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || mods(e).ctrl || ST) return;
      const src = findSource(e.target, e.pointerType);
      if (!src) return;
      begin(e, newState(e, ui, src, list), list);
    });
    // touch-alt: TUX-044 via startDrag - the grip/badge pointer drag reorders and moves by finger; HTML5 DnD stays off
    list.addEventListener('dragstart', (e) => { if (ST) e.preventDefault(); }, true);
  };

  // Reorder-only mode for the Effects-tab cards. opts: { ui, itemSelector, handleSelector,
  // getOwnerId(), getEffectId?(item), onReorder?(effectId, toIndex) }.
  const attachReorder = (container, opts) => {
    const o = opts || {};
    const onDown = (e) => {
      if (e.button !== 0 || mods(e).ctrl || ST) return;
      const handle = e.target.closest && e.target.closest(o.handleSelector);
      if (!handle || !container.contains(handle)) return;
      if (e.target.closest('input,select,textarea,button:not([data-fx-grip]),.switch')) return;
      const item = handle.closest(o.itemSelector);
      if (!item) return;
      const ui = o.ui || (window.app && window.app.ui);
      const ownerId = o.getOwnerId ? o.getOwnerId() : null;
      const effectId = o.getEffectId ? o.getEffectId(item) : (item.dataset.effectId || item.dataset.fx);
      const onReorder = o.onReorder || ((id, to) => ui.effects.run('reorder', { ownerId, effectId: id, toIndex: to }));
      const src = { kind: 'card', ownerId, effectId, el: item, container, itemSelector: o.itemSelector, onReorder };
      begin(e, newState(e, ui, src, container), container);
    };
    container.addEventListener('pointerdown', onDown);
    return () => container.removeEventListener('pointerdown', onDown);
  };

  // A drag must not also select a row or toggle the badge.
  document.addEventListener('click', (e) => {
    if (SUP) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  UI.FxDrag = Object.assign(UI.FxDrag || {}, {
    install, attachReorder, cancel: clean, isDragging: () => !!(ST && ST.drag),
  });
})();
