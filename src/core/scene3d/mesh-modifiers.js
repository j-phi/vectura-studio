/**
 * Scene3D.Mesh modifier stack: pure, host-agnostic mesh deformers (displace, lobes, twist, bend, taper,
 * transform). It extends the `Vectura.Scene3D.Mesh` object that mesh.js publishes. Load it right after mesh.js.
 *
 * Data model: a stack is an array of `{ id, type, enabled (default true), ...params }`. Units: mm and degrees.
 * `axis` is 'x' | 'y' | 'z'. Modifiers run in array order. Vertex count and faces never change.
 *
 * ── Future Scene3D / Topoform integration (NOT wired in this unit) ──
 * Call `applyModifiers(mesh, stack, { seed, noise })` after the weld step:
 *   - topoform.js: `createPrimitiveMesh` and `bakeMesh` (src/core/algorithms/topoform.js).
 *   - scene.js: `buildPrimitiveMesh` (src/core/scene3d/scene.js).
 *   - boolean.js and pose-preview.js inherit the result through those builders.
 * When `hasActiveModifiers(stack)` is true, switch OFF every analytic shortcut that assumes the exact primitive:
 *   - TorusOcclusion.buildSelfOcclusionTest (torus-occlusion.js) and RayTorus (ray-torus.js) fed as
 *     `analyticOccluder` / `torusAnalyticHidden` in src/core/algorithms/scene3d.js.
 *   - curvedChartParams (src/core/algorithms/scene3d.js), which feeds SurfaceFill.chartFor (surface-fill.js) and the
 *     surface-lock bakes (surface-lock-ladder.js, surface-lock-chart.js, surface-lock-webs.js).
 *   - sliceSurfaceFG and sliceAnalyticProjectLocal (src/core/algorithms/scene3d.js).
 *   - ALWAYS_CONVEX_PRIMITIVES (src/core/scene3d/scene.js): a modified mesh is not guaranteed convex.
 *   - FIT_PRIMITIVES in surface-lock-webs.js, surface-lock-ladder.js and surface-lock-laws.js. Note:
 *     surface-lock-visibility.js has no FIT_PRIMITIVES constant; check its primitive-specific paths by hand.
 *   - Bake keys: FACETED_LOCK_KEYS and curvedChartParams (src/core/algorithms/scene3d.js) must include
 *     `modifierStackHash(stack)`.
 * Also: fold `applyPolyhedronDeformers` (mesh.js) into this stack later. Preview throttling by `detailScale`
 * changes the vertex density, so a preview displacement and the final displacement differ in fine detail.
 */
