/*
 * Snapshot sequence (presentation). Pure and DOM-free.
 *
 * A sequence is a list of whole-document keyframes (the same state object the engine saves,
 * `app.captureState()`), plus an easing and a loop flag. Between two keyframes every numeric value of
 * a layer that exists in both (matched by layer id) and the page colour interpolate; everything else
 * (strings, booleans, selects, layer lists, the pens) switches at the midpoint.
 *
 *   Vectura.SnapshotSequence
 *     createSnapshot(state, { id, name, durationMs })  -> snapshot (deep copy, no lock ids)
 *     createSequence()                                 -> { version, easing, loop, snapshots: [] }
 *     normalizeSequence(raw)                           -> clean sequence or null  (untrusted input)
 *     toJSON(sequence)                                 -> sequence to save, or null when empty
 *     ease(name, t)
 *     interpolateState(a, b, t)                        -> state (t is already eased)
 *     buildSegments(sequence)                          -> [{ from, to, durationMs }]
 *     totalDurationMs(sequence)
 *     locate(sequence, timeMs)                         -> { segment, index, rawT, t } or null
 *     stateAt(sequence, timeMs)                        -> state
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  const cfg = () => Vectura.PRESENTATION_CONFIG || {
    version: 1, maxSnapshots: 24, maxNameLength: 48, defaultDurationMs: 2000, minDurationMs: 100, maxDurationMs: 60000,
    defaultEasing: 'ease-in-out', easings: [{ value: 'linear' }, { value: 'ease-in' }, { value: 'ease-out' }, { value: 'ease-in-out' }, { value: 'cubic-in' }, { value: 'cubic-out' }],
    discreteNumberKeys: ['seed', 'id', 'index', 'order', 'version', 'formatVersion'],
  };

  const EASING = {
    linear: (t) => t,
    'ease-in': (t) => t * t,
    'ease-out': (t) => t * (2 - t),
    'ease-in-out': (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
    'cubic-in': (t) => t * t * t,
    'cubic-out': (t) => 1 - Math.pow(1 - t, 3),
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = (name, t) => (EASING[name] || EASING.linear)(clamp(Number.isFinite(t) ? t : 0, 0, 1));
  const easingNames = () => cfg().easings.map((e) => e.value).filter((n) => EASING[n]);
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  // ── colour ────────────────────────────────────────────────────────────
  const parseHex = (s) => {
    if (typeof s !== 'string') return null;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const toHex = (rgb) => `#${rgb.map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('')}`;
  const lerpColor = (a, b, t) => {
    const ca = parseHex(a);
    const cb = parseHex(b);
    if (!ca || !cb) return t < 0.5 ? a : b;
    return toHex(ca.map((c, i) => c + (cb[i] - c) * t));
  };

  // ── generic interpolation ─────────────────────────────────────────────
  // Same shape and a number on both sides: blend. Anything else: the nearer keyframe wins.
  // `discrete` is a context: has(key) = switch at the midpoint (id/index keys, anything ending in "seed", select controls),
  // whole(key) = blend then round (integer-step controls, from the control registry when it is loaded).
  const makeCtx = (layerType) => {
    const names = new Set(cfg().discreteNumberKeys);
    const defs = (G.Vectura && G.Vectura.UI && G.Vectura.UI.CONTROL_DEFS && G.Vectura.UI.CONTROL_DEFS[layerType]) || null;
    const byId = new Map();
    if (Array.isArray(defs)) defs.forEach((d) => { if (d && d.id) byId.set(d.id, d); });
    return {
      has: (key) => names.has(key) || /seed$/i.test(`${key}`) || (byId.has(key) && ['select', 'checkbox', 'toggle'].includes(byId.get(key).type)),
      whole: (key) => {
        const d = byId.get(key);
        return Boolean(d && d.type === 'range' && Number.isInteger(d.step) && d.step >= 1 && Number.isInteger(d.min == null ? 0 : d.min));
      },
    };
  };
  const lerp = (a, b, t, key, discrete) => {
    if (isNum(a) && isNum(b)) {
      if (discrete.has(key)) return t < 0.5 ? a : b;
      const v = a + (b - a) * t;
      return discrete.whole(key) ? Math.round(v) : v;
    }
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((v, i) => lerp(v, b[i], t, key, discrete));
    if (isObj(a) && isObj(b)) {
      const base = t < 0.5 ? a : b;
      const other = t < 0.5 ? b : a;
      const out = {};
      Object.keys(base).forEach((k) => {
        out[k] = Object.prototype.hasOwnProperty.call(other, k)
          ? lerp(a[k], b[k], t, k, discrete)
          : clone(base[k]);
      });
      return out;
    }
    return clone(t < 0.5 ? a : b);
  };

  const interpolateState = (a, b, t) => {
    if (!a) return clone(b);
    if (!b) return clone(a);
    const tt = clamp(t, 0, 1);
    const near = tt < 0.5 ? a : b;
    const far = tt < 0.5 ? b : a;
    const out = clone(near);
    // Layers: the nearer keyframe decides which layers exist and in what order; a layer that is in both blends.
    const farLayers = new Map(((far.engine && far.engine.layers) || []).map((l) => [l.id, l]));
    const aLayers = new Map(((a.engine && a.engine.layers) || []).map((l) => [l.id, l]));
    const bLayers = new Map(((b.engine && b.engine.layers) || []).map((l) => [l.id, l]));
    if (out.engine && Array.isArray(out.engine.layers)) {
      out.engine.layers = out.engine.layers.map((layer) => {
        if (!aLayers.has(layer.id) || !bLayers.has(layer.id) || !farLayers.has(layer.id)) return layer;
        return lerp(aLayers.get(layer.id), bLayers.get(layer.id), tt, 'layer', makeCtx(layer.type));
      });
    }
    // Page: colour and the paper's own numbers. Sheet size and machine are discrete.
    if (out.settings) {
      const sa = a.settings || {};
      const sb = b.settings || {};
      if (parseHex(sa.bgColor) && parseHex(sb.bgColor)) out.settings.bgColor = lerpColor(sa.bgColor, sb.bgColor, tt);
      if (isObj(sa.paper) && isObj(sb.paper) && isObj(out.settings.paper)) {
        const p = lerp(sa.paper, sb.paper, tt, 'paper', makeCtx('paper'));
        if (parseHex(sa.paper.color) && parseHex(sb.paper.color)) p.color = lerpColor(sa.paper.color, sb.paper.color, tt);
        out.settings.paper = p;
      }
    }
    return out;
  };

  // ── sequence model ────────────────────────────────────────────────────
  let idCounter = 0;
  const newId = () => `snap-${Date.now().toString(36)}-${(idCounter += 1).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`;
  const cleanName = (s, fallback) => {
    const text = `${s == null ? '' : s}`.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, cfg().maxNameLength);
    return text || fallback;
  };
  const clampDuration = (ms) => {
    const c = cfg();
    return clamp(Number.isFinite(Number(ms)) ? Number(ms) : c.defaultDurationMs, c.minDurationMs, c.maxDurationMs);
  };

  const createSequence = () => ({ version: cfg().version, easing: cfg().defaultEasing, loop: false, snapshots: [] });

  // A thumbnail is a small data: image kept with the frame so the strip looks right after a reopen. Anything else is dropped.
  const THUMB_MAX_CHARS = 60000;
  const cleanThumb = (t) => (typeof t === 'string' && t.length <= THUMB_MAX_CHARS && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(t) ? t : null);

  const createSnapshot = (state, { id, name, durationMs, thumb } = {}) => {
    const copy = clone(state);
    if (copy) delete copy.layerLockedIds; // an undo-snapshot detail, never part of the file
    const snap = { id: id || newId(), name: cleanName(name, 'Snapshot'), durationMs: clampDuration(durationMs), state: copy };
    const t = cleanThumb(thumb);
    if (t) snap.thumb = t;
    return snap;
  };

  const validState = (s) => isObj(s) && isObj(s.engine) && Array.isArray(s.engine.layers) && isObj(s.settings);

  // The sequence read from a file is untrusted: shape, counts, names, ids and durations are all checked.
  const normalizeSequence = (raw) => {
    if (!isObj(raw) || !Array.isArray(raw.snapshots)) return null;
    const used = new Set();
    const snapshots = [];
    raw.snapshots.forEach((s, i) => {
      if (snapshots.length >= cfg().maxSnapshots || !isObj(s) || !validState(s.state)) return;
      let id = typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s.id) ? s.id : newId();
      while (used.has(id)) id = newId();
      used.add(id);
      const snap = createSnapshot(s.state, { id, name: cleanName(s.name, `Snapshot ${i + 1}`), durationMs: s.durationMs, thumb: s.thumb });
      snapshots.push(snap);
    });
    if (!snapshots.length) return null;
    return {
      version: cfg().version,
      easing: easingNames().includes(raw.easing) ? raw.easing : cfg().defaultEasing,
      loop: raw.loop === true,
      snapshots,
    };
  };

  // A document with no snapshots writes no field at all, so files that never used the feature are unchanged.
  const toJSON = (sequence) => (sequence && Array.isArray(sequence.snapshots) && sequence.snapshots.length ? clone(sequence) : null);

  // Editing helpers return a new sequence and leave the input alone.
  const withSnapshots = (sequence, snapshots) => ({ ...sequence, snapshots });
  const addSnapshot = (sequence, snap) => (sequence.snapshots.length >= cfg().maxSnapshots ? sequence : withSnapshots(sequence, [...sequence.snapshots, snap]));
  const removeSnapshot = (sequence, id) => withSnapshots(sequence, sequence.snapshots.filter((s) => s.id !== id));
  const renameSnapshot = (sequence, id, name) => withSnapshots(sequence, sequence.snapshots.map((s) => (s.id === id ? { ...s, name: cleanName(name, s.name) } : s)));
  const setSnapshotDuration = (sequence, id, ms) => withSnapshots(sequence, sequence.snapshots.map((s) => (s.id === id ? { ...s, durationMs: clampDuration(ms) } : s)));
  const moveSnapshot = (sequence, id, toIndex) => {
    const list = sequence.snapshots.slice();
    const from = list.findIndex((s) => s.id === id);
    if (from < 0) return sequence;
    const [item] = list.splice(from, 1);
    list.splice(clamp(toIndex, 0, list.length), 0, item);
    return withSnapshots(sequence, list);
  };

  // ── timeline ──────────────────────────────────────────────────────────
  const buildSegments = (sequence) => {
    const snaps = (sequence && sequence.snapshots) || [];
    const segments = [];
    for (let i = 0; i < snaps.length - 1; i += 1) segments.push({ from: i, to: i + 1, durationMs: clampDuration(snaps[i].durationMs) });
    if (sequence && sequence.loop && snaps.length >= 2) segments.push({ from: snaps.length - 1, to: 0, durationMs: clampDuration(snaps[snaps.length - 1].durationMs) });
    return segments;
  };
  const totalDurationMs = (sequence) => buildSegments(sequence).reduce((s, seg) => s + seg.durationMs, 0);

  // Where a time falls: which segment and how far through it. Time past the end holds the last frame.
  const locate = (sequence, timeMs) => {
    const segments = buildSegments(sequence);
    if (!segments.length) return null;
    let t = Math.max(0, Number(timeMs) || 0);
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      if (t < seg.durationMs || i === segments.length - 1) {
        const rawT = clamp(t / seg.durationMs, 0, 1);
        return { segment: seg, index: i, rawT, t: ease(sequence.easing, rawT) };
      }
      t -= seg.durationMs;
    }
    return null;
  };

  const stateAt = (sequence, timeMs) => {
    const snaps = (sequence && sequence.snapshots) || [];
    if (!snaps.length) return null;
    const at = locate(sequence, timeMs);
    if (!at) return clone(snaps[0].state);
    return interpolateState(snaps[at.segment.from].state, snaps[at.segment.to].state, at.t);
  };

  Vectura.SnapshotSequence = {
    createSnapshot, createSequence, normalizeSequence, toJSON, ease, interpolateState,
    buildSegments, totalDurationMs, locate, stateAt, lerpColor, clampDuration,
    addSnapshot, removeSnapshot, renameSnapshot, setSnapshotDuration, moveSnapshot,
  };
})();
