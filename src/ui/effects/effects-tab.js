/*
 * Vectura Studio - Effects tab (layer-effects 2A, spec 4.1-4.3, 10.2, 11.1-11.3).
 *
 * The left pane gets two tabs at layer level, "Algorithm | Effects (N)". The Effects tab holds the
 * Mirror-style stack of the active layer's effects (grip, live thumbnail, category dot and icon, name,
 * summary, eye, lock, trash), "+ Add effect", and the "Editing <effect>" panel (effect-editor.js).
 *
 *   UI.EffectsTab.installOn(proto)    wraps proto.buildControls so every rebuild re-syncs the tabs
 *   UI.EffectsTab.sync(ui)            re-render for the active layer
 *   UI.EffectsTab.show(ui, 'algorithm' | 'effects')
 *   UI.EffectsTab.get(ui)             the per-UI controller
 *
 * Tab rules (spec 11.1): groups open on Effects and their Algorithm tab is disabled. Shape and text
 * layers open on their first tab (Path, Text), which holds their transform and source controls; Effects
 * is one click away. Algorithm layers keep the tab the person last chose. Changing a
 * layer's algorithm keeps its effects (they live on the layer, not in params). Legacy Mirror and Morph
 * modifier layers and 3D scene trees show no tabs and keep their own panels.
 *
 * Every mutation goes through ui.effects (undo, toasts, events). Reorder is a pointer drag of the whole
 * row header with a mouse or pen (a touch drag starts from the grip, so the pane can still scroll) and
 * Alt+Up / Alt+Down from the keyboard.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const COPY = {
    algorithm: 'Algorithm',
    effects: 'Effects',
    noAlgorithm: 'This layer has no algorithm',
    path: 'Path',
    text: 'Text',
    add: 'Add effect',
    stack: 'Effects',
    empty: 'No effects yet. Add one to reshape what this layer draws.',
    multi: '{n} selected. Showing {name}. Effect menu commands apply to all {n}.',
    rowLabel: '{name}, effect {i} of {n}',
    live: 'Effect announcements',
    moreActions: 'More effect actions',
    addMenu: 'Add effect',
    unavailable: 'Effects aren’t available here.',
  };
  const DRAG = { thresholdPx: 4, edgePx: 28, minSpeed: 2, maxSpeed: 10, flashMs: 600 };

  const fmt = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_m, k) => (vars[k] != null ? vars[k] : ''));
  const T = () => Vectura.EFFECTS_UI || {};
  // Dimming notices come from EFFECTS_UI.notices (same text the Layers rows and menus use).
  const NOTICE = () => T().notices || {};
  const cssEsc = (v) => ((window.CSS && window.CSS.escape) ? window.CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));
  const getEl = (id) => document.getElementById(id);

  /* ------------------------------------------------------------------ controller */
  class Controller {
    constructor(ui) {
      this.ui = ui;
      this.tab = 'algorithm';
      this.pref = 'algorithm';
      this.layerId = null;
      this.kind = null;
      this.active = false; // tabs are showing
      this.editor = null;
      this.lastIndex = 0;
      this.drag = null;
      this.menu = null;
      this._bound = false;
      this._suppressClick = false;
    }

    get cmds() { return this.ui.effects; }
    get app() { return this.ui.app; }
    get engine() { return this.app && this.app.engine; }

    /* ---------- wiring ---------- */
    bindOnce() {
      if (this._bound) return;
      this._bound = true;
      this._on = (type, fn) => window.addEventListener(type, fn);
      this._on('vectura:effects-changed', (e) => this.onChanged(e.detail || {}));
      this._on('vectura:effect-live', (e) => this.syncEditor(e.detail || {}));
      this._on('vectura:effects-hidden', () => { if (this.active && this.tab === 'effects') this.render(); });
      this._on('vectura:effect-focus', (e) => this.onFocus(e.detail || {}));
      this._on('vectura:effect-select', (e) => this.onSelect(e.detail || {}));
      // A freshly created algorithm layer opens on the Algorithm tab whatever tab was remembered;
      // only switching between existing layers keeps the remembered tab.
      const eng = this.engine;
      if (eng && typeof eng.addLayer === 'function' && !eng.addLayer.__fxFresh) {
        const orig = eng.addLayer;
        const self = this;
        const wrapped = function addLayerFresh(...args) {
          const id = orig.apply(this, args);
          self.freshLayerId = id;
          return id;
        };
        wrapped.__fxFresh = true;
        eng.addLayer = wrapped;
      }
    }

    tabsEl() { return getEl('left-tabs'); }
    panelEl() { return getEl('left-section-effects'); }
    sectionsEl() { return document.querySelector('.left-panel-sections'); }

    /* ---------- layer classification ---------- */
    layer() {
      const eng = this.engine;
      return eng && eng.getActiveLayer ? eng.getActiveLayer() : null;
    }

    classify(layer) {
      if (!layer) return null;
      try { if (this.ui.isModifierLayer && this.ui.isModifierLayer(layer)) return null; } catch (_e) { /* ignore */ }
      try {
        const t = this.cmds.targets([layer.id]);
        if (t.unsupported && t.unsupported.length) return null;
      } catch (_e) { return null; }
      if (layer.isGroup) return 'group';
      if (layer.type === 'shape') return 'path';
      if (layer.type === 'text') return 'text';
      return 'algo';
    }

    /* ---------- sync (called after every buildControls) ---------- */
    sync() {
      this.bindOnce();
      const layer = this.layer();
      const kind = this.classify(layer);
      const tabs = this.tabsEl();
      const panel = this.panelEl();
      if (!tabs || !panel) return;
      if (!kind) {
        this.active = false;
        this.kind = null;
        this.layerId = layer ? layer.id : null;
        tabs.hidden = true;
        panel.hidden = true;
        this.destroyEditor();
        const sections = this.sectionsEl();
        if (sections && layer) sections.style.display = '';
        return;
      }
      const changed = layer.id !== this.layerId || kind !== this.kind;
      this.layerId = layer.id;
      this.kind = kind;
      this.active = true;
      const fresh = changed && kind === 'algo' && layer.id === this.freshLayerId;
      if (changed) this.tab = kind === 'group' ? 'effects' : kind === 'algo' ? (fresh ? 'algorithm' : this.pref) : 'algorithm';
      if (fresh) this.freshLayerId = null;
      if (kind === 'group') this.tab = 'effects';
      this.applyTab();
    }

    // Visibility of the tab strip, the effects panel and the legacy sections.
    applyTab() {
      const layer = this.layer();
      if (!layer || !this.active) return;
      const tabs = this.tabsEl();
      const panel = this.panelEl();
      const sections = this.sectionsEl();
      const effectsOn = this.tab === 'effects';
      tabs.hidden = false;
      this.renderTabs(layer);
      panel.hidden = !effectsOn;
      if (sections) {
        // Groups keep whatever their own panel left visible (Pathfinder); other layers swap the
        // sections out while Effects is showing.
        if (this.kind === 'group') sections.style.display = '';
        else sections.style.display = effectsOn ? 'none' : '';
      }
      if (effectsOn) this.render();
      else this.destroyEditor();
    }

    algorithmLabel() {
      if (this.kind === 'group') return COPY.algorithm;
      // Shape and text layers (an expanded layer is a shape) have no algorithm: their first tab is Path / Text.
      if (this.kind === 'path') return COPY.path;
      if (this.kind === 'text') return COPY.text;
      const t = getEl('left-section-primary-title');
      const txt = t && t.textContent ? t.textContent.trim() : '';
      return txt || COPY.algorithm;
    }

    renderTabs(layer) {
      const tabs = this.tabsEl();
      const n = (layer.effects || []).length;
      const noAlgo = this.kind === 'group';
      const algoLabel = this.algorithmLabel();
      const effLabel = n ? `${COPY.effects} (${n})` : COPY.effects;
      const sig = [this.tab, noAlgo, algoLabel, effLabel].join('|');
      if (tabs.dataset.fxSig === sig && tabs.childElementCount) return;
      tabs.dataset.fxSig = sig;
      tabs.className = 'left-tabs fx-tabs';
      tabs.innerHTML = `<button type="button" role="tab" id="fx-tab-algorithm" class="fx-tab-btn${this.tab === 'algorithm' ? ' active' : ''}" data-fx-tab="algorithm" aria-selected="${this.tab === 'algorithm'}" aria-controls="left-panel-content"${noAlgo ? ` aria-disabled="true" title="${esc(COPY.noAlgorithm)}"` : ''} tabindex="${this.tab === 'algorithm' ? 0 : -1}">${esc(algoLabel)}</button>`
        + `<button type="button" role="tab" id="fx-tab-effects" class="fx-tab-btn${this.tab === 'effects' ? ' active' : ''}" data-fx-tab="effects" aria-selected="${this.tab === 'effects'}" aria-controls="left-section-effects" tabindex="${this.tab === 'effects' ? 0 : -1}">${esc(COPY.effects)}${n ? ` <span class="fx-tab-count" data-fx-count>(${n})</span>` : ''}</button>`;
      tabs.querySelectorAll('[data-fx-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          if (b.getAttribute('aria-disabled') === 'true') return;
          this.setTab(b.dataset.fxTab, { user: true });
        });
        b.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
          const order = Array.from(tabs.querySelectorAll('[data-fx-tab]')).filter((x) => x.getAttribute('aria-disabled') !== 'true');
          const i = order.indexOf(b);
          const next = e.key === 'Home' ? order[0] : e.key === 'End' ? order[order.length - 1] : order[(i + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length];
          if (next) { e.preventDefault(); e.stopPropagation(); this.setTab(next.dataset.fxTab, { user: true }); const nb = tabs.querySelector(`[data-fx-tab="${next.dataset.fxTab}"]`); if (nb) nb.focus(); }
        });
      });
    }

    setTab(tab, { user = false } = {}) {
      if (!this.active) return;
      if (this.kind === 'group') tab = 'effects';
      if (tab !== 'algorithm' && tab !== 'effects') return;
      this.tab = tab;
      if (user && this.kind === 'algo') this.pref = tab;
      const tabs = this.tabsEl();
      if (tabs) tabs.dataset.fxSig = '';
      this.applyTab();
      // The canvas guides follow the tab (hidden on the Algorithm tab).
      try { window.dispatchEvent(new CustomEvent('vectura:effect-tab', { detail: { tab } })); } catch (_e) { /* ignore */ }
    }

    /* ---------- events ---------- */
    onChanged(d) {
      if (!this.active) return;
      const layer = this.layer();
      if (!layer) return;
      const ids = d.ownerIds || [];
      if (ids.length && !ids.includes(layer.id)) return;
      const tabs = this.tabsEl();
      if (tabs) { tabs.dataset.fxSig = ''; this.renderTabs(layer); }
      if (this.tab !== 'effects') return;
      if (d.reason === 'params') { this.patchRows(layer); this.syncEditor({ ownerId: layer.id }); return; }
      this.render();
    }

    onFocus(d) {
      if (!this.active || !d.ownerId) return;
      const layer = this.layer();
      if (!layer || layer.id !== d.ownerId) return;
      if (this.tab !== 'effects') this.setTab('effects', { user: this.kind === 'algo' });
      this.select(d.effectId);
      const panel = this.panelEl();
      const row = panel && panel.querySelector(`.vx-row[data-vx-id="${cssEsc(d.effectId || '')}"]`);
      if (row) {
        try { row.scrollIntoView({ block: 'nearest' }); } catch (_e) { /* ignore */ }
        if (d.flash) {
          row.classList.add('is-flash');
          setTimeout(() => row.classList.remove('is-flash'), DRAG.flashMs);
        }
      }
    }

    onSelect(d) {
      if (!this.active || this.tab !== 'effects') return;
      const layer = this.layer();
      if (!layer || layer.id !== d.ownerId) return;
      this.select(d.effectId, { silent: true });
    }

    /* ---------- selection ---------- */
    selectedId(layer) {
      const list = layer.effects || [];
      if (!list.length) return null;
      const want = this.cmds.state && this.cmds.state.selected ? this.cmds.state.selected.get(layer.id) : null;
      if (want && list.some((e) => e.id === want)) return want;
      return list[Math.min(this.lastIndex, list.length - 1)].id;
    }

    select(effectId, { silent = false } = {}) {
      const layer = this.layer();
      if (!layer) return;
      const list = layer.effects || [];
      const idx = list.findIndex((e) => e.id === effectId);
      if (idx < 0) return;
      this.lastIndex = idx;
      const cur = this.cmds.state.selected.get(layer.id);
      if (!silent && cur !== effectId) this.cmds.select(layer.id, effectId);
      const panel = this.panelEl();
      if (!panel) return;
      const shown = panel.dataset.fxSelected;
      panel.querySelectorAll('.vx-row').forEach((r) => {
        const on = r.dataset.vxId === effectId;
        r.classList.toggle('is-selected', on);
        r.setAttribute('aria-current', on ? 'true' : 'false');
      });
      if (shown !== effectId) { panel.dataset.fxSelected = effectId; this.mountEditor(layer, effectId); }
    }

    /* ---------- rendering ---------- */
    destroyEditor() {
      if (this.editor && this.editor.destroy) { try { this.editor.destroy(); } catch (_e) { /* ignore */ } }
      this.editor = null;
    }

    focusedEffectId(panel) {
      const a = document.activeElement;
      const row = a && a.closest ? a.closest('.vx-row') : null;
      return row && panel.contains(row) ? row.dataset.vxId : null;
    }

    catOf(effect) {
      const def = Vectura.Effects && Vectura.Effects.get ? Vectura.Effects.get(effect.type) : null;
      const id = (def && def.category) || 'extra';
      return (UI.FxCategories && UI.FxCategories[id]) || { id, label: id, color: 'var(--ui-accent)', icon: () => '' };
    }

    summaryOf(effect) {
      try {
        const def = Vectura.Effects.get(effect.type);
        if (def && typeof def.summary === 'function') return def.summary(effect.params || {}) || '';
      } catch (_e) { /* ignore */ }
      return '';
    }

    nameOf(effect) { return T().typeName ? T().typeName(effect) : String(effect.type); }

    rowHtml(layer, effect, i, n, selId) {
      const cat = this.catOf(effect);
      const thumb = (UI.EffectThumb && UI.EffectThumb.forOwner(layer, effect)) || '';
      return UI.StackRow.html({
        id: effect.id,
        name: this.nameOf(effect),
        summary: this.summaryOf(effect),
        color: cat.color,
        catIcon: cat.icon(),
        thumbSvg: thumb || `<span class="fx-thumb-glyph" style="color:${esc(cat.color)}">${cat.icon()}</span>`,
        enabled: effect.enabled !== false,
        locked: !!effect.locked,
        selected: effect.id === selId,
        draggable: false,
        keyscope: true,
        index: i,
        total: n,
        menu: true,
        noun: 'effect',
        idAttr: 'data-fx',
      });
    }

    render() {
      const layer = this.layer();
      const panel = this.panelEl();
      if (!layer || !panel || !this.active) return;
      const keepFocus = this.focusedEffectId(panel);
      const scroller = getEl('left-panel-content');
      const scrollTop = scroller ? scroller.scrollTop : 0;
      this.cancelDrag();
      this.closeMenu();
      this.destroyEditor();
      const list = layer.effects || [];
      const n = list.length;
      const selId = this.selectedId(layer);
      if (n && selId) { const k = list.findIndex((e) => e.id === selId); if (k >= 0) this.lastIndex = k; }
      const rows = list.map((e, i) => this.rowHtml(layer, e, i, n, selId)).join('');

      let banners = '';
      const allHidden = !!(this.cmds && this.cmds.state && this.cmds.state.hidden);
      if (n && allHidden) {
        banners += `<div class="fx-banner fx-banner-off" role="status" data-fx-banner="all"><span>${esc(NOTICE().allHidden)} · </span><button type="button" class="fx-banner-btn" data-act="show-all">${esc(NOTICE().show)}</button></div>`;
      } else if (n && layer.effectsEnabled === false) {
        banners += `<div class="fx-banner fx-banner-off" role="status" data-fx-banner="off"><span>${esc(NOTICE().masterOff)} · </span><button type="button" class="fx-banner-btn" data-act="show-master">${esc(NOTICE().show)}</button></div>`;
      }
      const sel = this.app && this.app.renderer && this.app.renderer.selectedLayerIds;
      if (sel && sel.size > 1) {
        banners += `<div class="fx-banner fx-banner-multi" role="status" data-fx-banner="multi">${esc(fmt(COPY.multi, { n: sel.size, name: layer.name }))}</div>`;
      }

      panel.innerHTML = `<div class="fx-tab vx-root${allHidden || layer.effectsEnabled === false ? ' is-fx-hidden' : ''}">${banners}`
        + UI.StackRow.stackHtml({ id: 'fx-stack', label: COPY.stack, count: n, rowsHtml: rows, addLabel: COPY.add })
        + (n ? '' : `<div class="fx-empty-note" data-fx-empty>${esc(COPY.empty)}</div>`)
        + '<section class="fx-editor-host" data-fx-editor-host></section>'
        + `<div id="fx-live" class="fx-live" aria-live="polite" role="status" aria-label="${esc(COPY.live)}"></div></div>`;
      panel.dataset.fxSelected = '';
      panel.dataset.fxOwner = layer.id;

      this.decorateRows(panel, list);
      this.bindPanel(panel, layer);
      if (selId) { panel.dataset.fxSelected = selId; this.mountEditor(layer, selId); } else {
        const host = panel.querySelector('[data-fx-editor-host]');
        if (host) host.hidden = true;
      }
      if (scroller) scroller.scrollTop = scrollTop;
      if (keepFocus) {
        const row = panel.querySelector(`.vx-row[data-vx-id="${cssEsc(keepFocus)}"]`);
        if (row) row.focus({ preventScroll: true });
      }
    }

    decorateRows(panel, list) {
      const n = list.length;
      panel.querySelectorAll('.vx-row').forEach((row, i) => {
        const e = list[i];
        if (!e) return;
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', fmt(COPY.rowLabel, { name: this.nameOf(e), i: i + 1, n }));
        row.dataset.fxType = e.type;
        const nameLine = row.querySelector('.vx-row-name');
        if (nameLine && !nameLine.querySelector('.fx-row-num')) {
          const num = document.createElement('span');
          num.className = 'fx-row-num';
          num.textContent = String(i + 1);
          nameLine.insertBefore(num, nameLine.firstChild);
        }
        // Touch: lock folds into the row's more-menu so the four actions fit one line (P2-9).
        if (document.body.classList.contains('touch-ui')) {
          const lk = row.querySelector('[data-act="lock"]');
          if (lk) lk.style.display = 'none';
        }
        const grip = row.querySelector('.vx-row-grip');
        if (grip) { grip.setAttribute('tabindex', '-1'); grip.setAttribute('aria-hidden', 'true'); }
      });
    }

    // In-place refresh for slider drags and discrete param edits: summaries and thumbnails only.
    patchRows(layer) {
      const panel = this.panelEl();
      if (!panel) return;
      const list = layer.effects || [];
      list.forEach((e) => {
        const row = panel.querySelector(`.vx-row[data-vx-id="${cssEsc(e.id)}"]`);
        if (!row) return;
        const sm = row.querySelector('.vx-row-summary');
        const text = this.summaryOf(e);
        if (sm && sm.textContent !== text) sm.textContent = text;
        const th = UI.EffectThumb && UI.EffectThumb.forOwner(layer, e);
        const box = row.querySelector('.vx-row-thumb');
        if (th && box) box.innerHTML = th;
      });
    }

    // Follow the model in the open editor without rebuilding it (canvas handle drags, preview ticks).
    syncEditor(d) {
      if (!this.active || this.tab !== 'effects' || !this.editor || !this.editor.sync) return;
      const layer = this.layer();
      if (!layer || (d.ownerId && d.ownerId !== layer.id)) return;
      try { this.editor.sync(); } catch (_e) { /* ignore */ }
    }

    mountEditor(layer, effectId) {
      const panel = this.panelEl();
      const host = panel && panel.querySelector('[data-fx-editor-host]');
      this.destroyEditor();
      if (!host) return;
      host.hidden = false;
      host.innerHTML = '';
      if (!UI.EffectEditor) return;
      this.editor = UI.EffectEditor.mount(host, { ui: this.ui, ownerId: layer.id, effectId });
    }

    live(msg) {
      const el = getEl('fx-live');
      if (!el) return;
      el.textContent = '';
      setTimeout(() => { el.textContent = msg || ''; }, 20);
    }

    /* ---------- row + panel behavior ---------- */
    bindPanel(panel, layer) {
      const ownerId = layer.id;
      const root = panel.querySelector('.fx-tab');
      const stack = panel.querySelector('.vx-stack-list');
      if (!root || !stack) return;

      const showAll = panel.querySelector('[data-act="show-all"]');
      if (showAll) showAll.addEventListener('click', () => this.cmds.run('hide-all', { on: false }));
      const show = panel.querySelector('[data-act="show-master"]');
      if (show) show.addEventListener('click', () => this.cmds.run('toggle-master', { ownerIds: [ownerId], on: true }));

      const add = stack.querySelector('.vx-stack-add');
      if (add) {
        add.setAttribute('aria-haspopup', 'menu');
        add.addEventListener('click', (e) => { e.stopPropagation(); this.openAddMenu(add, ownerId); });
      }

      // The grip and thumbnail are labelled buttons, so the touch tooltip would claim the single shared hold
      // recogniser first. Opt them out so a hold anywhere on the card opens the card menu.
      stack.querySelectorAll('.vx-row-grip, .vx-row-thumb').forEach((b) => b.setAttribute('data-no-hold-tip', ''));
      if (UI.TouchHold && typeof UI.TouchHold.bind === 'function') {
        UI.TouchHold.bind(stack, {
          selector: '.vx-row',
          pointerTypes: ['touch', 'pen'],
          resolve: (t, e) => {
            if (e && e.target && e.target.closest && e.target.closest('[data-act], input, select, textarea')) return null;
            return { key: t.dataset.vxId, anchorEl: t };
          },
          // A hold may start anywhere on the card (grip and thumbnail too); an active grip drag wins.
          shouldYield: () => !!(this.drag && this.drag.lifted),
          onFire: ({ x, y, key }) => this.openEffectMenu(ownerId, key, { x, y }, 'touch'),
        });
      }

      stack.querySelectorAll('.vx-row').forEach((row) => {
        const id = row.dataset.vxId;
        row.addEventListener('click', (e) => {
          if (this._suppressClick) return;
          const act = e.target.closest('[data-act]');
          if (act && row.contains(act)) {
            e.stopPropagation();
            const a = act.dataset.act;
            if (a === 'toggle') this.cmds.run('toggle', { ownerId, effectId: id });
            else if (a === 'lock') this.cmds.run('toggle-lock', { ownerId, effectId: id });
            else if (a === 'delete') this.removeEffect(ownerId, id, row);
            else if (a === 'menu') this.openEffectMenu(ownerId, id, act);
            return;
          }
          if (e.target.closest('.vx-row-grip')) return;
          this.select(id);
        });
        row.addEventListener('contextmenu', (e) => {
          if (e.target.closest('input,textarea,select')) return;
          e.preventDefault();
          if (UI.TouchHold && UI.TouchHold.isSuppressingContextMenu && UI.TouchHold.isSuppressingContextMenu()) return;
          if (this.drag) return;
          this.openEffectMenu(ownerId, id, { x: e.clientX, y: e.clientY }, 'mouse');
        });
        row.addEventListener('keydown', (e) => this.onRowKey(e, row, ownerId, id));
        row.addEventListener('pointerdown', (e) => this.onRowPointerDown(e, row, ownerId, id));
        // touch-alt: TUX-044 via onRowPointerDown - the row grip reorders by finger; native HTML5 drag is switched off
        row.addEventListener('dragstart', (e) => e.preventDefault());
      });
    }

    removeEffect(ownerId, id, row) {
      const rows = Array.from(row.parentElement.querySelectorAll('.vx-row'));
      const i = rows.indexOf(row);
      const res = this.cmds.run('remove', { ownerId, effectId: id });
      if (res && res.ok !== false) {
        // Focus the neighbor that took its place (the stack re-rendered).
        const panel = this.panelEl();
        const after = panel && panel.querySelectorAll('.vx-row');
        const next = after && (after[Math.min(i, after.length - 1)]);
        if (next) next.focus({ preventScroll: true });
        else { const add = panel && panel.querySelector('.vx-stack-add'); if (add) add.focus(); }
      }
    }

    openEffectMenu(ownerId, effectId, anchor, source = 'mouse') {
      const L = UI.Menus && UI.Menus.LayerContext;
      if (L && typeof L.openForTarget === 'function') {
        try { L.openForTarget(this.ui, { kind: 'effectCard', ownerId, effectId }, anchor, { source }); } catch (err) { console.error(err); }
      }
    }

    onRowKey(e, row, ownerId, id) {
      if (e.target !== row) return;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      const alt = e.altKey && !e.ctrlKey && !e.metaKey;
      if (alt && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        stop();
        const res = this.cmds.run('reorder', { ownerId, effectId: id, delta: e.key === 'ArrowUp' ? -1 : 1 });
        if (res && res.ok !== false && res.moved !== false) {
          const panel = this.panelEl();
          const moved = panel && panel.querySelector(`.vx-row[data-vx-id="${cssEsc(id)}"]`);
          if (moved) moved.focus({ preventScroll: false });
          if (this.cmds.lastAnnouncement) this.live(this.cmds.lastAnnouncement);
        }
        return;
      }
      if (e.key === 'Enter') { stop(); this.select(id); return; }
      if (e.key === ' ' || e.key === 'Spacebar') { stop(); this.cmds.run('toggle', { ownerId, effectId: id }); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        stop();
        const rows = Array.from(row.parentElement.querySelectorAll('.vx-row'));
        const next = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) next.focus();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { stop(); this.removeEffect(ownerId, id, row); return; }
      if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
        stop();
        this.openEffectMenu(ownerId, id, row, 'keyboard');
      }
    }

    /* ---------- add menu ---------- */
    addEntries(ownerId) {
      const entries = [];
      const cmds = this.cmds;
      const gate = cmds.can('add', { ownerIds: [ownerId] });
      const push = (e) => entries.push({ disabled: !gate.enabled, reason: gate.reason, ...e });
      let flat = null;
      const EM = UI.EffectMenus;
      if (EM && typeof EM.items === 'function') {
        try {
          const items = EM.items({ surface: 'add', ownerId });
          flat = [];
          const walk = (list) => (list || []).forEach((it) => {
            if (!it || it.separator) return;
            if (it.submenu && it.submenu.length) { flat.push({ header: it.label }); walk(it.submenu); return; }
            if (it.category && !it.key && !it.type) { flat.push({ header: it.label }); return; }
            flat.push({ label: it.label, key: it.type || it.key, run: it.run || it.onSelect || it.action, disabled: it.disabled, reason: it.reason });
          });
          walk(items);
          if (!flat.some((x) => !x.header && x.key)) flat = null;
        } catch (_e) { flat = null; }
      }
      if (flat) { flat.forEach((x) => (x.header ? entries.push(x) : push(x))); return entries; }
      const U = T();
      (U.categories || []).forEach((c) => {
        entries.push({ header: c.label });
        (c.items || []).forEach((id) => push({ key: id, label: (U.itemNames && U.itemNames[id]) || id }));
      });
      return entries;
    }

    openAddMenu(anchor, ownerId) {
      if (this.menu && this.menu.anchor === anchor) { this.closeMenu(); return; }
      this.closeMenu();
      const entries = this.addEntries(ownerId);
      const el = document.createElement('div');
      el.className = 'fx-add-menu vx-root';
      el.setAttribute('role', 'menu');
      el.setAttribute('aria-label', COPY.addMenu);
      el.innerHTML = entries.map((x) => (x.header
        ? `<div class="fx-add-hdr" role="presentation">${esc(x.header)}</div>`
        : `<button type="button" role="menuitem" class="fx-add-item" data-fx-add="${esc(x.key)}"${x.disabled ? ` aria-disabled="true" title="${esc(x.reason || '')}"` : ''}>${esc(x.label)}</button>`)).join('');
      document.body.appendChild(el);
      const r = anchor.getBoundingClientRect();
      const vw = window.innerWidth; const vh = window.innerHeight;
      el.style.minWidth = `${Math.max(160, r.width)}px`;
      const eh = el.offsetHeight;
      const top = r.bottom + 4 + eh > vh ? Math.max(8, r.top - eh - 4) : r.bottom + 4;
      el.style.left = `${Math.min(Math.max(8, r.left), vw - el.offsetWidth - 8)}px`;
      el.style.top = `${top}px`;
      const items = () => Array.from(el.querySelectorAll('.fx-add-item'));
      const pick = (b) => {
        if (b.getAttribute('aria-disabled') === 'true') return;
        const key = b.dataset.fxAdd;
        const entry = entries.find((x) => x.key === key && !x.header);
        this.closeMenu();
        if (entry && typeof entry.run === 'function') { entry.run({ ownerId }); return; }
        this.cmds.run('add', { ownerIds: [ownerId], type: key });
      };
      el.addEventListener('click', (e) => { const b = e.target.closest('.fx-add-item'); if (b) pick(b); });
      el.addEventListener('keydown', (e) => {
        const list = items();
        const i = list.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); list[(i + 1) % list.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); list[(i - 1 + list.length) % list.length].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); list[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); list[list.length - 1].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeMenu({ refocus: true }); }
        else if (e.key === 'Tab') { this.closeMenu(); }
      });
      const outside = (e) => { if (!el.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) this.closeMenu(); };
      const onBlur = () => this.closeMenu();
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
      window.addEventListener('blur', onBlur);
      this.menu = { el, anchor, outside, onBlur };
      anchor.setAttribute('aria-expanded', 'true');
      const first = items()[0];
      if (first) first.focus();
    }

    closeMenu({ refocus = false } = {}) {
      const m = this.menu;
      if (!m) return;
      this.menu = null;
      document.removeEventListener('pointerdown', m.outside, true);
      window.removeEventListener('blur', m.onBlur);
      m.el.remove();
      m.anchor.removeAttribute('aria-expanded');
      if (refocus && m.anchor.isConnected) m.anchor.focus();
    }

    /* ---------- drag to reorder (whole row header; touch from the grip) ---------- */
    onRowPointerDown(e, row, ownerId, id) {
      if (this.drag) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('[data-act]') && !e.target.closest('.vx-row-grip')) return;
      if (e.pointerType === 'touch' && !e.target.closest('.vx-row-grip')) return;
      const eff = ((this.layer() || {}).effects || []).find((x) => x.id === id);
      if (!eff || eff.locked) return;
      const list = row.parentElement;
      const rows = Array.from(list.querySelectorAll('.vx-row'));
      const s = {
        row, ownerId, id, list, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY,
        startIndex: rows.indexOf(row), lifted: false, ghost: null, ph: null, raf: 0, offY: 0,
      };
      s.onMove = (ev) => this.dragMove(s, ev);
      s.onUp = (ev) => this.dragEnd(s, ev);
      s.onCancel = (ev) => { if (ev.pointerId === s.pointerId) this.cancelDrag(); };
      s.onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.cancelDrag(); } };
      s.onBlur = () => this.cancelDrag();
      this.drag = s;
      document.addEventListener('pointermove', s.onMove);
      document.addEventListener('pointerup', s.onUp);
      document.addEventListener('pointercancel', s.onCancel);
      document.addEventListener('keydown', s.onKey, true);
      window.addEventListener('blur', s.onBlur);
      try { row.setPointerCapture(e.pointerId); } catch (_e) { /* ignore */ }
    }

    dragMove(s, e) {
      if (e.pointerId !== s.pointerId || this.drag !== s) return;
      s.y = e.clientY;
      if (!s.lifted) {
        if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < DRAG.thresholdPx) return;
        this.lift(s, e);
      }
      if (e.cancelable) e.preventDefault();
      s.ghost.style.top = `${e.clientY - s.offY}px`;
      this.placePlaceholder(s);
    }

    lift(s, e) {
      s.lifted = true;
      const r = s.row.getBoundingClientRect();
      s.offY = s.y0 - r.top;
      const ghost = document.createElement('div');
      ghost.className = 'fx-ghost vx-root fx-tab';
      const copy = s.row.cloneNode(true);
      copy.removeAttribute('tabindex');
      copy.removeAttribute('data-fx-keyscope');
      ghost.appendChild(copy);
      Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, pointerEvents: 'none', zIndex: 10000 });
      document.body.appendChild(ghost);
      s.ghost = ghost;
      const ph = document.createElement('div');
      ph.className = 'fx-ph';
      ph.style.height = `${r.height}px`;
      s.row.parentElement.insertBefore(ph, s.row);
      s.row.style.display = 'none';
      s.ph = ph;
      document.documentElement.classList.add('fx-dragging');
      const root = this.panelEl();
      if (root) root.classList.add('is-reordering');
      const tick = () => {
        s.raf = 0;
        if (this.drag !== s) return;
        const sc = getEl('left-panel-content');
        if (sc) {
          const b = sc.getBoundingClientRect();
          let dy = 0;
          const near = DRAG.edgePx;
          if (s.y < b.top + near) dy = -(DRAG.minSpeed + (DRAG.maxSpeed - DRAG.minSpeed) * Math.min(1, (b.top + near - s.y) / near));
          else if (s.y > b.bottom - near) dy = DRAG.minSpeed + (DRAG.maxSpeed - DRAG.minSpeed) * Math.min(1, (s.y - (b.bottom - near)) / near);
          if (dy) { sc.scrollTop += dy; this.placePlaceholder(s); }
        }
        s.raf = requestAnimationFrame(tick);
      };
      s.raf = requestAnimationFrame(tick);
    }

    // First remaining row whose vertical midpoint is below the pointer; else last.
    placePlaceholder(s) {
      const rows = Array.from(s.list.querySelectorAll('.vx-row')).filter((r) => r !== s.row);
      let before = null;
      for (const r of rows) {
        const b = r.getBoundingClientRect();
        if (s.y < b.top + b.height / 2) { before = r; break; }
      }
      if (before) { if (s.ph.nextElementSibling !== before) s.list.insertBefore(s.ph, before); }
      else {
        const add = s.list.querySelector('.vx-stack-add');
        if (add) { if (s.ph.nextElementSibling !== add) s.list.insertBefore(s.ph, add); } else s.list.appendChild(s.ph);
      }
    }

    dropIndex(s) {
      let i = 0;
      for (const node of Array.from(s.list.children)) {
        if (node === s.ph) break;
        if (node.classList.contains('vx-row') && node !== s.row) i += 1;
      }
      return i;
    }

    dragEnd(s, e) {
      if (e.pointerId !== s.pointerId || this.drag !== s) return;
      const lifted = s.lifted;
      const to = lifted ? this.dropIndex(s) : s.startIndex;
      this.teardownDrag(s);
      if (lifted) {
        this._suppressClick = true;
        setTimeout(() => { this._suppressClick = false; }, 0);
        if (to !== s.startIndex) {
          const res = this.cmds.run('reorder', { ownerId: s.ownerId, effectId: s.id, toIndex: to });
          if (res && res.ok !== false && this.cmds.lastAnnouncement) this.live(this.cmds.lastAnnouncement);
        }
      }
    }

    cancelDrag() {
      const s = this.drag;
      if (!s) return;
      this.teardownDrag(s);
    }

    teardownDrag(s) {
      if (this.drag === s) this.drag = null;
      if (s.raf) cancelAnimationFrame(s.raf);
      document.removeEventListener('pointermove', s.onMove);
      document.removeEventListener('pointerup', s.onUp);
      document.removeEventListener('pointercancel', s.onCancel);
      document.removeEventListener('keydown', s.onKey, true);
      window.removeEventListener('blur', s.onBlur);
      try { s.row.releasePointerCapture(s.pointerId); } catch (_e) { /* ignore */ }
      if (s.ghost) s.ghost.remove();
      if (s.ph) s.ph.remove();
      s.row.style.display = '';
      document.documentElement.classList.remove('fx-dragging');
      const root = this.panelEl();
      if (root) root.classList.remove('is-reordering');
    }
  }

  /* ------------------------------------------------------------------ public */
  const get = (ui) => {
    if (!ui._fxTab) ui._fxTab = new Controller(ui);
    return ui._fxTab;
  };

  const EffectsTab = {
    COPY,
    get,
    sync(ui) { return get(ui).sync(); },
    show(ui, tab) {
      const c = get(ui);
      c.setTab(tab, { user: true });
    },
    installOn(proto) {
      const orig = proto.buildControls;
      if (typeof orig !== 'function' || orig.__fxTabWrapped) return;
      const wrapped = function buildControlsWithEffectsTab(...args) {
        const out = orig.apply(this, args);
        try { get(this).sync(); } catch (err) { console.error(err); }
        return out;
      };
      wrapped.__fxTabWrapped = true;
      proto.buildControls = wrapped;
      proto.syncEffectsTab = function syncEffectsTab() { return get(this).sync(); };
      proto.showEffectsTab = function showEffectsTab(tab = 'effects') { return get(this).setTab(tab, { user: true }); };
    },
  };

  UI.EffectsTab = Object.assign(UI.EffectsTab || {}, EffectsTab);
})();
