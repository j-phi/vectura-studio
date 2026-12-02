/**
 * Vectura Studio - linked files with auto-reload (wave 2, workflow lane).
 *
 * File > Link File... links a .svg or JSON path file (docs/json-path-format.md). Its paths come in as
 * layers, and when the file changes on disk the geometry is reloaded in place: only each layer's
 * paths are swapped, so Vectura's own settings (pen, color, stroke width, position, scale, effects,
 * name, visibility) stay. Where the File System Access API exists (Chromium) the file is watched by
 * polling lastModified; elsewhere a Reload button re-reads it. If a new version does not parse, the
 * last good one stays on the canvas and the chip says why.
 *
 * Pure parts: src/core/file-link.js (matching, watcher). Settings and copy: src/config/file-link.js.
 *
 * Public API (window.Vectura.UI.FileLinkUI): link(), reload(id), unlink(id), links(), install(),
 * linkFromHandle(handle|file, opts) (used by tests and the menu).
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.FILE_LINK || { pollMs: 400, strings: {}, accept: {}, acceptAttr: '.svg,.json' };
  const S = (key) => (cfg().strings || {})[key] || '';
  const app = () => G.app || null;
  const PFI = () => UI.PathFileImport;

  const toast = (message, variant = 'info', duration = 3500) => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant, duration }); } catch (_) { /* noop */ }
    }
  };

  const state = { links: [], nextId: 1, root: null, installed: false, timer: 0 };

  const kindOf = (name) => {
    const n = String(name || '').toLowerCase();
    if (n.endsWith('.svg')) return 'svg';
    if (n.endsWith('.json')) return 'json';
    return null;
  };

  const extentOf = (groups) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    groups.forEach((g) => g.paths.forEach((p) => p.forEach((q) => {
      if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
      if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
    })));
    return { minX, minY, maxX, maxY };
  };

  // text -> { ok, groups, extent } | { ok: false, error }
  const parseText = (ui, kind, text) => {
    if (kind === 'json') {
      const res = Vectura.JsonPathImport.parse(text);
      return res;
    }
    let groups;
    try { groups = ui.parseSvgToLayerGroups(text); } catch (err) {
      return { ok: false, error: `Not a readable SVG (${err && err.message ? err.message : 'parse error'}).` };
    }
    if (!groups || !groups.length) return { ok: false, error: 'The SVG has no importable paths.' };
    return { ok: true, groups, extent: extentOf(groups), warnings: [] };
  };

  const timeLabel = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  // ---- chip UI ----
  const ensureRoot = () => {
    const host = G.document && G.document.getElementById('viewport-container');
    if (!host) return null;
    if (state.root && state.root.isConnected) return state.root;
    const root = G.document.createElement('div');
    root.id = 'file-links';
    root.className = 'file-links';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', S('regionLabel'));
    root.hidden = true;
    host.appendChild(root);
    state.root = root;
    return root;
  };

  const renderChips = () => {
    const root = ensureRoot();
    if (!root) return;
    root.textContent = '';
    root.hidden = state.links.length === 0;
    state.links.forEach((link) => {
      const d = G.document;
      const row = d.createElement('div');
      row.className = 'file-link-chip';
      row.dataset.linkId = String(link.id);
      row.dataset.state = link.status.kind;
      const name = d.createElement('span');
      name.className = 'file-link-name';
      name.textContent = link.fileName;
      const status = d.createElement('span');
      status.className = 'file-link-status';
      status.setAttribute('role', 'status');
      status.textContent = link.status.text;
      const reload = d.createElement('button');
      reload.type = 'button';
      reload.className = 'file-link-btn';
      reload.dataset.linkAction = 'reload';
      reload.textContent = S('reload');
      reload.addEventListener('click', () => reloadLink(link.id));
      const unlink = d.createElement('button');
      unlink.type = 'button';
      unlink.className = 'file-link-btn';
      unlink.dataset.linkAction = 'unlink';
      unlink.textContent = S('unlink');
      unlink.addEventListener('click', () => unlinkLink(link.id));
      row.append(name, status, reload, unlink);
      root.appendChild(row);
    });
  };

  const setStatus = (link, kind, text) => {
    link.status = { kind, text };
    renderChips();
  };

  // ---- applying a (re)loaded file ----
  const liveLayer = (ui, id) => ui.app.engine.layers.find((l) => l.id === id) || null;

  const applyText = (ui, link, text, { first = false } = {}) => {
    const res = parseText(ui, link.kind, text);
    if (!res.ok) {
      setStatus(link, 'error', S('kept').replace('{reason}', res.error));
      return res;
    }
    const engine = ui.app.engine;
    const pfi = PFI();
    // Forget layers the user deleted; with none left there is nothing to reload into.
    link.entries = link.entries.filter((e) => liveLayer(ui, e.layerId));
    if (!first && !link.entries.length) return { ok: true, gone: true };
    if (!first && ui.app.pushHistory) ui.app.pushHistory();
    if (!first) {
      const plan = Vectura.FileLink.matchGroups(link.entries, res.groups);
      plan.updates.forEach(({ layerId, group }) => {
        const layer = liveLayer(ui, layerId);
        layer.sourcePaths = pfi.clonePathsKeepMeta(group.paths);
        engine.generate(layer.id);
      });
      plan.removed.forEach((layerId) => {
        const layer = liveLayer(ui, layerId);
        layer.sourcePaths = [];
        engine.generate(layer.id);
      });
      if (plan.additions.length) {
        const added = pfi.createLayersFromGroups(ui, plan.additions, res.extent, { offset: link.offset });
        added.forEach((layer, i) => link.entries.push({ layerId: layer.id, name: plan.additions[i].name }));
      }
      // Entries now track the groups that came in (names can change between versions).
      plan.updates.forEach(({ layerId, group }) => {
        const e = link.entries.find((x) => x.layerId === layerId);
        if (e) e.name = group.name;
      });
      ui.renderLayers();
      if (typeof ui.buildControls === 'function') ui.buildControls();
      ui.app.render();
    }
    link.lastGoodText = text;
    return res;
  };

  // ---- link lifecycle ----
  const getFileFrom = async (link) => {
    if (link.handle) {
      if (typeof link.handle.queryPermission === 'function') {
        const perm = await link.handle.queryPermission({ mode: 'read' });
        if (perm === 'denied') throw new Error(S('lost'));
      }
      return link.handle.getFile();
    }
    return null;
  };

  const startWatching = (ui, link) => {
    if (!link.handle || !Vectura.FileLink) return;
    link.watcher = Vectura.FileLink.createWatcher({
      getFile: () => getFileFrom(link),
      intervalMs: cfg().pollMs,
      initial: link.signature,
      onChange: (text) => {
        const res = applyText(ui, link, text);
        if (res.ok) setStatus(link, 'watching', `${S('reloaded').replace('{time}', timeLabel())}`);
        checkAllGone(ui, link);
      },
      onError: () => setStatus(link, 'error', S('lost')),
    });
    link.watcher.start();
  };

  const checkAllGone = (ui, link) => {
    if (link.entries.length) return false;
    toast(S('layersGone'), 'info', 5000);
    unlinkLink(link.id);
    return true;
  };

  const create = (ui, { handle = null, file, text }) => {
    const kind = kindOf(file.name);
    if (!kind) { toast(S('unsupported'), 'warning'); return null; }
    const res = parseText(ui, kind, text);
    if (!res.ok) {
      toast('Link Failed', 'danger', 6000);
      if (typeof ui.openModal === 'function') {
        const body = G.document.createElement('p');
        body.className = 'modal-text';
        body.textContent = `${file.name}: ${res.error}`;
        ui.openModal({ title: 'Link Failed', body });
      }
      return null;
    }
    const pfi = PFI();
    if (ui.app.pushHistory) ui.app.pushHistory();
    const layers = pfi.createLayersFromGroups(ui, res.groups, res.extent);
    pfi.finishImport(ui, layers);
    const link = {
      id: state.nextId++,
      fileName: file.name,
      kind,
      handle,
      entries: layers.map((layer, i) => ({ layerId: layer.id, name: res.groups[i].name })),
      offset: layers.offset,
      lastGoodText: text,
      signature: { lastModified: file.lastModified, size: file.size },
      watcher: null,
      status: { kind: handle ? 'watching' : 'manual', text: handle ? S('watching') : S('manual') },
    };
    state.links.push(link);
    startWatching(ui, link);
    renderChips();
    toast(`Linked ${file.name}`, 'success');
    return link;
  };

  const readInputFile = (accept) => new Promise((resolve) => {
    const input = G.document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    input.addEventListener('change', () => { resolve(input.files && input.files[0] ? input.files[0] : null); input.remove(); }, { once: true });
    input.addEventListener('cancel', () => { resolve(null); input.remove(); }, { once: true });
    G.document.body.appendChild(input);
    input.click();
  });

  const pickWithHandle = async () => {
    const types = [{ description: 'SVG or JSON path files', accept: { 'image/svg+xml': ['.svg'], 'application/json': ['.json'] } }];
    try {
      const picked = await G.showOpenFilePicker({ types, multiple: false });
      return picked && picked[0] ? picked[0] : null;
    } catch (err) {
      return null; // cancelled
    }
  };

  /** Menu entry point: pick a file and link it. */
  const link = async () => {
    const a = app();
    if (!a || !a.ui) return null;
    if (typeof G.showOpenFilePicker === 'function') {
      const handle = await pickWithHandle();
      if (!handle) return null;
      const file = await handle.getFile();
      return create(a.ui, { handle, file, text: await file.text() });
    }
    const file = await readInputFile(cfg().acceptAttr);
    if (!file) return null;
    return create(a.ui, { handle: null, file, text: await file.text() });
  };

  /** For tests and scripted use: link an already-open handle or File. */
  const linkFromHandle = async (handleOrFile) => {
    const a = app();
    const isHandle = handleOrFile && typeof handleOrFile.getFile === 'function';
    const file = isHandle ? await handleOrFile.getFile() : handleOrFile;
    return create(a.ui, { handle: isHandle ? handleOrFile : null, file, text: await file.text() });
  };

  const find = (id) => state.links.find((l) => l.id === id) || null;

  const reloadLink = async (id) => {
    const a = app();
    const l = find(id);
    if (!a || !l) return null;
    try {
      let file;
      if (l.handle) {
        file = await getFileFrom(l);
      } else {
        file = await readInputFile(cfg().acceptAttr);
        if (!file) return null;
      }
      const text = await file.text();
      if (l.watcher) l.watcher.markSeen({ lastModified: file.lastModified, size: file.size });
      const res = applyText(a.ui, l, text);
      if (res.ok) setStatus(l, l.handle ? 'watching' : 'manual', S('reloaded').replace('{time}', timeLabel()));
      checkAllGone(a.ui, l);
      return res;
    } catch (err) {
      setStatus(l, 'error', S('lost'));
      return null;
    }
  };

  const unlinkLink = (id) => {
    const l = find(id);
    if (!l) return;
    if (l.watcher) l.watcher.stop();
    state.links = state.links.filter((x) => x.id !== id);
    renderChips();
  };

  const install = () => {
    const a = app();
    if (state.installed) return true;
    if (!a || !a.ui || typeof a.ui.parseSvgToLayerGroups !== 'function') return false;
    const btn = G.document.getElementById('btn-link-file');
    if (!btn) return false;
    btn.addEventListener('click', () => { link(); });
    state.installed = true;
    return true;
  };

  const start = () => {
    if (install() || state.timer) return;
    state.timer = G.setInterval(() => { if (install()) { G.clearInterval(state.timer); state.timer = 0; } }, 100);
  };

  UI.FileLinkUI = {
    link, linkFromHandle, reload: reloadLink, unlink: unlinkLink, links: () => state.links, install, kindOf, _state: state,
  };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
