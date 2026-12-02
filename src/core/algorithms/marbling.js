/**
 * Marbling algorithm (w2-gen-c).
 *
 * Each ink drop is a set of concentric closed rings. Gestures (drop, rake, comb, swirl) live in
 * params.gestures as an ordered list and are REPLAYED from an empty tray on every generate, so the
 * history is editable and "undo last gesture" is exactly the list minus its last entry.
 *
 * Every gesture is a point map f(p) -> p'. After each gesture the rings are resampled: segments
 * whose image is long or visibly bent are split (using a Catmull-Rom curve through the ring's
 * previous points as the preimage) and flat runs are thinned, so rings stay smooth, closed,
 * single polylines. Drops use the area-preserving map p' = c + (p - c) * sqrt(1 + r^2 / |p - c|^2);
 * rake and comb are shears along the sweep (area preserving too); swirl is a radius-dependent
 * rotation (also area preserving).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const cfg = () => (Vectura.GEN_C_CONFIG && Vectura.GEN_C_CONFIG.marbling) || { maxGestures: 60, maxPoints: 160000, gestures: {}, gestureOrder: [] };
  const TOL = 0.04; // mm: allowed sag of a segment before it is split

  // Gesture with every field present and clamped to its configured range.
  const normalizeGesture = (raw) => {
    const spec = cfg().gestures[raw && raw.type];
    if (!spec) return null;
    const out = { type: raw.type };
    spec.fields.forEach((f) => {
      out[f.key] = clamp(num(raw[f.key], spec.defaults[f.key]), f.min, f.max);
    });
    return out;
  };

  // Point map for one gesture, in page coordinates (gesture x/y are offsets from the page center).
  const buildMap = (op, cx, cy) => {
    const ox = cx + op.x;
    const oy = cy + op.y;
    switch (op.type) {
      case 'drop': {
        const r2 = op.radius * op.radius;
        return (p) => {
          const dx = p.x - ox;
          const dy = p.y - oy;
          const k = Math.sqrt(1 + r2 / Math.max(dx * dx + dy * dy, 1e-9));
          return { x: ox + dx * k, y: oy + dy * k };
        };
      }
      case 'rake': {
        const ux = Math.cos(op.angle * DEG);
        const uy = Math.sin(op.angle * DEG);
        const lambda = Math.max(0.01, op.lambda);
        return (p) => {
          const d = Math.abs((p.x - ox) * -uy + (p.y - oy) * ux);
          const z = (op.alpha * lambda) / (d + lambda);
          return { x: p.x + ux * z, y: p.y + uy * z };
        };
      }
      case 'comb': {
        const ux = Math.cos(op.angle * DEG);
        const uy = Math.sin(op.angle * DEG);
        const tines = Math.max(1, Math.round(op.tines));
        const half = (tines - 1) / 2;
        const spacing = Math.max(0.01, op.spacing);
        return (p) => {
          const t = (p.x - ox) * -uy + (p.y - oy) * ux;
          const kk = clamp(Math.round(t / spacing + half), 0, tines - 1);
          const dd = Math.abs(t - (kk - half) * spacing);
          if (dd >= spacing / 2) return { x: p.x, y: p.y };
          const z = op.alpha * 0.5 * (1 + Math.cos((TAU * dd) / spacing));
          return { x: p.x + ux * z, y: p.y + uy * z };
        };
      }
      case 'swirl': {
        const R = Math.max(0.01, op.radius);
        return (p) => {
          const dx = p.x - ox;
          const dy = p.y - oy;
          const s = clamp(Math.hypot(dx, dy) / R, 0, 1);
          const th = op.angle * DEG * (1 - s * s * (3 - 2 * s));
          if (th === 0) return { x: p.x, y: p.y };
          const c = Math.cos(th);
          const sn = Math.sin(th);
          return { x: ox + dx * c - dy * sn, y: oy + dx * sn + dy * c };
        };
      }
      default:
        return (p) => ({ x: p.x, y: p.y });
    }
  };

  // Uniform Catmull-Rom point on the closed ring segment i -> i+1 at u in [0,1].
  const crPoint = (P, i, u) => {
    const n = P.length;
    const p0 = P[(i - 1 + n) % n];
    const p1 = P[i];
    const p2 = P[(i + 1) % n];
    const p3 = P[(i + 2) % n];
    const u2 = u * u;
    const u3 = u2 * u;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
    return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
  };

  // Warp a closed ring (open point list, implicit closing segment) through f and resample it.
  const warpRing = (P, f, seg, limit = Infinity) => {
    const n = P.length;
    const Q = P.map(f);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(Q[i]);
      const rec = (u0, q0, u1, q1, depth) => {
        const dx = q1.x - q0.x;
        const dy = q1.y - q0.y;
        const len = Math.hypot(dx, dy);
        if (depth >= 10 || out.length >= limit) return;
        const um = (u0 + u1) / 2;
        const qm = f(crPoint(P, i, um));
        const sag = len > 1e-12 ? Math.abs(dx * (qm.y - q0.y) - dy * (qm.x - q0.x)) / len : Math.hypot(qm.x - q0.x, qm.y - q0.y);
        if (len > seg || sag > TOL) {
          rec(u0, q0, um, qm, depth + 1);
          out.push(qm);
          rec(um, qm, u1, q1, depth + 1);
        }
      };
      rec(0, Q[i], 1, Q[(i + 1) % n], 0);
    }
    return out;
  };

  // Drop points that sit on a straight run shorter than `seg`.
  const thinRing = (P, seg) => {
    if (P.length < 12) return P;
    const out = [P[0]];
    for (let i = 1; i < P.length; i++) {
      const a = out[out.length - 1];
      const b = P[i];
      const c = P[(i + 1) % P.length];
      const ac = Math.hypot(c.x - a.x, c.y - a.y);
      if (i < P.length - 1 && ac <= seg) {
        const dist = ac > 1e-12 ? Math.abs((c.x - a.x) * (a.y - b.y) - (a.x - b.x) * (c.y - a.y)) / ac : 0;
        if (dist < TOL * 0.25) continue;
      }
      out.push(b);
    }
    return out;
  };

  const ringArea = (P) => {
    let s = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  };

  // Concentric rings of one drop (open point lists).
  const dropRings = (op, cx, cy, seg, dropIndex) => {
    const rings = [];
    const count = Math.round(op.rings);
    for (let k = 1; k <= count; k++) {
      const radius = (op.radius * k) / count;
      const n = clamp(Math.ceil((TAU * radius) / seg), 24, 2400);
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        pts.push({ x: cx + op.x + Math.cos(a) * radius, y: cy + op.y + Math.sin(a) * radius });
      }
      rings.push({ pts, drop: dropIndex, ring: k - 1 });
    }
    return rings;
  };

  // Replay the first `count` gestures from an empty tray. Returns { rings, notice, segment }.
  const replay = (params, bounds = {}, count) => {
    const p = params || {};
    const c = cfg();
    const list = (Array.isArray(p.gestures) ? p.gestures : []).slice(0, c.maxGestures);
    const upto = count === undefined ? list.length : clamp(Math.round(count), 0, list.length);
    const cx = num(bounds.width, 297) / 2;
    const cy = num(bounds.height, 210) / 2;
    let seg = clamp(num(p.segment, 1.2), 0.3, 6);
    let rings = [];
    let notice = null;
    let dropIndex = 0;
    for (let g = 0; g < upto; g++) {
      const op = normalizeGesture(list[g]);
      if (!op) continue;
      const f = buildMap(op, cx, cy);
      // Count points as they are produced so one gesture can never balloon far past the cap.
      let acc = rings.reduce((s, r) => s + r.pts.length, 0);
      rings = rings.map((r) => {
        const others = acc - r.pts.length;
        const warped = warpRing(r.pts, f, seg, Math.max(r.pts.length * 2, c.maxPoints - others));
        const pts = thinRing(warped, seg);
        acc += pts.length - r.pts.length;
        return { ...r, pts };
      });
      if (op.type === 'drop') {
        rings.push(...dropRings(op, cx, cy, seg, dropIndex));
        dropIndex += 1;
      }
      let total = rings.reduce((s, r) => s + r.pts.length, 0);
      if (total > c.maxPoints) {
        const before = total;
        let guard = 0;
        while (total > c.maxPoints && seg < 40 && guard < 6) {
          seg *= 1.5;
          guard += 1;
          rings = rings.map((r) => ({ ...r, pts: thinRing(r.pts, seg) }));
          total = rings.reduce((s, r) => s + r.pts.length, 0);
        }
        if (total > c.maxPoints) {
          // Hard cap: uniform resample of every ring, keeping at least three points each.
          const ratio = c.maxPoints / total;
          rings = rings.map((r) => {
            const keep = Math.min(r.pts.length, Math.max(3, Math.floor(r.pts.length * ratio)));
            if (keep >= r.pts.length) return r;
            const pts = [];
            for (let i = 0; i < keep; i++) pts.push(r.pts[Math.floor((i * r.pts.length) / keep)]);
            return { ...r, pts };
          });
          total = rings.reduce((s, r) => s + r.pts.length, 0);
        }
        notice = {
          control: 'segment',
          message: `Marbling would hold ${before} points; capped to ${total} points (limit ${c.maxPoints}). Raise Resample Step or remove gestures.`,
        };
      }
    }
    return { rings, notice, segment: seg };
  };

  // The panel hint asks for the notice on every render; cache the one generate computed (the
  // document's real bounds), keyed on the params that shape it.
  const noticeMemo = new Map();
  const noticeKey = (p) => JSON.stringify([p.gestures, p.segment]);
  const rememberNotice = (p, notice) => {
    noticeMemo.set(noticeKey(p || {}), notice || null);
    if (noticeMemo.size > 12) noticeMemo.delete(noticeMemo.keys().next().value);
  };
  const noticeFor = (p) => {
    const key = noticeKey(p || {});
    if (noticeMemo.has(key)) return noticeMemo.get(key);
    const notice = replay(p || {}, {}).notice;
    rememberNotice(p, notice);
    return notice;
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const { rings, notice } = replay(params, bounds);
    rememberNotice(params, notice);
    const paths = rings
      .filter((r) => r.pts.length >= 3)
      .map((r) => {
        const path = r.pts.map((pt) => ({ x: pt.x, y: pt.y }));
        path.push({ x: path[0].x, y: path[0].y });
        path.meta = { algorithm: 'marbling', closed: true, drop: r.drop, ring: r.ring };
        return path;
      });
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  // Gesture-list helpers shared by the panel and the tests (pure: return new lists).
  const addGesture = (list, type) => {
    const spec = cfg().gestures[type];
    const cur = Array.isArray(list) ? list : [];
    if (!spec || cur.length >= cfg().maxGestures) return cur.slice();
    return [...cur, { type, ...spec.defaults }];
  };
  const undoLast = (list) => (Array.isArray(list) ? list.slice(0, -1) : []);
  const removeAt = (list, i) => (Array.isArray(list) ? list.filter((_, k) => k !== i) : []);
  const moveGesture = (list, i, delta) => {
    const cur = Array.isArray(list) ? list.slice() : [];
    const j = i + delta;
    if (i < 0 || i >= cur.length || j < 0 || j >= cur.length) return cur;
    [cur[i], cur[j]] = [cur[j], cur[i]];
    return cur;
  };

  window.Vectura.MarblingMath = { replay, buildMap, normalizeGesture, ringArea, addGesture, undoLast, removeAt, moveGesture };
  window.Vectura.AlgorithmRegistry.marbling = {
    generate,
    noticeForParams: noticeFor,
    formula: (p = {}) => `${(Array.isArray(p.gestures) ? p.gestures : []).length} gestures replayed in order on a tray of concentric ink rings.`,
  };
})();
