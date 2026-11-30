/**
 * Command palette registry (wave 1, palette lane): fuzzy scoring, menu harvesting,
 * recents and result ordering. Pure module, loaded into a bare JSDOM.
 */
const { loadUIComponent } = require('../helpers/load-ui-component');

const MENU_HTML = `
<nav id="top-menubar">
  <div class="top-menu" data-top-menu>
    <button id="btn-menu-file" class="top-menu-trigger" data-top-menu-trigger>
      File
    </button>
    <div class="top-menu-panel" data-top-menu-panel role="menu">
      <button id="btn-new-canvas" class="top-menu-item" role="menuitem"><span>New Canvas</span><span class="top-menu-shortcut">Cmd+N</span></button>
      <hr class="top-menu-sep" role="separator">
      <button id="btn-export" class="top-menu-item" role="menuitem" disabled aria-disabled="true" title="Add a layer to enable export"><span>Export SVG…</span><span class="top-menu-shortcut">Shift+Cmd+E</span></button>
      <div class="top-menu-sub">
        <button id="btn-open-recent" class="top-menu-item" role="menuitem" aria-haspopup="menu"><span>Open Recent</span><span class="top-menu-chevron">›</span></button>
        <div id="open-recent-panel" class="top-menu-subpanel" role="menu">
          <button class="top-menu-item top-menu-back" type="button">‹ Back</button>
          <div class="top-menu-sub-title">Recent projects</div>
          <button id="recent-1" class="top-menu-item top-menu-recent" role="menuitem"><span class="recent-lead"><span class="sp-thumb"></span><span class="recent-text"><span class="recent-name">Waves.vectura</span><span class="recent-meta">flowfield · 2 days ago</span></span></span><span class="top-menu-shortcut">Alt+Cmd+1</span></button>
          <button class="top-menu-item" role="menuitem" disabled><span>No recent files</span></button>
        </div>
      </div>
    </div>
  </div>
  <div class="top-menu" data-top-menu>
    <button id="btn-menu-edit" class="top-menu-trigger" data-top-menu-trigger>Edit</button>
    <div class="top-menu-panel" data-top-menu-panel role="menu">
      <button id="btn-menu-cut" class="top-menu-item" role="menuitem" hidden><span>Cut</span></button>
      <button id="btn-menu-duplicate" class="top-menu-item" role="menuitem"><span>Duplicate</span><span class="top-menu-shortcut"></span></button>
    </div>
  </div>
  <div class="top-menu" data-top-menu>
    <button id="btn-menu-view" class="top-menu-trigger" data-top-menu-trigger>View</button>
    <div class="top-menu-panel" data-top-menu-panel role="menu">
      <button id="btn-view-grid-toggle" class="top-menu-item" role="menuitem"><span>Grid Overlay <span class="view-menu-checkmark" style="visibility: visible;">✓</span></span><span class="top-menu-shortcut">Ctrl+G</span></button>
      <button id="btn-view-context-bar-toggle" class="top-menu-item" role="menuitem"><span>Contextual Task Bar <span class="view-menu-checkmark" style="visibility: hidden;">✓</span></span></button>
    </div>
  </div>
  <div class="top-menu" data-top-menu hidden>
    <button id="btn-menu-effect" class="top-menu-trigger" data-top-menu-trigger>Effect</button>
    <div class="top-menu-panel" data-top-menu-panel role="menu"><button id="btn-effect-clear" class="top-menu-item" role="menuitem"><span>Clear effects</span></button></div>
  </div>
</nav>`;

describe('CommandRegistry.fuzzyMatch', () => {
  let rt; let R;
  beforeAll(() => { rt = loadUIComponent(['src/ui/shell/command-registry']); R = rt.window.Vectura.UI.CommandRegistry; });
  afterAll(() => rt.cleanup());

  test('returns null when the query is not a subsequence', () => {
    expect(R.fuzzyMatch('xyz', 'Export SVG')).toBeNull();
    expect(R.fuzzyMatch('exportt', 'Export')).toBeNull();
  });

  test('empty query matches everything with score 0 and no indices', () => {
    expect(R.fuzzyMatch('', 'Anything')).toEqual({ score: 0, indices: [] });
    expect(R.fuzzyMatch('   ', 'Anything')).toEqual({ score: 0, indices: [] });
  });

  test('is case-insensitive and ignores spaces in the query', () => {
    const m = R.fuzzyMatch('NEW layer', 'New layer: Flowfield');
    expect(m).not.toBeNull();
    expect(m.indices).toEqual([0, 1, 2, 4, 5, 6, 7, 8]);
  });

  test('reports the matched letter positions for highlighting', () => {
    const m = R.fuzzyMatch('exp', 'Export SVG…');
    expect(m.indices).toEqual([0, 1, 2]);
    const s = R.fuzzyMatch('esv', 'Export SVG…');
    expect(s.indices.map((i) => 'Export SVG…'[i].toLowerCase()).join('')).toBe('esv');
  });

  test('a contiguous prefix beats a scattered match', () => {
    expect(R.fuzzyMatch('hatch', 'Hatch fill').score).toBeGreaterThan(R.fuzzyMatch('hatch', 'Horizontal Attach Thing Chain').score);
  });

  test('word-start letters beat mid-word letters', () => {
    // "es" = Export SVG (two word starts) vs "Resize" (mid word)
    expect(R.fuzzyMatch('es', 'Export SVG').score).toBeGreaterThan(R.fuzzyMatch('es', 'Resize').score);
  });

  test('shorter labels win ties', () => {
    expect(R.fuzzyMatch('flow', 'Flow').score).toBeGreaterThan(R.fuzzyMatch('flow', 'Flow field extended').score);
  });

  test('does not pick the first greedy alignment when a better one exists', () => {
    // greedy would take the first "a" of "banana split"; the best alignment is the contiguous "ana split" run.
    const m = R.fuzzyMatch('ana', 'banana');
    expect(m.indices).toEqual([1, 2, 3]);
  });
});

