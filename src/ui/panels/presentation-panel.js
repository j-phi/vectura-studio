/*
 * Presentation panel (snapshot sequence). window.Vectura.UI.Presentation
 *
 * A strip of snapshot cards that docks over the bottom of the canvas (View > Snapshot Sequence).
 * Capture adds the whole document as a card; cards reorder by drag (or Alt+Arrow), rename by double-click,
 * delete with the x, and carry the time to the next card. Play runs the sequence with interpolation, Loop
 * closes it from the last card back to the first, Export renders it through the Animated SVG export.
 * All state and document access lives in PresentationController (presentation-controller.js).
 *
 *   init(app)            build the controller, wire the menu items, expose app.presentation
 *   show(on) / toggle()  the strip
 *   isVisible()
 *   fileSave / fileBeforeReplace / fileLoaded   hooks for .vectura save and open (ui-file-io.js, w2-presentation blocks)
 *   controller()
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let ctl = null;
  let root = null;
  let visible = false;
  let lastSig = null;
  let dragId = null;
  let unsub = null;
  const renamers = new Map(); // snapshot id -> open its rename field (rebuilt with every render)

  const el = (tag, cls, text) => {
    const n = G.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const btn = (cls, label, title, onClick) => {
    const b = el('button', cls, label);
    b.type = 'button';
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    b.addEventListener('click', onClick);
    return b;
  };
  const seconds = (ms) => (ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1);

  const signature = () => {
    const q = ctl.sequence;
    return JSON.stringify([q.easing, q.loop, ctl.isPlaying(), ctl.isBusy(), visible, q.snapshots.map((s) => [s.id, s.name, s.durationMs, !!s.thumb])]);
  };

  function card(snap, index, isLast) {
    const q = ctl.sequence;
    const locked = ctl.isPlaying() || ctl.isBusy();
    const c = el('div', 'pres-card');
    c.dataset.snapId = snap.id;
    c.tabIndex = 0;
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', `${snap.name}, snapshot ${index + 1} of ${q.snapshots.length}. Alt plus arrow keys moves it.`);

    const thumb = el('div', 'pres-thumb');
    if (snap.thumb) {
      const img = G.document.createElement('img');
      img.src = snap.thumb;
      img.alt = '';
      thumb.appendChild(img);
    } else {
      thumb.appendChild(el('span', 'pres-thumb-n', String(index + 1)));
    }
    thumb.appendChild(el('span', 'pres-badge', String(index + 1)));
    const del = btn('pres-del', '×', `Delete ${snap.name}`, (e) => { e.stopPropagation(); ctl.remove(snap.id); });
    del.disabled = locked;
    thumb.appendChild(del);
    c.appendChild(thumb);

    const nameRow = el('div', 'pres-name-row');
    const name = el('div', 'pres-name', snap.name);
    name.title = 'Double-click to rename';
    const startRename = () => {
      if (locked) return;
      const input = el('input', 'pres-name-input');
      input.type = 'text';
      input.value = snap.name;
      input.maxLength = (Vectura.PRESENTATION_CONFIG || {}).maxNameLength || 48;
      input.setAttribute('aria-label', 'Snapshot name');
      let done = false;
      const commit = (save) => {
        if (done) return;
        done = true;
        if (save) ctl.rename(snap.id, input.value);
        lastSig = null;
        render();
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit(true);
        else if (e.key === 'Escape') commit(false);
      });
      input.addEventListener('blur', () => commit(true));
      name.replaceWith(input);
      input.focus();
      input.select();
    };
    renamers.set(snap.id, startRename); // long-press on the name (TouchHold, bound once in build) and the Rename button reach it too
    name.addEventListener('dblclick', startRename);
    const small = (cls, label, title, fn, off) => { const b = btn(`pres-mini ${cls}`, label, title, (e) => { e.stopPropagation(); fn(); }); b.disabled = locked || off; return b; };
    const focusCard = () => { const again = root && root.querySelector(`[data-snap-id="${snap.id}"]`); if (again) again.focus(); };
    nameRow.append(
      name,
      small('pres-rename', '\u270e', `Rename ${snap.name}`, startRename, false),
      small('pres-move pres-move-earlier', '\u25c0', `Move ${snap.name} earlier`, () => { ctl.move(snap.id, index - 1); focusCard(); }, index === 0),
      small('pres-move pres-move-later', '\u25b6', `Move ${snap.name} later`, () => { ctl.move(snap.id, index + 1); focusCard(); }, isLast),
    );
    c.appendChild(nameRow);

    const dur = el('label', 'pres-dur');
    const gap = el('span', 'pres-dur-lbl', isLast ? 'back to 1' : 'to next');
    const input = el('input', 'pres-dur-input');
    input.type = 'number';
    input.min = String(((Vectura.PRESENTATION_CONFIG || {}).minDurationMs || 100) / 1000);
    input.max = String(((Vectura.PRESENTATION_CONFIG || {}).maxDurationMs || 60000) / 1000);
    input.step = '0.1';
    input.value = seconds(snap.durationMs);
    input.disabled = locked || (isLast && !q.loop);
    input.title = isLast ? 'Seconds from the last snapshot back to the first. Used when Loop is on.' : 'Seconds from this snapshot to the next';
    input.setAttribute('aria-label', `${snap.name}: seconds to ${isLast ? 'the first snapshot' : 'the next snapshot'}`);
    input.addEventListener('keydown', (e) => e.stopPropagation());
    input.addEventListener('change', () => ctl.setDuration(snap.id, Math.round(Number(input.value) * 1000)));
    dur.append(gap, input, el('span', 'pres-dur-unit', 's'));
    c.appendChild(dur);

    c.addEventListener('keydown', (e) => {
      if (!e.altKey || locked || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      ctl.move(snap.id, index + (e.key === 'ArrowLeft' ? -1 : 1));
      const again = root && root.querySelector(`[data-snap-id="${snap.id}"]`);
      if (again) again.focus();
    });
    // Pointer drag (mouse, pen and finger): press the thumbnail, move past a small slop, release over the new slot.
    thumb.addEventListener('pointerdown', (e) => {
      if (locked || e.button > 0 || (e.target && e.target.closest && e.target.closest('button'))) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let target = index;
      const slotFor = (x) => {
        const others = Array.from(root.querySelectorAll('.pres-card')).filter((n) => n !== c);
        let at = 0;
        others.forEach((n) => { const r = n.getBoundingClientRect(); if (x > r.left + r.width / 2) at += 1; });
        return at;
      };
      const mark = () => {
        root.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'));
        const others = Array.from(root.querySelectorAll('.pres-card')).filter((n) => n !== c);
        const hit = others[target] || others[others.length - 1];
        if (hit && target !== index) hit.classList.add('is-over');
      };
      const off = () => {
        G.document.removeEventListener('pointermove', onMove);
        G.document.removeEventListener('pointerup', onUp);
        G.document.removeEventListener('pointercancel', onCancel);
        c.classList.remove('is-dragging');
        root.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'));
      };
      function onMove(ev) {
        if (!dragging && Math.abs(ev.clientX - startX) < 6 && Math.abs(ev.clientY - startY) < 6) return;
        dragging = true;
        c.classList.add('is-dragging');
        target = slotFor(ev.clientX);
        mark();
      }
      function onUp() { const go = dragging && target !== index; off(); if (go) ctl.move(snap.id, target); }
      function onCancel() { off(); } // an interrupted drag changes nothing
      G.document.addEventListener('pointermove', onMove);
      G.document.addEventListener('pointerup', onUp);
      G.document.addEventListener('pointercancel', onCancel);
    });
    return c;
  }

  function build() {
    const host = G.document.getElementById('viewport-container');
    if (!host || root) return;
    root = el('section', 'pres-strip');
    root.id = 'presentation-strip';
    root.hidden = true;
    root.setAttribute('aria-label', 'Snapshot sequence');
    host.appendChild(root);
    // Touch: a long-press on a snapshot name renames it (the mouse double-clicks; every card also has a Rename button).
    if (UI.TouchHold && UI.TouchHold.bind) {
      UI.TouchHold.bind(root, {
        selector: '.pres-name',
        resolve: (t) => { const card = t && t.closest && t.closest('.pres-card'); return card ? { key: card.dataset.snapId, anchorEl: card } : null; },
        onFire: ({ key }) => { const open = renamers.get(key); if (open) open(); },
      });
    }
  }

  function render() {
    if (!root || !ctl) return;
    const sig = signature();
    if (sig === lastSig) { // only the playhead moved
      const bar = root.querySelector('.pres-progress-bar');
      if (bar) bar.style.width = `${Math.round(ctl.progress() * 1000) / 10}%`;
      return;
    }
    lastSig = sig;
    root.hidden = !visible;
    root.replaceChildren();
    renamers.clear();
    if (!visible) return;
    const q = ctl.sequence;
    const playing = ctl.isPlaying();
    const busy = ctl.isBusy();
    const cfg = Vectura.PRESENTATION_CONFIG;

    const bar = el('div', 'pres-bar');
    bar.appendChild(el('span', 'pres-title', 'Snapshot Sequence'));
    const cap = btn('pres-btn pres-capture', 'Capture', 'Capture the whole document as a new snapshot', () => ctl.capture());
    cap.disabled = playing || busy || q.snapshots.length >= cfg.maxSnapshots;
    cap.id = 'pres-capture';
    const play = btn('pres-btn pres-play', playing ? 'Stop' : 'Play', playing ? 'Stop and restore your document (Esc)' : 'Play the sequence', () => (ctl.isPlaying() ? ctl.stop() : ctl.play()));
    play.id = 'pres-play';
    play.disabled = busy || (!playing && q.snapshots.length < 2);
    if (play.disabled && !busy) play.title = 'Capture at least two snapshots to play';
    const loop = btn('pres-btn pres-loop', 'Loop', 'Loop: play from the last snapshot back to the first', () => ctl.setLoop(!ctl.sequence.loop));
    loop.id = 'pres-loop';
    loop.setAttribute('aria-pressed', q.loop ? 'true' : 'false');
    loop.disabled = playing || busy;
    const ease = el('select', 'pres-ease');
    ease.id = 'pres-easing';
    ease.title = 'Easing between snapshots';
    ease.setAttribute('aria-label', 'Easing');
    cfg.easings.forEach((e) => { const o = el('option', null, e.label); o.value = e.value; ease.appendChild(o); });
    ease.value = q.easing;
    ease.disabled = playing || busy;
    ease.addEventListener('change', () => ctl.setEasing(ease.value));
    ease.addEventListener('keydown', (e) => e.stopPropagation());
    const exp = btn('pres-btn pres-export', busy ? 'Rendering…' : 'Export SVG', 'Render the sequence through Animated SVG export', () => { ctl.exportAnimated(); });
    exp.id = 'pres-export';
    exp.disabled = playing || busy || q.snapshots.length < 2;
    const close = btn('pres-btn pres-close', 'Close', 'Hide the snapshot strip', () => show(false));
    close.id = 'pres-close';
    close.disabled = playing || busy;
    bar.append(cap, play, loop, ease, exp, close);
    root.appendChild(bar);

    const row = el('div', 'pres-cards');
    row.setAttribute('role', 'list');
    if (!q.snapshots.length) {
      row.appendChild(el('p', 'pres-empty', 'Capture a snapshot to start. Change the document, capture again, then press Play to watch it move between them.'));
    }
    q.snapshots.forEach((s, i) => row.appendChild(card(s, i, i === q.snapshots.length - 1)));
    root.appendChild(row);
    if (playing) {
      const prog = el('div', 'pres-progress');
      prog.appendChild(el('div', 'pres-progress-bar'));
      root.appendChild(prog);
    }
  }

  function setMenuState() {
    const item = G.document.getElementById('btn-view-snapshot-sequence');
    if (item) item.setAttribute('aria-checked', visible ? 'true' : 'false');
    const mark = G.document.getElementById('view-snapshot-sequence-checkmark');
    if (mark) mark.style.visibility = visible ? 'visible' : 'hidden';
  }

  function show(on) {
    if (!ctl) return false;
    visible = on !== false;
    lastSig = null;
    render();
    setMenuState();
    return visible;
  }
  const toggle = () => show(!visible);

  function init(app) {
    if (!Vectura.SnapshotSequence || !UI.PresentationController || !Vectura.PRESENTATION_CONFIG) return null;
    if (ctl) return ctl;
    ctl = UI.PresentationController.create(app);
    app.presentation = ctl;
    build();
    unsub = ctl.subscribe(() => {
      // A document that arrives with snapshots opens the strip so they are not invisible.
      if (!visible && ctl.sequence.snapshots.length && ctl._autoShow) { visible = true; ctl._autoShow = false; setMenuState(); }
      render();
    });
    const wire = (id, fn) => {
      const b = G.document.getElementById(id);
      if (b && !b._presWired) { b._presWired = true; b.addEventListener('click', fn); }
    };
    wire('btn-view-snapshot-sequence', () => toggle());
    wire('btn-export-sequence', () => { ctl.exportAnimated(); });
    setMenuState();
    return ctl;
  }

  // File hooks (called from ui-file-io.js inside w2-presentation blocks).
  const fileSave = (state) => {
    if (!ctl) return { state, presentation: null };
    return { state: ctl.savedState() || state, presentation: ctl.toPayload() };
  };
  const fileBeforeReplace = () => { if (ctl) ctl.beforeDocumentReplace(); };
  const fileLoaded = (raw) => {
    if (!ctl) return;
    ctl._autoShow = !!raw;
    ctl.loadFromPayload(raw);
    ctl._autoShow = false;
  };

  UI.Presentation = {
    init, show, toggle, isVisible: () => visible, controller: () => ctl,
    fileSave, fileBeforeReplace, fileLoaded,
    _dispose: () => { if (unsub) unsub(); ctl = null; root = null; visible = false; lastSig = null; },
  };
})();
