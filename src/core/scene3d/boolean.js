/**
 * Scene3D.Boolean — group resolver / assembly planner for the scene3d layer.
 *
 * `resolveAssembly(p, detailScale, { draft })` turns the normalized scene into
 * an ordered list of assembly UNITS, each `{ obj, meshData }` ready for
 * Scene.buildRecord:
 *   • an ungrouped object (or a member of an op:'none' group) → a plain unit
 *     whose meshData is the usual Scene.buildPrimitiveMesh (byte-identical to
 *     the legacy per-object path — the Increment-0 regression pin);
 *   • a boolean group → ONE combined pseudo-object whose meshData is a carved,
 *     WORLD-space, welded index mesh (pretransformed:true, primitive:'csg').
 *
 * Increment 1 handled `op:'subtract'`; Increment 3 adds `op:'union'` and
 * `op:'intersect'`, multi-solid / multi-hole groups, and NESTED groups (a group
 * listed as another group's child, resolved depth-first). A role:'hole' object
 * that is not inside a handled boolean group is INERT — it renders as a solid.
 * An `op:'none'` group leaves its children independent (the Increment-0 pin).
 *
 * Composition: the combined pseudo-object borrows the PRIMARY solid's identity
 * (id / name / visibility / border) so style, occlusion, per-object shadow and
 * sceneTarget all resolve against the primary with ZERO downstream change — the
 * primary object still exists in p.objects, so its byObject style + shadow
 * lookups hit. Hole objects contribute geometry only.
 *
 * Roles: only `subtract` reads an operand's role (solids minus holes). `union`
 * and `intersect` treat every operand as a solid.
 *
 * Fused Style: a group restyles its fused body only when its style is
 * "declared": any mapper other than the legacy default {mapper:'wireframe',
 * params:{}}, or a wireframe whose `params.userSet === true` (the panel sets that
 * marker when the user edits the group's Style, so a deliberate Wireframe pick
 * still counts). New groups carry no default style.
 *
 * Graceful degradation (CONTRACT L4): a draft frame, a missing CSG module, a
 * triangle-budget overrun, or ANY CSG failure/empty result → the group's
 * children are emitted UNCARVED, so the frame never throws and live drags stay
 * responsive.
 *
 * Dependency chain: Geometry3D → Scene3D.Mesh → Scene3D.CSG → Scene3D.Boolean →
 * Scene3D.Scene. Scene / CSG are read lazily at call time (Boolean registers
 * before Scene in index.html, but resolveAssembly only runs at render time when
 * every module is present).
 */