describe('CommandRegistry.harvestMenus', () => {
  let rt; let R; let cmds;
  beforeAll(() => {
    rt = loadUIComponent(['src/ui/shell/command-registry'], { html: `<!doctype html><html><body>${MENU_HTML}</body></html>` });
    R = rt.window.Vectura.UI.CommandRegistry;
    cmds = R.harvestMenus(rt.document);
  });
  afterAll(() => rt.cleanup());
  const byId = (id) => cmds.find((c) => c.id === id);

  test('harvests every visible item with its menu as category', () => {
    expect(byId('menu:btn-new-canvas')).toMatchObject({ label: 'New Canvas', category: 'File', group: 'Commands', shortcut: 'Cmd+N', enabled: true });
    expect(byId('menu:btn-menu-duplicate')).toMatchObject({ label: 'Duplicate', category: 'Edit' });
    expect(byId('menu:btn-menu-duplicate').shortcut).toBe('');
  });

  test('skips hidden items, hidden menus, separators and submenu parents', () => {
    expect(byId('menu:btn-menu-cut')).toBeUndefined();
    expect(byId('menu:btn-effect-clear')).toBeUndefined();
    expect(byId('menu:btn-open-recent')).toBeUndefined();
    expect(cmds.every((c) => c.label)).toBe(true);
  });

  test('carries enabled state and the title as the disabled reason', () => {
    expect(byId('menu:btn-export')).toMatchObject({ enabled: false, reason: 'Add a layer to enable export' });
  });

  test('harvests submenu rows under their parent label, using the row name rather than its thumbnail/meta text', () => {
    expect(byId('menu:recent-1')).toMatchObject({ label: 'Open Recent: Waves.vectura', category: 'File', shortcut: 'Alt+Cmd+1' });
  });

  test('skips touch Back rows and disabled empty-state placeholders inside submenus', () => {
    expect(cmds.some((c) => /Back/.test(c.label))).toBe(false);
    expect(cmds.some((c) => /No recent files/.test(c.label))).toBe(false);
  });

  test('strips checkmarks from labels and reports checked state', () => {
    expect(byId('menu:btn-view-grid-toggle')).toMatchObject({ label: 'Grid Overlay', checked: true });
    expect(byId('menu:btn-view-context-bar-toggle')).toMatchObject({ label: 'Contextual Task Bar', checked: false });
  });

  test('re-harvest reflects live DOM changes (labels, enabled state)', () => {
    const doc = rt.document;
    doc.getElementById('btn-export').removeAttribute('disabled');
    doc.getElementById('btn-export').removeAttribute('aria-disabled');
    doc.querySelector('#btn-menu-duplicate span').textContent = 'Duplicate 2 layers';
    const fresh = R.harvestMenus(doc);
    expect(fresh.find((c) => c.id === 'menu:btn-export').enabled).toBe(true);
    expect(fresh.find((c) => c.id === 'menu:btn-menu-duplicate').label).toBe('Duplicate 2 layers');
  });

  test('run() goes through the injected runner with the element, else clicks it', () => {
    const el = rt.document.getElementById('btn-new-canvas');
    const clicks = []; el.addEventListener('click', () => clicks.push('click'));
    R.harvestMenus(rt.document).find((c) => c.id === 'menu:btn-new-canvas').run();
    expect(clicks).toEqual(['click']);
    const seen = [];
    R.harvestMenus(rt.document, { run: (node) => seen.push(node.id) }).find((c) => c.id === 'menu:btn-new-canvas').run();
    expect(seen).toEqual(['btn-new-canvas']);
    expect(clicks).toEqual(['click']);
  });
});

