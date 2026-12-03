/**
 * Stroke opacity profile — window.Vectura.StrokeOpacity (w3 ink-a). Pure.
 *
 * A profile says how dark a stroke draws along its own length: Linear (low to high), Middle peak (low at both
 * ends, high in the middle) or Wave (cycles of low to high). The value is 0..1 at parameter t (0 = start,
 * 1 = end). The ink-renderer preview multiplies the pen alpha by it. The same value is stroke metadata
 * (path.meta.opacityProfile) so machine output can map it to pen depth: depthAt(profile, t) is that mapping.
 *
 *   normalize(raw)              -> clean profile or null (off / junk)
 *   sample(profile, t)          -> 0..1 opacity factor
 *   depthAt(profile, t)         -> 0..1 pen depth (same curve; 1 = full pressure)
 *   resolve(path, layer)        -> the profile that applies to a path (path.meta first, then layer.opacityProfile)
 *   any(items)                  -> true when some render item carries a profile (cheap guard for the renderer)
 *   stamp(paths, profile)       -> writes meta.opacityProfile on each path (returns paths)
 *   describe(profile)           -> compact text, e.g. "middle:0.25-1" (SVG data attribute)
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const CFG = () => Vectura.STROKE_OPACITY || {};
  const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (v) => Math.round(v * 1000) / 1000;

  const normalize = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const kinds = CFG().KINDS || ['off', 'linear', 'middle', 'wave'];
    const kind = kinds.includes(raw.kind) ? raw.kind : 'off';
    if (kind === 'off') return null;
    const D = CFG().DEFAULTS || {};
    const L = CFG().LIMITS || {};
    const low = clamp(fin(raw.low, D.low ?? 0.25), ...(L.low || [0, 1]));
    const high = clamp(fin(raw.high, D.high ?? 1), ...(L.high || [0, 1]));
    const cycles = Math.round(clamp(fin(raw.cycles, D.cycles ?? 3), ...(L.cycles || [1, 24])));
    const out = { kind, low: round(low), high: round(high) };
    if (kind === 'wave') out.cycles = cycles;
    if (raw.reverse === true && kind !== 'middle') out.reverse = true;
    return out;
  };

  const sample = (profile, t) => {
    const p = profile && profile.kind ? profile : normalize(profile);
    if (!p) return 1;
    let u = clamp(fin(t, 0), 0, 1);
    if (p.reverse) u = 1 - u;
    const lo = p.low; const hi = p.high;
    let k;
    if (p.kind === 'linear') k = u;
    else if (p.kind === 'middle') k = Math.sin(Math.PI * u);
    else k = 0.5 - 0.5 * Math.cos(2 * Math.PI * (p.cycles || 3) * u); // wave: starts at low
    return clamp(lo + (hi - lo) * k, 0, 1);
  };

  const depthAt = (profile, t) => sample(profile, t);

  const resolve = (path, layer) => {
    const own = path && path.meta && path.meta.opacityProfile;
    return normalize(own || (layer && layer.opacityProfile));
  };

  const any = (items) => {
    if (!items) return false;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!it) continue;
      if ((it.path && it.path.meta && it.path.meta.opacityProfile) || (it.layer && it.layer.opacityProfile && it.layer.opacityProfile.kind && it.layer.opacityProfile.kind !== 'off')) return true;
    }
    return false;
  };

  const stamp = (paths, profile) => {
    const p = normalize(profile);
    (paths || []).forEach((path) => {
      if (!path) return;
      path.meta = path.meta || {};
      if (p) path.meta.opacityProfile = { ...p }; else delete path.meta.opacityProfile;
    });
    return paths;
  };

  const describe = (profile) => {
    const p = normalize(profile);
    if (!p) return '';
    return `${p.kind}:${p.low}-${p.high}${p.cycles ? `x${p.cycles}` : ''}${p.reverse ? ':rev' : ''}`;
  };

  Vectura.StrokeOpacity = { normalize, sample, depthAt, resolve, any, stamp, describe };
})();
