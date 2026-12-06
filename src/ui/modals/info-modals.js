/**
 * Vectura info-modals (Phase 3 step 3 — second modal).
 *
 * Exposes window.Vectura.UI.Modals.InfoModals — a coherent micro-system of
 * small modal helpers used throughout the UI:
 *
 *   - showInfo(key)               - opens an info modal keyed off the INFO
 *                                    dictionary, optionally rendering a
 *                                    preview-pair illustration.
 *   - showDuplicateNameError(name) - "Name Unavailable" modal for layer-rename
 *                                    collisions.
 *   - showValueError(value)       - "Invalid Value" modal for out-of-range
 *                                    numeric input.
 *   - attachInfoButton(labelEl, key) - appends an `<button class="info-btn">`
 *                                    to `labelEl` if not already present.
 *   - attachStaticInfoButtons()   - decorates ~22 known input ids with their
 *                                    info-button (called from initLeftPanelSections
 *                                    and the panel renderers).
 *   - bindInfoButtons()           - installs a single document-level click
 *                                    listener that routes `.info-btn` clicks
 *                                    into showInfo (with a special-case for
 *                                    `global.algorithm` which toggles the
 *                                    About pane via this.setAboutVisible).
 *
 * UI.prototype delegates to this module via `installOn(UI.prototype)`.
 *
 * DI bag: { buildPreviewPair, escapeHtml, getEl, SETTINGS }
 *   - buildPreviewPair is an IIFE-local in src/ui/ui.js.
 *   - INFO lives here as an IIFE-local and is also exposed as
 *     window.Vectura.UI.Modals.InfoModals.INFO for any downstream consumer
 *     that wants to read the table.
 *   - showInfo passes `this` (the UI instance) into buildPreviewPair so its
 *     downstream chain (resolvePreviewConfig → buildVariantsFromDef →
 *     renderPreviewSvg, all IIFE-locals) keeps working unchanged.
 *
 * The module composes the `this.openModal` primitive provided by
 * src/ui/overlays/modal.js.
 *
 * Compile gate at tests/unit/modals/info-modals-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  let DEPS = null;

  // ---------------------------------------------------------------------------
  // INFO — tooltip/modal copy for every info-button across the UI. The
  // info-button satellite owns its copy table directly. Exposed on
  // window.Vectura.UI.Modals.InfoModals.INFO so sibling satellites can read
  // it back if ever needed.
  // ---------------------------------------------------------------------------
  // INFO is the merged copy table: window.Vectura.PARAM_INFO (src/config/param-info/*.js).
  const INFO = {};
  const PARAM_INFO_SOURCE = () => (G.Vectura && G.Vectura.PARAM_INFO) || null;
  const syncInfo = () => { const src = PARAM_INFO_SOURCE(); if (src) Object.keys(src).forEach((k) => { INFO[k] = src[k]; }); return INFO; };
  syncInfo();

  // Lazy lookup: a param-info file that loads after this module still resolves.
  const getInfo = (key) => {
    if (!key) return null;
    if (INFO[key]) return INFO[key];
    const src = PARAM_INFO_SOURCE();
    if (src && src[key]) { INFO[key] = src[key]; return INFO[key]; }
    return null;
  };

  /**
   * Shared info-key resolver. Explicit def.infoKey wins; otherwise the key is
   * derived as '<algoType>.<def.id || def.key>'. Returns '' for structural defs.
   */
  const resolveInfoKey = (algoType, def) => {
    if (!def) return '';
    if (def.infoKey) return def.infoKey;
    const id = def.id || def.key;
    if (!id || !algoType) return '';
    return `${algoType}.${id}`;
  };

  /**
   * Info-button markup for a control def: rendered when the def has an explicit
   * infoKey, or when the derived key exists in the merged copy table.
   */
  const infoButtonHtml = (algoType, def) => {
    const key = resolveInfoKey(algoType, def);
    if (!key) return '';
    if (!def.infoKey && !getInfo(key)) return '';
    return `<button type="button" class="info-btn" data-info="${key}">i</button>`;
  };
  UI.resolveInfoKey = resolveInfoKey;
  UI.infoButtonHtml = infoButtonHtml;


  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(
        `InfoModals.${name} invoked before InfoModals.bind(deps) — load order broken`,
      );
    }
    return DEPS;
  };

  function showDuplicateNameError(name) {
    const { escapeHtml } = requireDeps('showDuplicateNameError');
    this.openModal({
      title: 'Name Unavailable',
      body: `<p class="modal-text">"${escapeHtml(name)}" is already in use. Layer names must be unique.</p>`,
    });
  }

  function showValueError(value, range) {
    const { escapeHtml } = requireDeps('showValueError');
    let detail = 'is outside the allowed range or format.';
    if (range && Number.isFinite(range.min) && Number.isFinite(range.max)) {
      const unit = range.unit ? `${range.unit}` : '';
      const fmt = (n) => {
        const p = Number.isFinite(range.precision) ? range.precision : undefined;
        const s = p !== undefined ? n.toFixed(p) : `${n}`;
        return `${s}${unit}`;
      };
      detail = `is outside the allowed range. Enter a value from ${fmt(range.min)} to ${fmt(range.max)}.`;
    }
    this.openModal({
      title: 'Invalid Value',
      body: `<p class="modal-text">"${escapeHtml(value)}" ${detail}</p>`,
    });
  }

  function showInfo(key) {
    const { buildPreviewPair } = requireDeps('showInfo');
    const info = getInfo(key);
    if (!info) return;
    const illustration = (info.hidePreview || info.illustrate === false) ? '' : buildPreviewPair(key, this);
    const bodyContent = info.body
      ? typeof info.body === 'function'
        ? info.body(this)
        : info.body
      : `<p class="modal-text">${info.description}</p>`;
    const body = `
      ${bodyContent}
      ${illustration}
    `;
    this.openModal({ title: info.title, body });
  }

  function attachInfoButton(labelEl, key) {
    requireDeps('attachInfoButton');
    if (!labelEl || labelEl.querySelector('.info-btn')) return;
    const doc = labelEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'info-btn';
    btn.dataset.info = key;
    btn.setAttribute('aria-label', `Info about ${labelEl.textContent}`);
    btn.textContent = 'i';
    labelEl.appendChild(btn);
  }

  function attachStaticInfoButtons() {
    const { getEl } = requireDeps('attachStaticInfoButtons');
    const entries = [
      { inputId: 'generator-module', infoKey: 'global.algorithm' },
      { inputId: 'inp-seed', infoKey: 'global.seed' },
      { inputId: 'inp-pos-x', infoKey: 'global.posX' },
      { inputId: 'inp-pos-y', infoKey: 'global.posY' },
      { inputId: 'inp-scale-x', infoKey: 'global.scaleX' },
      { inputId: 'inp-scale-y', infoKey: 'global.scaleY' },
      { inputId: 'inp-rotation', infoKey: 'global.rotation' },
      { inputId: 'machine-profile', infoKey: 'global.paperSize' },
      { inputId: 'default-paper-color-pill', infoKey: 'global.defaultPaper' },
      { inputId: 'set-margin', infoKey: 'global.margin' },
      { inputId: 'set-truncate', infoKey: 'global.truncate' },
      { inputId: 'set-crop-exports', infoKey: 'global.cropExports' },
      { inputId: 'set-outside-opacity', infoKey: 'global.outsideOpacity' },
      { inputId: 'set-margin-line', infoKey: 'global.marginLineVisible' },
      { inputId: 'set-margin-line-weight', infoKey: 'global.marginLineWeight' },
      { inputId: 'set-margin-line-color-pill', infoKey: 'global.marginLineColor' },
      { inputId: 'set-margin-line-dotting', infoKey: 'global.marginLineDotting' },
      { inputId: 'set-selection-outline', infoKey: 'global.selectionOutline' },
      { inputId: 'set-selection-outline-color-pill', infoKey: 'global.selectionOutlineColor' },
      { inputId: 'set-selection-outline-width', infoKey: 'global.selectionOutlineWidth' },
      { inputId: 'set-cookie-preferences', infoKey: 'global.cookiePreferences' },
      { inputId: 'set-speed-down', infoKey: 'global.speedDown' },
      { inputId: 'set-speed-up', infoKey: 'global.speedUp' },
    ];

    entries.forEach(({ inputId, infoKey }) => {
      const input = getEl(inputId);
      if (!input) return;
      const label =
        input.parentElement?.querySelector('label') ||
        input.parentElement?.parentElement?.querySelector('label') ||
        input.closest('.control-group')?.querySelector('.control-label');
      attachInfoButton.call(this, label, infoKey);
    });
  }

  function bindInfoButtons() {
    const { SETTINGS } = requireDeps('bindInfoButtons');
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.info-btn');
      if (!btn) return;
      const key = btn.dataset.info;
      if (key === 'global.algorithm') {
        e.preventDefault();
        this.setAboutVisible(!(SETTINGS.aboutVisible !== false));
        return;
      }
      this.showInfo(key);
    });

    // Phase 3 closure: hover-tooltip on .info-btn elements via UI.overlays.Tooltip.
    // The click → modal behavior above is unchanged; the tooltip layer adds a
    // short teaser on hover with a "Read more" hint pointing at the modal.
    const Tooltip = window.Vectura?.UI?.overlays?.Tooltip;
    if (Tooltip) {
      let _sharedTip = null;
      const ensureTip = () => {
        if (_sharedTip) return _sharedTip;
        _sharedTip = Tooltip(document.body, { placement: 'top', maxWidth: 260 });
        return _sharedTip;
      };
      document.addEventListener('pointerenter', (e) => {
        const btn = e.target && e.target.closest && e.target.closest('.info-btn');
        if (!btn) return;
        const key = btn.dataset.info;
        const info = getInfo(key);
        if (!info) return;
        if (typeof info.illustrate === 'boolean') {
          // New-style copy is short: title + full description, plus the
          // before/after pair when the entry is illustrated. Rendered lazily.
          const { escapeHtml, buildTooltipPair } = DEPS || {};
          const esc = escapeHtml || ((v) => String(v));
          let pair = '';
          if (info.illustrate && typeof buildTooltipPair === 'function') {
            try { pair = buildTooltipPair(key, this) || ''; } catch (err) { pair = ''; }
          }
          const html = `<div class="info-tip-title">${esc(info.title)}</div>`
            + (info.description ? `<div class="info-tip-desc">${esc(info.description)}</div>` : '')
            + pair;
          ensureTip().show(btn, { html, maxWidth: pair ? 260 : 240 });
          return;
        }
        const teaser = info.description ? `${info.title}: ${info.description}` : info.title;
        const text = teaser.length > 140 ? `${teaser.slice(0, 137).trimEnd()}…  (Click for details)` : teaser;
        ensureTip().show(btn, { text });
      }, true);
      document.addEventListener('pointerleave', (e) => {
        const btn = e.target && e.target.closest && e.target.closest('.info-btn');
        if (!btn) return;
        if (_sharedTip) _sharedTip.hide();
      }, true);
      // Also hide on click — the modal takes over.
      document.addEventListener('click', (e) => {
        if (!_sharedTip) return;
        const btn = e.target && e.target.closest && e.target.closest('.info-btn');
        if (btn) _sharedTip.hide({ delay: 0 });
      }, true);
    }
  }

  Modals.InfoModals = {
    /**
     * The relocated INFO table (Meridian Unit 1.3). Exposed publicly so
     * legacy callers / other satellites can read the same dictionary that
     * powers showInfo. Treat as read-only.
     */
    INFO,
    getInfo,
    resolveInfoKey,
    infoButtonHtml,
    syncInfo,
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * @param {object} deps - { buildPreviewPair, escapeHtml, getEl, SETTINGS }
     */
    bind(deps) {
      DEPS = deps || {};
    },
    showInfo,
    showDuplicateNameError,
    showValueError,
    attachInfoButton,
    attachStaticInfoButtons,
    bindInfoButtons,
    installOn(proto) {
      proto.showInfo = function(key) { return showInfo.call(this, key); };
      proto.showDuplicateNameError = function(name) { return showDuplicateNameError.call(this, name); };
      proto.showValueError = function(value, range) { return showValueError.call(this, value, range); };
      proto.attachInfoButton = function(labelEl, key) { return attachInfoButton.call(this, labelEl, key); };
      proto.attachStaticInfoButtons = function() { return attachStaticInfoButtons.call(this); };
      proto.bindInfoButtons = function() { return bindInfoButtons.call(this); };
    },
  };
})();
