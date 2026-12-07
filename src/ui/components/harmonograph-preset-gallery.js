/*
 * Vectura Studio — PresetGallery component (universal).
 *
 * Compact dropdown selector for ANY algorithm's presets. A trigger button shows
 * the active preset's 28 px canvas thumbnail and name; clicking it opens a
 * grouped popover list where every option also renders the same thumbnail.
 * Groups follow the universal vocabulary order:
 *
 *   Classic → Geometric → Organic → Complex → Evolving → User
 *
 * (empty groups are omitted). A "Custom" option is always first so users can
 * deselect any preset. Clicking an option calls opts.onApply(presetId) — the
 * generic apply path (merge params, preserve transform, storeLayerParams,
 * regen, rebuild controls). The active option carries .is-active from mount.
 *
 * Thumbnails dispatch by layer type: harmonograph uses the fast
 * HarmonographCore.evaluatePath path; every other algorithm calls its
 * window.Vectura.Algorithms[type].generate(params, rng) and strokes the
 * returned polylines fit-to-box. Generation is wrapped in try/catch so a
 * failing algorithm yields an empty canvas rather than a broken popover.
 *
 * Usage:
 *   Vectura.UI.PresetGallery(targetEl, { layer, presets, onApply });
 *   Vectura.UI.HarmonographPresetGallery — backward-compat alias.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  // Universal group vocabulary order. Empty groups are omitted at render time.
  const GROUP_ORDER = ['Classic', 'Geometric', 'Organic', 'Complex', 'Evolving', 'User'];
  const THUMB_SIZE = 28;
  const ARM_MS = 3000; // touch two-tap Delete: how long the armed state lasts

  // Keys that belong to the layer's canvas placement, not the algorithm look —
  // stripped from a preset's params on both import and save so a preset never
  // carries a position/seed. Mirrors scripts/build-user-presets.js TRANSFORM_KEYS.
  const STRIP = new Set(['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation']);

  // Matches the bundler's slugify so a repo-download .vectura yields the same id.
  const slugify = (str) =>
    String(str).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Skinned async replacement for window.prompt. Resolves the entered string
  // on OK/Enter, null on Cancel/Esc. Falls back to the native prompt when the
  // overlay primitive isn't loaded (legacy load orders / bare JSDOM).
  const promptText = (props = {}) => {
    const Prompt = window.Vectura && window.Vectura.UI && window.Vectura.UI.overlays
      && window.Vectura.UI.overlays.Prompt;
    if (Prompt && typeof Prompt.show === 'function') return Prompt.show(props);
    const nativePrompt = typeof window !== 'undefined' && typeof window.prompt === 'function'
      ? window.prompt(props.message || '', props.value != null ? `${props.value}` : '')
      : null;
    return Promise.resolve(nativePrompt);
  };

  const stripParams = (params) =>
    Object.fromEntries(Object.entries(params || {}).filter(([k]) => !STRIP.has(k)));

  // Collapse duplicate ids so a localStorage override shadows the bundled preset
  // of the same id (e.g. a dev overwriting a curated preset). Keeps the FIRST
  // occurrence's position but the LAST occurrence's data — so an overridden
  // preset stays put in the list yet reflects the user's edits.
  const dedupeById = (arr) => {
    const lastById = new Map();
    arr.forEach((p) => { if (p && p.id) lastById.set(p.id, p); });
    const seen = new Set();
    const out = [];
    for (const p of arr) {
      if (!p || !p.id || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(lastById.get(p.id));
    }
    return out;
  };

  // Harmonograph-family types use the fast analytic evaluator; everything else
  // routes through the algorithm registry's generate().
  const HG_TYPES = new Set(['harmonograph']);

  // Per-key caps applied to a preset's params before a generic generate() so a
  // 28 px thumbnail stays cheap to draw (a fully-populated popover renders dozens
  // of them on open). Values are high enough to keep each algorithm's shape
  // recognizable — e.g. attractors still need a few thousand iterations.
  const THUMB_PARAM_CAPS = {
    samples: 1200, count: 600, iter: 3000, density: 500, steps: 150,
    maxSteps: 150, attempts: 60, resolution: 90, res: 90, lines: 120,
  };

  const capThumbParams = (params) => {
    const out = { ...(params || {}) };
    for (const key in THUMB_PARAM_CAPS) {
      if (typeof out[key] === 'number' && out[key] > THUMB_PARAM_CAPS[key]) {
        out[key] = THUMB_PARAM_CAPS[key];
      }
    }
    return out;
  };

  // Thumbnail geometry is memoized: without this, every buildControls() re-ran the
  // full algorithm once per preset — for Raster-Plane a 3D mesh + hidden line removal
  // + a noise raster render each, ~1.4s per panel rebuild. Callers only read the
  // result (bounds + draw), never mutate it.
  //
  // It is NOT a pure function of (params, layerType), which an earlier version of this
  // cache assumed. Several algorithms also read asynchronously-loaded assets that the
  // params only NAME: `text` falls back to built-in stroke letterforms until a Google
  // face lands in GoogleFonts' store, and the picture algorithms fall back to a
  // procedural sphere until `imageSrc` finishes decoding into IMAGE_SOURCES — and the
  // params (hence the key) do not change when it lands. Caching on params alone froze
  // those thumbnails on their fallback render for the whole session.
  //
  // So the key carries an asset epoch that every async load bumps (see
  // Vectura.bumpAssetEpoch), which retires the stale entries. Failed/empty evaluations
  // are never cached, so a transient error cannot become a permanently blank thumbnail.
  const THUMB_CACHE_MAX = 300;
  const thumbPathCache = new Map();

  const assetEpoch = () => {
    const V = (typeof window !== 'undefined' ? window : globalThis)?.Vectura;
    return (V && V.ASSET_EPOCH) || 0;
  };

  const thumbCacheKey = (params, layerType) => {
    try {
      return `${assetEpoch()}|${layerType}|${JSON.stringify(params)}`;
    } catch (_) {
      return null; // cyclic/unserializable params — just don't cache.
    }
  };

  // Evaluate a preset's geometry as an array of polylines [[{x,y}...]...],
  // dispatching by layer type. Returns [] on any failure.
  const evalPathsUncached = (params, layerType) => {
    const V = (typeof window !== 'undefined' ? window : globalThis)?.Vectura;
    if (!V) return [];
    try {
      if (HG_TYPES.has(layerType)) {
        const HC = V.HarmonographCore;
        if (!HC || typeof HC.evaluatePath !== 'function') return [];
        const path = HC.evaluatePath(params, { sampleCap: 1200 }).path || [];
        return path.length >= 2 ? [path] : [];
      }
      const algo = V.Algorithms && V.Algorithms[layerType];
      if (!algo || typeof algo.generate !== 'function') return [];
      const seed = params?.seed ?? 1;
      const rng = V.SeededRNG ? new V.SeededRNG(seed) : Math.random;
      const noise = V.SimpleNoise ? new V.SimpleNoise(seed) : null;
      // Algorithms generate into document space; a synthetic square bounds is
      // fine because drawThumb fits the result to the canvas box afterward.
      const bounds = { width: 200, height: 200, m: 0, dW: 200, dH: 200, truncate: false };
      const result = algo.generate(capThumbParams(params), rng, noise, bounds);
      if (!Array.isArray(result)) return [];
      // Normalize each path to an array of {x,y}. Some algorithms (e.g. phylla
      // circles) emit empty arrays carrying a meta circle the renderer expands;
      // tessellate those so the thumbnail still shows the dot field.
      return result.map((p) => {
        if (Array.isArray(p) && p.length >= 2) return p;
        if (Array.isArray(p) && p.meta && p.meta.kind === 'circle') {
          const { cx, cy, r } = p.meta;
          const pts = [];
          for (let k = 0; k <= 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
          }
          return pts;
        }
        return null;
      }).filter(Boolean);
    } catch (_) {
      return [];
    }
  };

  const evalPaths = (params, layerType) => {
    const key = thumbCacheKey(params, layerType);
    if (key !== null && thumbPathCache.has(key)) return thumbPathCache.get(key);
    const paths = evalPathsUncached(params, layerType);
    // Never cache a failure: evalPathsUncached returns [] when generate() throws or the
    // registry isn't ready yet, and pinning that would leave a blank thumbnail forever.
    if (key !== null && paths.length) {
      // Simple FIFO bound — the working set is one gallery's worth of presets.
      if (thumbPathCache.size >= THUMB_CACHE_MAX) {
        thumbPathCache.delete(thumbPathCache.keys().next().value);
      }
      thumbPathCache.set(key, paths);
    }
    return paths;
  };

  const LS_KEY = (system) => `vectura.user_presets.${system}`;

  const loadUserPresets = (system) => {
    // Presets saved under the retired Pendula / Lissajous keys move to Harmonograph first.
    const hm = window.Vectura && window.Vectura.HarmonographMigrations;
    if (hm && typeof hm.migrateUserPresetStores === 'function') hm.migrateUserPresetStores();
    try {
      // Wave Interference merged into Topo: move any saved presets of the old system over first.
      const wim = window.Vectura && window.Vectura.WaveInterferenceMigrations;
      if (system === 'topo' && wim) wim.migrateStoredUserPresets();
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY(system));
      const list = raw ? JSON.parse(raw) : [];
      // Entries saved before format v4 (no formatVersion) may hold pre-Fractal 'fbm' layers, which
      // drew as Simplex: pin that look. Stamped entries are left alone.
      const rack = window.Vectura && window.Vectura.NoiseRack;
      if (Array.isArray(list) && rack && rack.migrateLegacyPresetEntry) list.forEach((e) => rack.migrateLegacyPresetEntry(e, system));
      return list;
    } catch (_) { return []; }
  };

  const saveUserPresets = (system, presets) => {
    try {
      if (typeof localStorage !== 'undefined') {
        const fv = (window.Vectura || {}).VECTURA_FORMAT_VERSION;
        const stamped = fv && Array.isArray(presets)
          ? presets.map((e) => (e && typeof e === 'object' && e.formatVersion === undefined ? { ...e, formatVersion: fv } : e))
          : presets;
        localStorage.setItem(LS_KEY(system), JSON.stringify(stamped));
      }
    } catch (_) { /* quota or security error — silently ignore */ }
  };

  // Tombstones: ids of bundled built-in presets a developer has deleted. Built-ins
  // live in the generated bundle (window.Vectura.PRESETS), not localStorage, so
  // "deleting" one is recorded here and filtered out of the merged gallery list —
  // hiding it now and across reloads. The real, permanent removal is deleting the
  // preset's .vectura file from the synced user-presets/ folder + re-bundling; once
  // the bundle no longer carries the id the tombstone self-prunes (see rebuild).
  const LS_DELETED_KEY = (system) => `vectura.deleted_presets.${system}`;

  const loadDeleted = (system) => {
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(LS_DELETED_KEY(system));
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  };

  const saveDeleted = (system, ids) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LS_DELETED_KEY(system), JSON.stringify(ids));
      }
    } catch (_) { /* quota or security error — silently ignore */ }
  };

  const readToken = (name, fallback) => {
    try {
      const root = document.documentElement;
      const v = root && getComputedStyle ? getComputedStyle(root).getPropertyValue(name) : '';
      return (v && v.trim()) || fallback;
    } catch (_) {
      return fallback;
    }
  };

  // Evaluate a preset's figure (one or many polylines) and stroke it fit-to-box
  // into the canvas. Guarded for jsdom no-op contexts (getContext may return a
  // stub lacking setTransform / beginPath). `size` controls CSS + backing dims.
  const drawThumb = (canvas, params, layerType, size = THUMB_SIZE) => {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.beginPath !== 'function') return;
    const dpr = Math.max(1, Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 3));
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    try { ctx.clearRect(0, 0, size, size); } catch (_) { return; }

    const paths = evalPaths(params, layerType);
    if (!paths.length) return;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    paths.forEach((path) => path.forEach((pt) => {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }));
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return;
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const pad = Math.max(2, Math.round(size * 0.09));
    const s = (size - pad * 2) / span;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    try {
      ctx.strokeStyle = readToken('--ui-accent', '#6366f1');
      ctx.lineWidth = 0.15;
      paths.forEach((path) => {
        ctx.beginPath();
        path.forEach((pt, i) => {
          const x = (pt.x - cx) * s + size / 2;
          const y = (pt.y - cy) * s + size / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      });
    } catch (_) { /* no-op ctx */ }
  };

  const CHEVRON = `<svg class="hg-preset-chevron" viewBox="0 0 10 6" fill="none" aria-hidden="true"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const create = (target, opts = {}) => {
    if (!target) return null;
    const layer = opts.layer;
    const system = layer ? layer.type : null;
    const builtInPresets = Array.isArray(opts.presets) ? opts.presets : [];
    const onApply = typeof opts.onApply === 'function' ? opts.onApply : () => {};

    // Merge built-in + user (localStorage) presets, deduped so localStorage
    // overrides shadow a bundled preset of the same id.
    let userPresets = system ? loadUserPresets(system) : [];
    let presets = dedupeById([...builtInPresets, ...userPresets]);

    const defaults = (() => {
      const all = (typeof window !== 'undefined' ? window : globalThis)?.Vectura?.ALGO_DEFAULTS;
      const base = all && layer ? all[layer.type] : null;
      return base && typeof base === 'object' ? base : {};
    })();

    // The id a fresh layer initializes onto (ALGO_DEFAULTS[type].preset). This
    // preset is protected from deletion — removing it would leave new layers
    // pointing at a missing id (→ "Custom") and, for the synthesized
    // "<type>-default" markers, there is no file to remove anyway.
    const defaultPresetId = (typeof defaults.preset === 'string' && defaults.preset) || null;
    // Keep the bundled default separate from the merged list: a localStorage
    // entry with this id is an override, not the factory state used to decide
    // whether a newly created layer is still safe to hydrate.
    const builtInDefaultPreset = defaultPresetId
      ? builtInPresets.find((p) => p && p.id === defaultPresetId)
      : null;

    const presetMap = {};
    presets.forEach((p) => { presetMap[p.id] = p; });

    // ── Divergence detection ────────────────────────────────────────────────
    // "Custom" is hidden until the layer diverges from its named preset. Rather
    // than instrument every param-edit site, we derive the active preset by
    // comparing the layer's current params against the claimed preset's expected
    // params ({...defaults, ...preset.params}), ignoring keys a preset apply
    // never touches (transform/preserve set + the preset/label markers). A
    // mismatch on any compared key means the user has edited away → 'custom'.
    const IGNORED_KEYS = new Set([
      'preset', 'label',
      ...(Array.isArray(opts.preservedKeys) ? opts.preservedKeys : []),
    ]);
    const deepEqual = (a, b) => {
      if (a === b) return true;
      if (typeof a !== typeof b || !a || !b || typeof a !== 'object') return false;
      if (Array.isArray(a) !== Array.isArray(b)) return false;
      const ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      return ka.every((k) => deepEqual(a[k], b[k]));
    };
    // ensure*Noises normalizes a layer's noise stack (adds ~40 keys per entry), so a
    // stack that still carries every value the preset states IS on the preset: compare
    // only the keys the preset lists, entry by entry.
    const NOISE_STACK_KEYS = new Set(['noises', 'driftNoises']);
    const noiseStackMatches = (actual, expected) => {
      if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return false;
      return expected.every((entry, i) => {
        const have = actual[i];
        if (!entry || !have || typeof entry !== 'object') return deepEqual(have, entry);
        return Object.keys(entry).every((k) => deepEqual(have[k], entry[k]));
      });
    };
    const isOnPreset = (presetId) => {
      const p = presetMap[presetId];
      if (!p || !layer || !layer.params) return false;
      // The factory preset is what a NEW layer gets (factoryParams adds new-layer
      // overrides such as Flowfield's base flow drift on top of defaults + preset),
      // so a layer applied to / created on it must compare against that state.
      const V = (typeof window !== 'undefined' ? window : globalThis)?.Vectura;
      const expected = presetId === defaultPresetId && V && typeof V.factoryParams === 'function'
        ? { ...defaults, ...V.factoryParams(layer.type), ...(p.params || {}) }
        : { ...defaults, ...(p.params || {}) };
      for (const k of Object.keys(expected)) {
        if (IGNORED_KEYS.has(k)) continue;
        if (NOISE_STACK_KEYS.has(k) && noiseStackMatches(layer.params[k], expected[k])) continue;
        if (!deepEqual(layer.params[k], expected[k])) return false;
      }
      return true;
    };
    const computeActiveId = () => {
      const claimed = layer && layer.params ? layer.params.preset : undefined;
      if (claimed && claimed !== 'custom' && presetMap[claimed] && isOnPreset(claimed)) return claimed;
      return 'custom';
    };
    let activeId = computeActiveId();

    // ── Wrapper ───────────────────────────────────────────────────────────────
    const wrap = document.createElement('div');
    wrap.className = 'hg-preset-dropdown-wrap';

    // ── Trigger button ────────────────────────────────────────────────────────
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'hg-preset-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const triggerThumb = document.createElement('canvas');
    triggerThumb.className = 'hg-preset-trigger-thumb';
    triggerThumb.setAttribute('aria-hidden', 'true');
    trigger.appendChild(triggerThumb);

    const triggerLabel = document.createElement('span');
    triggerLabel.className = 'hg-preset-trigger-label';
    trigger.appendChild(triggerLabel);

    trigger.insertAdjacentHTML('beforeend', CHEVRON);
    wrap.appendChild(trigger);

    // ── Save pip ────────────────────────────────────────────────────────────────
    // A colored disk that fades in next to the trigger the instant the layer
    // diverges from its named preset (activeId === 'custom'). Clicking it opens
    // the Save Preset modal. Hidden while the layer is on a named preset.
    const savePip = document.createElement('button');
    savePip.type = 'button';
    savePip.className = 'hg-preset-save-pip';
    savePip.hidden = true;
    savePip.setAttribute('aria-label', 'Save current settings as a preset');
    savePip.setAttribute('title', 'Save current settings as a preset');
    savePip.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 4v5h7V4M8 21v-6h8v6" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
    if (system) wrap.appendChild(savePip);

    // ── Popover ───────────────────────────────────────────────────────────────
    const popover = document.createElement('div');
    popover.className = 'hg-preset-popover';
    popover.setAttribute('role', 'listbox');
    popover.hidden = true;
    wrap.appendChild(popover);

    // ── Helpers ───────────────────────────────────────────────────────────────
    // The pip shows only while the layer is "dirty" (diverged → activeId
    // 'custom'). A one-time glow pulse fires on the hidden→visible transition;
    // CSS gates it behind prefers-reduced-motion.
    let pipVisible = false;
    const updateSavePip = (id) => {
      if (!system) return;
      const shouldShow = id === 'custom';
      if (shouldShow === pipVisible) return;
      pipVisible = shouldShow;
      savePip.hidden = !shouldShow;
      if (shouldShow) {
        savePip.classList.remove('is-pulsing');
        // Force reflow so re-adding the class restarts the animation.
        void savePip.offsetWidth;
        savePip.classList.add('is-pulsing');
      }
    };

    const updateTrigger = (id) => {
      const preset = id && id !== 'custom' ? presetMap[id] : null;
      triggerLabel.textContent = preset ? preset.name : 'Custom';
      if (preset) {
        triggerThumb.style.display = '';
        drawThumb(triggerThumb, { ...defaults, ...(preset.params || {}) }, system, THUMB_SIZE);
      } else {
        triggerThumb.style.display = 'none';
      }
      updateSavePip(id);
    };

    let outsideHandler = null;

    const close = () => {
      popover.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (outsideHandler) {
        document.removeEventListener('pointerdown', outsideHandler, true);
        outsideHandler = null;
      }
    };

    const rebuildPopover = () => {
      buildPopoverDom();
      if (!popover.hidden) drawPendingThumbs();
    };

    const open = () => {
      // Re-derive divergence + rebuild on open so the list always reflects the
      // latest params (the "Custom" row appears/disappears and the right option
      // is highlighted). rebuildPopover stamps is-active from activeId.
      activeId = computeActiveId();
      updateTrigger(activeId);
      rebuildPopover();
      popover.hidden = false;
      drawPendingThumbs();
      trigger.setAttribute('aria-expanded', 'true');
      outsideHandler = (e) => { if (!wrap.contains(e.target)) close(); };
      document.addEventListener('pointerdown', outsideHandler, true);
    };

    // Live divergence refresh — called after every param edit (via app.regen →
    // the panel's registered hook). Recomputes whether the layer still matches
    // its preset; the instant a param differs, the trigger flips to "Custom",
    // and the instant it's restored to the exact value it flips back. Cheap: a
    // param diff per call; the popover only re-renders when it's actually open.
    const refresh = () => {
      const fresh = computeActiveId();
      if (fresh === activeId) return;
      activeId = fresh;
      updateTrigger(activeId);
      if (!popover.hidden) rebuildPopover();
    };

    trigger.addEventListener('click', () => { if (!popover.hidden) close(); else open(); });

    popover.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { close(); trigger.focus(); }
    });

    // ── Popover rebuild (called on init, after import, after delete) ──────────
    const pendingThumbs = [];
    const drawPendingThumbs = () => {
      pendingThumbs.splice(0).forEach(([thumb, params]) => drawThumb(thumb, params, system, THUMB_SIZE));
    };
    const buildPopoverDom = () => {
      // Re-sync merged preset list and map (deduped: localStorage overrides win).
      userPresets = system ? loadUserPresets(system) : [];
      const builtInIds = new Set(builtInPresets.map((p) => p.id));
      // Tombstones hide developer-deleted built-ins. Self-prune any id the bundle
      // no longer carries (a re-bundle made the deletion permanent) so the list
      // can't grow stale, then filter the survivors out of the merged library.
      let deletedIds = system ? loadDeleted(system) : [];
      if (system) {
        const live = deletedIds.filter((id) => builtInIds.has(id));
        if (live.length !== deletedIds.length) { saveDeleted(system, live); deletedIds = live; }
      }
      const deletedSet = new Set(deletedIds);
      presets = dedupeById([...builtInPresets, ...userPresets]).filter((p) => !deletedSet.has(p.id));
      Object.keys(presetMap).forEach((k) => delete presetMap[k]);
      presets.forEach((p) => { presetMap[p.id] = p; });
      // ids backed by localStorage are deletable from the popover (revert/remove).
      const userIds = new Set(userPresets.map((p) => p.id));

      popover.innerHTML = '';
      pendingThumbs.length = 0;

      // ── Option factory ──────────────────────────────────────────────────────
      const makeOption = (presetId, label, params, isUser) => {
        const isActive = presetId === (activeId || 'custom');
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = `hg-preset-option${isActive ? ' is-active' : ''}`;
        opt.dataset.presetId = presetId;
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', isActive ? 'true' : 'false');

        if (params) {
          const thumb = document.createElement('canvas');
          thumb.className = 'hg-preset-option-thumb';
          thumb.setAttribute('aria-hidden', 'true');
          opt.appendChild(thumb);
          // Thumbnails generate each preset's curve (about 1 s for Petalis), so a closed popover draws none:
          // they are drawn when it opens (drawPendingThumbs).
          pendingThumbs.push([thumb, params]);
        } else {
          const ph = document.createElement('span');
          ph.className = 'hg-preset-option-thumb hg-preset-option-thumb--placeholder';
          opt.appendChild(ph);
        }

        const lbl = document.createElement('span');
        lbl.className = 'hg-preset-option-label';
        lbl.textContent = label;
        opt.appendChild(lbl);

        // Dev-only inline group reassignment: a compact select that moves the
        // preset to another category. Shown for real presets (not the Custom row)
        // whenever developer mode is on — built-ins included, since fixing the
        // bundled library's grouping is the whole point. Sits before the delete X.
        if (params && system && isDevMode()) {
          const curGroup = (presetMap[presetId] && presetMap[presetId].group) || 'User';
          const NEW_SENTINEL = '__new__';
          const sel = document.createElement('select');
          sel.className = 'hg-preset-group-select';
          sel.setAttribute('aria-label', `Group for "${label}"`);
          sel.title = `Move to group (now: ${curGroup})`;
          const groups = allGroups();
          if (!groups.includes(curGroup)) groups.push(curGroup);
          groups.forEach((g) => {
            const o = document.createElement('option');
            o.value = g;
            o.textContent = g;
            if (g === curGroup) o.selected = true;
            sel.appendChild(o);
          });
          const newOpt = document.createElement('option');
          newOpt.value = NEW_SENTINEL;
          newOpt.textContent = '+ New group…';
          sel.appendChild(newOpt);
          // Keep select interaction from bubbling to the option's apply click.
          sel.addEventListener('click', (e) => e.stopPropagation());
          sel.addEventListener('pointerdown', (e) => e.stopPropagation());
          sel.addEventListener('change', (e) => {
            e.stopPropagation();
            const target = sel.value;
            if (target === NEW_SENTINEL) {
              // Async prompt dialog: the reassignment moves into the resolution
              // path (native prompt was synchronous). While the dialog is open
              // the select keeps showing the sentinel; it snaps back to the
              // current group on cancel/empty.
              promptText({ title: 'New Group', message: 'New group name:', value: '' })
                .then((raw) => {
                  const name = (raw || '').trim();
                  if (!name || name === curGroup) { sel.value = curGroup; return; }
                  reassignGroup(presetId, name);
                });
              return;
            }
            if (target === curGroup) { sel.value = curGroup; return; }
            reassignGroup(presetId, target);
          });
          opt.appendChild(sel);
        }

        // Dev-only: "Set as Default" button. Downloads a .vectura file pre-wired
        // with this preset's full params under the current default preset id —
        // drop into user-presets/<system>/ and run npm run user-presets:bundle
        // to hardwire it as the factory default for fresh layers.
        if (params && system && defaultPresetId && isDevMode()) {
          const setDefaultBtn = document.createElement('button');
          setDefaultBtn.type = 'button';
          setDefaultBtn.className = 'hg-preset-set-default';
          const _stem = defaultPresetId.replace(`${system.toLowerCase()}-`, '') || 'default';
          setDefaultBtn.title = `Set as default — downloads ${_stem}.vectura for user-presets/${system}/`;
          setDefaultBtn.setAttribute('aria-label', `Set "${label}" as default for ${system}`);
          setDefaultBtn.innerHTML = `<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M5 1l1.2 2.4L9 3.9 6.8 6l.6 3L5 7.8 2.6 9l.6-3L1 3.9l2.8-.5z" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>`;
          setDefaultBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const doc = {
              type: 'vectura',
              name: 'Default',
              meta: { presetId: defaultPresetId, group: 'Classic', system, savedAt: Date.now() },
              layers: [{ type: system, params }],
            };
            const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
            window.Vectura.Download.saveBlob(blob, `${_stem}.vectura`).catch(() => { /* dev-only, best-effort */ });
          });
          opt.appendChild(setDefaultBtn);
        }

        // Per-row delete / revert affordance. The default-marker preset is never
        // removable (deleting it would break fresh-layer init). Otherwise:
        //   • Developer Mode → DELETE works on EVERY preset, built-ins included:
        //     drops any localStorage override, tombstones a bundled built-in, and
        //     removes the .vectura source file from the connected folder (a built-in
        //     delete confirms first, since it touches the curated library).
        //   • Non-dev → a user preset DELETEs (now also un-mirrors its file); an
        //     overridden built-in REVERTs (drops the override, keeps the bundled
        //     preset) — the X is relabeled so it no longer reads as a silent delete.
        const isBuiltIn = builtInIds.has(presetId);
        const isProtected = presetId === defaultPresetId;
        let affordance = null;
        if (params && system && !isProtected) {
          if (isDevMode()) affordance = 'delete';
          else if (isUser && isBuiltIn) affordance = 'revert';
          else if (isUser) affordance = 'delete';
        }

        if (affordance) {
          // Drop the localStorage entry (override or user preset). For a delete,
          // also tombstone a built-in and un-mirror the source file; a revert keeps
          // the bundled preset and the file intact.
          const removeEntry = () => loadUserPresets(system).filter((p) => p.id !== presetId);
          const doDelete = () => {
            saveUserPresets(system, removeEntry());
            if (isBuiltIn) {
              const t = loadDeleted(system);
              if (!t.includes(presetId)) { t.push(presetId); saveDeleted(system, t); }
            }
            unmirrorFromFolder(label); // label === preset.name → slug → <system>/<slug>.vectura
            if (activeId === presetId) {
              activeId = 'custom';
              updateTrigger('custom');
              onApply('custom');
            }
            rebuildPopover();
          };
          const doRevert = () => {
            saveUserPresets(system, removeEntry());
            if (activeId === presetId) { activeId = computeActiveId(); updateTrigger(activeId); }
            rebuildPopover();
          };
          const confirmThenDelete = () => {
            const D = window.Vectura && window.Vectura.UI && window.Vectura.UI.overlays
              && window.Vectura.UI.overlays.Dialog;
            if (!D) { doDelete(); return; }
            const connected = folderConnected();
            D(document.body, {
              title: 'Delete preset',
              message: connected
                ? `Delete “${label}” and remove its .vectura file from the synced folder? Re-run the preset bundler (or commit) to make it permanent. This can’t be undone from here.`
                : `Delete “${label}” from this browser? It returns on reload until you remove its .vectura file from user-presets/ and re-bundle.`,
              confirmLabel: 'Delete',
              destructive: true,
              onConfirm: doDelete,
            }).open();
          };

          const btn = document.createElement('button');
          btn.type = 'button';
          if (affordance === 'revert') {
            btn.className = 'hg-preset-delete hg-preset-revert';
            btn.setAttribute('aria-label', `Revert “${label}” to default`);
            btn.title = 'Revert to default';
            btn.innerHTML = `<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.2 3.2A3 3 0 1 1 1.7 5.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M1 1.6V3.6H3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
          } else {
            btn.className = 'hg-preset-delete';
            btn.setAttribute('aria-label', `Delete “${label}”`);
            btn.title = isBuiltIn ? 'Delete preset (removes the .vectura source file)' : 'Delete preset';
            btn.innerHTML = `<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
          }
          // TUX-036: with no hover (touch) a plain user Delete is two-tap. The first tap arms the
          // button (is-armed + "Confirm delete" label); a second tap within ARM_MS deletes.
          // Tapping elsewhere or waiting disarms. Mouse (hover: hover) stays one click.
          const touchTwoStep = () => {
            try { return affordance === 'delete' && !isBuiltIn && window.matchMedia('(hover: none)').matches; } catch (_) { return false; }
          };
          const idleLabel = btn.getAttribute('aria-label');
          let armTimer = null;
          let disarmListener = null;
          const disarm = () => {
            if (armTimer) { clearTimeout(armTimer); armTimer = null; }
            if (disarmListener) { document.removeEventListener('pointerdown', disarmListener, true); disarmListener = null; }
            if (!btn.classList.contains('is-armed')) return;
            btn.classList.remove('is-armed');
            btn.setAttribute('aria-label', idleLabel);
            const t = btn.querySelector('.hg-preset-delete-confirm');
            if (t) t.remove();
          };
          const arm = () => {
            btn.classList.add('is-armed');
            btn.setAttribute('aria-label', `Confirm delete “${label}”`);
            const t = document.createElement('span');
            t.className = 'hg-preset-delete-confirm';
            t.textContent = 'Delete?';
            btn.appendChild(t);
            armTimer = setTimeout(disarm, ARM_MS);
            disarmListener = (ev) => { if (!btn.contains(ev.target)) disarm(); };
            document.addEventListener('pointerdown', disarmListener, true);
          };
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (affordance === 'revert') doRevert();
            else if (isBuiltIn) confirmThenDelete();
            else if (touchTwoStep() && !btn.classList.contains('is-armed')) arm();
            else { disarm(); doDelete(); }
          });
          opt.appendChild(btn);
        }

        return opt;
      };

      // ── "Custom" option ─────────────────────────────────────────────────────
      // Only shown once the layer has diverged from its named preset (the user
      // edited a param away from the preset). On a clean preset it stays hidden,
      // so the gallery reads as a list of named looks, not a deselect affordance.
      if (activeId === 'custom') {
        const customOpt = makeOption('custom', 'Custom', null, false);
        customOpt.addEventListener('click', () => {
          activeId = 'custom';
          updateTrigger('custom');
          close();
          onApply('custom');
        });
        popover.appendChild(customOpt);
      }

      // ── Grouped preset options ──────────────────────────────────────────────
      // Known groups first (canonical order), then any custom categories a dev
      // created via the Save dialog, appended in first-seen order.
      const customGroups = [...new Set(presets.map((p) => p.group))]
        .filter((g) => g && !GROUP_ORDER.includes(g));
      [...GROUP_ORDER, ...customGroups].forEach((groupName) => {
        const inGroup = presets.filter((p) => p.group === groupName);
        if (!inGroup.length) return;

        const section = document.createElement('div');
        section.className = 'hg-preset-group';

        const header = document.createElement('div');
        header.className = 'hg-preset-group-title';
        header.textContent = groupName;
        section.appendChild(header);

        inGroup.forEach((preset) => {
          const opt = makeOption(
            preset.id, preset.name,
            { ...defaults, ...(preset.params || {}) },
            userIds.has(preset.id)
          );
          opt.setAttribute('aria-label', `${preset.name} — ${groupName}`);
          opt.addEventListener('click', () => {
            activeId = preset.id;
            updateTrigger(preset.id);
            close();
            onApply(preset.id);
          });
          section.appendChild(opt);
        });

        popover.appendChild(section);
      });

      // ── Import button ───────────────────────────────────────────────────────
      if (system) {
        const importBtn = document.createElement('button');
        importBtn.type = 'button';
        importBtn.className = 'hg-preset-import';
        importBtn.textContent = 'Import from .vectura…';
        importBtn.addEventListener('click', () => {
          // TUX-053: shared picker computes accept at open time (iOS adds octet-stream).
          const FP = window.Vectura && window.Vectura.FilePicker;
          const input = FP ? FP.pickFile({ kind: 'vectura-preset' }) : document.createElement('input');
          if (!FP) { input.type = 'file'; input.accept = '.vectura'; }
          input.addEventListener('change', () => {
            const file = input.files && input.files[0];
            if (!file) return;
            const sniff = FP && FP.sniffJsonHead ? FP.sniffJsonHead(file) : Promise.resolve(true);
            sniff.then((ok) => {
              if (!ok) {
                toast('Could not read .vectura file — invalid JSON.', 'danger');
                return;
              }
              const reader = new FileReader();
              reader.onload = () => {
                let doc;
                try { doc = JSON.parse(reader.result); } catch (_) {
                  toast('Could not read .vectura file — invalid JSON.', 'danger');
                  return;
                }
                const layers = Array.isArray(doc.layers) ? doc.layers : [];
                const matchLayer = layers.find((l) => l.type === system);
                if (!matchLayer) {
                  toast(`No ${system} layer found in this .vectura file.`, 'danger');
                  return;
                }
                const stem = file.name.replace(/\.vectura$/i, '');
                const defaultName = stem.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
                // Async prompt dialog: the save moves into the resolution path.
                // Cancel/Esc now aborts the import (the native prompt's null
                // silently fell through to defaultName); confirming an empty
                // field still falls back to the filename-derived default.
                promptText({ title: 'Import Preset', message: 'Preset name:', value: defaultName })
                  .then((entered) => {
                    if (entered === null) return;
                    const name = `${entered}`.trim() || defaultName;
                    const params = stripParams(matchLayer.params);
                    const id = `user-${system}-${Date.now()}`;
                    const newPreset = { id, name, preset_system: system, group: 'User', params };
                    const updated = [...loadUserPresets(system), newPreset];
                    saveUserPresets(system, updated);
                    rebuildPopover();
                  });
              };
              reader.readAsText(file);
            });
          });
          if (!FP) input.click();
        });
        popover.appendChild(importBtn);
      }
    };

    // ── Save flow ───────────────────────────────────────────────────────────────
    // Classify where the layer's look came from (recoverable for free: the layer
    // keeps its last *named* preset id even while diverged). Drives the modal's
    // Save-as-new / Update fork and the name heuristic basis.
    const classifyOrigin = () => {
      const claimed = layer && layer.params ? layer.params.preset : undefined;
      if (!claimed || claimed === 'custom') return { kind: 'scratch', preset: null };
      const user = (system ? loadUserPresets(system) : []).find((p) => p.id === claimed);
      if (user) return { kind: 'user', preset: { id: user.id, name: user.name, group: user.group || 'User', params: user.params } };
      const builtIn = builtInPresets.find((p) => p.id === claimed);
      if (builtIn) return { kind: 'builtin', preset: { id: builtIn.id, name: builtIn.name, group: builtIn.group || 'User', params: builtIn.params } };
      return { kind: 'scratch', preset: null };
    };

    // True when a disk folder is connected (FSA, Chromium) and could be written.
    const folderConnected = () => {
      const Store = window.Vectura && window.Vectura.PresetFolderStore;
      return !!(Store && typeof Store.isSupported === 'function' && Store.isSupported()
        && typeof Store.hasHandle === 'function' && Store.hasHandle());
    };

    const toast = (message, variant = 'success', onClick) => {
      const T = window.Vectura && window.Vectura.UI && window.Vectura.UI.overlays && window.Vectura.UI.overlays.Toast;
      if (T && typeof T.show === 'function') T.show({ message, variant, onClick, duration: 6000 });
    };

    // Phase 2: when a folder is connected (FSA, Chromium), mirror the save to
    // <folder>/<system>/<slug>.vectura. localStorage stays authoritative; this is
    // a fire-and-forget one-way write that silently no-ops without a folder /
    // permission (the Settings reconnect path handles the paused case).
    const mirrorToFolder = (preset, oldName) => {
      const Store = window.Vectura && window.Vectura.PresetFolderStore;
      if (!Store || typeof Store.writePreset !== 'function' || !Store.isSupported() || !Store.hasHandle()) return;
      const Sync = window.Vectura && window.Vectura.PresetSync;
      const newSlug = slugify(preset.name) || system;
      // A rename changes the filename slug — remove the stale file so the folder
      // doesn't accumulate orphans (and the old name can't re-import on pull).
      if (oldName) {
        const oldSlug = slugify(oldName) || system;
        if (oldSlug !== newSlug && typeof Store.deletePreset === 'function') {
          try { Promise.resolve(Store.deletePreset(system, oldSlug)).catch(() => {}); } catch (_) { /* ignore */ }
        }
      }
      const doc = Sync && typeof Sync.buildDoc === 'function'
        ? Sync.buildDoc(system, preset)
        : { type: 'vectura', version: (window.Vectura || {}).VERSION, name: preset.name, layers: [{ type: system, params: { ...preset.params } }] };
      try { Promise.resolve(Store.writePreset(system, newSlug, doc)).catch(() => {}); } catch (_) { /* ignore */ }
    };

    // Remove a preset's file from the folder so an Undone save isn't re-imported
    // by the next folder pull (additive-only sync never deletes on its own).
    const unmirrorFromFolder = (name) => {
      const Store = window.Vectura && window.Vectura.PresetFolderStore;
      if (!Store || typeof Store.deletePreset !== 'function' || !Store.isSupported() || !Store.hasHandle()) return;
      const s = slugify(name) || system;
      try { Promise.resolve(Store.deletePreset(system, s)).catch(() => {}); } catch (_) { /* ignore */ }
    };

    const isDevMode = () =>
      !!(window.Vectura && window.Vectura.SETTINGS && window.Vectura.SETTINGS.devMode === true);

    // The full ordered group vocabulary for the current library: canonical order
    // first, then any custom categories present in the merged preset list.
    const allGroups = () => {
      const custom = [...new Set(presets.map((p) => p.group))]
        .filter((g) => g && !GROUP_ORDER.includes(g));
      return [...GROUP_ORDER, ...custom];
    };

    // Dev-only inline group reassignment. Moving a preset to another category
    // writes a localStorage entry carrying the new group — a mutation for an
    // existing user/override preset, or a fresh shadow entry minted under a
    // built-in's id (deduped so it shadows the bundled preset). savedAt is bumped
    // so the folder pull's last-write-wins treats the change as authoritative, and
    // the change is mirrored to the connected folder so the on-disk source
    // .vectura's meta.group is rewritten in place (the dev authoring path). Then
    // the popover re-renders and the row relocates under its new header.
    const reassignGroup = (presetId, newGroup) => {
      const cat = (String(newGroup || '').trim()) || 'User';
      const src = presetMap[presetId];
      if (!src || !system) return;
      if ((src.group || 'User') === cat) return;
      const ts = Date.now();
      const list = loadUserPresets(system);
      const idx = list.findIndex((p) => p.id === presetId);
      let entry;
      if (idx >= 0) {
        entry = { ...list[idx], group: cat, savedAt: ts };
        list[idx] = entry;
      } else {
        entry = {
          id: src.id,
          name: src.name,
          preset_system: system,
          group: cat,
          params: stripParams(src.params),
          savedAt: ts,
          formatVersion: (window.Vectura || {}).VECTURA_FORMAT_VERSION,
        };
        list.push(entry);
      }
      saveUserPresets(system, list);
      mirrorToFolder(entry, null); // name unchanged → no rename/orphan-delete
      rebuildPopover();
    };

    // Developer-mode repo export fallback (used when no folder is connected): a
    // bundler-exact single-layer .vectura carrying the canonical PresetSync meta
    // block so the resulting id + category survive the bundle. Drop into
    // user-presets/<system>/ then run npm run user-presets:bundle.
    const downloadRepoPreset = (preset) => {
      try {
        const Sync = window.Vectura && window.Vectura.PresetSync;
        const doc = Sync && typeof Sync.buildDoc === 'function'
          ? Sync.buildDoc(system, preset)
          : { type: 'vectura', version: (window.Vectura || {}).VERSION, name: preset.name,
              meta: { presetId: preset.id, group: preset.group || 'User', system, savedAt: preset.savedAt || 0 },
              layers: [{ type: system, params: { ...preset.params } }] };
        const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
        window.Vectura.Download.saveBlob(blob, `${slugify(preset.name) || system}.vectura`).catch(() => { /* download blocked */ });
      } catch (_) { /* download blocked */ }
    };

    // Unified save: writes a localStorage entry (live + session-authoritative)
    // and — depending on destination — mirrors a commit-ready .vectura into the
    // connected repo folder (or downloads one as a fallback). 'update' overwrites
    // the preset chosen by targetId (any preset, incl. built-ins, in dev mode);
    // 'new' mints a fresh user id. group is the chosen category.
    const handleSave = ({ name, mode, destination, targetId, group }) => {
      const cleanName = (name || '').trim();
      const params = stripParams(layer.params);
      const cat = ((group || 'User').trim()) || 'User';
      const isDev = !!(window.Vectura && window.Vectura.SETTINGS && window.Vectura.SETTINGS.devMode === true);
      const ts = Date.now();
      const prevPresetId = layer.params.preset;
      if (typeof opts.pushHistory === 'function') opts.pushHistory();

      // The id we persist under: an existing preset (overwrite) or a fresh one.
      const saveId = (mode === 'update' && targetId) ? targetId : `user-${system}-${ts}`;
      const wasBundled = builtInPresets.some((p) => p.id === saveId);

      const list = loadUserPresets(system);
      const idx = list.findIndex((p) => p.id === saveId);
      const prior = idx >= 0 ? { ...list[idx], params: { ...list[idx].params } } : null;
      const entry = {
        id: saveId,
        name: cleanName || (prior && prior.name) || saveId,
        preset_system: system,
        group: cat,
        params,
        savedAt: ts,
        formatVersion: (window.Vectura || {}).VECTURA_FORMAT_VERSION,
      };
      if (idx >= 0) list[idx] = entry; else list.push(entry);
      saveUserPresets(system, list);

      // Re-creating a previously-deleted built-in un-hides it (clear its tombstone).
      const tomb = loadDeleted(system);
      if (tomb.includes(saveId)) saveDeleted(system, tomb.filter((x) => x !== saveId));

      // Commit-ready write. Non-dev always mirrors to a connected folder (Phase 2
      // sync); dev mirrors only when the destination is the repo. A repo save with
      // no folder connected falls back to a download.
      const wantFolder = !isDev || destination === 'repo';
      let downloaded = false;
      if (wantFolder) mirrorToFolder(entry, prior ? prior.name : null);
      if (destination === 'repo' && !folderConnected()) { downloadRepoPreset(entry); downloaded = true; }

      activeId = saveId;
      layer.params.preset = saveId;
      rebuildPopover();
      updateTrigger(activeId);

      const verb = (idx >= 0 || wasBundled) ? 'Updated' : 'Saved';
      const where = destination === 'repo'
        ? (downloaded ? 'downloaded .vectura' : (folderConnected() ? 'repo folder' : 'this browser'))
        : 'this browser';
      toast(`${verb} "${entry.name}" → ${cat} · ${where} · Undo`, 'success', () => {
        const cur = loadUserPresets(system);
        if (prior) {
          const j = cur.findIndex((p) => p.id === saveId);
          if (j >= 0) cur[j] = prior; else cur.push(prior);
          saveUserPresets(system, cur);
          if (wantFolder && folderConnected()) mirrorToFolder(prior, entry.name);
        } else {
          saveUserPresets(system, cur.filter((p) => p.id !== saveId));
          // Only delete the file if this save created a brand-new one (never a
          // built-in's file, which an overwrite would have clobbered in place).
          if (!wasBundled && wantFolder && folderConnected()) unmirrorFromFolder(entry.name);
        }
        layer.params.preset = prevPresetId;
        activeId = computeActiveId();
        rebuildPopover();
        updateTrigger(activeId);
      });
    };

    const openSaveModal = () => {
      const M = window.Vectura && window.Vectura.UI && window.Vectura.UI.PresetSaveModal;
      if (!M || typeof M.open !== 'function' || !system || !layer) return;
      const origin = classifyOrigin();
      const basis = origin.preset ? { ...defaults, ...(origin.preset.params || {}) } : defaults;
      const existingNames = (loadUserPresets(system) || []).map((p) => p.name);
      const NH = window.Vectura && window.Vectura.PresetNameHeuristics;
      const suggestedName = NH && typeof NH.suggestName === 'function'
        ? NH.suggestName(system, layer.params, { basis, existingNames })
        : 'My Preset';
      // The deduped library (built-in + localStorage) drives the dev-mode
      // "Overwrite existing" picker and the Category list. Tombstoned (deleted)
      // built-ins are excluded so a delete doesn't linger as an overwrite target.
      const tombstoned = new Set(loadDeleted(system));
      const merged = dedupeById([...builtInPresets, ...loadUserPresets(system)])
        .filter((p) => p && p.id && p.id !== 'custom' && !tombstoned.has(p.id));
      const presetsForModal = merged.map((p) => ({ id: p.id, name: p.name, group: p.group || 'User' }));
      const customGroups = [...new Set(presetsForModal.map((p) => p.group))].filter((g) => !GROUP_ORDER.includes(g));
      M.open({
        layerType: system,
        params: layer.params,
        suggestedName,
        origin,
        devMode: !!(window.Vectura && window.Vectura.SETTINGS && window.Vectura.SETTINGS.devMode === true),
        presets: presetsForModal,
        groups: [...GROUP_ORDER, ...customGroups],
        drawThumb,
        onConfirm: handleSave,
      });
    };

    savePip.addEventListener('click', openSaveModal);

    // ── Init ──────────────────────────────────────────────────────────────────
    rebuildPopover();

    // Auto-apply a user-modified default preset to a layer that still matches
    // pure factory values (i.e. was just created and never manually edited).
    // Without this, a fresh layer starts with ALGO_DEFAULTS and the gallery
    // immediately shows the save pip because the factory values diverge from
    // the user's saved Default params.
    if (layer && system && defaultPresetId
        && layer.params && layer.params.preset === defaultPresetId) {
      const userSaved = userPresets.find((p) => p.id === defaultPresetId);
      if (userSaved && userSaved.params && Object.keys(userSaved.params).length > 0) {
        // Layer construction applies the bundled Default preset on top of
        // ALGO_DEFAULTS, so raw defaults alone can wrongly classify a fresh
        // layer as edited (for example, Pendula's bundled duration differs).
        const factoryParams = { ...defaults, ...(builtInDefaultPreset?.params || {}) };
        const isFactory = Object.keys(factoryParams).every((k) =>
          IGNORED_KEYS.has(k) || deepEqual(layer.params[k], factoryParams[k])
        );
        if (isFactory) {
          Object.entries(userSaved.params).forEach(([k, v]) => {
            if (!STRIP.has(k)) layer.params[k] = v;
          });
          activeId = computeActiveId();
        }
      }
    }

    updateTrigger(activeId);
    target.appendChild(wrap);

    // When the dev-server finishes rebuilding user-presets.js after a folder
    // write, clear and re-inject the bundle so this gallery sees new params
    // without a page reload. Guards on target.isConnected so stale listeners
    // from replaced gallery instances are no-ops.
    window.addEventListener('vectura:presets-bundled', () => {
      if (!target.isConnected) return;
      const V = window.Vectura;
      if (V) V.PRESETS = [];
      const existing = document.querySelector('script[src*="user-presets.js"]');
      if (!existing) { refresh(); return; }
      const s = document.createElement('script');
      s.src = existing.src.split('?')[0] + '?t=' + Date.now();
      s.onload = () => { refresh(); toast('Preset library updated.', 'success'); };
      s.onerror = () => refresh();
      document.head.appendChild(s);
    });

    return { el: wrap, refresh, openSave: openSaveModal };
  };

  UI.PresetGallery = create;
  // Backward-compat alias — existing call sites still reference this name.
  UI.HarmonographPresetGallery = create;
})();
