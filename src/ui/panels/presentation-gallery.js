/*
 * Gallery (w4-presentation). window.Vectura.UI.Gallery
 *
 * View > Gallery opens a dialog of finished projects. Every item is a full project file. One click on "Open an
 * editable copy" loads a deep copy of the project: the layers keep their generator and settings, so every control still
 * works. The copy is named "<title> copy", is marked unsaved, and has no file or recent to save over, so the source
 * item is never changed.
 *
 *   init(app)  wire the menu item
 *   open() / close() / isOpen()
 *   items()    -> [{ id, title, kind: 'file'|'preset', algorithm }]   items whose source exists
 *   loadPayload(id) -> Promise<project|null>   the source project (shared; never mutate)
 *   copyOf(project) -> project                  deep copy
 *   openCopy(id) -> Promise<boolean>
 *   setLoader(fn|null)  replace the file loader (tests)
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => (Vectura.PRESENTATION_W4 && Vectura.PRESENTATION_W4.gallery) || { items: [], copySuffix: ' copy', thumbPaper: '#f4efe4' };
  let app = null;
  let root = null;
  let open = false;
  let prevFocus = null;
  let status = null;
  let loader = null;
  let gen = 0;
  const payloads = new Map();
  const thumbs = new Map();

  const el = (tag, cls, text) => {
    const n = G.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const toast = (msg, kind) => {
    try {
      const T = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
      if (T && typeof T.show === 'function') T.show({ message: msg, variant: kind || 'info', duration: 3500 });
    } catch (_) { /* ignore */ }
  };
  const clone = (v) => (Vectura.Utils && Vectura.Utils.clone ? Vectura.Utils.clone(v) : JSON.parse(JSON.stringify(v)));
  const presetFor = (id) => (Vectura.PRESETS || []).find((p) => p && p.id === id) || null;
  const algoLabel = (type) => {
    try { const f = Vectura.PresetNameHeuristics && Vectura.PresetNameHeuristics.algoLabel; return (typeof f === 'function' && f(type)) || type || ''; } catch (_) { return type || ''; }
  };

  const items = () => cfg().items.reduce((out, it) => {
    if (it.presetId) {
      const p = presetFor(it.presetId);
      if (p) out.push({ id: it.id, title: it.title, kind: 'preset', algorithm: algoLabel(p.preset_system) });
    } else if (it.file) {
      out.push({ id: it.id, title: it.title, kind: 'file', algorithm: '' });
    }
    return out;
  }, []);
  const itemOf = (id) => cfg().items.find((it) => it.id === id) || null;

  const defaultLoader = async (file) => {
    if (typeof G.fetch !== 'function') throw new Error('fetch unavailable');
    const res = await G.fetch(file);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const loadPayload = async (id) => {
    if (payloads.has(id)) return payloads.get(id);
    const it = itemOf(id);
    let doc = null;
    try {
      if (it && it.presetId) {
        const p = presetFor(it.presetId);
        const R = Vectura.StartPageArtRenderer;
        if (p && R && typeof R.presetPayload === 'function') doc = R.presetPayload(p);
      } else if (it && it.file) {
        doc = await (loader || defaultLoader)(it.file);
      }
    } catch (err) {
      if (G.console) G.console.warn('[Gallery] could not load', id, err);
      doc = null;
    }
    const state = doc && (doc.state || doc);
    if (!state || !state.engine) doc = null;
    if (doc) payloads.set(id, doc);
    return doc;
  };

  const copyOf = (project) => clone(project);

  const nameOf = (title) => {
    const base = String(title || 'Untitled').replace(/\.vectura$/i, '').replace(/\s+copy$/i, '').trim() || 'Untitled';
    return `${base}${cfg().copySuffix}`;
  };

  const setStatus = (msg) => { if (status) status.textContent = msg || ''; };

  async function openCopy(id) {
    const a = app || G.app || Vectura.app;
    const it = itemOf(id);
    if (!it || !a || !a.ui || typeof a.ui.loadVecturaPayload !== 'function') return false;
    if (typeof a.confirmDiscardChanges === 'function'
      && !(await a.confirmDiscardChanges({
        title: 'Open an editable copy?',
        message: 'The current canvas has changes that are not saved to a file. Opening the copy replaces it, and that cannot be undone.',
        confirmLabel: 'Open copy',
      }))) return false;
    const source = await loadPayload(id);
    if (!source) {
      setStatus(`Could not load ${it.title}. Check the connection and try again.`);
      toast(`Could not open ${it.title}.`, 'warning');
      return false;
    }
    const doc = copyOf(source); // the source stays as loaded, whatever the user does next
    if (open) close({ restoreFocus: false });
    a.startPage?.hide?.({ restoreFocus: false });
    const name = nameOf(it.title);
    const ok = a.ui.loadVecturaPayload(doc, { quiet: true, name });
    if (!ok) return false;
    a.documentName = name;
    a.currentRecentId = null;
    a.documentHandle = null;
    a._cleanFingerprint = '\u0000unsaved';
    try {
      const layer = (a.engine.layers || []).find((l) => l && !l.isGroup);
      if (layer && a.renderer) a.renderer.setSelection([layer.id], layer.id);
      a.ui.renderLayers?.();
      a.renderer?.center?.();
    } catch (_) { /* the document is loaded; selection is a convenience */ }
    toast(`Opened ${name} as an editable copy. The gallery original is unchanged.`, 'info');
    return true;
  }

  // ── thumbnails ────────────────────────────────────────────────────────
  const thumbSvg = async (id) => {
    if (thumbs.has(id)) return thumbs.get(id);
    const R = Vectura.StartPageArtRenderer;
    if (!R) return null;
    let svg = null;
    try {
      const it = itemOf(id);
      if (it && it.presetId) {
        const p = presetFor(it.presetId);
        if (p) svg = (await R.renderPreset(p)).svg;
      } else {
        const doc = await loadPayload(id);
        if (doc) svg = (await R.renderDocument(copyOf(doc), id)).svg;
      }
    } catch (err) { if (G.console) G.console.warn('[Gallery] thumbnail failed', id, err); }
    thumbs.set(id, svg);
    return svg;
  };
  const fillThumb = async (box, id, my) => {
    const svg = await thumbSvg(id);
    if (my !== gen || !box.isConnected) return;
    if (!svg) { box.classList.add('pw4-thumb-missing'); return; }
    const img = el('img', 'pw4-thumb-img');
    img.alt = '';
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    box.textContent = '';
    box.appendChild(img);
  };

  // ── ui ────────────────────────────────────────────────────────────────
  const build = () => {
    root = el('div', 'pw4-overlay');
    root.id = 'gallery-dialog';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Gallery');
    const box = el('div', 'pw4-box');
    const head = el('div', 'pw4-head');
    head.appendChild(el('span', 'pw4-title', 'Gallery'));
    const x = el('button', 'pw4-btn', 'Close');
    x.type = 'button';
    x.id = 'gallery-close';
    x.addEventListener('click', () => close());
    head.appendChild(x);
    box.appendChild(head);
    box.appendChild(el('p', 'pw4-hint', 'Every item is a full project. Open an editable copy to change it. The original stays as it is.'));
    const grid = el('div', 'pw4-grid');
    grid.id = 'gallery-grid';
    box.appendChild(grid);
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

  const fill = () => {
    const grid = root.querySelector('#gallery-grid');
    grid.textContent = '';
    const my = ++gen;
    items().forEach((it) => {
      const card = el('div', 'pw4-card');
      card.dataset.galleryId = it.id;
      const thumb = el('div', 'pw4-thumb');
      thumb.style.background = cfg().thumbPaper;
      thumb.appendChild(el('span', 'pw4-thumb-wait', 'Drawing…'));
      card.appendChild(thumb);
      card.appendChild(el('div', 'pw4-card-title', it.title));
      card.appendChild(el('div', 'pw4-card-sub', it.algorithm ? `${it.algorithm} · full project` : 'Full project file'));
      const btn = el('button', 'pw4-btn pw4-primary', 'Open an editable copy');
      btn.type = 'button';
      btn.dataset.action = 'open-copy';
      btn.setAttribute('aria-label', `Open an editable copy of ${it.title}`);
      btn.addEventListener('click', () => { openCopy(it.id); });
      card.appendChild(btn);
      grid.appendChild(card);
      thumb._it = it;
    });
    // Thumbnails render one after another (the renderer queues them), after the dialog is on screen.
    const boxes = Array.from(grid.querySelectorAll('.pw4-thumb'));
    (async () => { for (const b of boxes) { if (my !== gen) return; await fillThumb(b, b._it.id, my); } })();
  };

  function openGallery() {
    if (open || !app) return false;
    if (!root) build();
    prevFocus = G.document.activeElement;
    open = true;
    root.hidden = false;
    G.document.body.classList.add('pw4-open');
    setStatus('');
    fill();
    const first = root.querySelector('[data-action="open-copy"]');
    if (first) first.focus();
    return true;
  }
  function close({ restoreFocus = true } = {}) {
    if (!open) return;
    open = false;
    gen += 1;
    root.hidden = true;
    G.document.body.classList.remove('pw4-open');
    if (restoreFocus && prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (_) { /* ignore */ } }
  }

  function init(application) {
    if (!cfg()) return null;
    app = application;
    const b = G.document.getElementById('btn-view-gallery');
    if (b && !b._pw4Wired) { b._pw4Wired = true; b.addEventListener('click', () => { openGallery(); }); }
    return UI.Gallery;
  }

  UI.Gallery = {
    init,
    open: openGallery,
    close,
    isOpen: () => open,
    items,
    loadPayload,
    copyOf,
    openCopy,
    setLoader: (fn) => { loader = fn || null; payloads.clear(); },
    _dispose: () => { if (root) root.remove(); root = null; open = false; app = null; status = null; payloads.clear(); thumbs.clear(); },
  };
})();
