/**
 * Vectura Studio - algorithm picker pane.
 *
 * The near-full-window pane behind "Start from algorithm" on the empty-sheet card. It replaces the small
 * dropdown: a searchable, filterable tile grid of every visible algorithm, plus a collapsible preview rail
 * with the real description, starter looks (real saved presets) and a primary Start button.
 *
 * Sources of truth (nothing is copied here):
 *   - label, category, is3d ........ Vectura.ALGO_DEFAULTS through UI.utils.getDrawableAlgorithmOptions()
 *   - colour and icon .............. UI.utils.getAlgoMenuColor / getAlgoMenuIcon (the Add Layer menu's own helpers),
 *                                    read each time the pane opens so a palette change shows up next time
 *   - description .................. Vectura.DESCRIPTIONS
 *   - intent / traits / good for ... Vectura.ALGORITHM_TAGS (src/config/algorithm-tags.js)
 *   - starter looks ................ Vectura.PresetLibraries[type] (the bundled .vectura presets)
 *   - thumbnails ................... Vectura.StartPageArtRenderer.renderPreset, one at a time, lazily
 *   - copy ......................... Vectura.ONBOARDING.strings (src/config/onboarding.js)
 *   - starting ..................... ui.addAlgorithmLayer(type, { presetId }) (src/ui/shortcuts.js), the same path as
 *                                    Layers > Add Layer > Algorithm Layer
 *
 * Public API (window.Vectura.UI.AlgorithmPickerPane):
 *   open({ anchor, onClose }) / close({ restoreFocus }) / isOpen()
 *   helpers: buildItems, filterItems, facetCounts, starterLooks, recentTypes, pushRecent
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.ONBOARDING || { strings: {} };
  const str = (key, vars) => {
    let out = (cfg().strings || {})[key] || '';
    if (vars) Object.keys(vars).forEach((k) => { out = out.split(`{${k}}`).join(String(vars[k])); });
    return out;
  };
  const doc = () => G.document;
  const d0 = doc;
  const NARROW_RAIL_MAX = 1000; // below this window width the preview rail starts collapsed
  const MAX_RECENT = 5;
  const MAX_LOOKS = 3;
  const TILE_CHIPS = 2;

  // ------------------------------------------------------------------ pure helpers (unit tested)
  const buildItems = () => {
    const utils = UI.utils || {};
    const options = typeof utils.getDrawableAlgorithmOptions === 'function' ? utils.getDrawableAlgorithmOptions() : [];
    const defs = Vectura.ALGO_DEFAULTS || {};
    const tags = (Vectura.ALGORITHM_TAGS && Vectura.ALGORITHM_TAGS.byType) || {};
    const descs = Vectura.DESCRIPTIONS || {};
    return options.map((o) => {
      const def = defs[o.type] || {};
      const tag = tags[o.type] || {};
      return {
        type: o.type,
        label: o.label,
        category: def.category || (o.is3d ? '3D' : '2D'),
        intent: tag.intent || '',
        traits: Array.isArray(tag.traits) ? tag.traits.slice() : [],
        goodFor: Array.isArray(tag.goodFor) ? tag.goodFor.slice() : [],
        desc: descs[o.type] || '',
      };
    });
  };

  // Query matches the label; category 'All' matches everything; OR inside a tag group, AND across the two groups.
  const matches = (item, f, skip) => {
    const q = (f.query || '').trim().toLowerCase();
    if (skip !== 'query' && q && !item.label.toLowerCase().includes(q)) return false;
    if (skip !== 'category' && f.category && f.category !== 'All' && item.category !== f.category) return false;
    if (skip !== 'intents' && f.intents && f.intents.size && !f.intents.has(item.intent)) return false;
    if (skip !== 'traits' && f.traits && f.traits.size && !item.traits.some((t) => f.traits.has(t))) return false;
    return true;
  };
  const filterItems = (items, f) => items.filter((it) => matches(it, f));
  // Live counts: each facet counts under every OTHER active filter, so a chip shows what clicking it would leave.
  const facetCounts = (items, f) => {
    const count = (skip, pred) => items.filter((it) => matches(it, f, skip) && pred(it)).length;
    const cats = {};
    items.forEach((it) => { if (!(it.category in cats)) cats[it.category] = count('category', (x) => x.category === it.category); });
    const intents = {};
    ((Vectura.ALGORITHM_TAGS || {}).intents || []).forEach((n) => { intents[n] = count('intents', (x) => x.intent === n); });
    const traits = {};
    ((Vectura.ALGORITHM_TAGS || {}).traits || []).forEach((n) => { traits[n] = count('traits', (x) => x.traits.includes(n)); });
    return { all: count('category', () => true), categories: cats, intents, traits };
  };

  // First three saved presets of the type in the library's own order, minus the `<type>-default` marker.
  const starterLooks = (type) => {
    const lib = (Vectura.PresetLibraries && Vectura.PresetLibraries[type]) || [];
    return lib.filter((p) => p && p.id && p.id !== `${type}-default` && p.params).slice(0, MAX_LOOKS);
  };
  const defaultPreset = (type) => {
    const lib = (Vectura.PresetLibraries && Vectura.PresetLibraries[type]) || [];
    return lib.find((p) => p && p.id === `${type}-default`)
      || { id: `${type}-default`, preset_system: type, name: 'Default', params: {} };
  };

  const settings = () => Vectura.SETTINGS || {};
  const recentTypes = (validTypes) => {
    const list = Array.isArray(settings().recentAlgorithms) ? settings().recentAlgorithms.slice() : [];
    const last = G.app && G.app.ui && G.app.ui.lastDrawableLayerType;
    if (!list.length && last) list.push(last);
    const valid = new Set(validTypes);
    return list.filter((t, i) => typeof t === 'string' && valid.has(t) && list.indexOf(t) === i).slice(0, MAX_RECENT);
  };
  const pushRecent = (type) => {
    const S = settings();
    const old = Array.isArray(S.recentAlgorithms) ? S.recentAlgorithms : [];
    S.recentAlgorithms = [type, ...old.filter((t) => t !== type)].slice(0, MAX_RECENT);
    const app = G.app;
    if (app && typeof app.persistPreferencesDebounced === 'function') app.persistPreferencesDebounced();
  };

  const colorOf = (type) => (UI.utils && UI.utils.getAlgoMenuColor ? UI.utils.getAlgoMenuColor(type) : 'currentColor');
  const iconOf = (type) => (UI.utils && UI.utils.getAlgoMenuIcon ? UI.utils.getAlgoMenuIcon(type) : '');
  const isHeavy = (type) => Array.isArray(Vectura.HEAVY_ALGORITHMS) && Vectura.HEAVY_ALGORITHMS.includes(type);

  // ------------------------------------------------------------------ preview renders (lazy, one at a time)
  // The shared renderer draws every preset with a fixed dark pen on a fixed sheet. Here the pen colour becomes the
  // algorithm's own colour and the ground is left to the pane (design G: colour on the dark canvas), so only the
  // pen colour in the SVG is rewritten. The raw SVG is cached per preset id; blob URLs are per colour and are
  // revoked when the pane closes.
  const PEN_INK = /#111111/gi;
  const FALLBACK_INK = '#a1a1aa';
  const inkFor = (color) => (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color || '') ? color : FALLBACK_INK);
  const stripGround = (svg) => svg.replace(/(<svg\b[^>]*>)\s*<rect\b[^>]*\/>/, '$1');
  const recolor = (svg, color) => stripGround(svg).replace(PEN_INK, inkFor(color));
  const thumbSeed = (preset) => (Number.isFinite(Number(preset && preset.params && preset.params.seed)) ? Number(preset.params.seed) : 1);

  const Previews = (() => {
    const cache = new Map(); // key -> { svg, used } | { failed: true }
    const urls = new Map(); // `${key}|${ink}` -> blob URL
    const waiting = new Map(); // key -> Set<fn(rawEntry)>
    let queue = []; // { key, candidates: [preset...], pick, prio }
    let busy = false;
    const urlFor = (key, svg, color) => {
      const ink = inkFor(color);
      const k = `${key}|${ink}`;
      if (!urls.has(k)) {
        const text = recolor(svg, color);
        let url;
        try { url = G.URL.createObjectURL(new G.Blob([text], { type: 'image/svg+xml' })); } catch (_e) { url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`; }
        urls.set(k, url);
      }
      return urls.get(k);
    };
    const shippedPick = (type) => {
      const m = Vectura.START_PAGE_PICKS_ART;
      if (!m || !m.hashByPick || typeof G.fetch !== 'function') return '';
      return (Vectura.PRESETS || []).filter((p) => p && p.preset_system === type && m.hashByPick[p.id]).map((p) => `${m.path || './assets/start-page/picks/'}${encodeURIComponent(p.id)}.svg`)[0] || '';
    };
    const pump = () => {
      if (busy) return;
      queue.sort((a, b) => a.prio - b.prio);
      const job = queue.shift();
      if (!job) return;
      const R = Vectura.StartPageArtRenderer;
      busy = true;
      const settle = (entry) => {
        cache.set(job.key, entry);
        if (entry.failed && G.console) G.console.warn(`[algorithm picker] no preview for ${job.key}`);
        const subs = waiting.get(job.key);
        waiting.delete(job.key);
        busy = false;
        if (subs) subs.forEach((fn) => { try { fn(entry); } catch (_e) { /* a stale subscriber */ } });
        G.setTimeout(pump, 0);
      };
      // Candidates in order: the default look, then the first saved looks, until one draws something (a default whose
      // marks are zero-length dots exports an empty sheet).
      const tryRender = (i) => {
        if (!R || typeof R.renderPreset !== 'function' || i >= job.candidates.length) { settle({ failed: true }); return; }
        R.renderPreset(job.candidates[i]).then((res) => {
          if (res && res.pathCount > 0 && res.svg) settle({ svg: res.svg, used: job.candidates[i] });
          else tryRender(i + 1);
        }, () => tryRender(i + 1));
      };
      if (job.pick) {
        G.fetch(job.pick).then((r) => (r && r.ok ? r.text() : ''), () => '').then((svg) => {
          if (/^\s*(?:<\?xml[^>]*\?>\s*)?<svg\b/.test(svg || '')) settle({ svg, used: null });
          else tryRender(0);
        });
      } else tryRender(0);
    };
    // key: cache id; candidates: presets to try in order; heavy types use a shipped pick first and render last.
    const request = (key, candidates, prio, color, fn, opts = {}) => {
      const deliver = (raw) => fn(raw.failed ? raw : { url: urlFor(key, raw.svg, color), used: raw.used });
      const hit = cache.get(key);
      if (hit) { deliver(hit); return; }
      const wrapped = Object.assign((raw) => deliver(raw), { orig: fn });
      if (!waiting.has(key)) waiting.set(key, new Set());
      waiting.get(key).add(wrapped);
      fn.__w = wrapped;
      const queued = queue.find((j) => j.key === key);
      if (queued) queued.prio = Math.min(queued.prio, prio);
      else queue.push({ key, candidates, prio, pick: opts.pick || '' });
      pump();
    };
    const cancel = (key, fn) => {
      const subs = waiting.get(key);
      if (subs && fn && fn.__w) { subs.delete(fn.__w); if (!subs.size) { waiting.delete(key); queue = queue.filter((j) => j.key !== key); } }
    };
    const revokeUrls = () => {
      urls.forEach((u) => { try { G.URL.revokeObjectURL(u); } catch (_e) { /* data URL */ } });
      urls.clear();
    };
    const cancelAll = () => { waiting.clear(); queue = []; revokeUrls(); };
    return { request, cancel, cancelAll, shippedPick, get: (key) => cache.get(key), urlFor, _cache: cache };
  })();

  // Candidate presets for a type's overview picture and the key it is cached under.
  const defaultCandidates = (type) => [defaultPreset(type), ...starterLooks(type)];

  // ------------------------------------------------------------------ DOM helpers
  const h = (tag, props, ...kids) => {
    const el = doc().createElement(tag);
    if (props) {
      Object.keys(props).forEach((k) => {
        const v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style') el.setAttribute('style', v);
        else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) el.appendChild(typeof c === 'string' ? doc().createTextNode(c) : c); });
    return el;
  };
  const svgIcon = (d, size = 16, extra = '') => `<svg viewBox="0 0 16 16" aria-hidden="true" width="${size}" height="${size}" ${extra}>${d}</svg>`;
  const ICON = {
    search: '<path d="M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9ZM10.5 10.5L14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    close: '<path d="M3 3L13 13M13 3L3 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    rail: '<path d="M2.5 3h11v10h-11ZM9.5 3v10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    funnel: '<path d="M2 3h12l-4.6 5.4v4.1L6.6 14V8.4Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    chevron: '<path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    empty: '<path d="M21 7a14 14 0 1 0 0 28a14 14 0 0 0 0-28ZM31 31L42 42M15 21h12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  };

  // ------------------------------------------------------------------ the pane
  const S = {
    open: false, root: null, refs: {}, items: [], byType: {},
    query: '', category: 'All', intents: new Set(), traits: new Set(),
    sel: '', hov: '', railOpen: true, tagsOpen: false,
    anchor: null, onClose: null, offs: [], io: null, inerted: [], tileSubs: new Map(), uid: 0,
  };

  const visibleTiles = () => Array.from(S.refs.list ? S.refs.list.querySelectorAll('.algo-tile') : []);
  const shownType = () => S.hov || S.sel;
  const filters = () => ({ query: S.query, category: S.category, intents: S.intents, traits: S.traits });
  const tagsActive = () => S.intents.size + S.traits.size;

  const setPreviewImage = (box, entry) => {
    if (!box) return;
    box.querySelectorAll('img, .algo-render-note').forEach((i) => i.remove());
    if (entry && entry.url) {
      box.dataset.preview = 'ready';
      box.classList.add('has-image');
      box.appendChild(h('img', { src: entry.url, alt: '', draggable: 'false' }));
    } else if (entry && entry.failed) {
      box.dataset.preview = 'failed';
    }
  };

  // Subscribe a tile's art box to its default render (cancelled when the tile leaves the view). Heavy algorithms use
  // a shipped picture when there is one and otherwise render after every light tile, one per idle slice.
  const wantTile = (tile) => {
    const type = tile.dataset.type;
    if (tile.dataset.wanted === '1') return;
    const key = `${type}:default`;
    const cached = Previews.get(key);
    const art = tile.querySelector('.algo-tile-art');
    if (cached) { setPreviewImage(art, cached.failed ? cached : { url: Previews.urlFor(key, cached.svg, colorOf(type)) }); return; }
    tile.dataset.wanted = '1';
    const fn = (entry) => { tile.dataset.wanted = '0'; setPreviewImage(art, entry); };
    S.tileSubs.set(tile, fn);
    const heavy = isHeavy(type);
    Previews.request(key, defaultCandidates(type), heavy ? 5 : 2, colorOf(type), fn, { pick: heavy ? Previews.shippedPick(type) : '' });
  };
  const unwantTile = (tile) => {
    const fn = S.tileSubs.get(tile);
    if (!fn) return;
    S.tileSubs.delete(tile);
    tile.dataset.wanted = '0';
    Previews.cancel(`${tile.dataset.type}:default`, fn);
  };

  const buildChips = (item, max) => {
    const all = [item.intent, ...item.traits].filter(Boolean);
    const out = all.slice(0, max).map((t) => h('span', { class: 'algo-chip', text: t }));
    if (all.length > max) out.push(h('span', { class: 'algo-chip algo-chip-more', text: str('pickerOverflowChip', { n: all.length - max }) }));
    return out;
  };

  const buildTile = (item) => {
    const color = colorOf(item.type);
    const tile = h('button', {
      type: 'button', class: 'algo-tile', 'data-type': item.type, 'aria-pressed': 'false', 'aria-label': `${item.label}, ${item.category}`,
      style: `--algo-color:${color}`, tabindex: '-1',
    },
    h('span', { class: 'algo-tile-art', 'aria-hidden': 'true' },
      h('span', { class: 'algo-tile-art-ico', html: iconOf(item.type) })),
    h('span', { class: 'algo-tile-head' },
      h('span', { class: 'algo-tile-ico', 'aria-hidden': 'true', html: iconOf(item.type) }),
      h('span', { class: 'algo-tile-label', text: item.label }),
      h('span', { class: 'algo-tile-cat', text: item.category })),
    h('span', { class: 'algo-tile-tags' }, ...buildChips(item, TILE_CHIPS)));
    return tile;
  };

  const markSelection = () => {
    const sel = S.sel;
    visibleTiles().forEach((t) => {
      const on = t.dataset.type === sel;
      t.classList.toggle('is-selected', on);
      t.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    // Roving tabindex: exactly one tile (the first of the selected type) is a Tab stop.
    const stop = visibleTiles().find((t) => t.dataset.type === sel) || visibleTiles()[0];
    visibleTiles().forEach((t) => { t.tabIndex = t === stop ? 0 : -1; });
  };

  const renderList = ({ keepScroll = false } = {}) => {
    const { list } = S.refs;
    const f = filters();
    const shown = filterItems(S.items, f);
    if (!keepScroll) S.refs.scroller.scrollTop = 0;
    // Leaving tiles: drop their pending renders before the DOM goes.
    visibleTiles().forEach((t) => { unwantTile(t); if (S.io) S.io.unobserve(t); });
    list.textContent = '';
    const sections = [];
    const plain = !S.query.trim() && S.category === 'All' && !tagsActive();
    if (plain) {
      const recents = recentTypes(S.items.map((i) => i.type)).map((t) => S.byType[t]).filter(Boolean);
      if (recents.length) sections.push({ title: str('pickerRecent'), recent: true, items: recents });
    }
    const groupFn = Vectura.groupAlgorithmsForMenu;
    const groups = typeof groupFn === 'function'
      ? groupFn(shown.map((i) => ({ type: i.type, label: i.label, is3d: i.category === '3D' })))
      : [{ label: S.category, items: shown }];
    groups.forEach((g) => {
      const items = g.items.map((x) => S.byType[x.type]).filter(Boolean);
      if (items.length) sections.push({ title: g.label, items });
    });
    sections.forEach((sec) => {
      const head = h('div', { class: 'algo-section-head' },
        h('span', { class: 'algo-section-title', text: sec.title }),
        h('span', { class: 'algo-section-count', text: String(sec.items.length) }),
        sec.recent ? null : h('span', { class: 'algo-section-dots', 'aria-hidden': 'true' },
          ...sec.items.slice(0, 6).map((it) => h('span', { class: 'algo-dot', style: `background:${colorOf(it.type)}` }))),
        h('span', { class: 'algo-section-rule' }));
      const grid = h('div', { class: 'algo-grid', role: 'group', 'aria-label': sec.title }, ...sec.items.map(buildTile));
      list.appendChild(h('section', { class: 'algo-section', 'data-recent': sec.recent ? '1' : null }, head, grid));
    });
    S.refs.empty.hidden = sections.length > 0;
    list.hidden = sections.length === 0;
    // The selection follows the filter: keep it if still shown, else the first tile.
    const tiles = visibleTiles();
    if (tiles.length && !tiles.some((t) => t.dataset.type === S.sel)) S.sel = tiles[0].dataset.type;
    markSelection();
    if (S.io) tiles.forEach((t) => S.io.observe(t));
    else tiles.slice(0, 12).forEach(wantTile);
    renderRail();
  };

  const renderTabs = () => {
    const counts = facetCounts(S.items, filters());
    const order = Vectura.ALGO_CATEGORY_ORDER || [];
    const rank = (c) => (order.indexOf(c) < 0 ? order.length : order.indexOf(c));
    const tabs = ['All', ...Array.from(new Set(S.items.map((i) => i.category))).sort((a, b) => rank(a) - rank(b))];
    const host = S.refs.tabs;
    host.textContent = '';
    tabs.forEach((name) => {
      const n = name === 'All' ? counts.all : counts.categories[name];
      const on = S.category === name;
      host.appendChild(h('button', {
        type: 'button', class: `algo-tab${on ? ' is-active' : ''}`, 'aria-pressed': on ? 'true' : 'false', 'data-category': name,
        onclick: () => { S.category = name; refreshAll(); },
      }, h('span', { text: name === 'All' ? str('pickerCategoryAll') : name }), h('span', { class: 'algo-tab-count', text: String(n) })));
    });
  };

  const toggleTag = (group, name) => {
    const set = group === 'intent' ? S.intents : S.traits;
    if (set.has(name)) set.delete(name); else set.add(name);
    refreshAll();
  };
  const clearTags = () => { S.intents.clear(); S.traits.clear(); refreshAll(); };

  const renderTags = () => {
    const counts = facetCounts(S.items, filters());
    const T = Vectura.ALGORITHM_TAGS || { intents: [], traits: [] };
    const { tagsBtn, tagsBadge, popover, active } = S.refs;
    const n = tagsActive();
    tagsBadge.hidden = n === 0;
    tagsBadge.textContent = String(n);
    tagsBtn.setAttribute('aria-expanded', S.tagsOpen ? 'true' : 'false');
    popover.hidden = !S.tagsOpen;
    popover.textContent = '';
    const group = (title, names, set, kind, tally) => h('div', { class: 'algo-pop-group' },
      h('div', { class: 'algo-pop-title', text: title }),
      h('div', { class: 'algo-pop-chips' }, ...names.map((name) => h('button', {
        type: 'button', class: `algo-tchip${set.has(name) ? ' is-on' : ''}`, 'aria-pressed': set.has(name) ? 'true' : 'false', 'data-tag': name,
        onclick: () => toggleTag(kind, name),
      }, h('span', { text: name }), h('span', { class: 'algo-tchip-count', text: String(tally[name] || 0) })))));
    popover.appendChild(group(str('pickerIntent'), T.intents, S.intents, 'intent', counts.intents));
    popover.appendChild(group(str('pickerTraits'), T.traits, S.traits, 'trait', counts.traits));
    popover.appendChild(h('div', { class: 'algo-pop-foot' },
      h('button', { type: 'button', class: 'algo-link', text: str('pickerClear'), onclick: clearTags }),
      h('span', { class: 'algo-pop-match', text: str('pickerMatches', { n: filterItems(S.items, filters()).length, total: S.items.length }) })));
    // Removable chips for the active tags.
    active.hidden = n === 0;
    active.textContent = '';
    if (n) {
      active.appendChild(h('span', { class: 'algo-active-label', text: str('pickerFilteredBy') }));
      const chip = (name, kind) => h('span', { class: 'algo-active-chip', 'data-tag': name },
        h('span', { text: name }),
        h('button', {
          type: 'button', class: 'algo-active-x', 'aria-label': str('pickerRemoveTag', { tag: name }), html: svgIcon(ICON.close, 10),
          onclick: () => toggleTag(kind, name),
        }));
      S.intents.forEach((name) => active.appendChild(chip(name, 'intent')));
      S.traits.forEach((name) => active.appendChild(chip(name, 'trait')));
      active.appendChild(h('button', { type: 'button', class: 'algo-link', text: str('pickerClearAll'), onclick: clearTags }));
    }
  };

  // Fill an art box from the cache now, or after `delay` ms through the one-at-a-time queue (never during first paint).
  const attach = (box, key, candidates, prio, color, delay) => {
    const hit = Previews.get(key);
    if (hit) { setPreviewImage(box, hit.failed ? hit : { url: Previews.urlFor(key, hit.svg, color) }); return; }
    box.appendChild(h('span', { class: 'algo-render-note', text: str('pickerRendering') }));
    G.setTimeout(() => {
      if (!S.open || !box.isConnected) return;
      const fn = (entry) => { if (box.isConnected) setPreviewImage(box, entry); };
      Previews.request(key, candidates, prio, color, fn);
    }, delay);
  };

  const renderRail = () => {
    const { railBody } = S.refs;
    const type = shownType();
    const item = S.byType[type];
    railBody.textContent = '';
    if (!item) return;
    const color = colorOf(type);
    railBody.style.setProperty('--algo-color', color);
    const art = h('div', { class: 'algo-rail-art', 'aria-hidden': 'true' }, h('span', { class: 'algo-tile-art-ico', html: iconOf(type) }));
    // A heavy type only renders once it is the selection; every rail render waits a beat so the pane paints first.
    if (!isHeavy(type) || type === S.sel) attach(art, `${type}:default`, defaultCandidates(type), 0, color, 140);
    railBody.appendChild(art);
    railBody.appendChild(h('div', { class: 'algo-rail-title' },
      h('div', { class: 'algo-rail-name', text: item.label }),
      h('span', { class: 'algo-rail-cat', text: item.category })));
    railBody.appendChild(h('div', { class: 'algo-rail-desc', text: item.desc || str('pickerNoDescription') }));
    if (item.goodFor.length) {
      railBody.appendChild(h('div', { class: 'algo-rail-row' },
        h('span', { class: 'algo-rail-label', text: str('pickerGoodFor') }),
        ...item.goodFor.map((g) => h('span', { class: 'algo-good', text: g }))));
    }
    railBody.appendChild(h('div', { class: 'algo-rail-row' },
      h('span', { class: 'algo-rail-label', text: str('pickerRailTags') }),
      ...[item.intent, ...item.traits].filter(Boolean).map((t) => h('span', { class: 'algo-chip', text: t }))));
    // Starter looks: real saved presets, rendered only for the selected algorithm.
    const looks = starterLooks(type);
    if (looks.length) {
      const grid = h('div', { class: 'algo-looks' });
      looks.forEach((p) => {
        const label = p.name || p.label || p.id;
        const box = h('span', { class: 'algo-look-art', 'aria-hidden': 'true' }, h('span', { class: 'algo-tile-art-ico', html: iconOf(type) }));
        const btn = h('button', {
          type: 'button', class: 'algo-look', 'data-preset': p.id, 'aria-label': str('pickerLookLabel', { look: label }), title: label,
          onclick: () => startType(type, { presetId: p.id }),
        }, box);
        grid.appendChild(btn);
        if (type === S.sel) attach(box, p.id, [p], 1, color, 300);
      });
      railBody.appendChild(h('div', { class: 'algo-rail-looks' },
        h('div', { class: 'algo-rail-label', text: str('pickerStarterLooks') }), grid));
    }
    railBody.appendChild(h('div', { class: 'algo-rail-actions' },
      h('button', { type: 'button', class: 'algo-start-btn', 'data-start': type, onclick: () => startType(type) },
        h('span', { class: 'algo-start-ico', 'aria-hidden': 'true', html: iconOf(type) }),
        h('span', { class: 'algo-start-label', text: str('pickerStart', { name: item.label }) })),
      h('button', { type: 'button', class: 'algo-secondary-btn', text: str('pickerBrowsePresets'), onclick: () => startType(type, { browsePresets: true }) })));
  };

  const renderChrome = () => {
    const { pane, modeLine, railToggle, edge, railLabel } = S.refs;
    pane.classList.toggle('is-rail-open', S.railOpen);
    pane.classList.toggle('is-rail-closed', !S.railOpen);
    modeLine.textContent = S.railOpen ? str('pickerModeOpen') : str('pickerModeClosed');
    railToggle.setAttribute('aria-expanded', S.railOpen ? 'true' : 'false');
    railToggle.classList.toggle('is-on', S.railOpen);
    edge.setAttribute('aria-label', S.railOpen ? str('pickerPreviewCollapse') : str('pickerPreviewExpand'));
    edge.setAttribute('aria-expanded', S.railOpen ? 'true' : 'false');
    railLabel.textContent = str('pickerPreview');
    S.refs.railBody.toggleAttribute('inert', !S.railOpen);
  };

  const refreshAll = () => {
    renderTabs();
    renderTags();
    renderList();
  };

  const setRail = (open) => {
    S.railOpen = !!open;
    S.hov = '';
    renderChrome();
    renderRail();
  };

  const select = (type, { focus = false } = {}) => {
    if (!S.byType[type]) return;
    S.sel = type;
    S.hov = '';
    markSelection();
    renderRail();
    if (focus) {
      const t = visibleTiles().find((x) => x.dataset.type === type);
      if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest' }); }
    }
  };

  // ------------------------------------------------------------------ starting a layer
  const startType = (type, opts = {}) => {
    const ui = G.app && G.app.ui;
    if (!S.byType[type] || !ui) return;
    pushRecent(type);
    // The layer starts with the seed its thumbnail was drawn with, so what you click is what you get.
    const lookPreset = opts.presetId ? starterLooks(type).find((p) => p.id === opts.presetId) : null;
    const seedFrom = lookPreset || (Previews.get(`${type}:default`) || {}).used || defaultPreset(type);
    const seed = thumbSeed(seedFrom);
    close({ restoreFocus: false });
    if (typeof ui.addAlgorithmLayer === 'function') {
      ui.addAlgorithmLayer(type, { presetId: opts.presetId || null, seed });
    } else {
      // Older shell: click the Add Layer menu row, which runs the same add code.
      const row = doc().querySelector(`#lvl-algo-submenu .lvl-algo-sub-item[data-algo-type="${type}"]`);
      if (row) row.click();
    }
    if (opts.browsePresets) {
      G.setTimeout(() => {
        const trigger = doc().querySelector('.hg-preset-trigger');
        if (trigger && typeof trigger.click === 'function') trigger.click();
      }, 0);
    }
    const C = UI.CanvasOnboarding;
    if (C && typeof C.refresh === 'function') C.refresh();
  };

  // ------------------------------------------------------------------ keyboard
  const focusables = () => Array.from(S.refs.pane.querySelectorAll(
    'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), [tabindex="0"]',
  )).filter((el) => !el.closest('[hidden]') && !el.closest('[inert]') && el.getClientRects().length);

  const moveGeometric = (dir) => {
    const tiles = visibleTiles();
    if (!tiles.length) return;
    const cur = (doc().activeElement && doc().activeElement.classList.contains('algo-tile') && doc().activeElement)
      || tiles.find((t) => t.dataset.type === S.sel && !t.closest('[data-recent]')) || tiles.find((t) => t.dataset.type === S.sel) || tiles[0];
    const i = tiles.indexOf(cur);
    let next = null;
    if (dir === 'ArrowLeft') next = tiles[Math.max(0, i - 1)];
    else if (dir === 'ArrowRight') next = tiles[Math.min(tiles.length - 1, i + 1)];
    else {
      const r = cur.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const down = dir === 'ArrowDown';
      const cand = tiles.filter((t) => {
        const b = t.getBoundingClientRect();
        return down ? b.top > r.bottom - 4 : b.bottom < r.top + 4;
      });
      if (cand.length) {
        const rowY = (t) => Math.round(t.getBoundingClientRect().top);
        const nearest = down ? Math.min(...cand.map(rowY)) : Math.max(...cand.map(rowY));
        next = cand.filter((t) => Math.abs(rowY(t) - nearest) < 6)
          .sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.offsetWidth / 2 - cx) - Math.abs(b.getBoundingClientRect().left + b.offsetWidth / 2 - cx))[0];
      }
    }
    if (next && next.dataset.type) select(next.dataset.type, { focus: true });
  };

  const closeTags = ({ focusButton = false } = {}) => {
    if (!S.tagsOpen) return false;
    S.tagsOpen = false;
    renderTags();
    if (focusButton) S.refs.tagsBtn.focus();
    return true;
  };

  const onKey = (e) => {
    if (!S.open) return;
    const target = e.target;
    const inside = !!(target && S.refs.pane.contains(target)) || target === doc().body || target === doc().documentElement;
    if (!inside) return;
    const key = e.key;
    const isInput = target === S.refs.search;
    if (key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (!closeTags({ focusButton: true })) close({ restoreFocus: true });
      return;
    }
    if (key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const at = doc().activeElement;
      if (!S.refs.pane.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
      e.stopPropagation();
      return;
    }
    const onTile = target && target.classList && target.classList.contains('algo-tile');
    if (key === 'ArrowDown' || key === 'ArrowUp' || ((key === 'ArrowLeft' || key === 'ArrowRight') && !isInput)) {
      if (isInput || onTile || target === doc().body) { e.preventDefault(); moveGeometric(key); }
      e.stopPropagation();
      return;
    }
    if (key === 'Enter' && (isInput || onTile)) {
      e.preventDefault();
      startType(S.sel);
      e.stopPropagation();
      return;
    }
    // Typing while a tile has focus continues in the search field.
    if (onTile && key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && key !== ' ') S.refs.search.focus();
    // The pane is modal: no global shortcut (tool keys and the like) may fire behind it.
    e.stopPropagation();
  };

  // ------------------------------------------------------------------ build
  const build = () => {
    const d = doc();
    const id = `algo-picker-${S.uid += 1}`;
    const title = h('h2', { id: `${id}-title`, class: 'algo-title', text: str('pickerTitle') });
    const search = h('input', {
      id: `${id}-search`, class: 'algo-search-input', type: 'text', autocomplete: 'off', spellcheck: 'false',
      placeholder: str('pickerSearchPlaceholder', { n: S.items.length }),
      oninput: (e) => { S.query = e.target.value; renderTabs(); renderTags(); renderList(); },
    });
    const railToggle = h('button', {
      type: 'button', class: 'algo-toggle', 'aria-controls': `${id}-rail`, onclick: () => setRail(!S.railOpen),
      html: `${svgIcon(ICON.rail)}<span>${str('pickerPreview')}</span>`,
    });
    const closeBtn = h('button', {
      type: 'button', class: 'algo-close', 'aria-label': str('pickerClose'), html: svgIcon(ICON.close, 14), onclick: () => close({ restoreFocus: true }),
    });
    const tabs = h('div', { class: 'algo-tabs', role: 'group', 'aria-label': str('pickerCategoryLabel') });
    const tagsBadge = h('span', { class: 'algo-tags-badge', hidden: true });
    const tagsBtn = h('button', {
      type: 'button', class: 'algo-toggle algo-tags-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': `${id}-popover`,
      onclick: () => { S.tagsOpen = !S.tagsOpen; renderTags(); },
      html: `${svgIcon(ICON.funnel)}<span>${str('pickerTags')}</span>`,
    }, tagsBadge);
    const popover = h('div', { id: `${id}-popover`, class: 'algo-popover', role: 'dialog', 'aria-label': str('pickerTagsLabel'), hidden: true });
    const subRow = h('div', { class: 'algo-subrow' }, tabs, tagsBtn, popover);
    const head = h('header', { class: 'algo-head' },
      h('div', { class: 'algo-head-row' },
        h('div', { class: 'algo-head-text' }, title, h('p', { class: 'algo-sub', text: str('pickerSubtitle') })),
        h('div', { class: 'algo-search' },
          h('label', { class: 'algo-sr', for: `${id}-search`, text: str('pickerSearchLabel') }),
          h('span', { class: 'algo-search-ico', html: svgIcon(ICON.search) }), search),
        railToggle,
        h('div', { class: 'algo-head-end' }, h('kbd', { class: 'algo-kbd', text: str('pickerEscHint') }), closeBtn)),
      subRow);
    const active = h('div', { class: 'algo-active', hidden: true });
    const modeLine = h('div', { class: 'algo-mode' });
    const list = h('div', { class: 'algo-sections' });
    const empty = h('div', { class: 'algo-empty', hidden: true },
      h('span', { html: svgIcon(ICON.empty, 48).replace('viewBox="0 0 16 16"', 'viewBox="0 0 48 48"') }),
      h('div', { class: 'algo-empty-title', text: str('pickerEmptyTitle') }),
      h('div', { class: 'algo-empty-hint', text: str('pickerEmptyHint') }),
      h('button', {
        type: 'button', class: 'algo-link', text: str('pickerEmptyClear'),
        onclick: () => { S.query = ''; S.category = 'All'; S.intents.clear(); S.traits.clear(); search.value = ''; refreshAll(); search.focus(); },
      }));
    const scroller = h('div', { class: 'algo-scroll', onmouseleave: () => { if (S.hov) { S.hov = ''; renderRail(); } } }, list, empty);
    const main = h('div', { class: 'algo-main' }, modeLine, scroller);
    const railBody = h('div', { class: 'algo-rail-body' });
    const edge = h('button', { type: 'button', class: 'algo-edge', 'aria-controls': `${id}-rail`, onclick: () => setRail(!S.railOpen), html: svgIcon(ICON.chevron) });
    const railLabel = h('span', { class: 'algo-rail-strip-label', 'aria-hidden': 'true' });
    const rail = h('aside', { id: `${id}-rail`, class: 'algo-rail', 'aria-label': str('pickerPreview') }, railBody, railLabel, edge);
    const body = h('div', { class: 'algo-body' }, main, rail);
    const pane = h('div', { class: 'algo-pane', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${id}-title` }, head, active, body);
    const root = h('div', { id: 'algo-picker', class: 'algo-picker' }, h('div', { class: 'algo-scrim', onclick: () => close({ restoreFocus: true }) }), pane);
    d.body.appendChild(root);
    S.root = root;
    S.refs = { pane, search, tabs, tagsBtn, tagsBadge, popover, active, modeLine, list, empty, scroller, railBody, rail, railToggle, edge, railLabel, head };
    // Pointer handling: hover previews on a mouse, single/double click per mode.
    list.addEventListener('click', (e) => {
      const tile = e.target.closest('.algo-tile');
      if (!tile) return;
      const type = tile.dataset.type;
      // Rail open: the first click previews, the second click of a double click (or a double tap,
      // which browsers also count in e.detail) starts. Rail collapsed: one click starts.
      if (!S.railOpen || e.detail >= 2) startType(type); else select(type);
    });
    list.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || !S.railOpen) return;
      const tile = e.target.closest('.algo-tile');
      if (!tile || tile.dataset.type === (S.hov || S.sel)) return;
      S.hov = tile.dataset.type === S.sel ? '' : tile.dataset.type;
      renderRail();
    });
    // Focus landing anywhere in the pane outside the popover and the Tags button closes it. Listening on the
    // pane (focusin) also covers the case where focus never entered the popover (it stays on the Tags button).
    pane.addEventListener('focusin', (e) => {
      if (S.tagsOpen && !popover.contains(e.target) && !tagsBtn.contains(e.target)) closeTags();
    });
    // A press on the page outside the Tags popover closes it.
    pane.addEventListener('pointerdown', (e) => {
      if (S.tagsOpen && !popover.contains(e.target) && !tagsBtn.contains(e.target)) closeTags();
    });
    if (typeof G.IntersectionObserver === 'function') {
      S.io = new G.IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) wantTile(en.target); else unwantTile(en.target); });
      }, { root: scroller, rootMargin: '120px 0px' });
    }
  };

  const open = ({ anchor = null, onClose = null } = {}) => {
    if (S.open) return;
    S.items = buildItems();
    if (!S.items.length) return;
    S.byType = {};
    S.items.forEach((i) => { S.byType[i.type] = i; });
    S.query = ''; S.category = 'All'; S.intents = new Set(); S.traits = new Set(); S.tagsOpen = false; S.hov = '';
    S.anchor = anchor; S.onClose = onClose;
    S.railOpen = (G.innerWidth || 1280) >= NARROW_RAIL_MAX;
    const recents = recentTypes(S.items.map((i) => i.type));
    // Never preselect a heavy algorithm from recents: its render would run while the pane is still painting.
    S.sel = recents.find((t) => !isHeavy(t)) || (S.items.find((i) => !isHeavy(i.type)) || S.items[0]).type;
    if (S.root && S.root.isConnected) S.root.remove();
    S.tileSubs.clear();
    build();
    S.open = true;
    // The page behind the pane cannot take focus or be read while it is open.
    Array.from(d0().body.children).forEach((el) => {
      if (el === S.root || el.hasAttribute('inert') || /^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) return;
      el.setAttribute('inert', '');
      S.inerted.push(el);
    });
    renderChrome();
    refreshAll();
    const d = doc();
    const on = (target, evt, fn, opts) => { target.addEventListener(evt, fn, opts); S.offs.push(() => target.removeEventListener(evt, fn, opts)); };
    on(d, 'keydown', onKey, true);
    S.root.classList.add('is-open');
    const touch = d.body.classList.contains('touch-ui');
    const first = visibleTiles().find((t) => t.dataset.type === S.sel);
    (touch && first ? first : S.refs.search).focus({ preventScroll: true });
  };

  function close({ restoreFocus = false } = {}) {
    if (!S.open) return;
    S.open = false;
    S.offs.splice(0).forEach((off) => off());
    if (S.io) { S.io.disconnect(); S.io = null; }
    Previews.cancelAll();
    S.tileSubs.clear();
    S.railSub = null;
    S.inerted.splice(0).forEach((el) => el.removeAttribute('inert'));
    if (S.root) S.root.remove();
    S.root = null;
    S.refs = {};
    const { anchor, onClose } = S;
    S.anchor = null; S.onClose = null;
    if (typeof onClose === 'function') onClose();
    if (restoreFocus && anchor && anchor.isConnected) anchor.focus();
  }

  UI.AlgorithmPickerPane = {
    open, close, isOpen: () => S.open,
    helpers: { buildItems, filterItems, facetCounts, starterLooks, defaultPreset, recentTypes, pushRecent },
    _state: S, _previews: Previews,
  };
})();
