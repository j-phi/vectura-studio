/**
 * Algorithm utilities — shared math helpers used across algorithms, UI, and renderer.
 *
 * Consolidates redefinitions of clamp / clamp01 / lerp / frac / applyPad that
 * previously lived inline in 15+ files. Behavior must be byte-identical to the
 * pre-consolidation locals; do not optimize or change signatures here.
 *
 * `applyTile` is intentionally NOT exposed: its existing inline copies vary in
 * small but observable ways per algorithm (padding cap, spiral factor, checker
 * flip, wave amplitude). Each algorithm continues to define its own.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const clamp01 = (value) => Math.max(0, Math.min(1, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const frac = (v) => v - Math.floor(v);
  const applyPad = (t, pad) => {
    if (pad <= 0) return t;
    const span = 1 - pad * 2;
    if (span <= 0) return 0.5;
    return Math.max(0, Math.min(1, (t - pad) / span));
  };

  // Split a polyline into runs inside a disc; `whole` is true when no point left the disc.
  const clipToDisc = (pts, cx, cy, r) => {
    const runs = [];
    let run = null;
    let whole = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const A = dx * dx + dy * dy;
      const C = fx * fx + fy * fy - r * r;
      if (A < 1e-18) { if (C > 0) { whole = false; run = null; } continue; }
      const B = 2 * (fx * dx + fy * dy);
      const disc = B * B - 4 * A * C;
      if (disc < 0) { run = null; whole = false; continue; }
      const sq = Math.sqrt(disc);
      const t0 = Math.max(0, (-B - sq) / (2 * A));
      const t1 = Math.min(1, (-B + sq) / (2 * A));
      if (t0 > t1) { run = null; whole = false; continue; }
      if (t0 > 0 || t1 < 1) whole = false;
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (!run || t0 > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return { runs, whole };
  };

  window.Vectura.AlgorithmUtils = {
    clamp,
    clamp01,
    lerp,
    frac,
    applyPad,
    clipToDisc,
  };

  // Asset epoch — a counter that anything memoizing algorithm output can fold into its
  // cache key, bumped whenever an asynchronously-loaded asset lands.
  //
  // Several algorithms render a FALLBACK when an asset the params only NAME hasn't
  // arrived yet: `text` draws built-in stroke letterforms until a Google face is fetched
  // and parsed; the picture algorithms draw a procedural sphere until `imageSrc` decodes
  // into IMAGE_SOURCES. The params — and so any key derived from them — are identical
  // before and after. A params-only cache therefore pins the fallback render forever.
  // Bumping this on arrival retires those entries. Callers must be defensive about load
  // order and go through Vectura.bumpAssetEpoch().
  window.Vectura.ASSET_EPOCH = window.Vectura.ASSET_EPOCH || 0;
  window.Vectura.bumpAssetEpoch = () => {
    window.Vectura.ASSET_EPOCH = (window.Vectura.ASSET_EPOCH || 0) + 1;
    return window.Vectura.ASSET_EPOCH;
  };
})();
