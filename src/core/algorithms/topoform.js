/**
 * topoform algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const G3 = Vectura.Geometry3D;
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const {
    TAU,
    clamp,
    finite,
    v,
    add,
    mul,
    cross,
    normalize,
    rotatePoint,
    projectPoint,
    faceNormal,
    collectEdges,
    linkSegments,
    markHidden,
    cleanPaths,
    extractCreases,
    occludeSegments,
    lambertHatch,
    resolveLight,
    applyDepthCue,
  } = G3;

  // A 3D enhancement is active only when at least one opt-in toggle is set; this
  // gate keeps the legacy path byte-identical when every control sits at its
  // default (all off). Hidden-line is "on" only for the non-backface modes.
  const hiddenLineActive = (p) => (p.hiddenLineMode || 'backface') !== 'backface';

  // Front-facing screen polygons (with mean rotated z as painter depth) used as
  // occluders for hidden-line removal/dashing. Built from the projected mesh.
  const buildOccluders = (mesh, projected, bounds, cap) => {
    const occluders = [];
    for (let i = 0; i < mesh.faces.length; i++) {
      const face = mesh.faces[i];
      const rotated = face.map((idx) => projected[idx].rotated);
      if (faceNormal(rotated).z < -0.001) continue; // back face — not an occluder
      const polygon = face.map((idx) => {
        const pr = projected[idx].projected;
        return { x: pr.x, y: pr.y };
      });
      if (polygon.some((pt) => !Number.isFinite(pt.x) || !Number.isFinite(pt.y))) continue;
      const depth = rotated.reduce((sum, pt) => sum + pt.z, 0) / (rotated.length || 1);
      occluders.push({ polygon, depth });
      if (cap && occluders.length >= cap) break;
    }
    return occluders;
  };

  // Run hidden-line occlusion over already-built paths whose meta carries a
  // straight 2-point screen edge plus per-endpoint camera z (depthA/depthB).
  // Paths that are not simple straight segments are passed through untouched.
  // Consecutive segments go to occludeSegments as one batch: each call rebuilds the occluder list and every
  // occluder's bounding box, so one call per segment cost segments x occluders of setup (5 s for a default
  // sphere in Chrome). occludeSegments emits in segment order, so batching keeps the output order.
  const occludePaths = (paths, occluders, mode, depthBias) => {
    const out = [];
    let batch = [];
    const flush = () => {
      if (!batch.length) return;
      occludeSegments(batch, occluders, { mode, depthBias }).forEach((p) => out.push(p));
      batch = [];
    };
    paths.forEach((path) => {
      if (!path || !path.meta || path.meta.straight !== true || path.length !== 2 ||
          !Number.isFinite(path.meta.depthA) || !Number.isFinite(path.meta.depthB)) {
        flush();
        out.push(path);
        return;
      }
      const meta = { ...path.meta };
      delete meta.depthA;
      delete meta.depthB;
      const seg = {
        a: { x: path[0].x, y: path[0].y, z: path.meta.depthA },
        b: { x: path[1].x, y: path[1].y, z: path.meta.depthB },
        meta,
      };
      batch.push(seg);
    });
    flush();
    return out;
  };

  // Tessellation (grid/box meshing, pole welding) and the per-mode builder core
  // moved verbatim to Scene3D.Mesh; the samplers live in Scene3D.Charts. Param
  // resolution and the STL/importedMesh branch stay here: topoform hands the
  // resolved mode + sizes to Mesh.createTopoformMesh, which welds the raw grid
  // (UV pole de-fan + box edge sharing). An imported STL mesh is left as-is.
  const createPrimitiveMesh = (p, detail) => {
    const mode = p.sourceMode || 'sphere';
    // Mesh size is driven solely by primitiveScaleX/Y/Z (defaulted in
    // ALGO_DEFAULTS). The legacy `artworkSize` fallback was removed (audit D2):
    // it was inert and duplicated primitiveScale. The numeric fallback (63 =
    // 150 * 0.42) preserves identical behaviour if a scale is ever absent.
    const sx = Math.max(1, finite(p.scaleX3d ?? p.primitiveScaleX, 63));
    const sy = Math.max(1, finite(p.scaleY3d ?? p.primitiveScaleY, 63));
    const sz = Math.max(1, finite(p.scaleZ3d ?? p.primitiveScaleZ, 63));
    if (mode === 'stlMesh') {
      const mesh = p.importedMesh;
      if (!mesh || !Array.isArray(mesh.vertices) || !mesh.vertices.length || !Array.isArray(mesh.faces)) {
        return { vertices: [], faces: [] };
      }
      return {
        vertices: mesh.vertices.map((vt) => v(finite(vt.x) * sx, finite(vt.y) * sy, finite(vt.z) * sz)),
        faces: mesh.faces,
      };
    }
    return Vectura.Scene3D.Mesh.createTopoformMesh(mode, { sx, sy, sz }, detail);
  };

  // Mesh modifier stack (Scene3D.Mesh.applyModifiers). Returns the input mesh untouched when the stack is empty,
  // absent or fully disabled, so the legacy path stays byte-identical. The layer `seed` param feeds the noise.
  const buildMesh = (p, detail) => {
    const mesh = createPrimitiveMesh(p, detail);
    const M = Vectura.Scene3D && Vectura.Scene3D.Mesh;
    if (!M || typeof M.hasActiveModifiers !== 'function' || !M.hasActiveModifiers(p.meshModifiers)) return mesh;
    // Noise source for Noise Displace: its own `noises` when non-empty (Scene3D hosts), else the layer Noise Rack.
    const rack = Array.isArray(p.noises) && p.noises.length ? p.noises : null;
    const stack = rack
      ? p.meshModifiers.map((m) => (m && m.type === 'displace' && !(Array.isArray(m.noises) && m.noises.length)
        ? { ...m, noises: rack }
        : m))
      : p.meshModifiers;
    return M.applyModifiers(mesh, stack, { seed: finite(p.seed, 0) });
  };

  // Ring Lines draws the parametric grid iso-lines, so it needs a grid primitive. Box and STL meshes have none
  // and fall back to Contours.
  const ringsActive = (mesh, p) => p.renderMode === 'rings' && Boolean(mesh.grid && mesh.gridRemap);

  // Ring Lines under hidden-line remove/dash arrive as one 2-point path per visible piece of every grid segment.
  // Join the consecutive pieces of one ring (same family, index and dash state) into a single polyline, and close a
  // ring whose first and last pieces meet, so a plotter lifts the pen once per visible run, not once per segment.
  const chainRingRuns = (paths) => {
    const sameRing = (a, b) => a && b && a.meta && b.meta && a.meta.ring && b.meta.ring
      && a.meta.ringFamily === b.meta.ringFamily && a.meta.ringIndex === b.meta.ringIndex
      && Boolean(a.meta.hiddenLine) === Boolean(b.meta.hiddenLine);
    const meets = (a, b) => Math.hypot(a[a.length - 1].x - b[0].x, a[a.length - 1].y - b[0].y) < 1e-6;
    const out = [];
    let groupStart = 0;
    const closeGroup = () => {
      const first = out[groupStart];
      const last = out[out.length - 1];
      if (out.length - groupStart > 1 && sameRing(first, last) && meets(last, first)) {
        last.push(...first.slice(1));
        out.splice(groupStart, 1);
      }
    };
    paths.forEach((path) => {
      const prev = out[out.length - 1];
      if (path && path.meta && path.meta.ring && out.length > groupStart && sameRing(prev, path)) {
        if (meets(prev, path)) { prev.push(...path.slice(1)); return; }
        out.push(path); return;
      }
      if (out.length > groupStart) closeGroup();
      out.push(path);
      groupStart = out.length - 1;
    });
    if (out.length > groupStart) closeGroup();
    return out;
  };

  const project3 = (pt, p, bounds) => {
    const rotated = rotatePoint(pt, { yaw: finite(p.yaw, -28), pitch: finite(p.pitch, 34), roll: finite(p.roll, 0) });
    return {
      rotated,
      projected: projectPoint(rotated, { centerX: bounds.width / 2, centerY: bounds.height / 2, scale: 1, ...G3.resolveProjection(p) }),
    };
  };

  // In contour mode the plane controls (planeRotate/planeTilt) pre-rotate the
  // mesh before the depth slicer cuts it (see buildContours), so the whole
  // rendered form is plane-oriented. Overlays that must wrap that form — the
  // silhouette and the creases — have to be built from the SAME pre-rotated
  // vertices, or they float off the tilted contours. Wireframe/triangleMesh
  // modes ignore the plane controls entirely, so their overlays stay pinned to
  // the raw mesh. Returns the vertex set the displayed geometry is built from.
  const planeOrientedVertices = (mesh, p) => {
    const mode = p.renderMode || 'contours';
    if (mode === 'wireframe' || mode === 'triangleMesh' || ringsActive(mesh, p)) return mesh.vertices;
    const yaw = finite(p.planeRotate, 0);
    const pitch = finite(p.planeTilt, 0);
    if (yaw === 0 && pitch === 0) return mesh.vertices;
    return mesh.vertices.map((pt) => rotatePoint(pt, { yaw, pitch }));
  };

  const trianglePlaneSegment = (tri, z) => {
    const pts = [];
    for (let i = 0; i < 3; i++) {
      const a = tri[i];
      const b = tri[(i + 1) % 3];
      const da = a.z - z;
      const db = b.z - z;
      if (Math.abs(da) < 1e-6) pts.push(a);
      if (da * db < 0) {
        const t = Math.abs(da) / (Math.abs(da) + Math.abs(db));
        pts.push(v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, z));
      }
    }
    if (pts.length < 2) return null;
    return [pts[0], pts[1]];
  };

  // A UV pole (welded grid-row collapse) becomes one high-valence vertex shared
  // by a whole ring of cap triangles. Every meridian edge of that ring runs to
  // the pole, so the wireframe paints a radial fan of tiny spokes — the camera-
  // facing pole reads as an "asterisk/star" instead of clean nested rings. Flag
  // vertices whose incident-face count far exceeds the regular grid valence (~6)
  // as poles; the wireframe then suppresses only the SHORT screen spokes incident
  // on them (preserving the circumferential ring edges and all non-pole geometry).
  const POLE_VALENCE = 8;
  // Only SMOOTH UV poles (the sphere family + capsule hemispheres) get de-fanned:
  // there the converging spokes are a tessellation artifact, not a feature. A
  // SHARP apex (cone tip, pyramid point) is also a high-valence vertex, but its
  // spokes are genuine silhouette-defining edges, so those primitives are excluded
  // and their tips are never thinned.
  const SMOOTH_POLE_SOURCES = new Set(['sphere', 'ellipsoid', 'superellipsoid', 'capsule']);
  const findPoleVertices = (mesh) => {
    const valence = new Array(mesh.vertices.length).fill(0);
    mesh.faces.forEach((face) => face.forEach((idx) => { valence[idx]++; }));
    const poles = new Set();
    for (let i = 0; i < valence.length; i++) if (valence[i] >= POLE_VALENCE) poles.add(i);
    return poles;
  };

  const buildWireframe = (mesh, p, bounds, flags = {}) => {
    const projected = mesh.vertices.map((pt) => project3(pt, p, bounds));
    const faceFront = mesh.faces.map((face) => {
      const pts = face.map((idx) => projected[idx].rotated);
      return faceNormal(pts).z >= -0.001;
    });
    const full = (p.contourVisibility || 'visibleOnly') === 'fullContour';
    const poles = SMOOTH_POLE_SOURCES.has(p.sourceMode) ? findPoleVertices(mesh) : new Set();
    // Screen-space spoke threshold scales with the projected mesh extent so it is
    // resolution/scale-independent. At 4% of the projected diagonal it drops the
    // short foreshortened spokes that form the dense camera-facing "asterisk" at
    // higher detail, while a coarse mesh's pole (e.g. an 8-spoke sphere at detail
    // 8, whose spokes read at full length) stays intact — so the pole never
    // becomes a hole. Sharp apexes are already excluded by SMOOTH_POLE_SOURCES.
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    if (poles.size) {
      projected.forEach((pr) => {
        const q = pr.projected;
        if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return;
        if (q.x < minX) minX = q.x;
        if (q.x > maxX) maxX = q.x;
        if (q.y < minY) minY = q.y;
        if (q.y > maxY) maxY = q.y;
      });
    }
    const spokeThreshold = poles.size ? Math.hypot(maxX - minX, maxY - minY) * 0.04 : 0;
    const paths = [];
    collectEdges(mesh.faces).forEach((edge) => {
      const front = edge.faces.some((idx) => faceFront[idx]);
      if (!front && !full) return;
      const pa = projected[edge.a].projected;
      const pb = projected[edge.b].projected;
      // De-fan: drop a short spoke incident on a pole vertex.
      if (spokeThreshold > 0 && (poles.has(edge.a) || poles.has(edge.b))) {
        if (Math.hypot(pb.x - pa.x, pb.y - pa.y) < spokeThreshold) return;
      }
      const path = [pa, pb].map((pt) => ({ x: pt.x, y: pt.y }));
      path.meta = { algorithm: 'topoform', straight: true, meshEdge: true };
      const za = projected[edge.a].rotated.z;
      const zb = projected[edge.b].rotated.z;
      if (flags.depthCue) path.meta.depth = (za + zb) / 2;
      if (flags.occlude) { path.meta.depthA = za; path.meta.depthB = zb; }
      if (!front) markHidden(path);
      paths.push(path);
    });
    return paths;
  };

  // A depth-slice plane that grazes a single triangle almost exactly at a vertex
  // yields a 2-point segment whose endpoints fall inside the linkSegments rounding
  // cell (3-decimal / 1e-3 grid), so it never joins a contour ring and survives
  // cleanPath's 1e-6 dedupe — the canvas then paints it as a stray dot (stroke
  // width + round caps) despite ~0.0004-unit extent. Drop any path whose extent
  // is a negligible fraction of the whole drawing (resolution/scale-independent;
  // real fragments sit ~100x above this floor).
  const dropDegeneratePaths = (paths) => {
    if (!Array.isArray(paths) || paths.length === 0) return paths;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    const extents = paths.map((path) => {
      let aX = Infinity; let aY = Infinity; let bX = -Infinity; let bY = -Infinity;
      for (let i = 0; i < path.length; i++) {
        const pt = path[i];
        if (pt.x < aX) aX = pt.x;
        if (pt.x > bX) bX = pt.x;
        if (pt.y < aY) aY = pt.y;
        if (pt.y > bY) bY = pt.y;
      }
      if (aX < minX) minX = aX;
      if (bX > maxX) maxX = bX;
      if (aY < minY) minY = aY;
      if (bY > maxY) maxY = bY;
      return Math.hypot(bX - aX, bY - aY);
    });
    const overall = Math.hypot(maxX - minX, maxY - minY);
    if (!(overall > 0)) return paths;
    const minExtent = overall * 1e-4;
    return paths.filter((_, i) => extents[i] >= minExtent);
  };

  const buildContours = (mesh, p, bounds, flags = {}) => {
    const planeVertices = mesh.vertices.map((pt) => rotatePoint(pt, {
      yaw: finite(p.planeRotate, 0),
      pitch: finite(p.planeTilt, 0),
    }));
    let minZ = Infinity;
    let maxZ = -Infinity;
    planeVertices.forEach((pt) => {
      minZ = Math.min(minZ, pt.z);
      maxZ = Math.max(maxZ, pt.z);
    });
    const count = Math.max(2, Math.round(clamp(finite(p.lineCount, 26), 2, 120)));
    const full = (p.contourVisibility || 'visibleOnly') === 'fullContour';
    const stampDepth = flags.depthCue || flags.occlude;
    const paths = [];
    for (let level = 1; level <= count; level++) {
      const z = minZ + (level / (count + 1)) * (maxZ - minZ || 1);
      const visibleSegments = [];
      const hiddenSegments = [];
      // Parallel array of mean rotated camera-z per slice segment, only when a
      // depth-aware enhancement needs it (keeps the legacy path allocation-free).
      const visibleDepths = stampDepth ? [] : null;
      const hiddenDepths = stampDepth ? [] : null;
      mesh.faces.forEach((face) => {
        const tri = face.map((idx) => planeVertices[idx]);
        const seg = trianglePlaneSegment(tri, z);
        if (!seg) return;
        const rotatedTri = tri.map((pt) => rotatePoint(pt, { yaw: finite(p.yaw, -28), pitch: finite(p.pitch, 34), roll: finite(p.roll, 0) }));
        const front = faceNormal(rotatedTri).z >= -0.001;
        if (!front && !full) return;
        const projectedSeg = seg.map((pt) => project3(pt, p, bounds));
        const projected = projectedSeg.map((pr) => pr.projected);
        if (flags.occlude) {
          // Carry per-endpoint camera z on the slice segment for occlusion.
          projected.za = projectedSeg[0].rotated.z;
          projected.zb = projectedSeg[1].rotated.z;
        }
        (front ? visibleSegments : hiddenSegments).push(projected);
        if (stampDepth) {
          const meanZ = (projectedSeg[0].rotated.z + projectedSeg[1].rotated.z) / 2;
          (front ? visibleDepths : hiddenDepths).push(meanZ);
        }
      });
      if (flags.occlude) {
        // Hidden-line mode: emit raw, occludable 2-point slice segments (with
        // per-endpoint camera z) instead of linked+smoothed polylines, so the
        // painter occluder can split them where front faces hide them.
        const emitRaw = (segments, depths, hidden) => {
          segments.forEach((seg, i) => {
            const path = [{ x: seg[0].x, y: seg[0].y }, { x: seg[1].x, y: seg[1].y }];
            path.meta = { algorithm: 'topoform', contour: true, straight: true };
            path.meta.depthA = seg.za;
            path.meta.depthB = seg.zb;
            if (flags.depthCue && depths && depths[i] != null) path.meta.depth = depths[i];
            if (hidden) markHidden(path);
            paths.push(path);
          });
        };
        emitRaw(visibleSegments, visibleDepths, false);
        emitRaw(hiddenSegments, hiddenDepths, true);
      } else {
        // A contour curves when the layer's Curves toggle is on OR the Contour
        // Smoothing slider is raised (smoothing implies curves for back-compat).
        // Curves-on is the master enable; Contour Smoothing controls how hard the
        // oversampled slice polyline is simplified before bezier handles are fit,
        // so the result is smooth AND lean ("optimized, elegant lines" on export).
        // Two sliders reach this: the bespoke "Contour Smoothing" (0..100) and the
        // universal Smoothing (0..1). Reading only the first meant that with
        // Curves on the universal slider did nothing — a panel with two smoothing
        // controls, one of them dead. Take whichever asks for more.
        const smoothAmt = clamp(
          Math.max(finite(p.contourSmoothing, 0), clamp(finite(p.smoothing, 0), 0, 1) * 100),
          0,
          100,
        );
        const curvesOn = p.curves === true;
        const wantBezier = curvesOn || smoothAmt > 0;
        const emit = (segments, depths, hidden) => {
          linkSegments(segments).forEach((path) => {
            path.meta = { algorithm: 'topoform', contour: true, straight: true };
            if (stampDepth && depths && depths.length) {
              // Representative depth = mean of all contributing slice midpoints.
              path.meta.depth = depths.reduce((s, d) => s + d, 0) / depths.length;
            }
            if (wantBezier) {
              // Tolerance scales with each contour's own bounding-box diagonal so it
              // adapts to artwork size: Curves-on alone trims the densest oversampling
              // (~0.4% of the diagonal); the slider drives it up to ~2.4%.
              let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
              for (let i = 0; i < path.length; i++) {
                const pt = path[i];
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY) maxY = pt.y;
              }
              const diag = Math.hypot(maxX - minX, maxY - minY) || 1;
              const tol = Math.max(curvesOn ? diag * 0.004 : 0, (smoothAmt / 100) * diag * 0.024);
              // Tension floor keeps Curves-on smooth even at smoothing 0 (else the
              // simplified anchors would join as flat, faceted chords).
              const tension = Math.min(100, 55 + smoothAmt * 0.45);
              path = G3.smoothToBezier(path, tension, { simplifyTolerance: tol });
            }
            if (hidden) markHidden(path);
            paths.push(path);
          });
        };
        emit(visibleSegments, visibleDepths, false);
        emit(hiddenSegments, hiddenDepths, true);
      }
    }
    return paths;
  };

  // Ring Lines — the iso-lines of the primitive's parametric grid, deformed by the modifier stack.
  // Grid u (columns, cols = 2 * detail) runs around the big loop, v (rows) around the tube. Family 'u' draws the
  // lines of constant u (tube cross-section rings), 'v' the lines of constant v (loops around the big circle).
  // The wrap column / row of a closed direction duplicates the first one and is skipped. A line that collapses to a
  // single welded vertex (a pole row) is skipped. Every ringStride-th line is drawn.
  const ringLines = (mesh, p) => {
    const { rows, cols } = mesh.grid;
    const remap = mesh.gridRemap;
    const stride = Math.max(1, Math.min(8, Math.round(finite(p.ringStride, 1))));
    const family = (p.ringFamily === 'v' || p.ringFamily === 'both') ? p.ringFamily : 'u';
    const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
    const distinct = (ids) => ids.filter((id, i) => i === 0 || id !== ids[i - 1]).length;
    const collect = (name, count, lineAt) => {
      const out = [];
      const first = lineAt(0);
      let index = 0;
      for (let i = 0; i <= count; i++) {
        const ids = i === 0 ? first : lineAt(i);
        if (i === count && same(ids, first)) continue; // wrap line of a closed direction
        if (distinct(ids) < 2) continue;
        if (index % stride === 0) out.push({ family: name, index, ids });
        index++;
      }
      return out;
    };
    const lines = [];
    if (family !== 'v') {
      lines.push(...collect('u', cols, (x) => {
        const ids = [];
        for (let y = 0; y <= rows; y++) ids.push(remap[y * (cols + 1) + x]);
        return ids;
      }));
    }
    if (family !== 'u') {
      lines.push(...collect('v', rows, (y) => {
        const ids = [];
        for (let x = 0; x <= cols; x++) ids.push(remap[y * (cols + 1) + x]);
        return ids;
      }));
    }
    return lines;
  };

  const buildRings = (mesh, p, bounds, flags = {}) => {
    const projected = mesh.vertices.map((pt) => project3(pt, p, bounds));
    const faceFront = mesh.faces.map((face) => faceNormal(face.map((idx) => projected[idx].rotated)).z >= -0.001);
    const full = (p.contourVisibility || 'visibleOnly') === 'fullContour';
    const nv = mesh.vertices.length;
    const edgeFaces = new Map();
    mesh.faces.forEach((face, fi) => {
      for (let i = 0; i < face.length; i++) {
        const a = face[i];
        const b = face[(i + 1) % face.length];
        const key = a < b ? a * nv + b : b * nv + a;
        const list = edgeFaces.get(key);
        if (list) list.push(fi); else edgeFaces.set(key, [fi]);
      }
    });
    const isFront = (a, b) => {
      const list = edgeFaces.get(a < b ? a * nv + b : b * nv + a);
      return list ? list.some((fi) => faceFront[fi]) : true;
    };
    const smoothAmt = clamp(Math.max(finite(p.contourSmoothing, 0), clamp(finite(p.smoothing, 0), 0, 1) * 100), 0, 100);
    const curvesOn = p.curves === true;
    const wantBezier = curvesOn || smoothAmt > 0;
    const stampDepth = flags.depthCue || flags.occlude;
    const paths = [];
    ringLines(mesh, p).forEach((line) => {
      const { ids } = line;
      const baseMeta = { algorithm: 'topoform', ring: true, ringFamily: line.family, ringIndex: line.index };
      const segs = [];
      for (let i = 0; i + 1 < ids.length; i++) {
        if (ids[i] === ids[i + 1]) continue;
        const front = isFront(ids[i], ids[i + 1]);
        if (!front && !full) { segs.push(null); continue; }
        segs.push({ a: ids[i], b: ids[i + 1], front });
      }
      if (flags.occlude) {
        // Straight, depth-carrying 2-point segments: the painter occluder splits them where front faces hide them.
        segs.forEach((seg) => {
          if (!seg) return;
          const pa = projected[seg.a];
          const pb = projected[seg.b];
          const path = [{ x: pa.projected.x, y: pa.projected.y }, { x: pb.projected.x, y: pb.projected.y }];
          path.meta = { ...baseMeta, straight: true, depthA: pa.rotated.z, depthB: pb.rotated.z };
          if (flags.depthCue) path.meta.depth = (pa.rotated.z + pb.rotated.z) / 2;
          if (!seg.front) markHidden(path);
          paths.push(path);
        });
        return;
      }
      // Backface mode: link consecutive same-visibility segments into runs.
      const runs = [];
      let cur = null;
      segs.forEach((seg) => {
        if (!seg) { cur = null; return; }
        if (!cur || cur.front !== seg.front) {
          cur = { front: seg.front, pts: [seg.a] };
          runs.push(cur);
        }
        cur.pts.push(seg.b);
      });
      const closed = ids[0] === ids[ids.length - 1];
      if (closed && runs.length > 1 && segs[0] && segs[segs.length - 1]) {
        const head = runs[0];
        const tail = runs[runs.length - 1];
        if (head.front === tail.front) {
          tail.pts = tail.pts.concat(head.pts.slice(1));
          runs.shift();
        }
      }
      runs.forEach((run) => {
        if (run.pts.length < 2) return;
        let path = run.pts.map((id) => ({ x: projected[id].projected.x, y: projected[id].projected.y }));
        if (wantBezier && path.length >= 3) {
          let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
          for (let i = 0; i < path.length; i++) {
            const pt = path[i];
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
          }
          const diag = Math.hypot(maxX - minX, maxY - minY) || 1;
          const tol = Math.max(curvesOn ? diag * 0.004 : 0, (smoothAmt / 100) * diag * 0.024);
          const tension = Math.min(100, 55 + smoothAmt * 0.45);
          path = G3.smoothToBezier(path, tension, { simplifyTolerance: tol });
        }
        path.meta = { ...baseMeta, straight: true };
        if (stampDepth) {
          path.meta.depth = run.pts.reduce((sum, id) => sum + projected[id].rotated.z, 0) / run.pts.length;
        }
        if (!run.front) markHidden(path);
        paths.push(path);
      });
    });
    return paths;
  };

  const buildSilhouette = (mesh, p, bounds, flags = {}) => {
    // Gate on the legacy outline toggle OR the new emphasizeOutline enhancement.
    const emphasize = p.emphasizeOutline === true;
    if (p.showOutline === false && !emphasize) return [];
    const projected = planeOrientedVertices(mesh, p).map((pt) => project3(pt, p, bounds));
    const faceFront = mesh.faces.map((face) => faceNormal(face.map((idx) => projected[idx].rotated)).z >= -0.001);
    const weightScale = emphasize ? Math.max(0.1, finite(p.outlineWeight, 2)) : null;
    const paths = [];
    collectEdges(mesh.faces).forEach((edge) => {
      const sides = edge.faces.map((idx) => faceFront[idx]);
      if (sides.length < 2 || sides[0] === sides[1]) return;
      const path = [projected[edge.a].projected, projected[edge.b].projected].map((pt) => ({ x: pt.x, y: pt.y }));
      path.meta = { algorithm: 'topoform', silhouette: true, straight: true };
      // #3 emphasize: stamp the outline weight so the renderer/SVG draws it heavier.
      if (weightScale != null) { path.meta.outline = true; path.meta.weightScale = weightScale; }
      if (flags.depthCue) {
        path.meta.depth = (projected[edge.a].rotated.z + projected[edge.b].rotated.z) / 2;
      }
      paths.push(path);
    });
    return paths;
  };

  // #3 — crease (feature-edge) extraction. Per-face normals are computed from the
  // rotated (camera-space) face vertices so the threshold is view-consistent.
  const buildCreases = (mesh, p, bounds, flags = {}) => {
    const projectedVerts = planeOrientedVertices(mesh, p).map((pt) => project3(pt, p, bounds));
    const projected = projectedVerts.map((pr) => ({ x: pr.projected.x, y: pr.projected.y }));
    const faceNormals = mesh.faces.map((face) => faceNormal(face.map((idx) => projectedVerts[idx].rotated)));
    const edges = collectEdges(mesh.faces);
    const paths = extractCreases(edges, faceNormals, finite(p.creaseAngle, 35), projected, {
      weightScale: Math.max(0.1, finite(p.outlineWeight, 2)),
    });
    // Map a screen point back to a vertex camera z for optional depth cueing.
    const zByKey = flags.depthCue ? new Map() : null;
    if (zByKey) {
      projectedVerts.forEach((pr) => {
        zByKey.set(`${pr.projected.x.toFixed(3)},${pr.projected.y.toFixed(3)}`, pr.rotated.z);
      });
    }
    paths.forEach((path) => {
      path.meta = { ...(path.meta || {}), algorithm: 'topoform' };
      if (zByKey && path.length === 2) {
        const za = zByKey.get(`${path[0].x.toFixed(3)},${path[0].y.toFixed(3)}`);
        const zb = zByKey.get(`${path[1].x.toFixed(3)},${path[1].y.toFixed(3)}`);
        if (Number.isFinite(za) && Number.isFinite(zb)) path.meta.depth = (za + zb) / 2;
      }
    });
    return paths;
  };

  // #5 — Lambert-shaded hatching, one pass per FRONT face. Spacing is raised and
  // the face count capped during a fast preview to keep live drags responsive.
  const buildHatching = (mesh, p, bounds, preview) => {
    const projectedVerts = mesh.vertices.map((pt) => project3(pt, p, bounds));
    const light = resolveLight(p);
    const baseSpacing = Math.max(1, finite(p.hatchSpacing, 6) * (preview ? 2 : 1));
    const angleDeg = finite(p.hatchAngle, 45);
    const crossHatch = p.crossHatch === true;
    const maxFaces = preview ? G3.previewCap(bounds, 600) : 4000;
    const paths = [];
    let faceCount = 0;
    for (let i = 0; i < mesh.faces.length; i++) {
      if (faceCount >= maxFaces) break;
      const face = mesh.faces[i];
      const rotated = face.map((idx) => projectedVerts[idx].rotated);
      const normal = faceNormal(rotated);
      if (normal.z < -0.001) continue; // hatch only front faces
      const polygon = face.map((idx) => {
        const pr = projectedVerts[idx].projected;
        return { x: pr.x, y: pr.y };
      });
      if (polygon.some((pt) => !Number.isFinite(pt.x) || !Number.isFinite(pt.y))) continue;
      const segments = lambertHatch(normal, light, polygon, { baseSpacing, angleDeg, crossHatch });
      segments.forEach((seg) => {
        seg.meta = { ...(seg.meta || {}), algorithm: 'topoform' };
        paths.push(seg);
      });
      faceCount++;
    }
    return paths;
  };

  // Specular highlight — a small filled dot at the point where the LIGHT reflects
  // toward the camera (a true specular spot), NOT at the geometric pole. Position
  // is driven by the light direction (`lightAzimuth`/`lightElevation`): the
  // half-vector H = normalize(L + V) (V = camera, +z) defines the ideal mirror
  // normal, and the highlight sits on the surface vertex whose camera-space normal
  // is most aligned with H — so it moves over the shape as the light or the view
  // changes. `specularSize` (0–100) scales the dot. Drawn only when the spot faces
  // the camera; returns [] when off-screen, behind, or size 0.
  const buildSpecularHighlight = (mesh, p, bounds) => {
    const size = clamp(finite(p.specularSize, 35), 0, 100);
    if (size <= 0 || !mesh.vertices.length) return [];
    const light = resolveLight(p);
    // Half-vector between the light and the view direction (camera looks down +z
    // here — front faces have normal.z >= ~0). Its surface point is the mirror spot.
    const half = normalize(v(light.x, light.y, light.z + 1));
    const projected = mesh.vertices.map((pt) => project3(pt, p, bounds));
    let bestDot = -Infinity;
    let bestIdx = -1;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (let i = 0; i < projected.length; i++) {
      const r = projected[i].rotated;
      // Outward normal ≈ the (centred) vertex direction in camera space.
      const n = normalize(r);
      const d = n.x * half.x + n.y * half.y + n.z * half.z;
      if (d > bestDot) { bestDot = d; bestIdx = i; }
      const q = projected[i].projected;
      if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
      if (q.x < minX) minX = q.x;
      if (q.x > maxX) maxX = q.x;
      if (q.y < minY) minY = q.y;
      if (q.y > maxY) maxY = q.y;
    }
    if (bestIdx < 0) return [];
    // The mirror spot must face the camera to be visible.
    if (normalize(projected[bestIdx].rotated).z < -0.05) return [];
    const c = projected[bestIdx].projected;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return [];
    const diag = Math.hypot(maxX - minX, maxY - minY) || 1;
    const radius = Math.max(0.8, diag * (size / 100) * 0.06); // scalable dot
    const dot = G3.circlePath(c.x, c.y, radius, 28, { algorithm: 'topoform', specular: true, fill: true });
    return [dot];
  };

  window.Vectura.AlgorithmRegistry.topoform = {
    generate: (params = {}, rng, noise, bounds = {}) => {
      const p = params || {};
      const preview = Boolean(p.fastPreview || bounds.fastPreview);
      const simplify = clamp(finite(p.simplifyMesh, 0), 0, 1);
      const rawDetail = clamp(finite(p.primitiveDetail, 18), 4, preview ? G3.previewCap(bounds, 100) : 100);
      const detail = Math.max(4, Math.round(rawDetail * (1 - simplify * 0.65)));
      const mesh = buildMesh(p, detail);

      // Test-only mesh probe: when Vectura.__captureMesh is set, expose the
      // built primitive mesh so unit tests can assert vertex/face winding
      // without reaching into this IIFE. Inert in production (flag never set).
      if (Vectura.__captureMesh) Vectura.__lastMesh = mesh;

      // Scene lighting master gate (default OFF). When NOT explicitly true, all
      // LIGHT-derived output is suppressed: hatching (Lambert tonal fill) and
      // depth cueing (its dash modulation is a lighting/shading effect, not
      // visibility). Pure-geometry output — contours, wireframe, silhouette,
      // creases, outline emphasis — is unaffected, and hidden-line occlusion
      // (hiddenLineMode) is VISIBILITY, not lighting, so it stays gated only by
      // its own control. Since hatch + depthCue already default off, the default
      // render stays byte-identical with this gate present.
      const lightingOn = p.sceneLighting === true;

      // Resolve the opt-in 3D enhancement toggles (all default OFF → legacy path).
      const depthCueOn = lightingOn && (p.depthCue || 'off') !== 'off';
      const occludeOn = hiddenLineActive(p);
      const flags = { depthCue: depthCueOn, occlude: occludeOn };

      let paths = [];
      const mode = p.renderMode || 'contours';
      if (mode === 'wireframe' || mode === 'triangleMesh') paths = buildWireframe(mesh, p, bounds, flags);
      else if (ringsActive(mesh, p)) paths = buildRings(mesh, p, bounds, flags);
      else paths = buildContours(mesh, p, bounds, flags);

      // #4 hidden-line: occlude the (straight, depth-carrying) wireframe/contour
      // segments against the front-facing screen polygons. 'dash' marks hidden
      // runs; anything else ('remove') drops them.
      if (occludeOn) {
        const occCap = preview ? G3.previewCap(bounds, 1200) : 0;
        const occluders = buildOccluders(mesh, mesh.vertices.map((pt) => project3(pt, p, bounds)), bounds, occCap);
        const occMode = (p.hiddenLineMode === 'dash') ? 'dash' : 'remove';
        paths = occludePaths(paths, occluders, occMode, finite(p.depthBias, 0.5));
        if (ringsActive(mesh, p)) paths = chainRingRuns(paths);
      }

      paths.push(...buildSilhouette(mesh, p, bounds, flags));

      // #3 creases — feature edges sharper than creaseAngle.
      if (p.showCreases === true) paths.push(...buildCreases(mesh, p, bounds, flags));

      // #5 hatching — Lambert tonal fill on front faces. Lighting-derived, so
      // gated behind the scene-lighting master switch.
      if (lightingOn && p.hatchEnable === true) paths.push(...buildHatching(mesh, p, bounds, preview));

      // #2 depth cue — stamp dash density by per-path camera depth (no-op when off,
      // skips hidden-line paths). Runs once, just before the final cleanup.
      // Lighting-derived shading effect → only when scene lighting is on.
      if (lightingOn) applyDepthCue(paths, p);

      // Specular Highlight (opt-in): a light-positioned mirror dot. Drawn before
      // the cleanup; its bbox is well above the degenerate floor, so it survives.
      if (p.specularHighlight === true) paths.push(...buildSpecularHighlight(mesh, p, bounds));
      return dropDegeneratePaths(cleanPaths(paths));
    },
    // Convert-to-Scene (I1) — the fully-built index mesh a bake needs. Mirrors
    // generate()'s mesh build (createPrimitiveMesh at the standalone detail), so
    // a converted topoform matches its wireframe/triangleMesh render. `contours`
    // also bakes this surface mesh (CtS I5): the caller styles the child with the
    // `contourSlice` mapper, and the compositor cuts the surface into depth-slice
    // cross-sections — so every mode bakes the same surface mesh.
    bakeMesh: (params = {}) => {
      const p = params || {};
      const simplify = clamp(finite(p.simplifyMesh, 0), 0, 1);
      const rawDetail = clamp(finite(p.primitiveDetail, 18), 4, 100);
      const detail = Math.max(4, Math.round(rawDetail * (1 - simplify * 0.65)));
      const mesh = buildMesh(p, detail);
      return {
        vertices: (mesh.vertices || []).map((pt) => ({ x: pt.x, y: pt.y, z: pt.z })),
        faces: (mesh.faces || []).map((f) => f.slice()),
      };
    },
    formula: () => 'Primitive mesh sliced by depth planes or drawn as a projected wireframe.',
    occludePaths, // exposed for the hidden-line batching regression test
  };
})();
