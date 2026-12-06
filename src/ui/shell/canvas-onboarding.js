/**
 * Vectura Studio - empty-canvas onboarding (wave 2, workflow lane).
 *
 * An empty sheet offers four starting actions (Start from algorithm, Import, Draw, Write). Once a drawing tool is
 * chosen and the sheet is still empty, the card collapses to a pill that spells out the exact
 * gesture for that tool (text comes from `Vectura.HINTS`, the same copy as the status bar).
 *
 * It stays out of the way of the Start Page (`html[data-start-page]`) and the guided tour
 * (`#tutorial-popover[aria-hidden="false"]`), and disappears as soon as the document has a layer.
 * All copy and the action list live in `src/config/onboarding.js`.
 *
 * Public API (window.Vectura.UI.CanvasOnboarding):
 *   gestureText(toolKey, mode)  -> string ('' when the tool has no hint)
 *   resolveToolKey(renderer)    -> hint key ('pen' resolves to pen-<mode>)
 *   refresh()                   -> synchronous update pass
 *   start() / stop()
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.ONBOARDING || { actions: [], strings: {}, idleTools: [], pollMs: 250 };
  const str = (key) => (cfg().strings || {})[key] || '';

  const ICONS = {
    draw: '<path d="M3 17c3-9 6-9 8-4s5 4 10-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    write: '<path d="M5 5h14M12 5v14M9.5 19h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    import: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    /* w3-start-algo */
    algorithm: '<path d="M3 8c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    /* end w3-start-algo */
  };

  // pen and scissor hints are mode aware, exactly like hint-bar.js.
  const resolveToolKey = (renderer) => {
    const tool = (renderer && renderer.activeTool) || 'select';
    if (tool === 'pen') return `pen-${renderer.penMode || 'draw'}`;
    if (tool === 'scissor') return `scissor-${renderer.scissorMode || 'line'}`;
    return tool;
  };

  const inputMode = () => {
    const body = G.document && G.document.body;
    if (!body) return 'mouse';
    if (body.dataset && body.dataset.lastInput) return body.dataset.lastInput;
    return body.classList.contains('touch-ui') ? 'touch' : 'mouse';
  };

  const hintEntry = (key, mode) => {
    const hints = Vectura.HINTS || {};
    const mouse = (hints.tools || {})[key];
    if (mode !== 'touch') return mouse;
    return (hints.touchTools || {})[key] || mouse;
  };

  const gestureText = (key, mode = 'mouse') => {
    const entry = hintEntry(key, mode);
    if (!entry || !Array.isArray(entry.hint)) return '';
    return entry.hint
      .map((s) => `${s.key || ''}${s.text ? ` ${s.text}` : ''}`.trim())
      .filter(Boolean)
      .join(str('pillSeparator') || ' | ');
  };

  const toolName = (key) => {
    const entry = ((Vectura.HINTS || {}).tools || {})[key];
    return (entry && entry.name) || '';
  };

  const state = { timer: 0, root: null, card: null, pill: null, kind: null, sig: null };

  const getApp = () => G.app || null;

  const startPageOpen = () => {
    const d = G.document;
    return Boolean(d && d.documentElement && d.documentElement.dataset && d.documentElement.dataset.startPage);
  };
  const tourOpen = () => {
    const d = G.document;
    const el = d && d.getElementById('tutorial-popover');
    return Boolean(el && el.getAttribute('aria-hidden') === 'false');
  };

  const isSheetEmpty = (app) => {
    const layers = app && app.engine && app.engine.layers;
    return Array.isArray(layers) && layers.length === 0;
  };

  // Decide what to show: 'card', 'pill' or null. Pure given its inputs (unit tested).
  const decide = ({ empty, startPage, tour, tool }) => {
    if (!empty || startPage || tour) return null;
    return cfg().idleTools.indexOf(tool) === -1 ? 'pill' : 'card';
  };

  /* w3-start-algo: "Start from algorithm" reuses the Add Layer algorithm list (#lvl-algo-submenu, built and
     wired in src/ui/shortcuts.js). Its own click handler adds the layer (history, selection, toast), so a pick
     here is exactly Layers > Add Layer > Algorithm Layer. This code only places the list under the button,
     adds keyboard and outside-press dismissal, and tidies up afterwards. */
  const picker = { menu: null, anchor: null, offs: [] };
  const closeAlgorithmPicker = ({ restoreFocus = false } = {}) => {
    const { menu, anchor } = picker;
    if (!menu) return;
    picker.offs.splice(0).forEach((off) => off());
    menu.style.display = 'none';
    menu.style.maxHeight = '';
    delete menu.dataset.startAlgo;
    menu.removeAttribute('aria-label');
    if (anchor) {
      anchor.setAttribute('aria-expanded', 'false');
      if (restoreFocus && anchor.isConnected) anchor.focus();
    }
    picker.menu = null;
    picker.anchor = null;
    refresh();
  };
  const openAlgorithmPicker = (anchor) => {
    const d = G.document;
    const menu = d && d.getElementById('lvl-algo-submenu');
    if (!menu) return;
    if (picker.menu) { closeAlgorithmPicker(); return; }
    picker.menu = menu;
    picker.anchor = anchor;
    menu.dataset.startAlgo = 'open';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', str('algorithmPickerLabel'));
    const items = () => Array.from(menu.querySelectorAll('.lvl-algo-sub-item'));
    items().forEach((it) => { it.setAttribute('role', 'menuitem'); it.tabIndex = -1; });
    if (anchor) anchor.setAttribute('aria-expanded', 'true');

    // Place it under the button (above when there is more room there), clamped to the viewport.
    menu.style.display = 'block';
    const PAD = 8;
    const vw = G.innerWidth;
    const vh = G.innerHeight;
    const r = anchor ? anchor.getBoundingClientRect() : { left: vw / 2, right: vw / 2, top: vh / 2, bottom: vh / 2, width: 0 };
    const below = vh - r.bottom - PAD * 2;
    const above = r.top - PAD * 2;
    const room = Math.max(120, below >= 240 || below >= above ? below : above);
    menu.style.maxHeight = `${Math.floor(room)}px`;
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const left = Math.max(PAD, Math.min(vw - mw - PAD, r.left + (r.width - mw) / 2));
    const top = (below >= 240 || below >= above) ? r.bottom + PAD / 2 : Math.max(PAD, r.top - mh - PAD / 2);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    const first = items()[0];
    if (first) first.focus({ preventScroll: true });

    const on = (target, evt, fn, opts) => {
      target.addEventListener(evt, fn, opts);
      picker.offs.push(() => target.removeEventListener(evt, fn, opts));
    };
    // A pick: shortcuts.js has already added the layer and hidden the list; finish the close here.
    on(menu, 'click', (e) => { if (e.target.closest('.lvl-algo-sub-item')) closeAlgorithmPicker(); });
    on(menu, 'keydown', (e) => {
      const list = items();
      const i = list.indexOf(d.activeElement);
      const move = (n) => { const t = list[(n + list.length) % list.length]; if (t) t.focus(); };
      if (e.key === 'ArrowDown') move(i + 1);
      else if (e.key === 'ArrowUp') move(i < 0 ? -1 : i - 1);
      else if (e.key === 'Home') move(0);
      else if (e.key === 'End') move(-1);
      else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) list[i].click();
      else if (e.key === 'Escape') closeAlgorithmPicker({ restoreFocus: true });
      else if (e.key === 'Tab') { closeAlgorithmPicker({ restoreFocus: true }); return; }
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    // Cancel: Escape anywhere, or a press outside the list and the button (pointerdown so a pan cancels too).
    on(d, 'keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAlgorithmPicker({ restoreFocus: true }); }
    }, true);
    on(d, 'pointerdown', (e) => {
      const t = e.target;
      if (t && (menu.contains(t) || (anchor && anchor.contains(t)))) return;
      closeAlgorithmPicker();
    }, true);
  };
  /* end w3-start-algo */

  const runAction = (action, btn) => {
    const app = getApp();
    if (!app || !app.ui) return;
    /* w3-start-algo */
    if (action.picker === 'algorithm') { openAlgorithmPicker(btn); return; }
    /* end w3-start-algo */
    if (action.tool) {
      if (action.penMode && typeof app.ui.setPenMode === 'function') app.ui.setPenMode(action.penMode);
      if (typeof app.ui.setActiveTool === 'function') app.ui.setActiveTool(action.tool);
    } else if (action.action) {
      if (typeof app.ui.triggerTopMenuAction === 'function') app.ui.triggerTopMenuAction(action.action);
      else {
        const btn = G.document.getElementById(action.action);
        if (btn) btn.click();
      }
    }
    refresh();
  };

  const ensureRoot = () => {
    const d = G.document;
    if (!d) return null;
    const host = d.getElementById('viewport-container');
    if (!host) return null;
    if (state.root && state.root.isConnected) return state.root;
    const root = d.createElement('div');
    root.id = 'canvas-onboarding';
    root.className = 'canvas-onboarding';
    root.hidden = true;
    host.appendChild(root);
    state.root = root;
    state.card = null;
    state.pill = null;
    state.kind = null;
    return root;
  };

  const buildCard = (root) => {
    const d = G.document;
    const card = d.createElement('div');
    card.className = 'canvas-onboarding-card';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', str('regionLabel'));
    const title = d.createElement('div');
    title.className = 'canvas-onboarding-title';
    title.textContent = str('title');
    const sub = d.createElement('div');
    sub.className = 'canvas-onboarding-sub';
    sub.textContent = str('subtitle');
    const row = d.createElement('div');
    row.className = 'canvas-onboarding-actions';
    cfg().actions.forEach((action) => {
      const btn = d.createElement('button');
      btn.type = 'button';
      btn.className = 'canvas-onboarding-action';
      btn.dataset.onboardingAction = action.id;
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${ICONS[action.id] || ''}</svg>`
        + '<span class="canvas-onboarding-action-label"></span><span class="canvas-onboarding-action-desc"></span>';
      btn.querySelector('.canvas-onboarding-action-label').textContent = action.label;
      btn.querySelector('.canvas-onboarding-action-desc').textContent = action.description || '';
      if (action.picker) { btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); } // w3-start-algo
      btn.addEventListener('click', () => runAction(action, btn));
      row.appendChild(btn);
    });
    card.appendChild(title);
    card.appendChild(sub);
    card.appendChild(row);
    root.appendChild(card);
    return card;
  };

  const buildPill = (root) => {
    const d = G.document;
    const pill = d.createElement('div');
    pill.className = 'canvas-onboarding-pill';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-label', str('pillLabel'));
    const name = d.createElement('strong');
    name.className = 'canvas-onboarding-pill-tool';
    const text = d.createElement('span');
    text.className = 'canvas-onboarding-pill-text';
    pill.appendChild(name);
    pill.appendChild(text);
    root.appendChild(pill);
    return pill;
  };

  const refresh = () => {
    const app = getApp();
    const root = ensureRoot();
    if (!root || !app || !app.renderer) return null;
    const tool = app.renderer.activeTool || 'select';
    const kind = decide({
      empty: isSheetEmpty(app), startPage: startPageOpen(), tour: tourOpen(), tool,
    });
    if (kind === null) {
      if (picker.menu) closeAlgorithmPicker(); // w3-start-algo: the card is going away, so is its list
      if (!root.hidden) root.hidden = true;
      state.kind = null;
      state.sig = null;
      return null;
    }
    if (kind === 'card') {
      if (!state.card || !state.card.isConnected) state.card = buildCard(root);
      state.card.hidden = false;
      if (state.pill) state.pill.hidden = true;
    } else {
      if (!state.pill || !state.pill.isConnected) state.pill = buildPill(root);
      const key = resolveToolKey(app.renderer);
      const mode = inputMode();
      const sig = `${key}|${mode}`;
      if (sig !== state.sig) {
        state.sig = sig;
        const name = toolName(key) || toolName(tool);
        state.pill.querySelector('.canvas-onboarding-pill-tool').textContent = name
          ? str('pillToolLabel').replace('{tool}', name) : '';
        state.pill.querySelector('.canvas-onboarding-pill-text').textContent = gestureText(key, mode);
      }
      state.pill.hidden = false;
      if (state.card) state.card.hidden = true;
    }
    root.hidden = false;
    root.dataset.kind = kind;
    state.kind = kind;
    return kind;
  };

  const start = () => {
    if (state.timer) return;
    state.timer = G.setInterval(refresh, Math.max(100, cfg().pollMs || 250));
    refresh();
  };
  const stop = () => {
    if (state.timer) G.clearInterval(state.timer);
    state.timer = 0;
    if (state.root) state.root.hidden = true;
  };

  UI.CanvasOnboarding = {
    gestureText, resolveToolKey, decide, refresh, start, stop, _state: state,
    openAlgorithmPicker, closeAlgorithmPicker, // w3-start-algo
  };

  if (G.document && typeof G.addEventListener === 'function') {
    const boot = () => start();
    if (G.document.readyState === 'complete') boot();
    else G.addEventListener('load', boot, { once: true });
    G.document.addEventListener('vectura:tool-changed', refresh);
    G.addEventListener('vectura:start-page-hidden', refresh);
  }
})();