(() => {
  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});

  // Primitives whose faces are large flat planes (per-face in-plane hatch). A
  // combined mesh is `csgFaceted` iff every child is one of these.
  const FACETED = new Set(['box', 'plane', 'solid']);
  // Hard cap on the carved input complexity. box−box is a few dozen triangles;
  // this only fires on dense curved−curved (Increment 2), where an overrun
  // falls back to uncarved children rather than stalling the frame. Held on a
  // mutable CONFIG so a test (or a future perf tier) can retune it at runtime.
  const CONFIG = { maxTriangles: 60000 };

  const roleOf = (obj) => (obj && obj.role === 'hole' ? 'hole' : 'solid');
  const triCount = (mesh) => (mesh.faces || []).reduce((n, f) => n + Math.max(0, (f.length || 0) - 2), 0);

  // Clamp a curved child's tessellation before carving so the BSP stays cheap
  // and the seam slivers stay few (box/plane/solid pass through untouched).
  const capObjForCsg = (obj) => {
    if (FACETED.has(obj.primitive)) return obj;
    const raw = (obj.params && Number.isFinite(obj.params.detail)) ? obj.params.detail : 24;
    const detail = Math.min(16, Math.max(4, Math.round(raw)));
    return { ...obj, params: { ...(obj.params || {}), detail } };
  };

  // ── B4: group transform ──────────────────────────────────────────────────────────────────────────────────────────────
  // A boolean group may carry an optional `transform` ({x,y,z,yaw,pitch,roll,scale,sx,sy,sz}; absent = identity, so every
  // existing scene is byte-identical). It is applied AFTER each operand's own transform, about the group PIVOT = the mean of
  // the operands' own positions (stable while only the group transform changes). x/y/z move the whole group; yaw/pitch/roll
  // turn it and scale/sx/sy/sz stretch it about the pivot, in world space. For the carved result it is applied to the world
  // mesh, so non-uniform scale on rotated operands stays exact; the uncarved fallback (draft frames, over-budget carves)
  // composes it into each operand's transform (exact except non-uniform scale on a rotated operand, which loses its shear).
  const groupTransformOf = (g) => (g && g.transform && typeof g.transform === 'object' ? g.transform : null);

  const groupPivot = (operandTransforms) => {
    const list = (operandTransforms || []).filter((t) => t && typeof t === 'object');
    if (!list.length) return { x: 0, y: 0, z: 0 };
    let x = 0; let y = 0; let z = 0;
    list.forEach((t) => { x += Number(t.x) || 0; y += Number(t.y) || 0; z += Number(t.z) || 0; });
    return { x: x / list.length, y: y / list.length, z: z / list.length };
  };

  // p' = pivot + T + R·S·(p − pivot)
  const applyGroupToPoint = (Scene, pt, gt, pivot) => {
    const q = Scene.applyObjectTransform({ x: pt.x - pivot.x, y: pt.y - pivot.y, z: pt.z - pivot.z }, gt);
    return { x: q.x + pivot.x, y: q.y + pivot.y, z: q.z + pivot.z };
  };

  const rad = (d) => (Number(d) || 0) * Math.PI / 180;
  // Rotation matrix (columns = images of the basis vectors) of an object's yaw/pitch/roll, via the engine's own rotator.
  const rotMatrix = (Scene, t) => {
    const col = (e) => Scene.applyObjectTransform(e, { x: 0, y: 0, z: 0, yaw: t.yaw, pitch: t.pitch, roll: t.roll, scale: 1 });
    const cx = col({ x: 1, y: 0, z: 0 }); const cy = col({ x: 0, y: 1, z: 0 }); const cz = col({ x: 0, y: 0, z: 1 });
    return [[cx.x, cy.x, cz.x], [cx.y, cy.y, cz.y], [cx.z, cy.z, cz.z]];
  };
  const matMul = (a, b) => a.map((row, i) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
  // Inverse of Scene.rotatePoint's yaw → pitch → roll order (M = Rz(roll)·Rx(pitch)·Ry(yaw)).
  const eulerOf = (m) => {
    const sp = Math.max(-1, Math.min(1, m[2][1]));
    const pitch = Math.asin(sp);
    let yaw; let roll;
    if (Math.abs(sp) < 0.999999) {
      yaw = Math.atan2(-m[2][0], m[2][2]);
      roll = Math.atan2(-m[0][1], m[1][1]);
    } else { yaw = 0; roll = Math.atan2(m[1][0], m[0][0]); }
    const deg = (r) => Math.round((r * 180 / Math.PI) * 1e6) / 1e6;
    return { yaw: deg(yaw), pitch: deg(pitch), roll: deg(roll) };
  };

  // An operand's transform with the group transform composed on top (uncarved fallback only).
  const composeOperandTransform = (Scene, own, gt, pivot) => {
    const o = own || {};
    const pos = applyGroupToPoint(Scene, { x: Number(o.x) || 0, y: Number(o.y) || 0, z: Number(o.z) || 0 }, gt, pivot);
    const so = Number.isFinite(o.scale) ? o.scale : 1;
    const sg = Number.isFinite(gt.scale) ? gt.scale : 1;
    const axis = (ov, gv) => (Number.isFinite(ov) ? ov : so) * (Number.isFinite(gv) ? gv : sg);
    const sx = axis(o.sx, gt.sx); const sy = axis(o.sy, gt.sy); const sz = axis(o.sz, gt.sz);
    const rot = eulerOf(matMul(rotMatrix(Scene, gt), rotMatrix(Scene, o)));
    const out = { ...o, x: pos.x, y: pos.y, z: pos.z, yaw: rot.yaw, pitch: rot.pitch, roll: rot.roll, scale: so * sg };
    if (!(sx === so * sg && sy === so * sg && sz === so * sg)) { out.sx = sx; out.sy = sy; out.sz = sz; } else { delete out.sx; delete out.sy; delete out.sz; }
    return out;
  };

  // Build a child's WORLD-space mesh (camera-independent): primitive mesh, then
  // applyObjectTransform per vertex. Faces stay n-gon; CSG fan-triangulates.
  // Carries the primitive's per-face ids through for source attribution.
  const worldMesh = (Scene, obj) => {
    const mesh = Scene.buildPrimitiveMesh(capObjForCsg(obj), 1);
    const t = obj.transform;
    const vertices = mesh.vertices.map((pt) => Scene.applyObjectTransform(pt, t));
    return { vertices, faces: mesh.faces, faceIds: mesh.faceIds };
  };

  // Resolve ONE group to a raw carved mesh `{ vertices, faces, faceted }` (or
  // null). Children may be objects (→ world mesh) or nested groups (→ recurse,
  // depth-first). `ctx` carries the shared triangle budget + a `seen` set that
  // breaks any residual A⊂B⊂A cycle. A part's `role` (solid/hole) governs its
  // side of the op; a nested group always contributes as a SOLID part.
  const combineMesh = (group, ctx) => {
    if (!group || group.op === 'none') return null;
    if (ctx.seen.has(group.id)) return null;          // cycle guard
    ctx.seen.add(group.id);
    const parts = [];
    // Roles apply to SUBTRACT only (solids minus holes; the tree seeds the first
    // operand 'solid' and every later one 'hole', i.e. first minus the rest).
    // Union and Intersect ignore roles: every operand is a solid. (Previously a
    // seeded 'hole' silently turned every op into a subtract.)
    const holesAsSolids = group.op === 'union' || group.op === 'intersect';
    (group.children || []).forEach((cid) => {
      if (ctx.overrun) return;
      const obj = ctx.objIndex.get(cid);
      if (obj) {
        const mesh = worldMesh(ctx.Scene, obj);
        ctx.tris += triCount(mesh);
        if (ctx.tris > CONFIG.maxTriangles) { ctx.overrun = true; return; }
        const role = holesAsSolids ? 'solid' : roleOf(obj);
        // Source-attribution tag per input face (threaded through the BSP's
        // `shared` slot): a solid's faces keep their own object+face identity;
        // a hole's faces are attributed to the SOLID being carved (its cut walls
        // read as the solid's interior — the group's primary), never the hole.
        // `src` names the source face: `<object>/<face id>` for FLAT sources (box /
        // plane / polyhedron) so each original planar face hatches as its own
        // region, and `curved:<object>` for curved ones, whose tessellation
        // hatches as one surface (wrapped parallels when it is the primary).
        const flatSrc = (i) => (FACETED.has(obj.primitive)
          ? (mesh.faceIds && mesh.faceIds[i] ? `${obj.id}/${mesh.faceIds[i]}` : null)
          : `curved:${obj.id}`);
        mesh.faceTags = mesh.faces.map((_, i) => (role === 'hole'
          ? { objectId: ctx.primaryId, faceId: null, src: flatSrc(i) }
          : { objectId: obj.id, faceId: (mesh.faceIds && mesh.faceIds[i]) || null, src: flatSrc(i) }));
        parts.push({ mesh, role, faceted: FACETED.has(obj.primitive) });
        return;
      }
      const nested = ctx.groupIndex.get(cid);
      if (nested) {
        const sub = combineMesh(nested, ctx);
        if (sub) parts.push({ mesh: sub, role: 'solid', faceted: sub.faceted });
      }
    });
    ctx.seen.delete(group.id);
    if (ctx.overrun) return null;
    if (parts.length < 2) return null;                // a boolean needs ≥2 parts

    const solids = parts.filter((p) => p.role !== 'hole');
    const holes = parts.filter((p) => p.role === 'hole');
    const meshesOf = (list) => list.map((p) => p.mesh).filter(Boolean);
    const foldUnion = (list) => (list.length === 1 ? list[0] : ctx.CSG.combine('union', list));

    let result = null;
    if (group.op === 'union') {
      const base = foldUnion(meshesOf(solids.length ? solids : parts));
      if (!base) return null;
      result = holes.length ? ctx.CSG.subtract(base, foldUnion(meshesOf(holes))) : base;
    } else if (group.op === 'intersect') {
      const solidMeshes = meshesOf(solids.length ? solids : parts);
      const base = solidMeshes.length === 1 ? solidMeshes[0] : ctx.CSG.combine('intersect', solidMeshes);
      if (!base) return null;
      result = holes.length ? ctx.CSG.subtract(base, foldUnion(meshesOf(holes))) : base;
    } else { // subtract
      if (holes.length) {
        const base = foldUnion(meshesOf(solids.length ? solids : [parts[0]]));
        if (!base) return null;
        result = ctx.CSG.subtract(base, foldUnion(meshesOf(holes)));
      } else {
        // No explicit holes: positional subtract parts[0] − parts[1..].
        result = ctx.CSG.combine('subtract', meshesOf(parts));
      }
    }
    if (!result || !Array.isArray(result.faces) || !result.faces.length) return null;
    result.faceted = parts.every((p) => p.faceted);
    return result;
  };

  // Depth-first: the PRIMARY solid whose identity/style the combined unit
  // borrows — the first role:'solid' object found, else the first object.
  const primaryObject = (group, objIndex, groupIndex, seen = new Set()) => {
    if (!group || seen.has(group.id)) return null;
    seen.add(group.id);
    let firstAny = null;
    const kids = group.children || [];
    for (let i = 0; i < kids.length; i++) {
      const o = objIndex.get(kids[i]);
      if (o) { if (!firstAny) firstAny = o; if (roleOf(o) !== 'hole') return o; }
    }
    for (let i = 0; i < kids.length; i++) {
      const g = groupIndex.get(kids[i]);
      if (g) { const r = primaryObject(g, objIndex, groupIndex, seen); if (r) return r; }
    }
    return firstAny;
  };

  // Whole-style equality (byFace > byObject > scene resolution returns a normalized
  // { penId, mapper, params }); provenance is ignored.
  const styleEq = (a, b) => a && b && a.penId === b.penId && a.mapper === b.mapper
    && JSON.stringify(a.params || {}) === JSON.stringify(b.params || {});

  // Re-attribute each output fragment to its SOURCE object+face style where that
  // DIFFERS from the primary baseline. The combined unit borrows the primary's
  // id, so downstream `resolveStyle(primaryId, 'face:csg:<i>')` already yields
  // the baseline; only the differing fragments need an override entry, which the
  // generator merges into a non-persistent byFace clone. Gate = byte-identical
  // when a unit carries one uniform style (the common single-style case): no
  // fragment differs from baseline, so this returns null (no key added).
  const buildFaceStyleOverrides = (faceTags, primaryId, styleTable) => {
    const SC = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    if (!SC || typeof SC.resolve !== 'function' || !Array.isArray(faceTags)) return null;
    let baseline;
    try {
      baseline = SC.resolve(styleTable, { objectId: primaryId, faceId: null });
    } catch (_) { return null; }
    const out = {};
    let any = false;
    faceTags.forEach((tag, i) => {
      if (!tag) return;
      let src;
      try { src = SC.resolve(styleTable, { objectId: tag.objectId, faceId: tag.faceId }); } catch (_) { return; }
      if (!src || styleEq(src, baseline)) return;
      out[`face:csg:${i}`] = { penId: src.penId, mapper: src.mapper, params: src.params };
      any = true;
    });
    return any ? out : null;
  };

  // ── T-junction repair ──────────────────────────────────────────────────────
  // The BSP carve splits coplanar faces into triangles whose edges do not line
  // up: a long edge on one side meets two short edges on the other, with the
  // middle vertex sitting ON the long edge but not in its index list. The fill
  // pass finds a region's outline as "edges used by exactly one face", so
  // unmatched halves read as phantom boundary (the hatch scanline then pairs
  // hits wrongly and almost nothing is drawn) and the edge pass emits hundreds
  // of micro-segments. Inserting each such vertex into the long edge's face
  // makes every shared edge match index-for-index. Geometry is unchanged.
  const TJ_EPS_REL = 1e-6;
  const repairTJunctions = (vertices, faces, faceTags) => {
    const V = vertices.length;
    if (V < 4 || !faces.length) return faces;
    let minX = Infinity; let minY = Infinity; let minZ = Infinity;
    let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
    vertices.forEach((q) => {
      if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
      if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
      if (q.z < minZ) minZ = q.z; if (q.z > maxZ) maxZ = q.z;
    });
    const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    if (!(diag > 0)) return faces;
    const eps = Math.max(1e-9, diag * TJ_EPS_REL);
    const cell = Math.max(diag / 32, eps * 4);
    const cellKey = (x, y, z) => `${Math.floor((x - minX) / cell)},${Math.floor((y - minY) / cell)},${Math.floor((z - minZ) / cell)}`;
    // Unique undirected edges, registered in every grid cell their samples touch.
    const edgeSeen = new Set();
    const edges = [];
    const grid = new Map();
    faces.forEach((f) => {
      for (let i = 0; i < f.length; i++) {
        const a = f[i]; const b = f[(i + 1) % f.length];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (edgeSeen.has(key)) continue;
        edgeSeen.add(key);
        const ei = edges.length;
        edges.push([a, b]);
        const pa = vertices[a]; const pb = vertices[b];
        const len = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
        const steps = Math.min(512, Math.max(1, Math.ceil(len / (cell * 0.5))));
        let last = null;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const ck = cellKey(pa.x + (pb.x - pa.x) * t, pa.y + (pb.y - pa.y) * t, pa.z + (pb.z - pa.z) * t);
          if (ck === last) continue;
          last = ck;
          let bucket = grid.get(ck);
          if (!bucket) { bucket = []; grid.set(ck, bucket); }
          if (bucket[bucket.length - 1] !== ei) bucket.push(ei);
        }
      }
    });
    const splits = new Map(); // edge key -> [{ t, v }]
    for (let vi = 0; vi < V; vi++) {
      const q = vertices[vi];
      const cx = Math.floor((q.x - minX) / cell);
      const cy = Math.floor((q.y - minY) / cell);
      const cz = Math.floor((q.z - minZ) / cell);
      const tested = new Set();
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const ei = bucket[bi];
          if (tested.has(ei)) continue;
          tested.add(ei);
          const [a, b] = edges[ei];
          if (a === vi || b === vi) continue;
          const pa = vertices[a]; const pb = vertices[b];
          const ex = pb.x - pa.x; const ey = pb.y - pa.y; const ez = pb.z - pa.z;
          const len2 = ex * ex + ey * ey + ez * ez;
          if (len2 < eps * eps) continue;
          const t = ((q.x - pa.x) * ex + (q.y - pa.y) * ey + (q.z - pa.z) * ez) / len2;
          const tEps = eps / Math.sqrt(len2);
          if (t <= tEps || t >= 1 - tEps) continue;
          const dxp = q.x - (pa.x + ex * t); const dyp = q.y - (pa.y + ey * t); const dzp = q.z - (pa.z + ez * t);
          if (dxp * dxp + dyp * dyp + dzp * dzp > eps * eps) continue;
          const key = a < b ? `${a}_${b}` : `${b}_${a}`;
          // Store t along the canonical (min -> max index) direction.
          const tc = a < b ? t : 1 - t;
          let list = splits.get(key);
          if (!list) { list = []; splits.set(key, list); }
          list.push({ t: tc, v: vi });
        }
      }
    }
    if (!splits.size) return faces;
    splits.forEach((list) => list.sort((m, n) => m.t - n.t));
    return faces.map((f) => {
      let touched = false;
      const out = [];
      for (let i = 0; i < f.length; i++) {
        const a = f[i]; const b = f[(i + 1) % f.length];
        out.push(a);
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        const list = splits.get(key);
        if (!list) continue;
        touched = true;
        const seq = a < b ? list : list.slice().reverse();
        seq.forEach((sp) => out.push(sp.v));
      }
      return touched ? out : f;
    });
  };

  // The group's declared Style as an override record, or null when the group
  // declares none or it equals what the primary already resolves to.
  const groupFusedStyle = (group, primaryId, styleTable) => {
    const SC = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    const byObject = styleTable && styleTable.byObject;
    if (!SC || typeof SC.resolve !== 'function' || !byObject || !byObject[group.id]) return null;
    const decl = byObject[group.id];
    const dp = (decl && decl.params) || {};
    // Legacy/default placeholder (old groups were saved with a wireframe style
    // they never chose): not a declaration.
    if (decl.mapper === 'wireframe' && dp.userSet !== true && Object.keys(dp).length === 0) return null;
    try {
      const own = SC.resolve(styleTable, { objectId: group.id, faceId: null });
      const base = SC.resolve(styleTable, { objectId: primaryId, faceId: null });
      if (!own || styleEq(own, base)) return null;
      const { userSet: _marker, ...cleanParams } = own.params || {};
      return { penId: own.penId, mapper: own.mapper, params: cleanParams };
    } catch (_) { return null; }
  };

  // Every leaf operand OBJECT under a group (depth-first, cycle-safe).
  const leafOperandsOf = (group, objIndex, groupIndex, acc = [], seen = new Set()) => {
    if (!group || seen.has(group.id)) return acc;
    seen.add(group.id);
    (group.children || []).forEach((cid) => {
      if (objIndex.has(cid)) acc.push(objIndex.get(cid));
      else if (groupIndex.has(cid)) leafOperandsOf(groupIndex.get(cid), objIndex, groupIndex, acc, seen);
    });
    return acc;
  };

  // `diag.status` records WHY a group fell back to uncarved children so the UI
  // can say so: 'draft' (live-drag frame, expected), 'budget' (triangle cap),
  // 'empty' (the op removed everything or the CSG module failed), else 'ok'.
  const combineGroup = (group, objIndex, groupIndex, draft, Scene, CSG, styleTable, diag = {}) => {
    diag.status = 'empty';
    if (draft) { diag.status = 'draft'; return null; } // CONTRACT L4 — no booleans on draft frames
    if (!CSG || !Scene) return null;
    const primary = primaryObject(group, objIndex, groupIndex);
    if (!primary) return null;
    // primaryId is needed DURING the carve so a hole's cut walls attribute to the
    // solid; compute the primary first and thread it through ctx.
    const ctx = { objIndex, groupIndex, Scene, CSG, seen: new Set(), tris: 0, overrun: false, primaryId: primary.id };
    const result = combineMesh(group, ctx);
    if (ctx.overrun) { diag.status = 'budget'; return null; }
    if (!result || !Array.isArray(result.faces) || !result.faces.length) return null;
    diag.status = 'ok';
    const gt = groupTransformOf(group);
    if (gt) {
      const pivot = groupPivot(leafOperandsOf(group, objIndex, groupIndex).map((o) => o.transform));
      result.vertices = result.vertices.map((pt) => applyGroupToPoint(Scene, pt, gt, pivot));
    }
    // Match shared edges index-for-index before any fill/edge classification.
    // Only an all-faceted body needs it: a curved carve is already welded crack-free by the carver, and splitting its
    // long edges would only add over-shared edges (and change the curved-carve fill the U7 per-face tone is tuned to).
    if (result.faceted) result.faces = repairTJunctions(result.vertices, result.faces, result.faceTags);

    let faceStyleOverrides = buildFaceStyleOverrides(result.faceTags, primary.id, styleTable);
    // The group's own (fused) Style, when it declares one, restyles every
    // fragment of the fused body. The unit borrows the primary's id, so without
    // this the group's style was written under the group id and never read.
    const groupStyle = groupFusedStyle(group, primary.id, styleTable);
    if (groupStyle) {
      faceStyleOverrides = {};
      result.faces.forEach((_, i) => { faceStyleOverrides[`face:csg:${i}`] = groupStyle; });
    }
    const meshData = {
      vertices: result.vertices,
      faces: result.faces,
      faceIds: result.faces.map((_, i) => `face:csg:${i}`),
      pretransformed: true,
      // All-faceted carve (box−box…) hatches per-face; any curved child (a
      // box−cylinder bore) routes through the continuous-region path.
      csgFaceted: !!result.faceted,
      csgOp: group.op,
      // Source token per fused face (see `src` above) so the fill hatches each
      // original planar face, and each curved source, as its own region.
      faceSources: (result.faceTags || []).map((t) => (t && t.src) || null),
      // Per-fragment source-attributed styles (omitted entirely when the unit is
      // uniform — the byte-identical single-style path).
      ...(faceStyleOverrides ? { faceStyleOverrides } : {}),
    };
    const pseudo = {
      id: primary.id,
      name: primary.name,
      primitive: 'csg',
      visibility: primary.visibility || 'solid',
      border: primary.border || null,
      transform: null,
    };
    return { obj: pseudo, meshData };
  };

  // True when at least two operands exist and NO pair of their world-space
  // bounding boxes intersects (touching faces count as intersecting).
  const operandsDisjoint = (Scene, objs) => {
    if (objs.length < 2) return false;
    const boxes = [];
    for (let i = 0; i < objs.length; i += 1) {
      let mesh = null;
      try { mesh = Scene.buildPrimitiveMesh(capObjForCsg(objs[i]), 1); } catch (_) { return false; }
      if (!mesh || !mesh.vertices || !mesh.vertices.length) return false;
      const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
      mesh.vertices.forEach((pt) => {
        const w = Scene.applyObjectTransform(pt, objs[i].transform);
        [w.x, w.y, w.z].forEach((c, k) => { if (c < lo[k]) lo[k] = c; if (c > hi[k]) hi[k] = c; });
      });
      boxes.push({ lo, hi });
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]; const b = boxes[j];
        if ([0, 1, 2].every((k) => a.lo[k] <= b.hi[k] && b.lo[k] <= a.hi[k])) return false;
      }
    }
    return true;
  };

  // p must already be normalized (Scene3D.Params.normalizeParams).
  const resolveAssembly = (p, detailScale = 1, opts = {}) => {
    const draft = !!(opts && opts.draft);
    const Scene = Vectura.Scene3D && Vectura.Scene3D.Scene;
    const CSG = Vectura.Scene3D && Vectura.Scene3D.CSG;
    const objects = Array.isArray(p.objects) ? p.objects : [];
    const plainUnit = (obj) => ({ obj, meshData: Scene.buildPrimitiveMesh(obj, detailScale) });

    // Every boolean op (subtract/union/intersect) carves; op:'none' and
    // ungrouped objects stay independent (byte-identical to the legacy path —
    // the Increment-0 regression pin). A nested group is resolved by its parent,
    // not as its own assembly unit.
    const groups = Array.isArray(p.groups) ? p.groups : [];
    const objIndex = new Map(objects.map((o) => [o.id, o]));
    const groupIndex = new Map(groups.map((g) => [g.id, g]));
    const isBoolean = (g) => g && g.op && g.op !== 'none' && Array.isArray(g.children);

    // A group referenced as another group's child is NESTED — its parent owns it.
    const nestedGroupIds = new Set();
    groups.forEach((g) => (g.children || []).forEach((cid) => {
      if (groupIndex.has(cid)) nestedGroupIds.add(cid);
    }));
    const topGroups = groups.filter((g) => isBoolean(g) && !nestedGroupIds.has(g.id) && g.children.length);

    // Every leaf OBJECT under a top group (depth-first), for emission ordering +
    // uncarved fallback.
    const leafObjectsOf = (g, acc = [], seen = new Set()) => {
      if (!g || seen.has(g.id)) return acc;
      seen.add(g.id);
      (g.children || []).forEach((cid) => {
        if (objIndex.has(cid)) acc.push(cid);
        else if (groupIndex.has(cid)) leafObjectsOf(groupIndex.get(cid), acc, seen);
      });
      return acc;
    };
    const groupByObj = new Map();
    topGroups.forEach((g) => leafObjectsOf(g).forEach((oid) => {
      if (!groupByObj.has(oid)) groupByObj.set(oid, g);
    }));

    const units = [];
    // Machine-readable outcome per top-level boolean group: 'ok' | 'empty' |
    // 'budget' | 'draft' | 'disjoint'. Non-enumerable so it never leaks into JSON/array
    // comparisons; read it as units.booleanStatus.
    const statusByGroup = {};
    Object.defineProperty(units, 'booleanStatus', { value: statusByGroup, enumerable: false });
    const emitted = new Set();
    objects.forEach((obj) => {
      const g = groupByObj.get(obj.id);
      if (!g) { units.push(plainUnit(obj)); return; }
      if (emitted.has(g)) return; // already emitted at the first-seen child's slot
      emitted.add(g);
      const diag = {};
      const combined = combineGroup(g, objIndex, groupIndex, draft, Scene, CSG, p.styleTable, diag);
      statusByGroup[g.id] = diag.status || 'ok';
      // Operands that never touch: the carve is a no-op (or empty), so say so
      // rather than leaving Subtract / Intersect looking broken.
      if (!draft && statusByGroup[g.id] !== 'budget' && operandsDisjoint(Scene, leafObjectsOf(g).map((cid) => objIndex.get(cid)).filter(Boolean))) {
        statusByGroup[g.id] = 'disjoint';
      }
      if (combined) { units.push(combined); return; }
      // Fallback: uncarved leaf objects in child order.
      const gt = groupTransformOf(g);
      const pivot = gt ? groupPivot(leafOperandsOf(g, objIndex, groupIndex).map((o) => o.transform)) : null;
      leafObjectsOf(g).forEach((cid) => {
        const c = objIndex.get(cid);
        if (!c) return;
        units.push(plainUnit(gt ? { ...c, transform: composeOperandTransform(Scene, c.transform, gt, pivot) } : c));
      });
    });
    return units;
  };

  // B4b — the scene's objects as the UNCARVED fallback draws them: every leaf operand of a transformed top group carries
  // the group transform composed on top of its own. Surface-locked marks (SurfaceLock poses, tone keys) read the object's
  // transform by id, so they take this list, not the raw p.objects, or they lag the group transform on draft frames.
  // Returns p.objects itself (same array) when no group carries a transform, so existing scenes are byte-identical.
  const composedObjects = (p) => {
    const objects = Array.isArray(p && p.objects) ? p.objects : [];
    const groups = Array.isArray(p && p.groups) ? p.groups : [];
    if (!groups.some((g) => groupTransformOf(g) && g.op && g.op !== 'none' && Array.isArray(g.children))) return objects;
    const Scene = Vectura.Scene3D && Vectura.Scene3D.Scene;
    if (!Scene) return objects;
    const objIndex = new Map(objects.map((o) => [o.id, o]));
    const groupIndex = new Map(groups.map((g) => [g.id, g]));
    const nested = new Set();
    groups.forEach((g) => (g.children || []).forEach((cid) => { if (groupIndex.has(cid)) nested.add(cid); }));
    const composed = new Map();
    groups.forEach((g) => {
      const gt = groupTransformOf(g);
      if (!gt || nested.has(g.id) || !g.op || g.op === 'none' || !Array.isArray(g.children)) return;
      const leaves = leafOperandsOf(g, objIndex, groupIndex);
      const pivot = groupPivot(leaves.map((o) => o.transform));
      leaves.forEach((o) => { if (!composed.has(o.id)) composed.set(o.id, { ...o, transform: composeOperandTransform(Scene, o.transform, gt, pivot) }); });
    });
    return objects.map((o) => composed.get(o.id) || o);
  };

  const api = {
    resolveAssembly,
    composedObjects,
    groupPivot,
    applyGroupToPoint,
    FACETED,
    CONFIG,
    // Back-compat alias (read-only snapshot); the live cap lives on CONFIG.
    MAX_CSG_TRIANGLES: CONFIG.maxTriangles,
  };

  Vectura.Scene3D = Object.assign(Vectura.Scene3D || {}, { Boolean: api });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
