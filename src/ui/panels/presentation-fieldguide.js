/*
 * Generator field guide (w4-presentation). window.Vectura.UI.FieldGuide
 *
 * View > Generator field guide opens a searchable page of every generator and layer effect: a preview, a plain
 * blurb and a stability badge (Stable, Beta, Experimental). Blurbs for generators come from descriptions.js; effect
 * blurbs and badges come from config/presentation-guide.js. Generator previews are drawn lazily from a bundled preset.
 *
 *   init(app)  wire the menu item
 *   open() / close() / isOpen()
 *   entries() -> [{ kind: 'generator'|'effect', type, label, blurb, badge, previewPresetId? }]
 *   search(entries, { query, kind, badge }) -> filtered entries (every word must match label, blurb, type or badge)
 *   addLayer(type) -> string|null   add a generator layer (one undo step)
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => (Vectura.PRESENTATION_W4 && Vectura.PRESENTATION_W4.guide) || null;
  let app = null;
  let root = null;
  let open = false;
  let prevFocus = null;
  let list = null;
  let status = null;
  let all = [];
  let gen = 0;
  const state = { query: '', kind: 'all', badge: 'all' };
  const previews = new Map();

  const el = (tag, cls, text) => {
    const n = G.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const toast = (msg, kind) => {
    try {
      const T = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
      if (T && typeof T.show === 'function') T.show({ message: msg, variant: kind || 'info', duration: 2400 });
    } catch (_) { /* ignore */ }
  };

  // First sentence, cut to the configured length on a word edge.
  const shorten = (text, max) => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const m = /^.*?[.!?](?=\s|$)/.exec(t);
    let s = m ? m[0] : t;
    if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}…`;
    return s;
  };

  const generatorPreviewId = (type) => {
    const presets = (Vectura.PRESETS || []).filter((p) => p && p.preset_system === type && p.params);
    if (!presets.length) return null;
    const named = presets.find((p) => !/-default$/.test(p.id)) || presets[0];
    return named.id;
  };

  const entries = () => {
    const c = cfg();
    if (!c) return [];
    const utils = (Vectura.UI && Vectura.UI.utils) || {};
    const opts = typeof utils.getDrawableAlgorithmOptions === 'function' ? utils.getDrawableAlgorithmOptions() : [];
    const desc = Vectura.DESCRIPTIONS || {};
    const badgeOf = (map, type) => (map[type] && c.badges[map[type]] ? map[type] : c.defaultBadge);
    const out = opts.map((o) => ({
      kind: 'generator',
      type: o.type,
      label: o.label,
      blurb: shorten(desc[o.type], c.blurbMaxChars) || c.fallbackBlurb,
      badge: badgeOf(c.generatorBadges, o.type),
      previewPresetId: c.noPreviewTypes.includes(o.type) ? null : generatorPreviewId(o.type),
    }));
    const types = (Vectura.EFFECTS_CONFIG && Vectura.EFFECTS_CONFIG.types) || [];
    const ui = Vectura.EFFECTS_UI;
    types.forEach((type) => {
      const label = (ui && typeof ui.typeName === 'function' && ui.typeName(type)) || type;
      out.push({
        kind: 'effect',
        type,
        label: String(label).replace(/\s*·.*$/, ''),
        blurb: c.effectBlurbs[type] || c.fallbackBlurb,
        badge: badgeOf(c.effectBadges, type),
        previewPresetId: null,
      });
    });
    return out;
  };

  const search = (items, { query = '', kind = 'all', badge = 'all' } = {}) => {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const c = cfg();
    return items.filter((e) => {
      if (kind !== 'all' && e.kind !== kind) return false;
      if (badge !== 'all' && e.badge !== badge) return false;
      if (!words.length) return true;
      const hay = `${e.label} ${e.type} ${e.blurb} ${c && c.badges[e.badge] ? c.badges[e.badge].label : e.badge} ${e.kind}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  };

  function addLayer(type) {
    const a = app || G.app || Vectura.app;
    if (!a || !a.engine || !type) return null;
    if (a.pushHistory) a.pushHistory();
    const id = a.engine.addLayer(type);
    if (!id) return null;
    try { a.renderer?.setSelection([id], id); } catch (_) { /* ignore */ }
    try { a.ui?.renderLayers?.(); a.render?.(); } catch (_) { /* ignore */ }
    toast(`Added ${type} layer`);
    return id;
  }

  // ── previews ──────────────────────────────────────────────────────────
  const previewSvg = async (presetId) => {
    if (previews.has(presetId)) return previews.get(presetId);
    const R = Vectura.StartPageArtRenderer;
    const p = (Vectura.PRESETS || []).find((x) => x && x.id === presetId);
    let svg = null;
    if (R && p) {
      try { svg = (await R.renderPreset(p)).svg; } catch (err) { if (G.console) G.console.warn('[FieldGuide] preview failed', presetId, err); }
    }
    previews.set(presetId, svg);
    return svg;
  };
  const queue = [];
  let pumping = false;
  const pump = async () => {
    if (pumping) return;
    pumping = true;
    while (queue.length) {
      const job = queue.shift();
      if (job.my !== gen || !job.box.isConnected) continue;
      const svg = await previewSvg(job.presetId);
      if (job.my !== gen || !job.box.isConnected) continue;
      if (!svg) { job.box.classList.add('pw4-thumb-missing'); job.box.textContent = ''; continue; }
      const img = el('img', 'pw4-thumb-img');
      img.alt = '';
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      job.box.textContent = '';
      job.box.appendChild(img);
    }
    pumping = false;
  };

  // ── ui ────────────────────────────────────────────────────────────────
  const card = (e) => {
    const c = cfg();
    const node = el('article', 'pw4-card pw4-guide-card');
    node.dataset.type = e.type;
    node.dataset.kind = e.kind;
    const thumb = el('div', 'pw4-thumb');
    if (e.kind === 'effect') {
      const S = Vectura.UI && Vectura.UI.EffectThumb;
      let svg = '';
      try { svg = (S && S.sample(e.type, e.type === 'mirror' ? 'line' : undefined)) || ''; } catch (_) { svg = ''; }
      if (svg) { thumb.innerHTML = svg; thumb.classList.add('pw4-thumb-effect'); } else thumb.classList.add('pw4-thumb-missing');
    } else if (e.previewPresetId) {
      thumb.style.background = (Vectura.PRESENTATION_W4.gallery && Vectura.PRESENTATION_W4.gallery.thumbPaper) || '#f4efe4';
      thumb.appendChild(el('span', 'pw4-thumb-wait', 'Drawing…'));
      thumb._presetId = e.previewPresetId;
    } else {
      thumb.classList.add('pw4-thumb-missing');
    }
    node.appendChild(thumb);
    const top = el('div', 'pw4-card-top');
    top.appendChild(el('span', 'pw4-card-title', e.label));
    const b = el('span', `pw4-badge pw4-badge-${e.badge}`, c.badges[e.badge].label);
    b.title = c.badges[e.badge].hint;
    top.appendChild(b);
    node.appendChild(top);
    node.appendChild(el('div', 'pw4-card-sub', e.kind === 'generator' ? 'Generator' : 'Layer effect'));
    node.appendChild(el('p', 'pw4-blurb', e.blurb));
    if (e.kind === 'generator') {
      const btn = el('button', 'pw4-btn', 'Add layer');
      btn.type = 'button';
      btn.dataset.action = 'add-layer';
      btn.setAttribute('aria-label', `Add a ${e.label} layer`);
      btn.addEventListener('click', () => { if (addLayer(e.type)) close({ restoreFocus: false }); });
      node.appendChild(btn);
    }
    return node;
  };

  const render = () => {
    if (!root) return;
    const shown = search(all, state);
    gen += 1;
    queue.length = 0;
    list.textContent = '';
    shown.forEach((e) => list.appendChild(card(e)));
    if (!shown.length) list.appendChild(el('p', 'pw4-empty', 'Nothing matches. Clear the search or the filters.'));
    status.textContent = `${shown.length} of ${all.length} shown`;
    const my = gen;
    list.querySelectorAll('.pw4-thumb').forEach((box) => { if (box._presetId) queue.push({ box, presetId: box._presetId, my }); });
    pump();
  };

  const build = () => {
    const c = cfg();
    root = el('div', 'pw4-overlay');
    root.id = 'field-guide';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Generator field guide');
    const box = el('div', 'pw4-box');
    const head = el('div', 'pw4-head');
    head.appendChild(el('span', 'pw4-title', 'Generator field guide'));
    const x = el('button', 'pw4-btn', 'Close');
    x.type = 'button';
    x.id = 'field-guide-close';
    x.addEventListener('click', () => close());
    head.appendChild(x);
    box.appendChild(head);

    const bar = el('div', 'pw4-bar');
    const q = el('input', 'pw4-search');
    q.type = 'search';
    q.id = 'field-guide-search';
    q.placeholder = 'Search generators and effects';
    q.setAttribute('aria-label', 'Search generators and effects');
    q.addEventListener('input', () => { state.query = q.value; render(); });
    bar.appendChild(q);
    const sel = (id, label, options, key) => {
      const s = el('select', 'pw4-select');
      s.id = id;
      s.setAttribute('aria-label', label);
      options.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.appendChild(o); });
      s.addEventListener('change', () => { state[key] = s.value; render(); });
      bar.appendChild(s);
      return s;
    };
    sel('field-guide-kind', 'Show', [['all', 'Generators and effects'], ['generator', 'Generators'], ['effect', 'Layer effects']], 'kind');
    sel('field-guide-badge', 'Stability', [['all', 'Any stability']].concat(Object.keys(c.badges).map((k) => [k, c.badges[k].label])), 'badge');
    box.appendChild(bar);

    list = el('div', 'pw4-grid');
    list.id = 'field-guide-list';
    box.appendChild(list);
    status = el('p', 'pw4-status', '');
    status.setAttribute('role', 'status');
    box.appendChild(status);
    root.appendChild(box);
    G.document.body.appendChild(root);
    root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    root.addEventListener('pointerdown', (e) => { if (e.target === root) close(); });
  };

  function openGuide() {
    if (open || !app) return false;
    if (!root) build();
    prevFocus = G.document.activeElement;
    open = true;
    all = entries();
    root.hidden = false;
    G.document.body.classList.add('pw4-open');
    render();
    const q = root.querySelector('#field-guide-search');
    if (q) q.focus();
    return true;
  }
  function close({ restoreFocus = true } = {}) {
    if (!open) return;
    open = false;
    gen += 1;
    queue.length = 0;
    root.hidden = true;
    G.document.body.classList.remove('pw4-open');
    if (restoreFocus && prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (_) { /* ignore */ } }
  }

  function init(application) {
    if (!cfg()) return null;
    app = application;
    const b = G.document.getElementById('btn-view-field-guide');
    if (b && !b._pw4Wired) { b._pw4Wired = true; b.addEventListener('click', () => { openGuide(); }); }
    return UI.FieldGuide;
  }

  UI.FieldGuide = {
    init,
    open: openGuide,
    close,
    isOpen: () => open,
    entries,
    search,
    addLayer,
    shorten,
    _dispose: () => { if (root) root.remove(); root = null; open = false; app = null; list = null; status = null; previews.clear(); },
  };
})();
