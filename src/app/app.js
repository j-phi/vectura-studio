/**
 * Application orchestrator.
 */
(() => {
  const { VectorEngine, Renderer, UI, SETTINGS, THEMES = {}, UnitUtils = {} } = window.Vectura || {};
  const clone = window.Vectura.Utils.clone;
  const PREFERENCE_COOKIE = 'vectura_prefs';
  const PREFERENCE_STORAGE_KEY = 'vectura_prefs';
  const PREFERENCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
  const DEFAULT_THEME = 'dark';
  // Pen 1 colours a theme ever assigns (plus the factory default). Pen 1 in
  // one of these is "untouched" and may follow the paper; anything else was
  // picked by the user and is never recoloured.
  const THEME_PEN1_DEFAULTS = new Set(
    [...Object.values(THEMES).map((t) => t && t.pen1Color), '#ffffff']
      .filter(Boolean)
      .map((c) => `${c}`.toLowerCase()),
  );
  const normalizeDocumentUnits = UnitUtils.normalizeDocumentUnits || ((value) => (`${value || ''}`.trim().toLowerCase() === 'imperial' ? 'imperial' : 'metric'));
  // Start Page preferences always pass through START_PAGE.sanitize (enum / length / character allowlists).
  const sanitizeStartPage = (value) => {
    const SP = window.Vectura.START_PAGE;
    return SP && typeof SP.sanitize === 'function' ? SP.sanitize(value) : { showOnLaunch: value?.showOnLaunch !== false };
  };
  // Only NON-DEFAULT startPage keys are stored in the snapshot (localStorage and cookie alike): the preference
  // cookie is capped at 4 KB, and sanitize() restores every missing key from START_PAGE.DEFAULTS on load.
  const compactStartPage = (full) => {
    const defaults = window.Vectura.START_PAGE?.DEFAULTS || {};
    const out = {};
    Object.keys(full || {}).forEach((key) => {
      if (!(key in defaults)) { out[key] = full[key]; return; }
      const same = full[key] && typeof full[key] === 'object' ? JSON.stringify(full[key]) === JSON.stringify(defaults[key]) : full[key] === defaults[key];
      if (!same) out[key] = full[key]; // object defaults (coverArt, coverColors) compare by value
    });
    return out;
  };
  // Cookie payload: UTF-8 safe base64 (btoa alone throws on text like "José’s"). Legacy cookies were plain
  // btoa of ASCII/Latin-1 JSON; decoding falls back to the raw atob() string for those.
  const encodePrefsCookie = (json) => btoa(
    encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
  );
  const decodePrefsCookie = (raw) => {
    const bin = atob(raw);
    try {
      return decodeURIComponent(Array.from(bin, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    } catch (_) { return bin; }
  };
  // localStorage keeps the full snapshot; the cookie mirror must stay under the ~4 KB browser limit, so past
  // this encoded size it is trimmed: Start Page text fields first, then other bulky optional keys.
  // cookiePreferencesEnabled and startPage.showOnLaunch / motionStill are never dropped.
  const PREFERENCE_COOKIE_BUDGET = 3900;
  const COOKIE_TRIM_STARTPAGE_TEXT = ['name', 'practiceLine', 'customWord'];
  const COOKIE_TRIM_KEYS = ['plotter', 'uiSections', 'autoColorization', 'contextBar', 'pens'];
  const buildPreferenceCookieValue = (snapshot) => {
    const wrap = (data) => encodePrefsCookie(JSON.stringify({ version: 1, data }));
    let value = wrap(snapshot);
    if (value.length <= PREFERENCE_COOKIE_BUDGET) return value;
    const trimmed = { ...snapshot };
    if (trimmed.startPage && typeof trimmed.startPage === 'object') {
      trimmed.startPage = { ...trimmed.startPage };
      COOKIE_TRIM_STARTPAGE_TEXT.forEach((k) => { delete trimmed.startPage[k]; });
      value = wrap(trimmed);
    }
    for (let i = 0; i < COOKIE_TRIM_KEYS.length && value.length > PREFERENCE_COOKIE_BUDGET; i += 1) {
      delete trimmed[COOKIE_TRIM_KEYS[i]];
      value = wrap(trimmed);
    }
    if (value.length > PREFERENCE_COOKIE_BUDGET) {
      // Still too big for a cookie (the browser would reject it whole): keep only the keys that must survive.
      const sp = snapshot.startPage && typeof snapshot.startPage === 'object' ? snapshot.startPage : {};
      const startPage = {};
      ['showOnLaunch', 'motionStill'].forEach((k) => { if (k in sp) startPage[k] = sp[k]; });
      value = wrap({ cookiePreferencesEnabled: snapshot.cookiePreferencesEnabled, startPage });
    }
    return value;
  };
  const normalizeThemeName = (theme) => {
    const key = `${theme || ''}`.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(THEMES, key) ? key : DEFAULT_THEME;
  };
  const getThemeConfig = (theme) => THEMES[normalizeThemeName(theme)] || THEMES[DEFAULT_THEME] || null;
  // Two theme families ship: 'meridian' (Modern) and 'classic'. Each owns the same
  // three brightness slots; the family toggle in Document Setup hops between
  // counterparts at the matching slot.
  const THEME_FAMILIES = ['meridian', 'classic'];
  const BRIGHTNESS_ORDER = ['dark', 'lark', 'light'];
  const normalizeThemeFamily = (family) => {
    const key = `${family || ''}`.trim().toLowerCase();
    return THEME_FAMILIES.includes(key) ? key : 'meridian';
  };
  const getThemeFamily = (themeId) => {
    const t = THEMES[normalizeThemeName(themeId)];
    return normalizeThemeFamily(t && t.family);
  };
  const getThemeBrightness = (themeId) => {
    const id = normalizeThemeName(themeId);
    for (let i = 0; i < BRIGHTNESS_ORDER.length; i += 1) {
      const slot = BRIGHTNESS_ORDER[i];
      if (id === slot || id === `classic-${slot}`) return slot;
    }
    return BRIGHTNESS_ORDER[0];
  };
  const getThemeIdForFamilySlot = (family, slot) => {
    const fam = normalizeThemeFamily(family);
    const candidate = fam === 'classic' ? `classic-${slot}` : slot;
    return Object.prototype.hasOwnProperty.call(THEMES, candidate) ? candidate : null;
  };
  // Theme rotation (the header button and the Start Page toggle both walk it): the three explicit brightness
  // slots of the active skin family, then "system". System is not a skin: SETTINGS.uiTheme always holds the
  // concrete theme id in use (so every consumer keeps working) and SETTINGS.uiThemeSystem says that id follows
  // prefers-color-scheme (dark OS -> the family's dark theme, light OS -> its light theme).
  const THEME_MODES = [...BRIGHTNESS_ORDER, 'system'];
  const THEME_MODE_LABELS = { dark: 'Dark', lark: 'Lark', light: 'Light', system: 'System' };
  const SCHEME_QUERY = '(prefers-color-scheme: dark)';
  const systemPrefersDark = () => {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
      const mql = window.matchMedia(SCHEME_QUERY);
      return mql && typeof mql.matches === 'boolean' ? mql.matches : true;
    } catch (_) { return true; }
  };
  const resolveSystemThemeId = (themeId) => {
    const family = getThemeFamily(themeId);
    return getThemeIdForFamilySlot(family, systemPrefersDark() ? 'dark' : 'light') || normalizeThemeName(themeId);
  };
  // Union of every cssVar key any theme pushes inline. Used by applyTheme to clear
  // stale inline values left by a previously-active theme: themes that set a smaller
  // alias set (e.g. dark) would otherwise inherit the prior theme's inline overrides
  // (e.g. lark's --color-control: #ffffff) since inline styles beat :root rules.
  const ALL_THEME_CSS_VAR_KEYS = (() => {
    const keys = new Set();
    Object.values(THEMES).forEach((cfg) => {
      if (cfg && cfg.cssVars && typeof cfg.cssVars === 'object') {
        Object.keys(cfg.cssVars).forEach((k) => keys.add(k));
      }
    });
    return Array.from(keys);
  })();

  // AUD-17: without this, any uncaught exception or rejected promise left the
  // user staring at a silently dead UI — no message, no recovery hint. Installed
  // once per window (guarded) since App is constructed fresh in many test files
  // within the same jsdom window; a plain re-install would stack duplicate
  // listeners and multiply toasts per error.
  const GLOBAL_ERROR_TOAST_INTERVAL_MS = 10000;
  const installGlobalErrorHandler = () => {
    if (window.__vecturaGlobalErrorHandlerInstalled) return;
    window.__vecturaGlobalErrorHandlerInstalled = true;
    let lastToastAt = 0;
    const notify = () => {
      const now = Date.now();
      if (now - lastToastAt < GLOBAL_ERROR_TOAST_INTERVAL_MS) return;
      lastToastAt = now;
      const T = window.Vectura?.UI?.overlays?.Toast;
      if (T && typeof T.show === 'function') {
        try {
          T.show({
            message: 'Something went wrong — your last action may not have applied. Save your work (Ctrl/Cmd+S) and check the console.',
            variant: 'danger',
            duration: 6000,
          });
        } catch (_) { /* noop */ }
      }
    };
    window.addEventListener('error', (event) => {
      const message = event?.message || '';
      // Benign noise: a ResizeObserver stall isn't a broken app, and a
      // cross-origin "Script error." with no stack carries no actionable info.
      if (/ResizeObserver loop/i.test(message)) return;
      if (message === 'Script error.' && !event.error) return;
      console.error('[Vectura] Uncaught error', event.error || message);
      notify();
    });
    window.addEventListener('unhandledrejection', (event) => {
      console.error('[Vectura] Unhandled promise rejection', event.reason);
      notify();
    });
  };

  class App {
    constructor() {
      installGlobalErrorHandler();
      // Noise Torus was removed: carry saved Noise Torus user presets over to Topoform (idempotent).
      try {
        const legacy = window.Vectura && window.Vectura.LegacyMigrations;
        if (legacy && typeof localStorage !== 'undefined') legacy.migrateUserPresetStorage(localStorage);
      } catch (_) { /* storage blocked: nothing to migrate */ }
      // Suppress CSS transitions during boot so pane-width and color vars can
      // be set from cookie/manifest without triggering the .pane width animation.
      // skinManager.activate() resets this with its own timer (60–320 ms);
      // the setTimeout below is a fallback in case activate() is a no-op.
      const _root = document.documentElement;
      _root.dataset.skinSwapping = 'true';
      window.setTimeout(() => {
        if (_root.dataset.skinSwapping === 'true') delete _root.dataset.skinSwapping;
      }, 400);
      this.preferenceCookieName = PREFERENCE_COOKIE;
      this.preferencePersistTimer = null;
      this.lastPreferenceHash = '';
      // Snapshot pristine SETTINGS before applyPreferencesFromCookie mutates them,
      // so clearSavedPreferences() can restore factory defaults later.
      this.defaultSettingsSnapshot = clone(SETTINGS);
      const hadCookiePreferences = this.applyPreferencesFromCookie();
      // Paper selector: the explicitly saved default paper (own storage key,
      // independent of cookie consent) wins over the preference snapshot copy.
      const storedPaperDefault = window.Vectura.Paper?.loadDefault?.();
      if (storedPaperDefault !== undefined) SETTINGS.paperDefault = storedPaperDefault;
      // Cold boot (no cookie): sync pen-1 to the active theme's pen1Color so a
      // fresh load on light/lark doesn't leave pen-1 white on the white artboard.
      // Document bg is also synced so the paper color matches the theme's intent.
      const coldBootSync = !hadCookiePreferences;
      this.applyTheme(SETTINGS.uiTheme, {
        persist: false,
        syncPen1: coldBootSync,
        syncDocumentBg: coldBootSync,
        syncGridColor: coldBootSync,
        refreshUi: false,
        render: false,
      });
      this.watchSystemScheme();
      this.initDocumentPaper();
      this.engine = new VectorEngine();
      this.renderer = new Renderer('main-canvas', this.engine);
      this.renderer.app = this;
      this.ui = new UI(this);
      // On-canvas Type-tool editing (M2/M3). The controller owns the transient
      // edit session and reads caret math from world-space layer.glyphs only; the
      // host wires regen/undo/redraw/layer-creation/panel-sync into the app.
      if (window.Vectura?.TextEditController) {
        this.textEdit = new window.Vectura.TextEditController({
          // Re-run layout for the edited layer (fresh world-space glyphs). Layout
          // is synchronous per keystroke; only the async font parse is debounced
          // (handled by GoogleFonts' own cache), never the layout itself.
          regen: (layer) => { if (layer) this.engine.generate(layer.id); },
          // Coalesce a contiguous typing run into one undo step (controller pushes
          // once per run, before the first mutation).
          pushHistory: () => this.pushHistory(),
          requestDraw: () => { this.renderer?.draw?.(); },
          // Empty-canvas click → new point-type text layer at the world point.
          createTextLayerAt: (wx, wy) => this._createPointTextLayerAt(wx, wy),
          // Empty-canvas click-DRAG → new area-type text layer sized to the drag
          // rectangle. Text word-wraps inside the frame.
          createAreaTextLayerAt: (x0, y0, x1, y1) => this._createAreaTextLayerAt(x0, y0, x1, y1),
          // Panel specimen is suppressed during a session; rebuild on end so it
          // re-syncs to the final text without two editors fighting params.text.
          refreshPanel: () => { this.ui?.buildControls?.(); },
          // TUX-028 soft-keyboard proxy hooks (touch/pen sessions only). Caret
          // position in CLIENT px (+ the canvas rect to clamp inside) so the hidden
          // textarea sits at the caret, and a canvas pan used to keep the caret above
          // the on-screen keyboard. Keyboard-inset seam: TUX-032 may absorb panCanvasBy.
          getCaretClientPoint: () => {
            const seg = this.textEdit?.getCaretSegment?.();
            const canvas = this.renderer?.canvas || document.getElementById('main-canvas');
            if (!seg || !canvas) return null;
            const r = canvas.getBoundingClientRect();
            const a = this.renderer.worldToScreen(seg.x0, seg.y0);
            const b = this.renderer.worldToScreen(seg.x1, seg.y1);
            return {
              x: r.left + Math.min(a.x, b.x),
              top: r.top + Math.min(a.y, b.y),
              bottom: r.top + Math.max(a.y, b.y),
              rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
            };
          },
          // Undo/redo chord pressed while the touch proxy (a TEXTAREA) had focus; the
          // global shortcut handler skips TEXTAREA targets, so route via the menu action.
          undoRedo: (kind) => { this.ui?.triggerTopMenuAction?.(kind === 'undo' ? 'btn-undo' : 'btn-redo'); },
          // App-level accelerators (Cmd/Ctrl+S/E/O...) while the proxy has focus;
          // shortcuts.js ignores TEXTAREA targets. Returns true when handled.
          handleShortcut: (e) => !!this.ui?.handleTopMenuShortcut?.(e),
          // Single source of truth for the modal guard (shared with shortcuts.js).
          isModalOpen: () => !!this.ui?.isModalOverlayOpen?.(),
          panCanvasBy: (dx, dy) => {
            if (!this.renderer) return;
            this.renderer.offsetX += dx || 0;
            this.renderer.offsetY += dy || 0;
            this.renderer.draw?.();
          },
          // Commit / cancel (Cmd/Ctrl+Enter, Esc) returns to the Selection tool
          // via the toolbar API so the button state stays in sync.
          setTool: (tool) => { this.ui?.setActiveTool?.(tool); },
          // Empty-object cleanup (M6): a text layer created this session that
          // never received real text is discarded when the session ends. When the
          // creation's history push wasn't followed by an edit push, unwind it so
          // undo/redo has no dangling entry for a layer that never existed.
          discardCreatedLayer: (layer, opts = {}) => {
            if (!layer) return;
            this.engine.removeLayer(layer.id);
            // Pop the creation snapshot only if it is still the stack top (no
            // unrelated push interleaved); otherwise leave history untouched so
            // we never unwind the wrong entry.
            if (opts.unwindHistory && this.history.length
              && this.history.length === this._textCreateHistoryLen) {
              this.history.pop();
              this._notifyHistory();
            }
            this._textCreateHistoryLen = null;
            this.renderer?.setSelection?.([], null);
            this.ui?.renderLayers?.();
            this.ui?.buildControls?.();
            this.renderer?.draw?.();
          },
        });
        // End the session if the layer being edited is removed (context menu,
        // layers panel, or a fall-through delete) — prevents an orphaned caret,
        // leaked blink interval, and keystrokes mutating a dead layer.
        this.engine.onLayerRemoved = (id) => { this.textEdit?.notifyLayerRemoved?.(id); };
      }
      // Web fonts (Text algorithm) parse their outlines asynchronously; re-render
      // the affected layer when one lands so it swaps from the stroke-font
      // placeholder to the real letterforms (covers both a fresh pick and a
      // reloaded project that references a not-yet-cached family).
      if (window.Vectura?.GoogleFonts?.setRegenHook) {
        const WebFonts = window.Vectura.GoogleFonts;
        WebFonts.setRegenHook((id) => {
          const key = WebFonts.idToKey(id);
          const layers = (this.engine && this.engine.layers) || [];
          let touched = false;
          layers.forEach((layer) => {
            if (layer && layer.type === 'text' && layer.params && layer.params.font === key) {
              this.engine.generate(layer.id);
              touched = true;
            }
          });
          if (touched) {
            this.render();
            this.ui?.updateFormula?.();
          }
        });
        // Vendor one OFL family (Inter) locally so the default Text layer can
        // render real outlines offline in the browser. Best-effort + silent-fail:
        // a no-op in node/jsdom, where text falls back to the stroke font 'sans'.
        WebFonts.registerVendored?.('inter', 'Inter', './src/vendor/inter-400.ttf');
      }
      this.applyTheme(SETTINGS.uiTheme, {
        persist: false,
        syncPen1: false,
        syncDocumentBg: false,
        refreshUi: true,
        render: false,
      });
      if (this.engine.activeLayerId) {
        this.renderer.setSelection([this.engine.activeLayerId], this.engine.activeLayerId);
      } else {
        this.renderer.setSelection([], null);
      }
      this.renderer.onSelectLayer = (layer) => {
        this.engine.activeLayerId = layer ? layer.id : null;
        this.ui.renderLayers();
        this.ui.buildControls();
        this.ui.updateFormula();
      };
      this.renderer.onPatternFill = (payload) => this.ui._applyPatternFillFromCanvas(payload);
      this.renderer.onCommitTransform = () => {
        // Area-type frame resize mutates params live during the drag and pushes
        // its own pre-change history snapshot, so skip the commit-time push here
        // (it would capture the post-change state). buildControls still runs.
        if (!this.renderer._skipCommitHistory) this.pushHistory();
        this.ui.buildControls();
      };
      this.renderer.onDuplicateLayer = () => this.pushHistory();
      this.renderer.onComputeDisplayGeometry = () => this.computeDisplayGeometry();
      this.renderer.isLayerLocked = (layerId) => {
        const lockedIds = this.ui.layerLockedIds;
        if (lockedIds.has(layerId)) return true;
        let l = this.engine.getLayerById?.(layerId);
        while (l?.parentId) {
          const parent = this.engine.getLayerById?.(l.parentId);
          if (lockedIds.has(l.parentId) && !parent?.mask?.enabled) return true;
          l = parent;
        }
        return false;
      };
      this.history = [];
      this.redoStack = [];
      this.maxHistory = SETTINGS.undoSteps ?? 20;
      this.isRestoring = false;
      this.pushHistory();
      this._notifyHistory();
      this.markDocumentClean();
      // Start Page + recents (File > Open Recent). The launch decision itself is made by main.js.
      const uiNs = window.Vectura.UI || {};
      this.recents = uiNs.RecentsController?.create ? uiNs.RecentsController.create(this) : null;
      this.startPage = uiNs.StartPage?.create ? uiNs.StartPage.create(this) : null;
      this.recents?.bindMenu();
      // Autosave recovery (src/app/recovery.js); main.js offers a pending snapshot once boot is done.
      this.recovery = window.Vectura.Recovery?.enabled?.() ? window.Vectura.Recovery.attach(this) : null;
      // The editor wordmark is the way back to the Start Page.
      if (typeof document !== 'undefined') {
        document.querySelector('#app-header h1')?.addEventListener('click', () => this.startPage?.show());
      }
      this.recents?.refresh();
      this.recents?.scheduleBackfill?.(); // one-time plate lines for works saved before they existed (idle, off under automation)

      this.render();
      this.persistPreferencesDebounced(0);
      // Re-render one rAF after each skin swap so canvas picks up CSS tokens
      // that weren't yet in getComputedStyle when the synchronous render ran.
      document.addEventListener('vectura:skin-change', () => {
        if (this.renderer && this.renderer.ready) this.render();
      });
      // Phase 2: a folder-backed preset store loses its permission across reloads
      // ("Reconnect Thaw"). Load the saved handle and, if it's now paused, nudge
      // the user with a one-click reconnect toast (the click is the required
      // user gesture). Fully guarded + non-blocking; a no-op without FSA.
      this._maybePromptPresetFolderReconnect();
      // Phase 3: re-pull the connected folder whenever the tab regains focus, so
      // edits made on another machine (cloud-synced folder) or directly on disk
      // appear without a manual refresh. Guarded + idempotent + non-blocking.
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') this._pullPresetFolderAndRefresh();
        });
      }
    }

    _maybePromptPresetFolderReconnect() {
      const Store = (typeof window !== 'undefined' && window.Vectura) ? window.Vectura.PresetFolderStore : null;
      if (!Store || !Store.isSupported()) return;
      Promise.resolve()
        .then(() => Store.init())
        .then(() => Store.getStatus())
        .then((status) => {
          if (!status.connected) return;
          // Already granted → pull any external changes now (launch sync).
          if (status.permission === 'granted') { this._pullPresetFolderAndRefresh(); return; }
          const Toast = window.Vectura?.UI?.overlays?.Toast;
          if (!Toast) return;
          Toast.show({
            message: `Preset folder "${status.name}" is paused — click to reconnect.`,
            variant: 'warning',
            duration: 0,
            onClick: async () => {
              const ok = await Store.reconnect();
              Toast.show({ message: ok ? 'Folder reconnected.' : 'Reconnect cancelled.', variant: ok ? 'success' : 'info' });
              if (ok) this._pullPresetFolderAndRefresh();
            },
          });
        })
        .catch(() => { /* folder store unavailable — ignore */ });
    }

    // Pull external preset-folder changes into localStorage and refresh open
    // galleries. Guarded (granted permission only), single-flight, and silent on
    // no-op; toasts only when something actually changed.
    async _pullPresetFolderAndRefresh() {
      const V = (typeof window !== 'undefined') ? window.Vectura : null;
      const Store = V && V.PresetFolderStore;
      const Sync = V && V.PresetSync;
      if (!Store || !Sync || !Store.isSupported() || !Store.hasHandle()) return;
      if (this._presetPullInFlight) return;
      this._presetPullInFlight = true;
      try {
        const status = await Store.getStatus();
        if (!status.connected || status.permission !== 'granted') return;
        const res = await Sync.pullFromFolder();
        if (res && (res.imported || res.updated)) {
          this.ui?.buildControls?.();
          const Toast = V.UI?.overlays?.Toast;
          if (Toast) {
            const bits = [];
            if (res.imported) bits.push(`imported ${res.imported}`);
            if (res.updated) bits.push(`updated ${res.updated}`);
            Toast.show({ message: `Preset folder: ${bits.join(', ')}.`, variant: 'success' });
          }
        }
      } catch (_) { /* folder unavailable / permission revoked — ignore */ }
      finally { this._presetPullInFlight = false; }
    }

    readCookie(name) {
      if (!name) return null;
      const source = typeof document !== 'undefined' ? document.cookie || '' : '';
      if (!source) return null;
      const parts = source.split(';');
      for (let i = 0; i < parts.length; i++) {
        const entry = parts[i].trim();
        if (!entry) continue;
        const eq = entry.indexOf('=');
        if (eq <= 0) continue;
        const key = entry.slice(0, eq).trim();
        if (key !== name) continue;
        return entry.slice(eq + 1);
      }
      return null;
    }

    writeCookie(name, value, maxAge = PREFERENCE_COOKIE_MAX_AGE) {
      if (typeof document === 'undefined' || !name) return;
      const safe = value == null ? '' : value;
      document.cookie = `${name}=${safe}; Max-Age=${Math.max(0, Math.floor(maxAge || 0))}; Path=/; SameSite=Lax`;
    }

    readLocalStorage(key) {
      if (typeof window === 'undefined' || !key) return null;
      try {
        return window.localStorage?.getItem(key) ?? null;
      } catch (_) {
        return null;
      }
    }

    writeLocalStorage(key, value) {
      if (typeof window === 'undefined' || !key) return;
      try {
        if (value == null) window.localStorage?.removeItem(key);
        else window.localStorage?.setItem(key, value);
      } catch (_) { /* quota or disabled */ }
    }

    clearPreferenceCookie() {
      if (this.preferencePersistTimer) {
        window.clearTimeout(this.preferencePersistTimer);
        this.preferencePersistTimer = null;
      }
      this.writeCookie(this.preferenceCookieName, '', 0);
      this.writeLocalStorage(PREFERENCE_STORAGE_KEY, null);
      this.lastPreferenceHash = '';
    }

    clearSavedPreferences() {
      // Restore every SETTINGS key to its pristine default. Mutate in place so
      // any module holding a reference to window.Vectura.SETTINGS sees the reset.
      const defaults = this.defaultSettingsSnapshot ? clone(this.defaultSettingsSnapshot) : {};
      Object.keys(SETTINGS).forEach((key) => { delete SETTINGS[key]; });
      Object.assign(SETTINGS, defaults);
      SETTINGS.cookiePreferencesEnabled = false;
      this.clearPreferenceCookie();
      window.Vectura.Paper?.removeDefault?.();

      // Re-apply layout-affecting settings whose UI state lives outside SETTINGS
      // (CSS vars + class toggles). Without these the panes/toolbar would keep
      // their last-modified positions even though SETTINGS now says default.
      const root = typeof document !== 'undefined' ? document.documentElement : null;
      if (root) {
        if (typeof SETTINGS.paneLeftWidth === 'number') {
          root.style.setProperty('--pane-left-width', `${SETTINGS.paneLeftWidth}px`);
        }
        if (typeof SETTINGS.paneRightWidth === 'number') {
          root.style.setProperty('--pane-right-width', `${SETTINGS.paneRightWidth}px`);
        }
        if (typeof SETTINGS.bottomPaneHeight === 'number') {
          root.style.setProperty('--bottom-pane-height', `${SETTINGS.bottomPaneHeight}px`);
        }
      }
      if (typeof document !== 'undefined') {
        this.ui?.resetPanes?.();
      }
      // Reset toolbar back to its default float position. resetToolbarPosition
      // is wired by toolbar.js when present; falls back to no-op pre-init.
      this.ui?.resetToolbarPosition?.();

      this.applyTheme(SETTINGS.uiTheme, {
        persist: false,
        syncPen1: true,
        syncDocumentBg: true,
        syncGridColor: true,
        refreshUi: true,
        render: false,
      });
      this.maxHistory = SETTINGS.undoSteps ?? 20;
      if (this.renderer) this.render();
    }

    getPreferenceSnapshot() {
      return {
        uiTheme: SETTINGS.uiTheme || DEFAULT_THEME,
        uiThemeSystem: SETTINGS.uiThemeSystem === true,
        cookiePreferencesEnabled: SETTINGS.cookiePreferencesEnabled === true,
        showCrystallographicNames: SETTINGS.showCrystallographicNames === true,
        devMode: SETTINGS.devMode === true,
        margin: SETTINGS.margin,
        speedDown: SETTINGS.speedDown,
        speedUp: SETTINGS.speedUp,
        precision: SETTINGS.precision,
        strokeWidth: SETTINGS.strokeWidth,
        strokeWidthOverride: SETTINGS.strokeWidthOverride === true,
        bgColor: SETTINGS.bgColor,
        // Paper selector: the user's single default paper (null = none set).
        // (image papers: refs only — the pixels live in IndexedDB)
        paperDefault: SETTINGS.paperDefault ? clone(window.Vectura.Paper?.leanCopy ? window.Vectura.Paper.leanCopy(SETTINGS.paperDefault) : SETTINGS.paperDefault) : null,
        truncate: SETTINGS.truncate,
        cropExports: SETTINGS.cropExports,
        removeHiddenGeometry: SETTINGS.removeHiddenGeometry,
        outsideOpacity: SETTINGS.outsideOpacity,
        marginLineVisible: SETTINGS.marginLineVisible,
        marginLineWeight: SETTINGS.marginLineWeight,
        marginLineColor: SETTINGS.marginLineColor,
        marginLineDotting: SETTINGS.marginLineDotting,
        showGuides: SETTINGS.showGuides,
        snapGuides: SETTINGS.snapGuides,
        showCoordinateReadout: SETTINGS.showCoordinateReadout !== false,
        showCenterPoint: SETTINGS.showCenterPoint !== false,
        contextualHints: SETTINGS.contextualHints !== false,
        contextBarEnabled: SETTINGS.contextBarEnabled !== false,
        contextBar: SETTINGS.contextBar ? clone(SETTINGS.contextBar) : null,
        toolDrawerView: SETTINGS.toolDrawerView === 'list' ? 'list' : 'grid',
        selectionOutline: SETTINGS.selectionOutline,
        selectionOutlineColor: SETTINGS.selectionOutlineColor,
        selectionOutlineWidth: SETTINGS.selectionOutlineWidth,
        selectionOutlineHide3d: SETTINGS.selectionOutlineHide3d !== false,
        // Master switch for every non-print 3D-scene helper overlay (gizmos,
        // selection outline, handles, orbit pad — see Renderer#_sceneHelpersVisible).
        // Default true; `!== false` so an absent/undefined SETTINGS value
        // (e.g. before src/config/defaults.js grows this key) still reads true.
        sceneHelpersVisible: SETTINGS.sceneHelpersVisible !== false,
        gridType: SETTINGS.gridType,
        gridOpacity: SETTINGS.gridOpacity,
        gridStyle: SETTINGS.gridStyle,
        gridColor: SETTINGS.gridColor,
        gridSize: SETTINGS.gridSize,
        gridMinorOpacity: SETTINGS.gridMinorOpacity,
        gridMinorColor: SETTINGS.gridMinorColor,
        gridMinorSize: SETTINGS.gridMinorSize,
        gridSnapEnabled: SETTINGS.gridSnapEnabled === true,
        gridSnapSensitivity: SETTINGS.gridSnapSensitivity,
        undoSteps: SETTINGS.undoSteps,
        uiSections: SETTINGS.uiSections ? clone(SETTINGS.uiSections) : null,
        aboutVisible: SETTINGS.aboutVisible !== false,
        documentUnits: normalizeDocumentUnits(SETTINGS.documentUnits),
        paperSize: SETTINGS.paperSize,
        paperWidth: SETTINGS.paperWidth,
        paperHeight: SETTINGS.paperHeight,
        paperOrientation: SETTINGS.paperOrientation,
        showDocumentDimensions: SETTINGS.showDocumentDimensions === true,
        preview3dQuality: SETTINGS.preview3dQuality,
        optimizationScope: SETTINGS.optimizationScope,
        optimizationPreview: SETTINGS.optimizationPreview,
        optimizationExport: SETTINGS.optimizationExport,
        optimizationOverlayColor: SETTINGS.optimizationOverlayColor,
        optimizationOverlaySecondaryColor: SETTINGS.optimizationOverlaySecondaryColor,
        optimizationOverlayWidth: SETTINGS.optimizationOverlayWidth,
        plotterOptimize: SETTINGS.plotterOptimize,
        paletteId: SETTINGS.paletteId,
        layerBarPaletteId: SETTINGS.layerBarPaletteId,
        recentAlgorithms: Array.isArray(SETTINGS.recentAlgorithms) ? SETTINGS.recentAlgorithms.slice(0, 5) : [],
        autoColorization: SETTINGS.autoColorization ? clone(SETTINGS.autoColorization) : null,
        autoColorizationCollapsed: SETTINGS.autoColorizationCollapsed,
        pensCollapsed: SETTINGS.pensCollapsed,
        // activeTool intentionally NOT persisted — a page refresh should
        // always boot into the Select tool regardless of last-used tool.
        scissorMode: SETTINGS.scissorMode,
        penMode: SETTINGS.penMode,
        pens: Array.isArray(SETTINGS.pens) ? clone(SETTINGS.pens) : [],
        // Send to Plotter plot settings (localStorage only: trimmed from the cookie mirror).
        plotter: SETTINGS.plotter ? clone(SETTINGS.plotter) : null,
        paneLeftWidth: SETTINGS.paneLeftWidth,
        paneRightWidth: SETTINGS.paneRightWidth,
        showTourOnFirstLaunch: SETTINGS.showTourOnFirstLaunch === true,
        tourSeen: SETTINGS.tourSeen === true,
        startPage: compactStartPage(sanitizeStartPage(SETTINGS.startPage)),
        toolbarDock: SETTINGS.toolbarDock ?? null,
        toolbarX: SETTINGS.toolbarX ?? null,
        toolbarY: SETTINGS.toolbarY ?? null,
        toolbarLocked: SETTINGS.toolbarLocked === true,
        toolbarHorizontal: SETTINGS.toolbarHorizontal === true,
        leftPaneCollapsed: SETTINGS.leftPaneCollapsed === true,
        rightPaneCollapsed: SETTINGS.rightPaneCollapsed === true,
        touchWideLeftPaneCollapsed: SETTINGS.touchWideLeftPaneCollapsed === true,
        touchWideRightPaneCollapsed: SETTINGS.touchWideRightPaneCollapsed === true,
        bottomPaneCollapsed: SETTINGS.bottomPaneCollapsed === true,
        bottomPaneHeight: typeof SETTINGS.bottomPaneHeight === 'number' ? SETTINGS.bottomPaneHeight : null,
      };
    }

    applyPreferenceSnapshot(snapshot) {
      if (!snapshot || typeof snapshot !== 'object') return;
      // Bugs-7 (audit-2026-05-20): every untrusted field is routed through
      // Vectura.Validators. Anything that fails validation falls back to the
      // existing SETTINGS value (already-validated default) and emits a
      // console.warn. The bgColor field is the load-bearing case — it flows
      // straight into inline `style.background` so a tampered cookie like
      // `red; background: url(https://attacker/x)` would otherwise CSS-inject.
      const V = (window.Vectura && window.Vectura.Validators) || null;
      const warn = (field, value) => {
        try {
          // eslint-disable-next-line no-console
          console.warn(`[App] preference ${field} rejected, falling back`, value);
        } catch (_) { /* noop */ }
      };
      // Color helper — strict hex grammar. CSS-injection vectors (`;`, `(`,
      // `url(...)`, `expression(...)`) all fail the regex and reject.
      const takeColor = (field, fallback) => {
        if (!(field in snapshot)) return fallback;
        const v = snapshot[field];
        if (V && V.isHexColor(v)) return v;
        warn(field, v);
        return fallback;
      };
      // Numeric helper — Number.isFinite + clamp. NaN / Infinity / strings
      // like 'not-a-number' all reject; numeric strings ('5') coerce.
      const takeNumber = (field, fallback, min, max, opts = {}) => {
        if (!(field in snapshot)) return fallback;
        const v = snapshot[field];
        const out = opts.integer
          ? V && V.finiteIntInRange(v, min, max)
          : V && V.finiteInRange(v, min, max);
        if (out == null) {
          warn(field, v);
          return fallback;
        }
        return out;
      };
      // Enum helper — strict allowlist. Path-traversal / unknown values reject.
      const takeEnum = (field, fallback, allowed) => {
        if (!(field in snapshot)) return fallback;
        const v = snapshot[field];
        const out = V && V.fromEnum(v, allowed);
        if (out == null) {
          warn(field, v);
          return fallback;
        }
        return out;
      };
      // Free-form identifier (paletteId, paperSize, toolbarDock, etc.).
      // Bounded length + character allowlist so a malicious cookie can't
      // smuggle script text into a `data-*` attribute or DOM string.
      const takeSafeString = (field, fallback, maxLen = 64) => {
        if (!(field in snapshot)) return fallback;
        const v = snapshot[field];
        if (v == null) return null; // explicit null preserved
        const out = V && V.safeString(v, maxLen);
        if (out == null) {
          warn(field, v);
          return fallback;
        }
        return out;
      };

      SETTINGS.uiThemeSystem = snapshot.uiThemeSystem === true;
      SETTINGS.uiTheme = normalizeThemeName(snapshot.uiTheme ?? SETTINGS.uiTheme);
      // System follows the OS: the saved id only supplies the skin family.
      if (SETTINGS.uiThemeSystem) SETTINGS.uiTheme = resolveSystemThemeId(SETTINGS.uiTheme);
      SETTINGS.cookiePreferencesEnabled = snapshot.cookiePreferencesEnabled === true;
      SETTINGS.showCrystallographicNames = snapshot.showCrystallographicNames === true;
      SETTINGS.devMode = snapshot.devMode === true;
      SETTINGS.margin = takeNumber('margin', SETTINGS.margin, 0, 10000);
      SETTINGS.speedDown = takeNumber('speedDown', SETTINGS.speedDown, 0, 100000);
      SETTINGS.speedUp = takeNumber('speedUp', SETTINGS.speedUp, 0, 100000);
      SETTINGS.precision = takeNumber('precision', SETTINGS.precision, 0, 12, { integer: true });
      SETTINGS.strokeWidth = takeNumber('strokeWidth', SETTINGS.strokeWidth, 0, 100);
      SETTINGS.strokeWidthOverride = snapshot.strokeWidthOverride === true;
      SETTINGS.bgColor = takeColor('bgColor', SETTINGS.bgColor);
      this.applyPaperDefaultPreference(snapshot);
      SETTINGS.truncate = snapshot.truncate === undefined ? SETTINGS.truncate : snapshot.truncate === true;
      SETTINGS.cropExports = snapshot.cropExports === undefined ? SETTINGS.cropExports : snapshot.cropExports === true;
      SETTINGS.removeHiddenGeometry = snapshot.removeHiddenGeometry === undefined
        ? SETTINGS.removeHiddenGeometry
        : snapshot.removeHiddenGeometry === true;
      SETTINGS.outsideOpacity = takeNumber('outsideOpacity', SETTINGS.outsideOpacity, 0, 1);
      SETTINGS.marginLineVisible = snapshot.marginLineVisible === undefined
        ? SETTINGS.marginLineVisible
        : snapshot.marginLineVisible === true;
      SETTINGS.marginLineWeight = takeNumber('marginLineWeight', SETTINGS.marginLineWeight, 0, 100);
      SETTINGS.marginLineColor = takeColor('marginLineColor', SETTINGS.marginLineColor);
      SETTINGS.marginLineDotting = takeNumber('marginLineDotting', SETTINGS.marginLineDotting, 0, 10000);
      SETTINGS.showGuides = snapshot.showGuides === undefined ? SETTINGS.showGuides : snapshot.showGuides === true;
      SETTINGS.snapGuides = snapshot.snapGuides === undefined ? SETTINGS.snapGuides : snapshot.snapGuides === true;
      SETTINGS.showCoordinateReadout = snapshot.showCoordinateReadout === undefined ? SETTINGS.showCoordinateReadout : snapshot.showCoordinateReadout === true;
      SETTINGS.showCenterPoint = snapshot.showCenterPoint === undefined ? SETTINGS.showCenterPoint : snapshot.showCenterPoint === true;
      SETTINGS.contextualHints = snapshot.contextualHints === undefined ? SETTINGS.contextualHints : snapshot.contextualHints === true;
      // Contextual Task Bar (parity, Phase 2 Lane G): enabled flag +
      // position/pinned bag round-trip through the canonical snapshot.
      SETTINGS.contextBarEnabled = snapshot.contextBarEnabled === undefined
        ? SETTINGS.contextBarEnabled
        : snapshot.contextBarEnabled === true;
      if (snapshot.contextBar && typeof snapshot.contextBar === 'object') {
        SETTINGS.contextBar = clone(snapshot.contextBar);
      }
      // All Tools drawer view (parity, Phase 3 Lane L): grid|list.
      if (snapshot.toolDrawerView === 'grid' || snapshot.toolDrawerView === 'list') {
        SETTINGS.toolDrawerView = snapshot.toolDrawerView;
      }
      try {
        const ctxBar = window.Vectura && window.Vectura.UI && window.Vectura.UI.ContextBar;
        if (ctxBar && typeof ctxBar.setEnabled === 'function') {
          ctxBar.setEnabled(SETTINGS.contextBarEnabled !== false);
        }
      } catch (_e) { /* bar not mounted yet; it reads SETTINGS on next refresh */ }
      SETTINGS.selectionOutline = snapshot.selectionOutline === undefined
        ? SETTINGS.selectionOutline
        : snapshot.selectionOutline === true;
      SETTINGS.selectionOutlineColor = takeColor('selectionOutlineColor', SETTINGS.selectionOutlineColor);
      SETTINGS.selectionOutlineWidth = takeNumber('selectionOutlineWidth', SETTINGS.selectionOutlineWidth, 0, 100);
      SETTINGS.selectionOutlineHide3d = snapshot.selectionOutlineHide3d === undefined
        ? SETTINGS.selectionOutlineHide3d
        : snapshot.selectionOutlineHide3d === true;
      SETTINGS.sceneHelpersVisible = snapshot.sceneHelpersVisible === undefined
        ? SETTINGS.sceneHelpersVisible
        : snapshot.sceneHelpersVisible === true;
      // gridType: legacy `gridOverlay` boolean upgrade still honored.
      const GRID_TYPES = ['none', 'standard', 'graph', 'iso', 'polar', 'dots'];
      const gridFallback = snapshot.gridOverlay ? 'standard' : SETTINGS.gridType;
      SETTINGS.gridType = 'gridType' in snapshot
        ? (V && V.fromEnum(snapshot.gridType, GRID_TYPES)) || (warn('gridType', snapshot.gridType), gridFallback)
        : gridFallback;
      SETTINGS.gridOpacity = takeNumber('gridOpacity', SETTINGS.gridOpacity, 0, 1);
      SETTINGS.gridStyle = takeEnum('gridStyle', SETTINGS.gridStyle, ['cartesian', 'isometric', 'polar']);
      SETTINGS.gridColor = takeColor('gridColor', SETTINGS.gridColor);
      SETTINGS.gridSize = takeNumber('gridSize', SETTINGS.gridSize, 0.001, 100000);
      SETTINGS.gridMinorOpacity = takeNumber('gridMinorOpacity', SETTINGS.gridMinorOpacity, 0, 1);
      SETTINGS.gridMinorColor = takeColor('gridMinorColor', SETTINGS.gridMinorColor);
      SETTINGS.gridMinorSize = takeNumber('gridMinorSize', SETTINGS.gridMinorSize, 0.001, 100000);
      SETTINGS.gridSnapEnabled = snapshot.gridSnapEnabled === true;
      SETTINGS.gridSnapSensitivity = takeNumber('gridSnapSensitivity', SETTINGS.gridSnapSensitivity, 0, 10000);
      SETTINGS.undoSteps = takeNumber('undoSteps', SETTINGS.undoSteps, 1, 10000, { integer: true });
      if (snapshot.uiSections && typeof snapshot.uiSections === 'object' && !Array.isArray(snapshot.uiSections)) {
        SETTINGS.uiSections = clone(snapshot.uiSections);
      }
      if (snapshot.aboutVisible !== undefined) SETTINGS.aboutVisible = snapshot.aboutVisible !== false;
      // TUX-045: legacy touchModifiers is ignored; modifier tasks are runtime-only.
      SETTINGS.documentUnits = normalizeDocumentUnits(snapshot.documentUnits ?? SETTINGS.documentUnits);
      SETTINGS.paperSize = takeSafeString('paperSize', SETTINGS.paperSize, 64);
      SETTINGS.paperWidth = takeNumber('paperWidth', SETTINGS.paperWidth, 1, 100000);
      SETTINGS.paperHeight = takeNumber('paperHeight', SETTINGS.paperHeight, 1, 100000);
      SETTINGS.paperOrientation = takeEnum('paperOrientation', SETTINGS.paperOrientation, ['portrait', 'landscape']);
      SETTINGS.showDocumentDimensions = snapshot.showDocumentDimensions === true;
      SETTINGS.preview3dQuality = takeEnum('preview3dQuality', SETTINGS.preview3dQuality, ['draft', 'balanced', 'high']);
      SETTINGS.optimizationScope = takeEnum('optimizationScope', SETTINGS.optimizationScope, ['all', 'selected', 'visible']);
      SETTINGS.optimizationPreview = takeEnum('optimizationPreview', SETTINGS.optimizationPreview, ['off', 'on', 'overlay']);
      SETTINGS.optimizationExport = snapshot.optimizationExport === undefined
        ? SETTINGS.optimizationExport
        : snapshot.optimizationExport === true;
      SETTINGS.optimizationOverlayColor = takeColor('optimizationOverlayColor', SETTINGS.optimizationOverlayColor);
      SETTINGS.optimizationOverlaySecondaryColor = (snapshot.optimizationOverlaySecondaryColor === '')
        ? '' : takeColor('optimizationOverlaySecondaryColor', SETTINGS.optimizationOverlaySecondaryColor);
      SETTINGS.optimizationOverlayWidth = takeNumber('optimizationOverlayWidth', SETTINGS.optimizationOverlayWidth, 0, 100);
      SETTINGS.plotterOptimize = takeNumber('plotterOptimize', SETTINGS.plotterOptimize, 0, 100, { integer: true });
      SETTINGS.paletteId = takeSafeString('paletteId', SETTINGS.paletteId, 64);
      SETTINGS.layerBarPaletteId = takeSafeString('layerBarPaletteId', SETTINGS.layerBarPaletteId, 64);
      // Recent algorithm types: plain identifiers only, bounded; the picker pane ignores any that are no longer valid.
      if (Array.isArray(snapshot.recentAlgorithms)) {
        SETTINGS.recentAlgorithms = snapshot.recentAlgorithms
          .filter((t) => typeof t === 'string' && /^[A-Za-z0-9_]{1,48}$/.test(t)).slice(0, 5);
      }
      if (snapshot.autoColorization && typeof snapshot.autoColorization === 'object' && !Array.isArray(snapshot.autoColorization)) {
        // Deep clone trusted as-is — schema is too freeform to enumerate here.
        // Risk surface is bounded: values are read by colorization logic that
        // numericizes them on use, never flowed into inline DOM strings.
        SETTINGS.autoColorization = clone(snapshot.autoColorization);
      }
      if (snapshot.autoColorizationCollapsed !== undefined) {
        SETTINGS.autoColorizationCollapsed = snapshot.autoColorizationCollapsed === true;
      }
      // Send to Plotter settings: validated field by field by the panel module (unknown keys dropped).
      if (snapshot.plotter && typeof snapshot.plotter === 'object') {
        const stp = window.Vectura?.UI?.Modals?.SendToPlotter;
        if (stp && typeof stp.sanitizeSettings === 'function') SETTINGS.plotter = stp.sanitizeSettings(snapshot.plotter);
      }
      if (snapshot.pensCollapsed !== undefined) {
        SETTINGS.pensCollapsed = snapshot.pensCollapsed === true;
      }
      // activeTool intentionally NOT restored — a page refresh always boots
      // into the default Select tool regardless of what was persisted.
      SETTINGS.scissorMode = takeEnum('scissorMode', SETTINGS.scissorMode, ['line', 'shape', 'all']);
      SETTINGS.penMode = takeEnum('penMode', SETTINGS.penMode, ['draw', 'erase', 'shape']);
      if (Array.isArray(snapshot.pens) && snapshot.pens.length) {
        // Validate each pen entry through the shared pen validator (id, hex
        // colour, finite width, and the pen-model fields: model / size /
        // effect / color2 / clamped ink overrides; ids capped at
        // PEN_MODELS.LIMITS.penIdMaxLen). Names are capped at 128
        // characters; at most 32 pens.
        const validatePen = window.Vectura?.PenValidate?.validatePen;
        const cleanPens = [];
        for (let i = 0; i < snapshot.pens.length && i < 32; i++) {
          const p = snapshot.pens[i];
          if (!p || typeof p !== 'object') continue;
          const valid = typeof validatePen === 'function' ? validatePen(p) : null;
          if (!valid) { warn('pens[' + i + ']', p); continue; }
          const { id, color } = valid;
          const name = (typeof p.name === 'string' && p.name.length <= 128) ? p.name : id;
          const pen = { id, name, color, width: valid.width };
          ['model', 'size', 'effect', 'color2', 'ink', 'drawSpeedPct', 'travelSpeedPct' /* w4-output-b */].forEach((key) => { if (valid[key] !== undefined) pen[key] = valid[key]; });
          // Theme-managed Pen 1: explicit flag, else (pre-flag snapshot) a
          // colour equal to a theme default.
          if (typeof p.themeManaged === 'boolean') pen.themeManaged = p.themeManaged;
          else if (id === 'pen-1') pen.themeManaged = THEME_PEN1_DEFAULTS.has(`${color}`.toLowerCase());
          cleanPens.push(pen);
        }
        if (cleanPens.length) SETTINGS.pens = cleanPens;
      }
      const clampPane = (v) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return null;
        return Math.max(200, Math.min(520, Math.round(n)));
      };
      const left = clampPane(snapshot.paneLeftWidth);
      const right = clampPane(snapshot.paneRightWidth);
      if (left != null) {
        SETTINGS.paneLeftWidth = left;
        if (typeof document !== 'undefined') {
          document.documentElement.style.setProperty('--pane-left-width', `${left}px`);
        }
      } else if ('paneLeftWidth' in snapshot) {
        warn('paneLeftWidth', snapshot.paneLeftWidth);
      }
      if (right != null) {
        SETTINGS.paneRightWidth = right;
        if (typeof document !== 'undefined') {
          document.documentElement.style.setProperty('--pane-right-width', `${right}px`);
        }
      } else if ('paneRightWidth' in snapshot) {
        warn('paneRightWidth', snapshot.paneRightWidth);
      }
      SETTINGS.showTourOnFirstLaunch = snapshot.showTourOnFirstLaunch === true;
      SETTINGS.tourSeen = snapshot.tourSeen === true;
      // A snapshot written before the Start Page (or a partial one) carries no startPage: keep what is set.
      if ('startPage' in snapshot) SETTINGS.startPage = sanitizeStartPage(snapshot.startPage);
      // toolbarDock: null is the canonical "no dock" sentinel; otherwise enum.
      if ('toolbarDock' in snapshot) {
        if (snapshot.toolbarDock == null) {
          SETTINGS.toolbarDock = null;
        } else {
          const TOOLBAR_DOCKS = ['left', 'right', 'top', 'bottom'];
          const dock = V && V.fromEnum(snapshot.toolbarDock, TOOLBAR_DOCKS);
          if (dock) SETTINGS.toolbarDock = dock;
          else { warn('toolbarDock', snapshot.toolbarDock); SETTINGS.toolbarDock = null; }
        }
      }
      // toolbarX/Y default to null (no float position recorded). Only accept
      // an actual number; missing-or-null leaves SETTINGS.toolbarX/Y at null.
      const tbx = (typeof snapshot.toolbarX === 'number')
        ? (V && V.finiteInRange(snapshot.toolbarX, -1000000, 1000000))
        : null;
      SETTINGS.toolbarX = tbx == null ? null : tbx;
      const tby = (typeof snapshot.toolbarY === 'number')
        ? (V && V.finiteInRange(snapshot.toolbarY, -1000000, 1000000))
        : null;
      SETTINGS.toolbarY = tby == null ? null : tby;
      SETTINGS.toolbarLocked = snapshot.toolbarLocked === true;
      SETTINGS.toolbarHorizontal = snapshot.toolbarHorizontal === true;
      SETTINGS.leftPaneCollapsed = snapshot.leftPaneCollapsed === true;
      SETTINGS.rightPaneCollapsed = snapshot.rightPaneCollapsed === true;
      SETTINGS.touchWideLeftPaneCollapsed = snapshot.touchWideLeftPaneCollapsed === true;
      SETTINGS.touchWideRightPaneCollapsed = snapshot.touchWideRightPaneCollapsed === true;
      SETTINGS.bottomPaneCollapsed = snapshot.bottomPaneCollapsed === true;
      if (typeof snapshot.bottomPaneHeight === 'number') {
        const bottomPaneHeight = V && V.finiteInRange(snapshot.bottomPaneHeight, 50, 10000);
        if (bottomPaneHeight != null) {
          SETTINGS.bottomPaneHeight = bottomPaneHeight;
          if (typeof document !== 'undefined') {
            document.documentElement.style.setProperty('--bottom-pane-height', `${bottomPaneHeight}px`);
          }
        } else {
          warn('bottomPaneHeight', snapshot.bottomPaneHeight);
        }
      }
    }

    applyPreferencesFromCookie() {
      // localStorage is primary (no Safari ITP 7-day cap, survives file:// in
      // most browsers). Cookie is back-compat fallback for older saved state.
      const lsRaw = this.readLocalStorage(PREFERENCE_STORAGE_KEY);
      const cookieRaw = this.readCookie(this.preferenceCookieName);
      // Cookie may be base64-encoded (btoa) or legacy URL-encoded (encodeURIComponent).
      // Try base64 first; fall back to URL-decode for cookies written by older builds.
      let decodedCookie = null;
      if (cookieRaw) {
        try { decodedCookie = decodePrefsCookie(cookieRaw); } catch (_) {
          try { decodedCookie = decodeURIComponent(cookieRaw); } catch (_2) { /* ignore */ }
        }
      }
      const candidates = [lsRaw, decodedCookie];
      for (const raw of candidates) {
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
          this.applyPreferenceSnapshot(data);
          return true;
        } catch (_) { /* try next */ }
      }
      if (cookieRaw && !lsRaw) {
        console.warn('[Preferences] Failed to parse saved preferences');
      }
      return false;
    }

    persistPreferences(options = {}) {
      const { force = false } = options;
      const enabled = SETTINGS.cookiePreferencesEnabled === true;
      if (!enabled && !force) {
        this.clearPreferenceCookie();
        return;
      }
      const snapshot = this.getPreferenceSnapshot();
      const json = JSON.stringify({ version: 1, data: snapshot });
      if (!force && json === this.lastPreferenceHash) return;
      this.lastPreferenceHash = json;
      this.writeLocalStorage(PREFERENCE_STORAGE_KEY, json);
      // base64 reduces cookie size vs encodeURIComponent (~33% vs ~45% overhead); the value is trimmed to
      // PREFERENCE_COOKIE_BUDGET (localStorage above keeps the full snapshot).
      this.writeCookie(this.preferenceCookieName, buildPreferenceCookieValue(snapshot), PREFERENCE_COOKIE_MAX_AGE);
    }

    persistPreferencesDebounced(delay = 280) {
      if (this.preferencePersistTimer) {
        window.clearTimeout(this.preferencePersistTimer);
      }
      this.preferencePersistTimer = window.setTimeout(() => {
        this.preferencePersistTimer = null;
        this.persistPreferences();
      }, Math.max(0, delay));
    }

    // ---- Start Page ----------------------------------------------------------------------------------
    // Launch rule. AUTOMATION RULE: under automation (navigator.webdriver) the page does not open on launch
    // unless the URL carries ?startPage=launch, so the existing specs keep booting into the editor.
    shouldShowStartPageOnLaunch(opts = {}) {
      const webdriver = 'webdriver' in opts ? opts.webdriver === true : (typeof navigator !== 'undefined' && navigator.webdriver === true);
      const search = 'search' in opts ? `${opts.search || ''}` : (typeof location !== 'undefined' ? location.search : '');
      if (SETTINGS.startPage?.showOnLaunch === false) return false;
      if (webdriver && !/[?&]startPage=launch(&|$)/.test(search)) return false;
      return true;
    }

    showStartPageOnLaunchIfWanted(opts = {}) {
      if (!this.startPage || !this.shouldShowStartPageOnLaunch(opts)) return false;
      this.startPage.show();
      return true;
    }

    openStartPage() {
      this.startPage?.show();
    }

    _toast(message, variant = 'info', action = null, duration = null) {
      const T = window.Vectura?.UI?.overlays?.Toast;
      if (!T || typeof T.show !== 'function') return null;
      try {
        return T.show({ message, variant, duration: duration || (action ? 8000 : 3500), ...(action ? { action } : {}) });
      } catch (_) { return null; }
    }

    _syncStartPagePrefs() {
      const box = typeof document !== 'undefined' ? document.getElementById('set-show-start-page') : null;
      if (box) box.checked = SETTINGS.startPage?.showOnLaunch !== false;
      const cookie = typeof document !== 'undefined' ? document.getElementById('set-cookie-preferences') : null;
      if (cookie) cookie.checked = SETTINGS.cookiePreferencesEnabled === true;
      this.startPage?.syncPrefs?.();
    }

    /**
     * A setting that only survives if preferences are saved asks for that. When "Save preferences in cookie" is
     * off, it is turned on and persisted, and a toast says so with an Undo that restores BOTH the cookie setting
     * and (through `undo`) the caller's own setting. Returns { changed } (true when it flipped the cookie setting).
     */
    ensurePreferencePersistence({ message, undo } = {}) {
      if (SETTINGS.cookiePreferencesEnabled === true) {
        this.persistPreferences({ force: true });
        return { changed: false };
      }
      SETTINGS.cookiePreferencesEnabled = true;
      this.persistPreferences({ force: true });
      this._syncStartPagePrefs();
      this._toast(message || 'Saving preferences in a cookie was turned on so this is remembered.', 'info', {
        label: 'Undo',
        onAction: () => {
          SETTINGS.cookiePreferencesEnabled = false;
          try { if (typeof undo === 'function') undo(); } finally {
            this.clearPreferenceCookie();
            this._syncStartPagePrefs();
          }
        },
      });
      return { changed: true };
    }

    setShowStartPageOnLaunch(on) {
      const sp = SETTINGS.startPage || (SETTINGS.startPage = sanitizeStartPage({}));
      const next = on !== false && on !== 0;
      const prev = sp.showOnLaunch !== false;
      if (prev === next) { this._syncStartPagePrefs(); return; }
      sp.showOnLaunch = next;
      if (next) {
        this.persistPreferences();
      } else {
        const mod = /mac|iphone|ipad|ipod/i.test(`${navigator.platform || ''} ${navigator.userAgent || ''}`) ? '⌘' : 'Ctrl+';
        this.ensurePreferencePersistence({
          message: `The Start Page will not open on launch. Save preferences in cookie was turned on so this sticks. Re-enable it in Document Setup (${mod}K), History & Preferences.`,
          undo: () => {
            sp.showOnLaunch = prev;
            this.persistPreferences();
          },
        });
      }
      this._syncStartPagePrefs();
    }

    // ---- unsaved changes + New Canvas ----------------------------------------------------------------
    _documentFingerprint() {
      try {
        return JSON.stringify([
          this.engine.exportState(), SETTINGS.pens, SETTINGS.paper,
          SETTINGS.paperSize, SETTINGS.paperWidth, SETTINGS.paperHeight, SETTINGS.paperOrientation,
          SETTINGS.inkMix && SETTINGS.inkMix.count, // w2-ink-a: the Ink set pen count
        ]);
      } catch (_) { return `${Math.random()}`; }
    }

    markDocumentClean() {
      this._cleanFingerprint = this._documentFingerprint();
      this.recovery?.onClean?.(); // saved / replaced: the autosave snapshot of this document is no longer needed
    }

    // A recovered document is not saved anywhere yet: make it count as unsaved.
    markDocumentDirty() {
      this._cleanFingerprint = '\u0000unsaved';
    }

    isDocumentDirty() {
      return this._documentFingerprint() !== this._cleanFingerprint;
    }

    // Resolves true when it is fine to replace the document: nothing unsaved, or the user chose to discard.
    confirmDiscardChanges({ title = 'Discard unsaved changes?', message, confirmLabel = 'Discard' } = {}) {
      if (!this.isDocumentDirty()) return Promise.resolve(true);
      const Dialog = window.Vectura?.UI?.overlays?.Dialog;
      if (typeof Dialog !== 'function') return Promise.resolve(true);
      return new Promise((resolve) => {
        let dlg = null;
        let settled = false;
        const settle = (value) => {
          if (settled) return;
          settled = true;
          resolve(value);
          setTimeout(() => { try { dlg?.destroy(); } catch (_) { /* noop */ } }, 0);
        };
        dlg = Dialog(document.body, {
          title,
          message: message || 'The canvas has changes that are not saved to a file. Replacing it cannot be undone.',
          confirmLabel, cancelLabel: 'Keep editing', destructive: true,
          onConfirm: () => settle(true),
          onCancel: () => settle(false),
        });
        dlg.open();
      });
    }

    /**
     * File > Close: drop the current project (asking first when it has unsaved changes), leave a blank canvas and
     * show the Start Page. Plates follow the works list: a never-saved project was never a plate, so the example
     * plates are back; an opened or saved file stays the only plate until its Clear in Recent.
     */
    async closeProject() {
      if (!(await this.confirmDiscardChanges({
        title: 'Close this project?',
        message: 'The current canvas has changes that are not saved to a file. Closing discards them, and that cannot be undone.',
        confirmLabel: 'Close',
      }))) return false;
      if (!(await this.newCanvas({ paper: this.getNewCanvasPaper(), confirm: false }))) return false;
      this.startPage?.show?.();
      return true;
    }

    getNewCanvasPaper() {
      return SETTINGS.startPage?.newPaper || 'A3';
    }

    /** Replace the document with an empty one on the chosen paper. Resolves true when it happened. */
    async newCanvas({ paper, confirm = true } = {}) {
      const papers = window.Vectura.NEW_CANVAS_PAPERS || {};
      const key = papers[paper] ? paper : (papers[this.getNewCanvasPaper()] ? this.getNewCanvasPaper() : Object.keys(papers)[0]);
      const conf = papers[key];
      if (!conf) return false;
      if (confirm && !(await this.confirmDiscardChanges({
        title: 'Start a new canvas?',
        message: 'The current canvas has changes that are not saved to a file. A new canvas replaces it, and that cannot be undone.',
        confirmLabel: 'New canvas',
      }))) return false;
      const MACHINES = window.Vectura.MACHINES || {};
      /* w2-presentation */ window.Vectura.UI?.Presentation?.fileBeforeReplace?.(); /* end w2-presentation */
      const state = this.captureState();
      state.engine.layers = [];
      state.engine.activeLayerId = null;
      state.selectedLayerIds = [];
      state.selectedLayerId = null;
      delete state.settings.startPageFill; // a blank canvas carries no opened piece's special fill
      // A standard canvas: no opened piece's paper or pens carry over. The paper resolves like a cold start (the
      // user's default paper, else the theme's plain sheet) and the pens are the stock set, Pen 1 following the paper.
      delete state.settings.paper;
      delete state.settings.bgColor;
      const stockPens = window.Vectura.DEFAULT_PENS;
      if (Array.isArray(stockPens) && stockPens.length) state.settings.pens = stockPens.map((pen) => ({ ...pen }));
      state.settings.paperSize = conf.machine;
      let w;
      let hgt;
      if (conf.widthIn) {
        w = conf.widthIn * 25.4;
        hgt = conf.heightIn * 25.4;
      } else {
        w = MACHINES[conf.machine]?.width ?? SETTINGS.paperWidth;
        hgt = MACHINES[conf.machine]?.height ?? SETTINGS.paperHeight;
      }
      // The chip caption reads "long x short mm - landscape": set the orientation from the chip's config
      // (landscape unless it says otherwise) so a portrait document does not leak into the new sheet.
      const orientation = conf.orientation === 'portrait' ? 'portrait' : 'landscape';
      const long = Math.max(w, hgt);
      const short = Math.min(w, hgt);
      state.settings.paperOrientation = orientation;
      state.settings.paperWidth = orientation === 'landscape' ? long : short;
      state.settings.paperHeight = orientation === 'landscape' ? short : long;
      this.applyState(state);
      this.syncPen1ToPaper();
      this.engine.setProfile(SETTINGS.paperSize);
      this.ui?.initSettingsValues?.();
      this.renderer?.center?.();
      this.history = [];
      this.redoStack = [];
      this.pushHistory();
      this.markDocumentClean();
      this.currentRecentId = null; // a Save after New Canvas starts a new recent
      this.documentName = null;
      this.documentHandle = null; // New Canvas has no file to save over
      /* w2-presentation */ window.Vectura.UI?.Presentation?.fileLoaded?.(null); /* end w2-presentation */
      this.render();
      return true;
    }

    // Paper selector: migrate/validate the default paper from a preference
    // snapshot. A snapshot written by a pre-paper build has no paperDefault;
    // there, a saved bgColor that differs from that theme's document colour
    // was a deliberate background choice and becomes the default paper. A
    // theme-matching colour is just the theme's own sheet: no default, so
    // theme toggles keep recolouring the paper as before.
    applyPaperDefaultPreference(snapshot) {
      const PaperModel = window.Vectura.Paper;
      if (!PaperModel || !snapshot || typeof snapshot !== 'object') return;
      if ('paperDefault' in snapshot) {
        const raw = snapshot.paperDefault;
        SETTINGS.paperDefault = raw && typeof raw === 'object' ? PaperModel.normalize(raw) : null;
        return;
      }
      const V = window.Vectura.Validators;
      const bg = snapshot.bgColor;
      if (!(V ? V.isHexColor(bg) : PaperModel.isHexColor(bg))) return;
      const theme = getThemeConfig(snapshot.uiTheme ?? SETTINGS.uiTheme);
      const themeBg = PaperModel.toHex6(theme && theme.documentBg);
      SETTINGS.paperDefault = PaperModel.toHex6(bg) !== themeBg ? PaperModel.fromLegacyBg(bg) : null;
    }

    // Cold boot / document start: the project paper starts from the user's
    // default paper, else a plain sheet in the (possibly theme-synced) colour.
    initDocumentPaper() {
      const PaperModel = window.Vectura.Paper;
      if (!PaperModel) return null;
      // The previous project's colour (the bgColor preference mirror) never
      // leaks into a new document: default paper, else the theme's sheet.
      const start = SETTINGS.paperDefault
        ? PaperModel.normalize(SETTINGS.paperDefault)
        : PaperModel.builtinDefault();
      const paper = PaperModel.setActive(start, { render: false });
      this.syncPen1ToPaper();
      return paper;
    }

    // Pen 1's colour for ink on `paper` under `theme`: the theme's own Pen 1
    // when it reads on the paper (WCAG contrast ≥ 3), else the most legible
    // Pen 1 among the same skin family's themes (then any theme).
    pen1ColorForPaper(theme, paper) {
      const PaperModel = window.Vectura.Paper;
      const bg = paper && paper.color;
      const contrast = (c) => {
        const a = PaperModel.luminance(c);
        const b = PaperModel.luminance(bg);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      if (theme && theme.pen1Color && contrast(theme.pen1Color) >= 3) return theme.pen1Color;
      const family = theme && theme.family;
      const pick = (list) => list.reduce((best, c) => (!best || contrast(c) > contrast(best) ? c : best), null);
      const all = Object.values(THEMES).filter((t) => t && t.pen1Color);
      const fam = all.filter((t) => t.family === family).map((t) => t.pen1Color);
      const best = pick(fam.length ? fam : all.map((t) => t.pen1Color));
      return best && contrast(best) >= 3 ? best : (PaperModel.luminance(bg) >= 0.18 ? '#000000' : '#ffffff');
    }

    // Recolour Pen 1 (and layers drawn with it) for the current paper, but
    // only while Pen 1 is theme-managed (pen.themeManaged): a pen the user
    // picked is never changed. Returns true when it changed.
    syncPen1ToPaper(theme = getThemeConfig(SETTINGS.uiTheme)) {
      const PaperModel = window.Vectura.Paper;
      if (!Array.isArray(SETTINGS.pens) || !SETTINGS.pens.length) return false;
      const pen1 = SETTINGS.pens.find((pen) => pen?.id === 'pen-1') || SETTINGS.pens[0];
      if (!pen1) return false;
      const current = `${pen1.color || ''}`.toLowerCase();
      // Only a theme-managed Pen 1 follows the paper; any user edit clears
      // the flag (pens panel), so a deliberate #000/#fff stays put.
      if (pen1.themeManaged !== true) return false;
      const target = PaperModel
        ? this.pen1ColorForPaper(theme, PaperModel.effective())
        : (theme && theme.pen1Color) || pen1.color;
      if (!target || target.toLowerCase() === current) return false;
      pen1.color = target;
      if (this.engine?.layers?.length) {
        this.engine.layers.forEach((layer) => {
          if (layer.penId === pen1.id) layer.color = target;
        });
      }
      return true;
    }

    // Write (or clear, with null) the user's single default paper. A
    // preference, not a document edit: no undo entry, persisted immediately.
    setPaperDefault(cfg) {
      const PaperModel = window.Vectura.Paper;
      if (!PaperModel) return null;
      const next = cfg && typeof cfg === 'object' ? PaperModel.normalize(cfg) : null;
      SETTINGS.paperDefault = next;
      PaperModel.saveDefault(next);
      this.persistPreferencesDebounced();
      this.ui?.refreshPaperUI?.();
      return next;
    }

    // Project paper write from the UI. history:true pushes one undo checkpoint.
    setProjectPaper(cfg, { history = true } = {}) {
      const PaperModel = window.Vectura.Paper;
      if (!PaperModel) return null;
      // One undo step covers the paper AND the Pen 1 legibility follow-up.
      const next = PaperModel.setActive(cfg, { app: this, history, render: false });
      if (this.syncPen1ToPaper()) {
        this.ui?.renderPens?.();
        this.ui?.renderLayers?.();
      }
      this.ui?.refreshPaperUI?.();
      if (this.renderer) this.render();
      return next;
    }

    captureState() {
      const selectedLayerIds = Array.from(this.renderer?.selectedLayerIds || []).filter(Boolean);
      return {
        engine: this.engine.exportState(),
        settings: {
          margin: SETTINGS.margin,
          speedDown: SETTINGS.speedDown,
          speedUp: SETTINGS.speedUp,
          precision: SETTINGS.precision,
          strokeWidth: SETTINGS.strokeWidth,
          strokeWidthOverride: SETTINGS.strokeWidthOverride === true,
          bgColor: SETTINGS.bgColor,
          // Paper selector: the project's paper (type/colour/texture/bleed/seed).
          // bgColor above stays as its colour mirror for older readers/builds.
          paper: window.Vectura.Paper ? window.Vectura.Paper.effective() : null,
          undoSteps: SETTINGS.undoSteps,
          truncate: SETTINGS.truncate,
          cropExports: SETTINGS.cropExports,
          removeHiddenGeometry: SETTINGS.removeHiddenGeometry,
          outsideOpacity: SETTINGS.outsideOpacity,
          marginLineVisible: SETTINGS.marginLineVisible,
          marginLineWeight: SETTINGS.marginLineWeight,
          marginLineColor: SETTINGS.marginLineColor,
          marginLineDotting: SETTINGS.marginLineDotting,
          showGuides: SETTINGS.showGuides,
          snapGuides: SETTINGS.snapGuides,
          showCoordinateReadout: SETTINGS.showCoordinateReadout !== false,
          showCenterPoint: SETTINGS.showCenterPoint !== false,
          contextualHints: SETTINGS.contextualHints !== false,
          contextBarEnabled: SETTINGS.contextBarEnabled !== false,
          contextBar: SETTINGS.contextBar ? clone(SETTINGS.contextBar) : null,
          toolDrawerView: SETTINGS.toolDrawerView === 'list' ? 'list' : 'grid',
          selectionOutline: SETTINGS.selectionOutline,
          selectionOutlineColor: SETTINGS.selectionOutlineColor,
          selectionOutlineWidth: SETTINGS.selectionOutlineWidth,
          selectionOutlineHide3d: SETTINGS.selectionOutlineHide3d !== false,
          gridOverlay: SETTINGS.gridOverlay,
          uiSections: SETTINGS.uiSections ? clone(SETTINGS.uiSections) : null,
          aboutVisible: SETTINGS.aboutVisible !== false,
          documentUnits: normalizeDocumentUnits(SETTINGS.documentUnits),
          paperSize: SETTINGS.paperSize,
          paperWidth: SETTINGS.paperWidth,
          paperHeight: SETTINGS.paperHeight,
          paperOrientation: SETTINGS.paperOrientation,
          showDocumentDimensions: SETTINGS.showDocumentDimensions === true,
          preview3dQuality: SETTINGS.preview3dQuality,
          optimizationScope: SETTINGS.optimizationScope,
          optimizationPreview: SETTINGS.optimizationPreview,
          optimizationExport: SETTINGS.optimizationExport,
          optimizationOverlayColor: SETTINGS.optimizationOverlayColor,
          optimizationOverlaySecondaryColor: SETTINGS.optimizationOverlaySecondaryColor,
          optimizationOverlayWidth: SETTINGS.optimizationOverlayWidth,
          plotterOptimize: SETTINGS.plotterOptimize,
          paletteId: SETTINGS.paletteId,
          autoColorization: SETTINGS.autoColorization ? clone(SETTINGS.autoColorization) : null,
          autoColorizationCollapsed: SETTINGS.autoColorizationCollapsed,
          activeTool: SETTINGS.activeTool,
          scissorMode: SETTINGS.scissorMode,
          penMode: SETTINGS.penMode,
          cookiePreferencesEnabled: SETTINGS.cookiePreferencesEnabled === true,
          lightSource: SETTINGS.lightSource ? { ...SETTINGS.lightSource } : null,
          optimizationDefaults: SETTINGS.optimizationDefaults
            ? clone(SETTINGS.optimizationDefaults)
            : null,
          pens: SETTINGS.pens ? clone(SETTINGS.pens) : [],
          globalLayerCount: SETTINGS.globalLayerCount,
          // Start Page: the special fill an opened piece was showing (kept only when set, so plain files are unchanged).
          ...(SETTINGS.startPageFill ? { startPageFill: clone(SETTINGS.startPageFill) } : {}),
          // w2-ink-a: the Ink set pen count (absent when never set, so older files and plain documents are unchanged).
          ...(SETTINGS.inkMix && Number.isFinite(Number(SETTINGS.inkMix.count)) ? { inkMix: { count: Number(SETTINGS.inkMix.count) } } : {}),
        },
        selectedLayerId: this.renderer.selectedLayerId,
        selectedLayerIds,
        layerLockedIds: Array.from(this.ui?.layerLockedIds || []),
      };
    }

    applyState(state) {
      if (!state) return;
      // Undo/redo/open rebuild every Layer object via importState; end any active
      // edit session first so the controller can't keep an orphaned layer ref.
      this.textEdit?.notifyDocumentReplaced?.();
      // TUX-030: a Pen draft refers to the document being replaced. Drop it here so the tool
      // restore below cannot commit it as a layer in the restored document.
      if (this.renderer?.penDraft) this.renderer.cancelPenPath?.();
      const s = state.settings || {};
      // A document is untrusted input: numeric settings that reach the SVG export string are coerced, so a crafted
      // file cannot smuggle markup through them (an unusable value keeps the current setting).
      const numOr = (value, fallback) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) ? Number(value) : fallback;
      SETTINGS.margin = numOr(s.margin, SETTINGS.margin);
      SETTINGS.speedDown = s.speedDown ?? SETTINGS.speedDown;
      SETTINGS.speedUp = s.speedUp ?? SETTINGS.speedUp;
      SETTINGS.precision = numOr(s.precision, SETTINGS.precision);
      SETTINGS.strokeWidth = numOr(s.strokeWidth, SETTINGS.strokeWidth);
      SETTINGS.strokeWidthOverride = s.strokeWidthOverride === true;
      // Paper selector: state.paper > legacy bgColor > user default > built-in.
      if (window.Vectura.Paper) {
        const paper = window.Vectura.Paper.resolveProjectPaper(s, SETTINGS.paperDefault);
        SETTINGS.paper = paper;
        SETTINGS.bgColor = paper.color;
      } else {
        SETTINGS.bgColor = s.bgColor ?? SETTINGS.bgColor;
      }
      if (s.startPageFill && typeof s.startPageFill === 'object' && typeof s.startPageFill.kind === 'string') SETTINGS.startPageFill = clone(s.startPageFill);
      else delete SETTINGS.startPageFill;
      SETTINGS.undoSteps = s.undoSteps ?? SETTINGS.undoSteps;
      SETTINGS.truncate = s.truncate ?? SETTINGS.truncate;
      SETTINGS.cropExports = s.cropExports ?? SETTINGS.cropExports;
      SETTINGS.removeHiddenGeometry = s.removeHiddenGeometry ?? SETTINGS.removeHiddenGeometry;
      SETTINGS.outsideOpacity = s.outsideOpacity ?? SETTINGS.outsideOpacity;
      SETTINGS.marginLineVisible = s.marginLineVisible ?? SETTINGS.marginLineVisible;
      SETTINGS.marginLineWeight = s.marginLineWeight ?? SETTINGS.marginLineWeight;
      SETTINGS.marginLineColor = s.marginLineColor ?? SETTINGS.marginLineColor;
      SETTINGS.marginLineDotting = s.marginLineDotting ?? SETTINGS.marginLineDotting;
      SETTINGS.showGuides = s.showGuides ?? SETTINGS.showGuides;
      SETTINGS.snapGuides = s.snapGuides ?? SETTINGS.snapGuides;
      SETTINGS.contextualHints = s.contextualHints ?? SETTINGS.contextualHints;
      SETTINGS.contextBarEnabled = s.contextBarEnabled ?? SETTINGS.contextBarEnabled;
      SETTINGS.contextBar = s.contextBar ? clone(s.contextBar) : SETTINGS.contextBar;
      if (s.toolDrawerView === 'grid' || s.toolDrawerView === 'list') SETTINGS.toolDrawerView = s.toolDrawerView;
      SETTINGS.selectionOutline = s.selectionOutline ?? SETTINGS.selectionOutline;
      SETTINGS.selectionOutlineColor = s.selectionOutlineColor ?? SETTINGS.selectionOutlineColor;
      SETTINGS.selectionOutlineWidth = s.selectionOutlineWidth ?? SETTINGS.selectionOutlineWidth;
      SETTINGS.selectionOutlineHide3d = s.selectionOutlineHide3d ?? SETTINGS.selectionOutlineHide3d;
      SETTINGS.gridOverlay = s.gridOverlay ?? SETTINGS.gridOverlay;
      if (s.uiSections && typeof s.uiSections === 'object') {
        SETTINGS.uiSections = clone(s.uiSections);
      }
      if (s.aboutVisible !== undefined) SETTINGS.aboutVisible = s.aboutVisible !== false;
      SETTINGS.documentUnits = normalizeDocumentUnits(s.documentUnits ?? SETTINGS.documentUnits);
      SETTINGS.paperSize = s.paperSize ?? SETTINGS.paperSize;
      SETTINGS.paperWidth = s.paperWidth ?? SETTINGS.paperWidth;
      SETTINGS.paperHeight = s.paperHeight ?? SETTINGS.paperHeight;
      SETTINGS.paperOrientation = s.paperOrientation ?? SETTINGS.paperOrientation;
      SETTINGS.showDocumentDimensions = s.showDocumentDimensions === true;
      SETTINGS.preview3dQuality = s.preview3dQuality ?? SETTINGS.preview3dQuality;
      SETTINGS.optimizationScope = s.optimizationScope ?? SETTINGS.optimizationScope;
      SETTINGS.optimizationPreview = s.optimizationPreview ?? SETTINGS.optimizationPreview;
      SETTINGS.optimizationExport = s.optimizationExport ?? SETTINGS.optimizationExport;
      SETTINGS.optimizationOverlayColor = s.optimizationOverlayColor ?? SETTINGS.optimizationOverlayColor;
      SETTINGS.optimizationOverlaySecondaryColor = s.optimizationOverlaySecondaryColor ?? SETTINGS.optimizationOverlaySecondaryColor;
      SETTINGS.optimizationOverlayWidth = s.optimizationOverlayWidth ?? SETTINGS.optimizationOverlayWidth;
      SETTINGS.plotterOptimize = s.plotterOptimize ?? SETTINGS.plotterOptimize;
      SETTINGS.paletteId = s.paletteId ?? SETTINGS.paletteId;
      if (s.autoColorization) SETTINGS.autoColorization = clone(s.autoColorization);
      if (s.autoColorizationCollapsed !== undefined) {
        SETTINGS.autoColorizationCollapsed = s.autoColorizationCollapsed;
      }
      SETTINGS.activeTool = s.activeTool ?? SETTINGS.activeTool;
      SETTINGS.scissorMode = s.scissorMode ?? SETTINGS.scissorMode;
      SETTINGS.penMode = s.penMode ?? SETTINGS.penMode;
      SETTINGS.cookiePreferencesEnabled = s.cookiePreferencesEnabled ?? SETTINGS.cookiePreferencesEnabled;
      SETTINGS.lightSource = s.lightSource ?? SETTINGS.lightSource;
      if (s.optimizationDefaults) {
        SETTINGS.optimizationDefaults = clone(s.optimizationDefaults);
      }
      if (Array.isArray(s.pens) && s.pens.length) {
        // SECURITY: .vectura is untrusted input. SETTINGS.pens is rendered
        // into innerHTML by several panels (layers-panel, pens-panel,
        // pattern-designer). Validate every field before persisting so a
        // hostile pen.color="\"><img onerror=...> cannot survive an import.
        const validator = window.Vectura?.PenValidate?.validatePens;
        const validated = typeof validator === 'function' ? validator(s.pens) : clone(s.pens);
        if (validated.length) {
          // Paper selector: a file without the themeManaged flag is legacy.
          // Pre-paper files (no settings.paper): Pen 1 is managed only if it
          // still has a theme-default colour. Files that have paper but no
          // flag: leave Pen 1 alone.
          const legacy = !(s.paper && typeof s.paper === 'object');
          validated.forEach((pen) => {
            if (pen.id !== 'pen-1' || typeof pen.themeManaged === 'boolean') return;
            pen.themeManaged = legacy && THEME_PEN1_DEFAULTS.has(`${pen.color || ''}`.toLowerCase());
          });
          SETTINGS.pens = validated;
        }
      }
      SETTINGS.globalLayerCount = s.globalLayerCount ?? SETTINGS.globalLayerCount;
      // w2-ink-a: restore the Ink set pen count; a file without one follows its pen list (the old behavior).
      {
        const mixCount = Number(s.inkMix && s.inkMix.count);
        const rest = { ...(SETTINGS.inkMix || {}) };
        delete rest.count;
        SETTINGS.inkMix = Number.isFinite(mixCount) && mixCount >= 1
          ? { ...rest, count: window.Vectura?.InkMix?.clampCount ? window.Vectura.InkMix.clampCount(mixCount) : mixCount }
          : rest;
      }
      if (this.engine && SETTINGS.paperSize) {
        this.engine.setProfile(SETTINGS.paperSize);
      }
      const priorLayerIds = new Set((this.engine.layers || []).map((l) => l.id));
      this.engine.importState(state.engine);
      const selectedIds = Array.isArray(state.selectedLayerIds)
        ? state.selectedLayerIds.filter((id) => this.engine.layers.some((layer) => layer.id === id))
        : [];
      const selectedId = (
        (state.selectedLayerId && selectedIds.includes(state.selectedLayerId) && state.selectedLayerId)
        || selectedIds[0]
        || this.engine.activeLayerId
      );
      this.renderer.setSelection(selectedIds.length ? selectedIds : (selectedId ? [selectedId] : []), selectedId);
      this.renderer.directSelection = null;
      this.renderer.directDrag = null;
      this.renderer.directAuxSelections = [];
      this.engine.activeLayerId = selectedId;
      this.ui.initSettingsValues();
      this.ui.syncAutoColorizationPanel?.();
      this.ui.refreshPaperUI?.();
      if (this.ui.setActiveTool) this.ui.setActiveTool(SETTINGS.activeTool || 'select');
      if (this.ui.setScissorMode) this.ui.setScissorMode(SETTINGS.scissorMode || 'line');
      if (this.ui.setPenMode) this.ui.setPenMode(SETTINGS.penMode || 'draw');
      if (this.renderer && 'lightSource' in SETTINGS) {
        this.renderer.lightSource = SETTINGS.lightSource;
        this.renderer.lightSourceSelected = false;
      }
      this.applyTheme(SETTINGS.uiTheme, {
        persist: false,
        syncPen1: false,
        syncDocumentBg: false,
        refreshUi: true,
        render: false,
      });
      // TUX-037: a restore brings back lock state only for layers it resurrects
      // (absent before applyState) or their children. Locks set after the
      // checkpoint on surviving layers are left alone.
      if (Array.isArray(state.layerLockedIds) && this.ui.layerLockedIds) {
        const snapLayers = Array.isArray(state.engine?.layers) ? state.engine.layers : [];
        const restored = new Set(snapLayers.filter((l) => !priorLayerIds.has(l.id)).map((l) => l.id));
        const parentOf = new Map(snapLayers.map((l) => [l.id, l.parentId]));
        const wasRestored = (id) => {
          for (let cur = id, n = 0; cur && n < 50; cur = parentOf.get(cur), n += 1) {
            if (restored.has(cur)) return true;
          }
          return false;
        };
        state.layerLockedIds.forEach((id) => {
          if (wasRestored(id)) this.ui.layerLockedIds.add(id);
        });
      }
      this.ui.renderLayers();
      this.ui.renderPens();
      this.ui.buildControls();
      this.ui.updateFormula();
      // Batch R3: the Petal Designer window re-reads the restored layer (undo / redo rebuilt it).
      if (this.ui.syncPetalDesignerAfterRestore) this.ui.syncPetalDesignerAfterRestore();
      this.render();
      // Restore rasterPlane sources. Noise sources resolve synchronously inside
      // generate(); painted/imported sources decode their embedded data URL
      // asynchronously, so re-generate the affected layer once it lands.
      if (window.Vectura?.RasterPlaneSource?.rehydrateAll) {
        window.Vectura.RasterPlaneSource.rehydrateAll(this.engine, (layer) => {
          if (layer && this.engine.generate) this.engine.generate(layer.id);
          this.render();
        });
      }
      this.persistPreferencesDebounced();
    }

    applyTheme(nextTheme, options = {}) {
      const {
        persist = true,
        syncPen1 = false,
        syncDocumentBg = false,
        syncGridColor = false,
        refreshUi = true,
        render = true,
        system,
      } = options;
      // `system: true|false` sets whether the theme follows the OS; omitted leaves the mode as it is.
      if (typeof system === 'boolean') SETTINGS.uiThemeSystem = system;
      const themeName = normalizeThemeName(nextTheme ?? SETTINGS.uiTheme);
      const theme = getThemeConfig(themeName);
      if (!theme) return null;
      // Paper selector theme-sync rule needs the colour the sheet had under
      // the theme being left.
      const previousTheme = getThemeConfig(SETTINGS.uiTheme);
      SETTINGS.uiTheme = themeName;

      const root = document.documentElement;
      if (root) {
        root.dataset.uiSkin = themeName;
        // Rotation state ('dark' | 'lark' | 'light' | 'system') for CSS and for the Start Page toggle's observer.
        root.dataset.uiThemeMode = SETTINGS.uiThemeSystem === true ? 'system' : getThemeBrightness(themeName);
        root.style.colorScheme = theme.colorScheme || themeName;
        // Clear inline cssVars left by any previously-active theme before applying
        // this theme's set. Without this, cycling dark → lark → light → dark leaves
        // light's inline --color-control / --color-bg / etc. stuck on :root, since
        // dark only pushes a small subset and inline styles beat the :root rule.
        ALL_THEME_CSS_VAR_KEYS.forEach((key) => {
          root.style.removeProperty(key);
        });
        if (theme.cssVars && typeof theme.cssVars === 'object') {
          Object.entries(theme.cssVars).forEach(([key, value]) => {
            root.style.setProperty(key, value);
          });
        }
      }
      // Hand off skin-specific side-effects (stylesheet swap, motion vars, swap-suppression
      // window, vectura:skin-change dispatch) to SkinManager. SkinManager is a no-op if it
      // hasn't loaded yet (e.g. very early bootstrap), in which case the data-attrs above
      // are still enough for legacy CSS to paint correctly.
      const skinManager = window.Vectura && window.Vectura.SkinManager;
      if (skinManager && typeof skinManager.activate === 'function') {
        try {
          skinManager.activate(themeName);
        } catch (err) {
          // Don't let an unknown skin id throw out of applyTheme — log and continue.
          if (typeof console !== 'undefined') console.warn('[App] SkinManager.activate failed:', err);
        }
      }

      const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
      if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', theme.colorScheme || themeName);
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta && theme.metaThemeColor) themeColorMeta.setAttribute('content', theme.metaThemeColor);

      if (syncDocumentBg && theme.documentBg) {
        // Paper selector theme-sync rule: the theme recolours the sheet only
        // when the user has no default paper and the project paper is a plain
        // ('none') sheet still in the previous theme's own colour. A default,
        // a textured paper or a custom plain colour is never overwritten.
        const PaperModel = window.Vectura.Paper;
        if (!PaperModel) {
          SETTINGS.bgColor = theme.documentBg;
        } else if (PaperModel.themeMaySync(previousTheme && previousTheme.documentBg)) {
          const base = SETTINGS.paper || PaperModel.fromLegacyBg(theme.documentBg);
          PaperModel.setActive({ ...base, type: 'none', color: theme.documentBg }, { render: false });
        }
      }

      if (syncGridColor) {
        if (theme.gridColor) SETTINGS.gridColor = theme.gridColor;
        if (theme.gridMinorColor) SETTINGS.gridMinorColor = theme.gridMinorColor;
      }

      if (syncPen1) {
        // Pen 1 follows the PAPER it draws on (not the UI theme), and only
        // while it is still an untouched theme-default colour.
        this.syncPen1ToPaper(theme);
      }

      if (refreshUi && this.ui) {
        this.ui.refreshThemeUi?.();
        this.ui.renderPens?.();
        this.ui.renderLayers?.();
      }

      if (render && this.renderer) {
        this.render();
      } else if (persist) {
        this.persistPreferencesDebounced();
      }
      return theme;
    }

    // The rotation state both selectors render: mode is 'dark' | 'lark' | 'light' | 'system'.
    getThemeState() {
      const theme = normalizeThemeName(SETTINGS.uiTheme);
      const system = SETTINGS.uiThemeSystem === true;
      const mode = system ? 'system' : getThemeBrightness(theme);
      const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length];
      const label = THEME_MODE_LABELS[mode];
      const nextLabel = THEME_MODE_LABELS[next];
      const detail = system ? ` (${THEME_MODE_LABELS[getThemeBrightness(theme)]})` : '';
      return {
        mode,
        next,
        theme,
        label,
        nextLabel,
        description: `Theme: ${label}${detail}. Switch to ${nextLabel} theme.`,
      };
    }

    // Applies one rotation state within the active skin family. System resolves against the OS right now.
    setThemeMode(mode, options = {}) {
      const key = THEME_MODES.includes(`${mode}`) ? `${mode}` : null;
      if (!key) return null;
      const family = getThemeFamily(SETTINGS.uiTheme);
      const system = key === 'system';
      const next = system
        ? resolveSystemThemeId(SETTINGS.uiTheme)
        : (getThemeIdForFamilySlot(family, key) || normalizeThemeName(SETTINGS.uiTheme));
      return this.applyTheme(next, {
        persist: true,
        syncPen1: true,
        syncDocumentBg: true,
        syncGridColor: true,
        refreshUi: true,
        render: true,
        ...options,
        system,
      });
    }

    toggleTheme() {
      // Rotate dark -> lark -> light -> system -> dark within the active skin family (the classic-* themes when
      // Classic is active). The family itself is switched by the Modern/Classic toggle in Document Setup.
      return this.setThemeMode(this.getThemeState().next);
    }

    setThemeFamily(nextFamily) {
      const family = normalizeThemeFamily(nextFamily);
      const current = normalizeThemeName(SETTINGS.uiTheme);
      if (getThemeFamily(current) === family) return null;
      const slot = getThemeBrightness(current);
      const next = getThemeIdForFamilySlot(family, slot)
        || getThemeIdForFamilySlot(family, BRIGHTNESS_ORDER[0]);
      if (!next || next === current) return null;
      return this.applyTheme(next, {
        persist: true,
        syncPen1: true,
        syncDocumentBg: true,
        syncGridColor: true,
        refreshUi: true,
        render: true,
      });
    }

    // Follows prefers-color-scheme while the System theme is on. Installed once at boot; a change outside System
    // mode is ignored. The recolour uses the same sync flags as a manual toggle, so the paper theme-sync rule
    // (plain sheet in the old theme's colour follows, anything else stays) applies unchanged.
    watchSystemScheme() {
      if (this._systemSchemeMql || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      let mql = null;
      try { mql = window.matchMedia(SCHEME_QUERY); } catch (_) { mql = null; }
      if (!mql) return;
      this._systemSchemeMql = mql;
      this._systemSchemeHandler = () => {
        if (SETTINGS.uiThemeSystem !== true) return;
        const next = resolveSystemThemeId(SETTINGS.uiTheme);
        if (next === normalizeThemeName(SETTINGS.uiTheme)) return;
        this.applyTheme(next, {
          persist: true,
          syncPen1: true,
          syncDocumentBg: true,
          syncGridColor: true,
          refreshUi: true,
          render: true,
        });
      };
      if (typeof mql.addEventListener === 'function') mql.addEventListener('change', this._systemSchemeHandler);
      else if (typeof mql.addListener === 'function') mql.addListener(this._systemSchemeHandler);
    }

    getThemeFamily() {
      return getThemeFamily(SETTINGS.uiTheme);
    }

    // TUX-020: tell the HUD and the phone header whether Undo / Redo can act. canUndo needs two
    // entries: the newest is the live state's own checkpoint. Call after every history mutation.
    _notifyHistory() {
      try {
        if (typeof window === 'undefined' || typeof window.CustomEvent !== 'function') return;
        const history = Array.isArray(this.history) ? this.history : [];
        const redo = Array.isArray(this.redoStack) ? this.redoStack : [];
        window.dispatchEvent(new window.CustomEvent('vectura:history', {
          detail: { canUndo: history.length >= 2, canRedo: redo.length > 0 },
        }));
      } catch (_err) { /* never block history on a notify failure */ }
    }

    pushHistory() {
      if (this.isRestoring) return;
      const snapshot = this.captureState();
      this.history.push(snapshot);
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this.redoStack = [];
      this._notifyHistory();
      this.recovery?.notifyChange?.(); // autosave recovery: coalesced snapshot while the document is dirty
    }

    // Abort a gesture that already pushed its push-before-change snapshot (pointercancel): restore it and
    // drop it. Unlike undo(), nothing goes to the redo stack and the history is as if the gesture never began.
    cancelLastHistory() {
      if (!this.history.length) return false;
      this.isRestoring = true;
      const checkpoint = this.history.pop();
      this.applyState(checkpoint);
      this.isRestoring = false;
      this._notifyHistory();
      return true;
    }

    undo() {
      if (this.history.length < 2) return;
      this.isRestoring = true;
      // Save the current live state so redo can restore it exactly.
      // pushHistory() uses "push-before-change", so the most recent
      // history entry IS the state to restore to — apply it, don't skip it.
      this.redoStack.push(this.captureState());
      const checkpoint = this.history.pop();
      this.applyState(checkpoint);
      this.isRestoring = false;
      this._notifyHistory();
    }

    redo() {
      if (!this.redoStack.length) return;
      this.isRestoring = true;
      const next = this.redoStack.pop();
      // Push the current state as a checkpoint so undo can return here.
      this.history.push(this.captureState());
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this.applyState(next);
      this.isRestoring = false;
      this._notifyHistory();
    }

    setUndoLimit(next) {
      this.maxHistory = Math.max(1, next || 1);
      while (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this._notifyHistory();
    }

    // Bug-12 fix (v1.1.10 audit): regen() never pushed history, which meant
    // user-initiated re-rolls that called regen() *without* first calling
    // pushHistory() left no undo point for the generation change. The vast
    // majority of callers (~114 sites in panels/modals) already push history
    // before mutating params, then call regen(); they MUST continue to work
    // with no behavior change. So the default stays `pushHistory: false` and
    // user-initiated callers explicitly opt in with `regen({ pushHistory: true })`.
    // Create an empty point-type text layer centred on a world point, ready for
    // the Type tool to begin an edit session. Returns the new layer (or null).
    // posX/posY are derived from the document centre so the layout block (which
    // the text algorithm centres in the frame) lands under the click.
    _createPointTextLayerAt(wx, wy) {
      this.pushHistory();
      // Tag the depth of this creation snapshot so empty-object cleanup can pop
      // EXACTLY this entry and only if it is still the stack top — never a later
      // unrelated push that interleaved during the edit session.
      this._textCreateHistoryLen = this.history.length;
      const id = this.engine.addLayer('text');
      const layer = this.engine.layers.find((l) => l.id === id);
      if (!layer) return null;
      const b = this.engine.getBounds();
      // On-canvas Type-tool layers inherit the global default face — Inter, a web
      // font vendored locally (src/vendor/inter-400.ttf) and parsed at boot, so it
      // renders real outlines with no network wait. A web-font layer is editable
      // the instant a session begins: begin() → _enableWebEdit switches it to
      // ligatures-off (1:1 char↔glyph, exact sourceIndex) so canMutate accepts
      // insert/delete. Until Inter parses (or if the vendored load fails), the
      // layer shows the stroke-font placeholder and the regen hook swaps in the
      // real letterforms when the font lands. (No font override here → new
      // Type-tool text matches panel-created text.)
      Object.assign(layer.params, {
        text: '',
        fitToFrame: false,
        align: 'left',
        jitter: 0,
        posX: wx - b.width / 2,
        posY: wy - b.height / 2,
      });
      this.engine.generate(id);
      this.renderer?.selectLayer?.(layer);
      this.ui?.renderLayers?.();
      this.ui?.buildControls?.();
      return layer;
    }

    // Create an AREA-type text layer sized to a Type-tool click-drag rectangle
    // (world coords). The frame word-wraps typed text; point size stays constant
    // (fitToFrame off). Positions the layer so the frame's top-left lands at the
    // drag rect's top-left: for an empty (ink-less) area box the block is centred
    // on the frame, so world frame-TL = docCentre + posX − frame/2, hence posX =
    // left − docW/2 + frameW/2 (docCentre = margin + displayW/2 = docW/2). Inherits
    // the global default face (Inter); on-canvas editing stays mutable because
    // begin() switches the layer ligatures-off (see _createPointTextLayerAt).
    _createAreaTextLayerAt(x0, y0, x1, y1) {
      this.pushHistory();
      this._textCreateHistoryLen = this.history.length;
      const id = this.engine.addLayer('text');
      const layer = this.engine.layers.find((l) => l.id === id);
      if (!layer) return null;
      const b = this.engine.getBounds();
      const left = Math.min(x0, x1);
      const top = Math.min(y0, y1);
      const frameWidth = Math.abs(x1 - x0);
      const frameHeight = Math.abs(y1 - y0);
      Object.assign(layer.params, {
        text: '',
        textMode: 'area',
        frameWidth,
        frameHeight,
        fitToFrame: false,
        align: 'left',
        jitter: 0,
        offsetX: 0,
        offsetY: 0,
        posX: left - b.width / 2 + frameWidth / 2,
        posY: top - b.height / 2 + frameHeight / 2,
      });
      this.engine.generate(id);
      this.renderer?.selectLayer?.(layer);
      this.ui?.renderLayers?.();
      this.ui?.buildControls?.();
      return layer;
    }

    regen(options = {}) {
      const pushHistory = options && options.pushHistory === true;
      if (pushHistory) this.pushHistory();
      // Live / Generate gate: a heavy layer with Live off keeps the edit (already in history above) and waits for
      // Generate (src/ui/live-gate.js).
      if (window.Vectura?.LiveGate?.defer?.(this, options)) return;
      // FX-J2: every UI commit holds the previous scene ink while the worker bakes (never a main-thread bake); export/save/import
      // do not go through regen and stay exact. Pass `holdBakes: false` to force a synchronous exact compose.
      const genOptions = options && options.preview ? options : { ...options, holdBakes: options.holdBakes !== false };
      this.engine.generate(this.engine.activeLayerId, genOptions);
      // Seed row notice follows the settings; draft chip follows what the engine just produced.
      this.ui?.updateSeedReach?.(this.engine.getActiveLayer?.());
      window.Vectura?.UI?.PreviewStatus?.syncLayer?.(this.engine, this.engine.getActiveLayer?.());
      if (SETTINGS.autoColorization?.enabled && this.ui?.applyAutoColorization && !this.ui.isApplyingAutoColorization) {
        this.ui.applyAutoColorization({ commit: false, skipLayerRender: true, skipAppRender: true });
      }
      this.renderer?.refreshDirectSelection?.();
      this.render();
      this.ui.updateFormula();
      // Live-refresh the preset gallery so the trigger flips to "Custom" the
      // instant a param diverges from the active preset (and back when restored).
      // No-op when the active layer has no preset gallery mounted.
      this.ui?._activePresetGalleryRefresh?.();
      // Live-refresh the Raster-Plane source preview so its thumbnail tracks
      // every edit — most importantly the noise stack displacing the surface.
      // No-op unless the active layer mounted the image-source widget.
      this.ui?._activeImageSourceRefresh?.();
      // Image Trace: refresh the ink-length readout and budget messages after each generate.
      this.ui?._activeImageTraceRefresh?.();
      // The harmonograph virtual plotter caches a STATIC figure; refresh
      // it on every regen so its ghost tracks ALL param edits (pendulum stack,
      // base params, dice, presets, Motion Rack), not just Motion Rack edits.
      // No-op when no plotter is mounted (state is nulled for non-family layers).
      this.ui?.harmonographPlotterState?.rebuild?.();
    }

    render() {
      this.renderer.draw();
      this.updateStats();
      this.persistPreferencesDebounced();
    }

    updateStats() {
      const s = this.engine.getStats();
      // Plot-physics readout (Phase 4A Inc-2, READ-ONLY): a per-pen lifts /
      // travel / time breakdown measured on the real post-line-sort/dedup plot
      // order. Kept as a separate call so the legacy global readout above is
      // untouched; degrades to null if the engine build predates it.
      let physics = null;
      try {
        physics = this.engine.computeStats(this.engine.layers, {
          physics: true,
          useOptimized: true,
          includePlotterOptimize: true,
        });
      } catch (err) {
        physics = null;
      }
      this.ui?.updateStats?.(s, physics);
    }

    computeDisplayGeometry() {
      this.engine.computeAllDisplayGeometry();
    }

    addModifierLayer(type) {
      return this.engine.addModifierLayer(type);
    }

    optimizeLayers(targets, options) {
      return this.engine.optimizeLayers(targets, options);
    }

    getSelectedLayers() {
      return this.renderer?.getSelectedLayers?.() || [];
    }

    setSelection(ids, primaryId) {
      this.renderer?.setSelection(ids, primaryId);
      // Selection changes can flip the Expand Fill button's eligibility
      // (active layer with fills vs. without). Cheap to refresh.
      this.paintBucketPanel?.updateExpandButton?.();
    }

    hexToRgb(hex) {
      return this.renderer?.hexToRgb?.(hex) || { r: 56, g: 189, b: 248 };
    }

    getComplementRgb(rgb) {
      return this.renderer?.getComplementRgb?.(rgb) || { r: 255 - rgb.r, g: 255 - rgb.g, b: 255 - rgb.b };
    }

    rgbToCss(rgb, alpha = 1) {
      return this.renderer?.rgbToCss?.(rgb, alpha) || `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
    }
  }

  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.App = App;
})();