(() => {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (root.Vectura = root.Vectura || {});
  Vectura.Scene3D = Vectura.Scene3D || {};
  const Mesh = Vectura.Scene3D.Mesh || (Vectura.Scene3D.Mesh = {});

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
  const RAD = Math.PI / 180;
  const TAU = Math.PI * 2;
  const AXES = ['x', 'y', 'z'];

  // ── Schema (UI-facing) ──
  const axisParam = (def = 'y') => ({ id: 'axis', label: 'Axis', type: 'select', options: AXES, default: def });
  const num = (id, label, min, max, step, def, extra = {}) => ({ id, label, type: 'number', min, max, step, default: def, ...extra });
  const MODIFIER_TYPES = Object.freeze([
    {
      type: 'displace',
      label: 'Displace',
      params: [
        num('amount', 'Amount (mm)', -200, 200, 0.1, 2),
        num('scale', 'Scale', 0.001, 1, 0.001, 0.03),
        { id: 'noises', label: 'Noise stack', type: 'noises', default: [] },
        { id: 'seed', label: 'Seed', type: 'int', min: -9999, max: 9999, step: 1, default: 0 },
      ],
    },
    {
      type: 'radialWave',
      label: 'Lobes',
      params: [
        axisParam('y'),
        { id: 'count', label: 'Count', type: 'int', min: 1, max: 64, step: 1, default: 5 },
        num('amount', 'Amount (mm)', -200, 200, 0.1, 3),
        num('phase', 'Phase (deg)', -360, 360, 1, 0),
      ],
    },
    {
      type: 'twist',
      label: 'Twist',
      params: [
        axisParam('y'),
        num('angle', 'Angle (deg)', -7200, 7200, 1, 90),
        { id: 'mode', label: 'Mode', type: 'select', options: ['linear', 'ring'], default: 'linear' },
        // showIf: { <otherParamId>: <value | [values]> } hides the row unless the modifier matches (the panel rebuilds on a select change).
        num('ringRadius', 'Ring radius (0 = auto)', 0, 1000, 0.1, 0, { showIf: { mode: 'ring' } }),
      ],
    },
    {
      type: 'bend',
      label: 'Bend',
      params: [
        axisParam('y'),
        num('angle', 'Angle (deg)', -360, 360, 1, 45),
        { id: 'direction', label: 'Direction', type: 'select', options: AXES, default: 'x' },
      ],
    },
    {
      type: 'taper',
      label: 'Taper',
      params: [axisParam('y'), num('amount', 'Amount', -1, 1, 0.01, 0.4)],
    },
    {
      type: 'transform',
      label: 'Transform',
      params: [
        { id: 'translate', label: 'Translate (mm)', type: 'vec3', min: -1000, max: 1000, step: 0.1, default: { x: 0, y: 0, z: 0 } },
        { id: 'rotate', label: 'Rotate (deg)', type: 'vec3', min: -360, max: 360, step: 1, default: { x: 0, y: 0, z: 0 } },
        { id: 'scale', label: 'Scale', type: 'vec3', min: 0.01, max: 100, step: 0.01, default: { x: 1, y: 1, z: 1 } },
      ],
    },
  ]);
  const SCHEMA_BY_TYPE = new Map(MODIFIER_TYPES.map((t) => [t.type, t]));

  const cloneDefault = (d) => (d && typeof d === 'object' ? JSON.parse(JSON.stringify(d)) : d);

  const normalizeParam = (spec, raw) => {
    switch (spec.type) {
      case 'select': return spec.options.includes(raw) ? raw : spec.default;
      case 'int': return Math.round(clamp(finite(raw, spec.default), spec.min, spec.max));
      case 'number': return clamp(finite(raw, spec.default), spec.min, spec.max);
      case 'noises': return Array.isArray(raw) ? raw.filter((l) => l && typeof l === 'object') : [];
      case 'vec3': {
        const src = raw && typeof raw === 'object' ? raw : {};
        const out = {};
        AXES.forEach((a) => { out[a] = clamp(finite(src[a], spec.default[a]), spec.min, spec.max); });
        return out;
      }
      default: return raw === undefined ? cloneDefault(spec.default) : raw;
    }
  };

  const normalizeModifierStack = (stack) => {
    if (!Array.isArray(stack)) return [];
    const used = new Set();
    const out = [];
    stack.forEach((raw) => {
      if (!raw || typeof raw !== 'object') return;
      const schema = SCHEMA_BY_TYPE.get(raw.type);
      if (!schema) return;
      const mod = { id: '', type: schema.type, enabled: raw.enabled !== false };
      schema.params.forEach((spec) => { mod[spec.id] = normalizeParam(spec, raw[spec.id]); });
      let id = typeof raw.id === 'string' && raw.id ? raw.id : '';
      if (!id || used.has(id)) {
        let n = out.length + 1;
        while (used.has(`${schema.type}-${n}`)) n++;
        id = `${schema.type}-${n}`;
      }
      used.add(id);
      mod.id = id;
      out.push(mod);
    });
    return out;
  };

  const activeOf = (stack) => (Array.isArray(stack)
    ? stack.filter((m) => m && m.enabled !== false && SCHEMA_BY_TYPE.has(m.type))
    : []);
  const hasActiveModifiers = (stack) => activeOf(stack).length > 0;

  const stableJson = (v) => {
    if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
    if (v && typeof v === 'object') {
      return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(',')}}`;
    }
    return JSON.stringify(v);
  };
  // Stable hash of the ENABLED stack (ids ignored) for bake-cache keys. Empty string for no active modifiers.
  const modifierStackHash = (stack) => {
    const active = normalizeModifierStack(activeOf(stack));
    if (!active.length) return '';
    const text = stableJson(active.map(({ id, enabled, ...rest }) => rest));
    let h1 = 0x811c9dc5; let h2 = 0x01000193;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
    }
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}.${active.length}`;
  };

  // ── Vertex normals ──
  const coincidenceKey = (verts) => {
    let ext = 0;
    for (let i = 0; i < verts.length; i++) {
      ext = Math.max(ext, Math.abs(verts[i].x), Math.abs(verts[i].y), Math.abs(verts[i].z));
    }
    const q = Math.max(ext, 1) * 1e-6;
    return (p) => `${Math.round(p.x / q)},${Math.round(p.y / q)},${Math.round(p.z / q)}`;
  };

  // Area-weighted smooth normals, summed across vertices that share one position (unwelded seams).
  const computeVertexNormals = (mesh) => {
    const verts = mesh.vertices;
    const faces = mesh.faces || [];
    const sum = verts.map(() => ({ x: 0, y: 0, z: 0 }));
    for (let f = 0; f < faces.length; f++) {
      const face = faces[f];
      for (let k = 1; k + 1 < face.length; k++) {
        const a = verts[face[0]]; const b = verts[face[k]]; const c = verts[face[k + 1]];
        const ux = b.x - a.x; const uy = b.y - a.y; const uz = b.z - a.z;
        const vx = c.x - a.x; const vy = c.y - a.y; const vz = c.z - a.z;
        const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
        [face[0], face[k], face[k + 1]].forEach((i) => { sum[i].x += nx; sum[i].y += ny; sum[i].z += nz; });
      }
    }
    const keyOf = coincidenceKey(verts);
    const groups = new Map();
    verts.forEach((p, i) => {
      const k = keyOf(p);
      const g = groups.get(k);
      if (g) { g.x += sum[i].x; g.y += sum[i].y; g.z += sum[i].z; } else groups.set(k, { ...sum[i] });
    });
    return verts.map((p) => {
      const g = groups.get(keyOf(p));
      const len = Math.hypot(g.x, g.y, g.z);
      return len > 1e-12 ? { x: g.x / len, y: g.y / len, z: g.z / len } : { x: 0, y: 0, z: 0 };
    });
  };

  // ── Axis helpers. Plane coordinates (U, V): x -> (y, z), y -> (x, z), z -> (x, y). ──
  const PLANE = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] };
  const extentOf = (verts, axis) => {
    let lo = Infinity; let hi = -Infinity;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i][axis];
      if (a < lo) lo = a;
      if (a > hi) hi = a;
    }
    if (!verts.length) { lo = 0; hi = 0; }
    return { lo, hi, mid: (lo + hi) / 2, len: hi - lo };
  };
  const copyVerts = (verts) => verts.map((p) => ({ x: p.x, y: p.y, z: p.z }));

  // ── Modifiers: each takes the current vertex array and returns a new one ──
  const applyDisplace = (mod, verts, state) => {
    const amount = finite(mod.amount, 0);
    const out = copyVerts(verts);
    if (!amount) return out;
    const Rack = Vectura.NoiseRack;
    if (!Rack || !Rack.createStackSampler3) return out;
    const normals = computeVertexNormals({ vertices: verts, faces: state.faces });
    const seed = finite(mod.seed, 0);
    const sampler = Rack.createStackSampler3(mod.noises, { noise: state.noise, seed: state.seed, zoom: finite(mod.scale, 0.03) });
    const sx = seed * 37.1; const sy = -seed * 23.7; const sz = seed * 11.3;
    for (let i = 0; i < out.length; i++) {
      const r = state.rest[i];
      const n = normals[i];
      const val = sampler(r.x + sx, r.y + sy, r.z + sz, n);
      out[i].x += n.x * amount * val;
      out[i].y += n.y * amount * val;
      out[i].z += n.z * amount * val;
    }
    return out;
  };

  const applyRadialWave = (mod, verts) => {
    const axis = AXES.includes(mod.axis) ? mod.axis : 'y';
    const [U, V] = PLANE[axis];
    const count = Math.max(1, Math.round(finite(mod.count, 5)));
    const amount = finite(mod.amount, 0);
    const phase = finite(mod.phase, 0) * RAD;
    return verts.map((p) => {
      const q = { x: p.x, y: p.y, z: p.z };
      const r = Math.hypot(p[U], p[V]);
      if (r < 1e-12) return q;
      const ang = Math.atan2(p[V], p[U]);
      const scale = (r + amount * Math.cos(count * ang + phase)) / r;
      q[U] = p[U] * scale;
      q[V] = p[V] * scale;
      return q;
    });
  };

  const applyTwist = (mod, verts) => {
    const axis = AXES.includes(mod.axis) ? mod.axis : 'y';
    const [U, V] = PLANE[axis];
    const angle = finite(mod.angle, 0);
    if (!angle) return copyVerts(verts);
    if (mod.mode === 'ring') {
      let R = finite(mod.ringRadius, 0);
      if (!(R > 0)) {
        let s = 0;
        verts.forEach((p) => { s += Math.hypot(p[U], p[V]); });
        R = verts.length ? s / verts.length : 0;
      }
      const SNAP = 1e-9;
      return verts.map((p) => {
        const q = { x: p.x, y: p.y, z: p.z };
        const rho = Math.hypot(p[U], p[V]);
        if (rho < 1e-12) return q;
        let theta = Math.atan2(p[V], p[U]);
        if (theta < 0) theta += TAU;
        if (theta < SNAP || theta > TAU - SNAP) theta = 0; // seam vertices get one stable value
        const psi = angle * RAD * (theta / TAU);
        const c = Math.cos(psi); const s = Math.sin(psi);
        const dr = rho - R; const h = p[axis];
        const rho2 = R + dr * c - h * s;
        const h2 = dr * s + h * c;
        const k = rho2 / rho;
        q[U] = p[U] * k;
        q[V] = p[V] * k;
        q[axis] = h2;
        return q;
      });
    }
    const ext = extentOf(verts, axis);
    const cu = (extentOf(verts, U).mid);
    const cv = (extentOf(verts, V).mid);
    return verts.map((p) => {
      const q = { x: p.x, y: p.y, z: p.z };
      const t = ext.len > 1e-12 ? (p[axis] - ext.lo) / ext.len - 0.5 : 0;
      const a = angle * RAD * t;
      const c = Math.cos(a); const s = Math.sin(a);
      const du = p[U] - cu; const dv = p[V] - cv;
      q[U] = cu + du * c - dv * s;
      q[V] = cv + du * s + dv * c;
      return q;
    });
  };

  const applyBend = (mod, verts) => {
    const axis = AXES.includes(mod.axis) ? mod.axis : 'y';
    let dir = AXES.includes(mod.direction) ? mod.direction : 'x';
    if (dir === axis) dir = AXES.find((a) => a !== axis);
    const angle = finite(mod.angle, 0) * RAD;
    if (!angle) return copyVerts(verts);
    const ext = extentOf(verts, axis);
    if (ext.len < 1e-12) return copyVerts(verts);
    const dMid = extentOf(verts, dir).mid;
    const k = angle / ext.len; // curvature
    const r0 = 1 / k;
    return verts.map((p) => {
      const q = { x: p.x, y: p.y, z: p.z };
      const a = p[axis] - ext.mid;
      const d = p[dir] - dMid;
      const th = k * a;
      q[axis] = ext.mid + (r0 - d) * Math.sin(th);
      q[dir] = dMid + r0 - (r0 - d) * Math.cos(th);
      return q;
    });
  };

  const applyTaper = (mod, verts) => {
    const axis = AXES.includes(mod.axis) ? mod.axis : 'y';
    const [U, V] = PLANE[axis];
    const amount = finite(mod.amount, 0);
    const ext = extentOf(verts, axis);
    return verts.map((p) => {
      const q = { x: p.x, y: p.y, z: p.z };
      const t = ext.len > 1e-12 ? (p[axis] - ext.lo) / ext.len - 0.5 : 0;
      const s = Math.max(0, 1 + amount * t);
      q[U] = p[U] * s;
      q[V] = p[V] * s;
      return q;
    });
  };

  const applyTransform = (mod, verts) => {
    const t = { x: 0, y: 0, z: 0, ...(mod.translate || {}) };
    const r = { x: 0, y: 0, z: 0, ...(mod.rotate || {}) };
    const s = { x: 1, y: 1, z: 1, ...(mod.scale || {}) };
    const ca = Math.cos(finite(r.x, 0) * RAD); const sa = Math.sin(finite(r.x, 0) * RAD);
    const cb = Math.cos(finite(r.y, 0) * RAD); const sb = Math.sin(finite(r.y, 0) * RAD);
    const cc = Math.cos(finite(r.z, 0) * RAD); const sc = Math.sin(finite(r.z, 0) * RAD);
    return verts.map((p) => {
      let x = p.x * finite(s.x, 1); let y = p.y * finite(s.y, 1); let z = p.z * finite(s.z, 1);
      const y1 = y * ca - z * sa; const z1 = y * sa + z * ca; y = y1; z = z1; // X
      const x2 = x * cb + z * sb; const z2 = -x * sb + z * cb; x = x2; z = z2; // Y
      const x3 = x * cc - y * sc; const y3 = x * sc + y * cc; x = x3; y = y3; // Z
      return { x: x + finite(t.x, 0), y: y + finite(t.y, 0), z: z + finite(t.z, 0) };
    });
  };

  const APPLIERS = {
    displace: applyDisplace,
    radialWave: applyRadialWave,
    twist: applyTwist,
    bend: applyBend,
    taper: applyTaper,
    transform: applyTransform,
  };

  // Apply the enabled modifiers in order. Returns the INPUT mesh object when none is active.
  // ctx: { seed, noise }. Displace samples noise at the REST position (the input vertex) so seams stay closed.
  const applyModifiers = (mesh, stack, ctx = {}) => {
    if (!mesh || !hasActiveModifiers(stack)) return mesh;
    const active = normalizeModifierStack(activeOf(stack));
    const seed = finite(ctx.seed, 0);
    let noise = ctx.noise || null;
    const state = {
      faces: mesh.faces || [],
      rest: mesh.vertices,
      seed,
      get noise() {
        if (!noise && Vectura.SimpleNoise) noise = new Vectura.SimpleNoise(seed);
        return noise;
      },
    };
    let verts = mesh.vertices;
    active.forEach((mod) => {
      const fn = APPLIERS[mod.type];
      if (fn) verts = fn(mod, verts, state);
    });
    const out = { ...mesh, vertices: verts };
    if (mesh.bounds && typeof Mesh.meshBounds === 'function') out.bounds = Mesh.meshBounds(verts);
    return out;
  };

  Object.assign(Mesh, {
    MODIFIER_TYPES,
    applyModifiers,
    computeVertexNormals,
    hasActiveModifiers,
    modifierStackHash,
    normalizeModifierStack,
  });

  if (typeof module !== 'undefined' && module.exports && module.exports !== Mesh) {
    Object.assign(module.exports, {
      MODIFIER_TYPES, applyModifiers, computeVertexNormals, hasActiveModifiers, modifierStackHash, normalizeModifierStack,
    });
  }
})();
