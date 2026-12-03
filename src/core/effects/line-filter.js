/*
 * Vectura Studio - Line filter effect (registers into Vectura.Effects).
 * Shows only part of the drawing: a window of the drawing order (start %, end %, and an offset that wraps
 * around so it can be scrubbed or animated; a Start after the End wraps too), or one path in every Nth with a phase. Inside keeps the chosen
 * paths; Outside keeps all the others.
 *
 * "Drawing order" is the order the plot draws in: meta.lineSortOrder when every path carries it, otherwise the
 * order the paths arrive in (the "As drawn" order, which is also what the Draw Order slider reveals). Kept paths
 * are the very same path objects, in the same order, so curve anchors and pen assignments ride along untouched.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).linefilter || {};
  const R = (CFG.ranges || {}).linefilter || {};
  const L = CFG.labels || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  // Rank of each path in the plot's order (0..n-1). Uses meta.lineSortOrder when every path has it.
  const drawOrder = (paths) => {
    const n = paths.length;
    const order = paths.map((p) => (p && p.meta ? p.meta.lineSortOrder : undefined));
    if (n && order.every((v) => Number.isFinite(v))) {
      const idx = paths.map((_, i) => i).sort((a, b) => order[a] - order[b] || a - b);
      const rank = new Array(n);
      idx.forEach((pathIndex, r) => { rank[pathIndex] = r; });
      return rank;
    }
    return paths.map((_, i) => i);
  };

  // Does the path at plot rank `r` of `n` fall inside the pattern?
  const picks = (p, r, n) => {
    if (p.mode === 'nth') {
      const every = Math.max(1, Math.round(num(p.every, D.every)));
      const phase = ((Math.round(num(p.phase, 0)) % every) + every) % every;
      return ((r - phase) % every + every) % every === 0;
    }
    const start = Math.min(100, Math.max(0, num(p.start, 0)));
    const end = Math.min(100, Math.max(0, num(p.end, 100)));
    const offset = num(p.offset, 0);
    const pos = ((r + 0.5) / n) * 100;
    const shifted = (((pos - offset) % 100) + 100) % 100;
    // Start after End wraps around the end of the drawing order: Start 80, End 20 keeps the last fifth and the first.
    return start <= end ? (shifted >= start && shifted < end) : (shifted >= start || shifted < end);
  };

  E.register('linefilter', {
    label: L.linefilter || 'Line filter',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Mode', type: 'seg', options: [{ value: 'window', label: 'Window' }, { value: 'nth', label: 'Every Nth' }] },
      { key: 'start', label: 'Start', type: 'range', ...R.start, showIf: (p) => p.mode !== 'nth' },
      { key: 'end', label: 'End', type: 'range', ...R.end, showIf: (p) => p.mode !== 'nth' },
      { key: 'offset', label: 'Offset', type: 'range', ...R.offset, showIf: (p) => p.mode !== 'nth' },
      { key: 'every', label: 'Every', type: 'range', ...R.every, showIf: (p) => p.mode === 'nth' },
      { key: 'phase', label: 'Phase', type: 'range', ...R.phase, showIf: (p) => p.mode === 'nth' },
      { key: 'show', label: 'Show', type: 'seg', options: [{ value: 'inside', label: 'Inside' }, { value: 'outside', label: 'Outside' }] },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    needsResample: false,
    keepMeta: true,
    apply(paths, p) {
      const list = Array.isArray(paths) ? paths : [];
      const n = list.length;
      if (!n) return [];
      const rank = drawOrder(list);
      const outside = p.show === 'outside';
      const out = [];
      for (let i = 0; i < n; i += 1) {
        if (picks(p, rank[i], n) !== outside) out.push(list[i]);
      }
      return out;
    },
    summary(p) {
      const side = p.show === 'outside' ? ' · outside' : '';
      if (p.mode === 'nth') return `every ${E.fmt(p.every)} · phase ${E.fmt(p.phase)}${side}`;
      const off = num(p.offset) ? ` · offset ${E.fmt(p.offset)}%` : '';
      return `${E.fmt(p.start)}–${E.fmt(p.end)}%${off}${side}`;
    },
    // test hook
    picks,
  });
})();
