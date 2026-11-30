/**
 * Vectura command registry (wave 1, palette lane).
 *
 * Exposes window.Vectura.UI.CommandRegistry — the pure, UI-free half of the command palette:
 *   - fuzzyMatch(query, text)        subsequence scorer that also returns the matched positions
 *   - harvestMenus(root, opts)       turns the live menu bar DOM into command objects, so labels,
 *                                    enabled state, checkmarks and shortcuts never get hand-copied
 *   - createRegistry(opts)           sources + recents + search/run (see below)
 *
 * A command is { id, label, group, category?, keywords?, shortcut?, enabled, reason?, checked?, run() }.
 * `group` is one of Commands / Algorithms / Presets / Panels (the palette's section headers).
 * Sources are functions `(ctx) => command[]` evaluated on every open, so context-aware labels
 * ("Hide layer 'Waves'") and enabled states are always current.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const GROUP_ORDER = ['Commands', 'Algorithms', 'Presets', 'Panels'];
  const RECENTS_KEY = 'vectura.palette.recents';
  const MAX_RECENTS = 8;
  const MAX_RESULTS = 80;

  // ── fuzzy scoring ───────────────────────────────────────────────────────
  const SCORE = { char: 1, wordStart: 6, textStart: 4, consecutive: 5, gap: 0.8, lead: 0.3, length: 0.02 };

  const isWordStart = (text, j) => {
    if (j === 0) return true;
    const prev = text[j - 1];
    const cur = text[j];
    if (!/[a-z0-9]/i.test(prev)) return true;
    return prev === prev.toLowerCase() && prev !== prev.toUpperCase() && cur !== cur.toLowerCase();
  };

  /**
   * Best-alignment subsequence match. Case-insensitive, spaces in the query are ignored.
   * Returns null when `query` is not a subsequence of `text`, else { score, indices }.
   * Scoring rewards word starts, a start-of-text hit and consecutive runs, and penalizes gaps
   * and long labels. A dynamic program finds the best alignment, not the first greedy one.
   */
  function fuzzyMatch(query, text) {
    const q = String(query == null ? '' : query).toLowerCase().replace(/\s+/g, '');
    if (!q) return { score: 0, indices: [] };
    const raw = String(text == null ? '' : text);
    const t = raw.toLowerCase();
    const n = q.length;
    const m = t.length;
    if (n > m) return null;
    let from = 0;
    for (let i = 0; i < n; i += 1) {
      from = t.indexOf(q[i], from);
      if (from < 0) return null;
      from += 1;
    }
    const NEG = -Infinity;
    // best[i][j]: best score with query char i matched at text position j; from[i][j]: previous position.
    const best = Array.from({ length: n }, () => new Array(m).fill(NEG));
    const prevAt = Array.from({ length: n }, () => new Array(m).fill(-1));
    for (let i = 0; i < n; i += 1) {
      // running max over k < j - 1 of best[i-1][k] + gap * k (gap penalty is linear in distance)
      let runBest = NEG; let runArg = -1;
      for (let j = i; j < m; j += 1) {
        if (i > 0 && j - 2 >= i - 1) {
          const k = j - 2;
          const v = best[i - 1][k];
          if (v !== NEG && v + SCORE.gap * k > runBest) { runBest = v + SCORE.gap * k; runArg = k; }
        }
        if (t[j] !== q[i]) continue;
        let here = SCORE.char + (isWordStart(raw, j) ? SCORE.wordStart : 0) + (j === 0 ? SCORE.textStart : 0);
        if (i === 0) {
          best[i][j] = here - SCORE.lead * j;
          continue;
        }
        let bestPrev = NEG; let arg = -1;
        if (j - 1 >= 0 && best[i - 1][j - 1] !== NEG) { bestPrev = best[i - 1][j - 1] + SCORE.consecutive; arg = j - 1; }
        if (runArg >= 0) {
          const viaGap = runBest - SCORE.gap * (j - 1);
          if (viaGap > bestPrev) { bestPrev = viaGap; arg = runArg; }
        }
        if (arg < 0) continue;
        here += bestPrev;
        best[i][j] = here;
        prevAt[i][j] = arg;
      }
    }
    let endScore = NEG; let endJ = -1;
    for (let j = 0; j < m; j += 1) if (best[n - 1][j] > endScore) { endScore = best[n - 1][j]; endJ = j; }
    if (endJ < 0) return null;
    const indices = new Array(n);
    let j = endJ;
    for (let i = n - 1; i >= 0; i -= 1) { indices[i] = j; j = prevAt[i][j]; }
    return { score: endScore - SCORE.length * m, indices };
  }

  // ── menu harvesting ─────────────────────────────────────────────────────
  const isHiddenDeep = (el, stopAt) => {
    for (let n = el; n && n !== stopAt; n = n.parentElement) {
      if (n.hidden || (n.hasAttribute && n.hasAttribute('hidden'))) return true;
    }
    return false;
  };

  const itemLabel = (item) => {
    // Rows with a thumbnail and meta line (Open Recent) name themselves in .recent-name.
    const named = item.querySelector('.recent-name');
    if (named) return named.textContent.replace(/\s+/g, ' ').trim();
    const span = Array.from(item.children).find((c) => c.tagName === 'SPAN') || item;
    const clone = span.cloneNode(true);
    clone.querySelectorAll('.view-menu-checkmark, .top-menu-chevron, .top-menu-shortcut').forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  };

  const itemShortcut = (item) => {
    const el = item.querySelector('.top-menu-shortcut');
    if (!el) return '';
    const text = (el.textContent || '').trim();
    if (text) return text;
    const mac = /mac|iphone|ipad|ipod/i.test(`${(G.navigator && G.navigator.platform) || ''}`);
    const attr = mac ? el.getAttribute('data-shortcut-mac') : (el.hasAttribute('data-shortcut-win') ? el.getAttribute('data-shortcut-win') : el.getAttribute('data-shortcut-mac'));
    return (attr || '').trim();
  };

  const itemChecked = (item) => {
    const aria = item.getAttribute('aria-checked');
    if (aria === 'true') return true;
    const mark = item.querySelector('.view-menu-checkmark');
    if (!mark) return aria === 'false' ? false : undefined;
    return (mark.style && mark.style.visibility) !== 'hidden';
  };

  const itemEnabled = (item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true';

  /**
   * Harvest every visible menu bar item under `root` (a Document, or any node that contains
   * #top-menubar). `opts.run(el)` decides how a command fires (default: el.click()).
   * Submenu parents are skipped; rows of a submenu are listed as "Parent: Child".
   */
  function harvestMenus(root, opts = {}) {
    const doc = root || (typeof document !== 'undefined' ? document : null);
    if (!doc || !doc.querySelector) return [];
    const bar = doc.id === 'top-menubar' ? doc : doc.querySelector('#top-menubar');
    if (!bar) return [];
    const runEl = typeof opts.run === 'function' ? opts.run : (el) => el.click();
    const out = [];
    const seen = new Set();
    const push = (item, label, category) => {
      if (!label) return;
      let id = `menu:${item.id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (seen.has(id)) id = `${id}-${out.length}`;
      seen.add(id);
      const enabled = itemEnabled(item);
      const cmd = {
        id,
        label,
        group: 'Commands',
        category,
        shortcut: itemShortcut(item),
        enabled,
        run: () => runEl(item),
      };
      if (!enabled) {
        const reason = (item.getAttribute('title') || '').trim();
        if (reason) cmd.reason = reason;
      }
      const checked = itemChecked(item);
      if (checked !== undefined) cmd.checked = checked;
      out.push(cmd);
    };
    bar.querySelectorAll('.top-menu').forEach((menu) => {
      if (isHiddenDeep(menu, bar)) return;
      const trigger = menu.querySelector('[data-top-menu-trigger]');
      const category = trigger ? trigger.textContent.replace(/\s+/g, ' ').trim() : '';
      const panel = menu.querySelector('[data-top-menu-panel]');
      if (!panel) return;
      panel.querySelectorAll('.top-menu-item').forEach((item) => {
        if (isHiddenDeep(item, panel) && !item.closest('.top-menu-subpanel')) return;
        if (item.classList.contains('top-menu-back')) return; // touch-layout "‹ Back" row
        const sub = item.closest('.top-menu-subpanel');
        if (sub) {
          // Disabled rows in a submenu are empty-state placeholders ("No recent files"), not commands.
          if (isHiddenDeep(item, sub) || !itemEnabled(item)) return;
          const parent = sub.parentElement && Array.from(sub.parentElement.children).find((c) => c.classList && c.classList.contains('top-menu-item'));
          const parentLabel = parent ? itemLabel(parent) : '';
          const own = itemLabel(item);
          push(item, parentLabel ? `${parentLabel}: ${own}` : own, category);
          return;
        }
        if (item.getAttribute('aria-haspopup') === 'menu' || item.getAttribute('aria-haspopup') === 'true') return;
        push(item, itemLabel(item), category);
      });
    });
    return out;
  }

  // ── registry ────────────────────────────────────────────────────────────
  const defaultStorage = () => {
    try { return G.localStorage || null; } catch { return null; }
  };

  function createRegistry(opts = {}) {
    const storage = opts.storage !== undefined ? opts.storage : defaultStorage();
    const maxRecents = opts.maxRecents || MAX_RECENTS;
    const sources = [];

    const readRecents = () => {
      if (!storage) return [];
      try {
        const parsed = JSON.parse(storage.getItem(RECENTS_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, maxRecents) : [];
      } catch { return []; }
    };
    const getRecents = () => readRecents();
    const recordRecent = (id) => {
      if (!id) return;
      const next = [id, ...readRecents().filter((x) => x !== id)].slice(0, maxRecents);
      if (storage) { try { storage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch { /* quota / private mode */ } }
    };

    const addSource = (fn) => { if (typeof fn === 'function') sources.push(fn); };

    const collect = (ctx = {}) => {
      const out = [];
      const seen = new Set();
      sources.forEach((fn) => {
        let list = [];
        try { list = fn(ctx) || []; } catch (err) { if (G.console) G.console.warn('[CommandRegistry] source failed', err); }
        list.forEach((cmd) => {
          if (!cmd || !cmd.id || seen.has(cmd.id)) return;
          seen.add(cmd.id);
          out.push(cmd);
        });
      });
      return out;
    };

    const groupRank = (name) => {
      const i = GROUP_ORDER.indexOf(name);
      return i < 0 ? GROUP_ORDER.length : i;
    };

    /**
     * Ordered palette rows: [{type:'header', label}, {type:'item', cmd, indices, score}, ...].
     * Empty query: a Recent section first, then groups in fixed order, source order inside.
     * With a query: each command is scored on its label (highlighted) or, failing that, on its
     * category / keywords (no highlight); recents get a bonus, disabled commands sink, and the
     * groups are ordered by their best hit.
     */
    const search = (commands, query) => {
      const recents = getRecents();
      const q = String(query || '').trim();
      const rows = [];
      const itemRow = (cmd, indices = [], score = 0) => ({ type: 'item', cmd, indices, score });
      if (!q) {
        const byId = new Map(commands.map((c) => [c.id, c]));
        const recentCmds = recents.map((id) => byId.get(id)).filter(Boolean);
        if (recentCmds.length) {
          rows.push({ type: 'header', label: 'Recent' });
          recentCmds.forEach((c) => rows.push(itemRow(c)));
        }
        const skip = new Set(recentCmds.map((c) => c.id));
        GROUP_ORDER.concat(Array.from(new Set(commands.map((c) => c.group))).filter((g) => !GROUP_ORDER.includes(g))).forEach((g) => {
          const members = commands.filter((c) => c.group === g && !skip.has(c.id));
          if (!members.length) return;
          rows.push({ type: 'header', label: g });
          members.forEach((c) => rows.push(itemRow(c)));
        });
        return rows;
      }
      const scored = [];
      commands.forEach((cmd, order) => {
        let m = fuzzyMatch(q, cmd.label);
        let score;
        let indices = [];
        if (m) { score = m.score; indices = m.indices; } else {
          const hay = [cmd.category, cmd.group, ...(cmd.keywords || [])].filter(Boolean).join(' ');
          m = hay ? fuzzyMatch(q, hay) : null;
          if (!m) return;
          score = m.score * 0.6 - 2;
        }
        if (cmd.boost) score += cmd.boost; // context-aware verbs outrank look-alike static labels
        const r = recents.indexOf(cmd.id);
        if (r >= 0) score += 12 - r * 1.2;
        if (cmd.enabled === false) score -= 40;
        scored.push({ cmd, indices, score, order });
      });
      scored.sort((a, b) => (b.score - a.score) || (a.order - b.order));
      const groups = new Map();
      scored.slice(0, MAX_RESULTS).forEach((s) => {
        if (!groups.has(s.cmd.group)) groups.set(s.cmd.group, []);
        groups.get(s.cmd.group).push(s);
      });
      Array.from(groups.entries())
        .sort((a, b) => (b[1][0].score - a[1][0].score) || (groupRank(a[0]) - groupRank(b[0])))
        .forEach(([g, list]) => {
          rows.push({ type: 'header', label: g });
          list.forEach((s) => rows.push(itemRow(s.cmd, s.indices, s.score)));
        });
      return rows;
    };

    /** Run a command: disabled ones are refused (returns false); others are recorded as recents first. */
    const run = (cmd) => {
      if (!cmd || cmd.enabled === false || typeof cmd.run !== 'function') return false;
      recordRecent(cmd.id);
      return cmd.run();
    };

    return { addSource, collect, search, run, getRecents, recordRecent };
  }

  UI.CommandRegistry = { GROUP_ORDER, fuzzyMatch, harvestMenus, createRegistry };
})();