describe('CommandRegistry recents and search', () => {
  let rt; let R;
  beforeAll(() => { rt = loadUIComponent(['src/ui/shell/command-registry']); R = rt.window.Vectura.UI.CommandRegistry; });
  afterAll(() => rt.cleanup());
  const memStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, raw: m }; };
  const mk = (id, label, group = 'Commands', extra = {}) => ({ id, label, group, enabled: true, run() {}, ...extra });

  test('recents are most-recent-first, deduped and capped', () => {
    const reg = R.createRegistry({ storage: memStore(), maxRecents: 3 });
    ['a', 'b', 'c', 'a', 'd'].forEach((id) => reg.recordRecent(id));
    expect(reg.getRecents()).toEqual(['d', 'a', 'c']);
  });

  test('recents persist through the injected storage and survive bad JSON', () => {
    const store = memStore();
    R.createRegistry({ storage: store }).recordRecent('x');
    expect(R.createRegistry({ storage: store }).getRecents()).toEqual(['x']);
    store.setItem('vectura.palette.recents', '{nope');
    expect(R.createRegistry({ storage: store }).getRecents()).toEqual([]);
  });

  test('collect() merges sources, dedupes ids and survives a throwing source', () => {
    const reg = R.createRegistry({ storage: memStore() });
    reg.addSource(() => [mk('a', 'Alpha')]);
    reg.addSource(() => { throw new Error('boom'); });
    reg.addSource(() => [mk('a', 'Alpha again'), mk('b', 'Beta')]);
    expect(reg.collect({}).map((c) => c.id)).toEqual(['a', 'b']);
  });

  test('empty query: recents first under a Recent header, then groups in fixed order', () => {
    const reg = R.createRegistry({ storage: memStore() });
    const cmds = [mk('p1', 'Preset: Calm', 'Presets'), mk('c1', 'Duplicate'), mk('al1', 'New layer: Flowfield', 'Algorithms'), mk('c2', 'Undo')];
    reg.recordRecent('c2');
    const rows = reg.search(cmds, '');
    expect(rows.map((r) => (r.type === 'header' ? `# ${r.label}` : r.cmd.id))).toEqual(['# Recent', 'c2', '# Commands', 'c1', '# Algorithms', 'al1', '# Presets', 'p1']);
  });

  test('query: filters, highlights, orders groups by best score', () => {
    const reg = R.createRegistry({ storage: memStore() });
    const cmds = [mk('c1', 'Export SVG…', 'Commands', { category: 'File' }), mk('al1', 'New layer: Flowfield', 'Algorithms'), mk('p1', 'Preset: Hatch calm', 'Presets'), mk('c2', 'Hatch fill', 'Commands')];
    const rows = reg.search(cmds, 'hatch');
    const items = rows.filter((r) => r.type === 'item');
    expect(items.map((r) => r.cmd.id)).toEqual(['c2', 'p1']);
    expect(items[0].indices).toEqual([0, 1, 2, 3, 4]);
    expect(rows[0]).toMatchObject({ type: 'header', label: 'Commands' });
  });

  test('query matches the category/keywords when the label does not (no highlight)', () => {
    const reg = R.createRegistry({ storage: memStore() });
    const cmds = [mk('c1', 'New Canvas', 'Commands', { category: 'File' }), mk('c2', 'Undo', 'Commands', { category: 'Edit' })];
    const items = reg.search(cmds, 'file').filter((r) => r.type === 'item');
    expect(items.map((r) => r.cmd.id)).toEqual(['c1']);
    expect(items[0].indices).toEqual([]);
  });

  test('a recent command outranks an equal-scoring non-recent one; disabled sinks', () => {
    const reg = R.createRegistry({ storage: memStore() });
    const cmds = [mk('x1', 'Smooth…'), mk('x2', 'Simplify…'), mk('x3', 'Sm Off', 'Commands', { enabled: false, reason: 'No selection' })];
    const order = () => reg.search(cmds, 'sm').filter((r) => r.type === 'item').map((r) => r.cmd.id);
    expect(order()).toEqual(['x1', 'x2', 'x3']);
    reg.recordRecent('x2');
    expect(order()).toEqual(['x2', 'x1', 'x3']);
  });

  test('an explicit boost lifts a context-aware command over a near-identical label', () => {
    const reg = R.createRegistry({ storage: memStore() });
    const panel = mk('panel', 'Hide Layers panel', 'Panels');
    const verb = mk('verb', "Hide layer 'Waves'", 'Commands', { boost: 4 });
    const order = (list) => reg.search(list, 'hide layer').filter((r) => r.type === 'item').map((r) => r.cmd.id);
    expect(order([panel, mk('verb', "Hide layer 'Waves'")])).toEqual(['panel', 'verb']);
    expect(order([panel, verb])).toEqual(['verb', 'panel']);
  });

  test('run() records the recent and returns the command result; disabled commands do not run', () => {
    const reg = R.createRegistry({ storage: memStore() });
    let n = 0;
    const ok = mk('ok', 'Ok', 'Commands', { run: () => { n += 1; return 'done'; } });
    const off = mk('off', 'Off', 'Commands', { enabled: false, run: () => { n += 10; } });
    expect(reg.run(ok)).toBe('done');
    expect(reg.run(off)).toBe(false);
    expect(n).toBe(1);
    expect(reg.getRecents()).toEqual(['ok']);
  });
});
