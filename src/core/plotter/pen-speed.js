/**
 * PenSpeed: per-pen drawing and moving speed, stored on the document pen as a share of the machine maximum.
 *
 *   pen.drawSpeedPct, pen.travelSpeedPct   1..100, absent = use today's global feed
 *
 * Pure functions, no DOM. The same data function serves the job builder, Device Output and (later) the
 * controllers:  overrides(pen, maxFeed) -> { drawFeed?, travelFeed? } in mm/min, only for the speeds that are set.
 *
 * Exposes window.Vectura.PenSpeed (and module.exports for tests).
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const cfg = () => {
    let c = null;
    if (isNode) { try { c = require('../../config/pen-speed.js').PEN_SPEED; } catch (e) { c = null; } }
    else c = typeof window !== 'undefined' && window.Vectura && window.Vectura.PEN_SPEED;
    return c || { minPct: 1, maxPct: 100, fallbackMaxFeed: 6000 };
  };

  // A percent, 0.1 resolution, clamped to the allowed range; null when it is not a usable number.
  const sanitizePct = (v) => {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const c = cfg();
    return Math.round(Math.max(c.minPct, Math.min(c.maxPct, n)) * 10) / 10;
  };
  const feedFromPct = (pct, maxFeed) => Math.round((maxFeed * pct) / 100);
  const pctFromFeed = (feed, maxFeed) => (isNum(feed) && isNum(maxFeed) && maxFeed > 0 ? sanitizePct((feed / maxFeed) * 100) : null);
  const mmPerSec = (feed) => (isNum(feed) ? feed / 60 : 0);
  const hasCustom = (pen) => !!pen && (sanitizePct(pen.drawSpeedPct) !== null || sanitizePct(pen.travelSpeedPct) !== null);

  // Only the speeds the pen sets, as feeds in mm/min.
  const overrides = (pen, maxFeed) => {
    const out = {};
    if (!pen || !isNum(maxFeed) || maxFeed <= 0) return out;
    const d = sanitizePct(pen.drawSpeedPct); const t = sanitizePct(pen.travelSpeedPct);
    if (d !== null) out.drawFeed = feedFromPct(d, maxFeed);
    if (t !== null) out.travelFeed = feedFromPct(t, maxFeed);
    return out;
  };

  // opts: { maxFeed, drawFeed, travelFeed } (the global feeds are the fallback). Adds mm/s beside each.
  const resolveFeeds = (pen, opts) => {
    const o = opts || {};
    const ov = overrides(pen, o.maxFeed);
    const drawFeed = ov.drawFeed !== undefined ? ov.drawFeed : o.drawFeed;
    const travelFeed = ov.travelFeed !== undefined ? ov.travelFeed : o.travelFeed;
    return {
      drawFeed, travelFeed,
      drawMmS: mmPerSec(drawFeed), travelMmS: mmPerSec(travelFeed),
      drawPct: pctFromFeed(drawFeed, o.maxFeed), travelPct: pctFromFeed(travelFeed, o.maxFeed),
      custom: ov.drawFeed !== undefined || ov.travelFeed !== undefined,
    };
  };

  const clear = (pen) => { if (pen) { delete pen.drawSpeedPct; delete pen.travelSpeedPct; } return pen; };
  // "Use on all pens": copy { drawSpeedPct, travelSpeedPct } onto every pen. Returns the pen count.
  const applyToAll = (pens, speeds) => {
    const d = sanitizePct(speeds && speeds.drawSpeedPct); const t = sanitizePct(speeds && speeds.travelSpeedPct);
    (pens || []).forEach((p) => {
      if (!p) return;
      if (d !== null) p.drawSpeedPct = d; else delete p.drawSpeedPct;
      if (t !== null) p.travelSpeedPct = t; else delete p.travelSpeedPct;
    });
    return (pens || []).length;
  };

  // Machine numbers for the pen UI: the Send to Plotter profile's feed cap and global feeds, else the fallback.
  const referenceInfo = () => {
    const V = typeof window !== 'undefined' ? window.Vectura : null;
    const fb = cfg().fallbackMaxFeed;
    const out = { maxFeed: fb, drawFeed: fb / 2, travelFeed: fb, known: false };
    if (!V) return out;
    try {
      const list = V.PLOTTER_PROFILES; const S = V.PlotSafety;
      const id = V.SETTINGS && V.SETTINGS.plotter && V.SETTINGS.plotter.profileId;
      const raw = Array.isArray(list) ? (list.find((p) => p.id === id) || list[0]) : null;
      if (raw && S && S.feedCapInfo && S.normalizeProfile) {
        const prof = S.normalizeProfile(raw);
        const cap = S.feedCapInfo(prof, null).cap;
        return { maxFeed: cap, drawFeed: Math.min(cap, prof.motion.drawFeed), travelFeed: Math.min(cap, prof.motion.travelFeed), known: true };
      }
    } catch (e) { /* fall through */ }
    return out;
  };
  const referenceMax = () => referenceInfo().maxFeed;

  const api = { sanitizePct, feedFromPct, pctFromFeed, mmPerSec, hasCustom, overrides, resolveFeeds, clear, applyToAll, referenceInfo, referenceMax };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PenSpeed = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
