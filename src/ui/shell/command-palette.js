/**
 * Vectura command palette (wave 1, palette lane).
 *
 * Exposes window.Vectura.UI.CommandPalette — a keyboard-first launcher (Ctrl/Cmd+Shift+P) over every
 * menu bar command, algorithm, preset of the active layer and panel/tab. Sources and fuzzy scoring live
 * in command-registry.js / command-sources.js; this file is only the overlay: open/close, focus trap and
 * restore, arrow/Enter/Esc, mouse, and rendering with highlighted match letters.
 *
 * The shortcut is Shift+Cmd/Ctrl+P, the command-palette convention from VS Code and others (Import SVG moved
 * to Cmd/Ctrl+I; Cmd/Ctrl+K stays Document Setup). OPEN_SHORTCUT below is the single place to re-point it.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const OPEN_SHORTCUT = Object.freeze({ key: 'p', code: 'KeyP', label: 'Shift+Cmd/Ctrl+P' });
  const PAGE_STEP = 8;

  const state = { open: false, root: null, backdrop: null, input: null, list: null, status: null, trap: null, restore: null, ctx: null, commands: [], items: [], active: 0 };
  let registry = null;

  const getRegistry = () => {
    if (!registry) {
      registry = UI.CommandRegistry.createRegistry();
      UI.CommandSources.registerDefaults(registry);
    }
    return registry;
  };

  const resolveApp = () => G.app || Vectura.app || null;

  const isOpenShortcut = (e) => (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey
    && ((e.key || '').toLowerCase() === OPEN_SHORTCUT.key || e.code === OPEN_SHORTCUT.code);

  // The palette stays out of the way of modal dialogs and the Start Page overlay (global shortcuts are suppressed there too).
  const isBlocked = (app) => {
    const doc = G.document;
    const modal = UI.overlays && UI.overlays.Modal;
    if (modal && typeof modal.anyOpen === 'function' && modal.anyOpen()) return true;
    const legacy = doc && doc.getElementById('modal-overlay');
    if (legacy && legacy.classList.contains('open')) return true;
    return !!(app && app.startPage && typeof app.startPage.isOpen === 'function' && app.startPage.isOpen());
  };

  // ── rendering ───────────────────────────────────────────────────────────
  const appendHighlighted = (doc, parent, text, indices) => {
    if (!indices || !indices.length) { parent.appendChild(doc.createTextNode(text)); return; }
    const hit = new Set(indices);
    let buf = ''; let inHit = false;
    const flush = () => {
      if (!buf) return;
      if (inHit) { const b = doc.createElement('b'); b.className = 'cmdk-hit'; b.textContent = buf; parent.appendChild(b); } else parent.appendChild(doc.createTextNode(buf));
      buf = '';
    };
    for (let i = 0; i < text.length; i += 1) {
      const h = hit.has(i);
      if (h !== inHit) { flush(); inHit = h; }
      buf += text[i];
    }
    flush();
  };

  const buildRow = (doc, entry, index) => {
    const { cmd, indices } = entry;
    const el = doc.createElement('div');
    const off = cmd.enabled === false;
    el.className = `cmdk-item${off ? ' is-disabled' : ''}`;
    el.id = `cmdk-opt-${index}`;
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', 'false');
    if (off) el.setAttribute('aria-disabled', 'true');
    el.dataset.cmdId = cmd.id;
    el.dataset.index = String(index);
    const label = doc.createElement('span');
    label.className = 'cmdk-label';
    appendHighlighted(doc, label, cmd.label, indices);
    el.appendChild(label);
    if (cmd.checked) {
      const check = doc.createElement('span');
      check.className = 'cmdk-check';
      check.textContent = '✓';
      check.setAttribute('title', 'On');
      el.appendChild(check);
    }
    if (off && cmd.reason) {
      const reason = doc.createElement('span');
      reason.className = 'cmdk-reason';
      reason.textContent = cmd.reason;
      el.appendChild(reason);
    }
    if (cmd.category) {
      const cat = doc.createElement('span');
      cat.className = 'cmdk-cat';
      cat.textContent = cmd.category;
      el.appendChild(cat);
    }
    if (cmd.shortcut) {
      const key = doc.createElement('kbd');
      key.className = 'cmdk-key';
      key.textContent = cmd.shortcut;
      el.appendChild(key);
    }
    return el;
  };

  const setActive = (index, { scroll = true } = {}) => {
    const items = state.items;
    if (!items.length) { state.active = 0; state.input.removeAttribute('aria-activedescendant'); return; }
    const next = ((index % items.length) + items.length) % items.length;
    const prev = state.list.querySelector('.cmdk-item.is-active');
    if (prev) { prev.classList.remove('is-active'); prev.setAttribute('aria-selected', 'false'); }
    state.active = next;
    const el = state.list.querySelector(`#cmdk-opt-${next}`);
    if (!el) return;
    el.classList.add('is-active');
    el.setAttribute('aria-selected', 'true');
    state.input.setAttribute('aria-activedescendant', el.id);
    if (scroll && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  };

  const render = (query) => {
    const doc = state.root.ownerDocument;
    const rows = getRegistry().search(state.commands, query);
    state.list.textContent = '';
    state.list.classList.toggle('has-query', !!String(query || '').trim());
    state.items = [];
    rows.forEach((row) => {
      if (row.type === 'header') {
        const h = doc.createElement('div');
        h.className = 'cmdk-header';
        h.setAttribute('role', 'presentation');
        h.textContent = row.label;
        state.list.appendChild(h);
        return;
      }
      const el = buildRow(doc, row, state.items.length);
      state.items.push(row);
      state.list.appendChild(el);
    });
    if (!state.items.length) {
      const empty = doc.createElement('div');
      empty.className = 'cmdk-empty';
      empty.setAttribute('role', 'presentation');
      empty.textContent = 'No matching commands';
      state.list.appendChild(empty);
    }
    state.status.textContent = state.items.length ? `${state.items.length} result${state.items.length === 1 ? '' : 's'}` : 'No results';
    state.active = 0;
    setActive(0, { scroll: false });
    state.list.scrollTop = 0;
  };

  // ── running ─────────────────────────────────────────────────────────────
  const runEntry = (entry) => {
    if (!entry) return;
    const { cmd } = entry;
    if (cmd.enabled === false) {
      state.status.textContent = `${cmd.label} is unavailable${cmd.reason ? `: ${cmd.reason}` : ''}`;
      return;
    }
    // Close first so focus is back where it was before the command runs (dialogs the command opens then take it).
    close({ restoreFocus: true });
    try { getRegistry().run(cmd); } catch (err) { if (G.console) G.console.error('[CommandPalette] command failed', cmd.id, err); }
  };

  const onKeydown = (e) => {
    if (e.isComposing) return;
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive(state.active + 1); break;
      case 'ArrowUp': e.preventDefault(); setActive(state.active - 1); break;
      case 'PageDown': e.preventDefault(); setActive(Math.min(state.active + PAGE_STEP, state.items.length - 1)); break;
      case 'PageUp': e.preventDefault(); setActive(Math.max(state.active - PAGE_STEP, 0)); break;
      case 'Enter': e.preventDefault(); runEntry(state.items[state.active]); break;
      case 'Escape': e.preventDefault(); close({ restoreFocus: true }); break;
      default: break; // typing and edit keys stay in the field
    }
    // Nothing typed in the palette may reach the app's global shortcuts.
    e.stopPropagation();
  };

  const entryFromEvent = (e) => {
    const el = e.target && e.target.closest ? e.target.closest('.cmdk-item') : null;
    return el ? { el, index: Number(el.dataset.index) } : null;
  };

  // ── open / close ────────────────────────────────────────────────────────
  function open() {
    if (state.open) return true;
    const doc = G.document;
    const app = resolveApp();
    if (!doc || !doc.body || !app || !UI.CommandRegistry || !UI.CommandSources) return false;
    if (isBlocked(app)) return false;
    const ui = app.ui;
    try { if (ui && ui.setTopMenuOpen) ui.setTopMenuOpen(null, false); } catch { /* defensive */ }
    state.ctx = { app, ui, doc };
    state.restore = UI.focus && UI.focus.restoreOnReturn ? UI.focus.restoreOnReturn(doc) : (() => {
      const prev = doc.activeElement;
      return () => { if (prev && typeof prev.focus === 'function' && doc.contains(prev)) prev.focus(); };
    })();
    state.commands = getRegistry().collect(state.ctx);

    const backdrop = doc.createElement('div');
    backdrop.className = 'cmdk-backdrop';
    backdrop.innerHTML = `
      <div class="cmdk" role="dialog" aria-modal="true" aria-label="Command palette">
        <div class="cmdk-search">
          <input class="cmdk-input" type="text" role="combobox" aria-haspopup="listbox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list" aria-label="Search commands, algorithms and presets" placeholder="Search commands, algorithms, presets…" autocomplete="off" autocapitalize="off" spellcheck="false">
        </div>
        <div class="cmdk-list" id="cmdk-list" role="listbox" aria-label="Results"></div>
        <div class="cmdk-foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> run</span><span><kbd>Esc</kbd> close</span></div>
        <div class="cmdk-status" role="status" aria-live="polite"></div>
      </div>`;
    const root = backdrop.querySelector('.cmdk');
    state.backdrop = backdrop;
    state.root = root;
    state.input = backdrop.querySelector('.cmdk-input');
    state.list = backdrop.querySelector('.cmdk-list');
    state.status = backdrop.querySelector('.cmdk-status');

    state.input.addEventListener('input', () => render(state.input.value));
    root.addEventListener('keydown', onKeydown);
    state.list.addEventListener('mousemove', (e) => { const hit = entryFromEvent(e); if (hit && hit.index !== state.active) setActive(hit.index, { scroll: false }); });
    // Keep the caret in the field when a row or the scrollbar is pressed. mousedown is what blocks the focus move;
    // pointerdown is registered beside it so the pointer path (mouse, pen, touch) is the primary one.
    const keepFocus = (e) => e.preventDefault();
    state.list.addEventListener('pointerdown', keepFocus);
    state.list.addEventListener('mousedown', keepFocus);
    state.list.addEventListener('click', (e) => { const hit = entryFromEvent(e); if (hit) runEntry(state.items[hit.index]); });
    backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) close({ restoreFocus: true }); });

    doc.body.appendChild(backdrop);
    state.trap = UI.focus && UI.focus.trap ? UI.focus.trap(root) : null;
    state.open = true;
    render('');
    state.input.focus();
    return true;
  }

  function close(opts = {}) {
    if (!state.open) return false;
    const restore = state.restore;
    if (state.trap && state.trap.release) state.trap.release();
    if (state.backdrop && state.backdrop.parentNode) state.backdrop.parentNode.removeChild(state.backdrop);
    Object.assign(state, { open: false, root: null, backdrop: null, input: null, list: null, status: null, trap: null, restore: null, ctx: null, commands: [], items: [], active: 0 });
    if (opts.restoreFocus !== false && typeof restore === 'function') restore();
    return true;
  }

  const toggle = () => (state.open ? close({ restoreFocus: true }) : open());

  // Capture on window so the toggle works from inside the field and wins over the app's own handler.
  const onGlobalKeydown = (e) => {
    if (!isOpenShortcut(e)) return;
    if (state.open) { e.preventDefault(); e.stopPropagation(); close({ restoreFocus: true }); return; }
    const app = resolveApp();
    if (!app || isBlocked(app)) return;
    e.preventDefault();
    e.stopPropagation();
    open();
  };
  if (UI.CommandPalette && UI.CommandPalette._onGlobalKeydown) G.removeEventListener('keydown', UI.CommandPalette._onGlobalKeydown, true);
  G.addEventListener('keydown', onGlobalKeydown, true);

  UI.CommandPalette = {
    OPEN_SHORTCUT,
    open,
    close,
    toggle,
    isOpen: () => state.open,
    getRegistry,
    _onGlobalKeydown: onGlobalKeydown,
  };
})();
