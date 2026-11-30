/**
 * polyhedron algorithm definition.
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
    sub,
    mul,
    dot,
    cross,
    normalize,
    rotatePoint,
    projectPoint,
    faceNormal,
    collectEdges,
    circlePath,
    closePath,
    markHidden,
    cleanPaths,
  } = G3;

  // Solid-mesh construction (regularRing, mesh helpers, platonic / geodesic /
  // dual builders, createSolidMesh) moved verbatim to Scene3D.Mesh. The vertex /
  // per-face deformers (applyVertexEffects / renderedFace) + the bake pipeline
  // (applyPolyhedronDeformers) ALSO live in Scene3D.Mesh now (Convert-to-Scene
  // I2), so the standalone algo and the scene compositor share ONE
  // implementation.
  const {
    createSolidMesh,
    applyVertexEffects,
    renderedFace,
    applyPolyhedronDeformers,
  } = Vectura.Scene3D.Mesh;

  // Shared view Euler angles: rotate = yaw, tilt = pitch, roll = image-plane
  // spin (Rotate Z). Every rotatePoint call must go through this so all render
  // passes (faces, edges, silhouette, creases, vertex markers) agree.
  const viewAngles = (p) => ({ yaw: finite(p.rotate, -18), pitch: finite(p.tilt, 28), roll: finite(p.roll, 0) });

  const projectFace = (facePts, p, bounds) => {
    const view = viewAngles(p);
    const rotated = facePts.map((pt) => rotatePoint(pt, view));
    const normal = faceNormal(rotated);
    const projected = rotated.map((pt) => projectPoint(pt, { centerX: bounds.width / 2, centerY: bounds.height / 2, scale: 1, ...G3.resolveProjection(p) }));
    const depth = rotated.reduce((sum, pt) => sum + pt.z, 0) / Math.max(1, rotated.length);
    return { rotated, projected, normal, front: normal.z >= -0.001, depth };
  };

  // Rotate + project every base mesh vertex once through the shared view. Used by
  // the silhouette / crease / hidden-line enhancements, which need the canonical
  // (un-exploded) topology where faces share vertices — renderedFace's
  // explode/extrude/shard offsets break that sharing per-face. Returns a parallel
  // array of { screen:{x,y}, z } so callers can read screen position + camera z.
  const projectMeshVertices = (vertices, p, bounds) =>
    vertices.map((pt) => {
      const rotated = rotatePoint(pt, viewAngles(p));
      const screen = projectPoint(rotated, { centerX: bounds.width / 2, centerY: bounds.height / 2, scale: 1, ...G3.resolveProjection(p) });
      return { screen, z: rotated.z };
    });

  const pushPath = (paths, pts, visible, p, meta = {}) => {
    if (!visible && (p.faceOpacityMode === 'opaque' || p.surfaceMode === 'front')) return;
    const path = pts.map((pt) => ({ x: pt.x, y: pt.y }));
    path.meta = { algorithm: 'polyhedron', straight: true, ...meta };
    if (!visible) markHidden(path);
    paths.push(path);
  };

  const pointDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  const distanceToSegment = (point, start, end) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-9) return pointDistance(point, start);
    const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lenSq, 0, 1);
    return pointDistance(point, { x: start.x + dx * t, y: start.y + dy * t });
  };

  const distanceToPolygonEdge = (point, polygon) => {
    let min = Infinity;
    for (let i = 0; i < polygon.length; i++) {
      min = Math.min(min, distanceToSegment(point, polygon[i], polygon[(i + 1) % polygon.length]));
    }
    return min;
  };

  const pointInPolygon = (point, polygon) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i];
      const b = polygon[j];
      const intersects = ((a.y > point.y) !== (b.y > point.y))
        && (point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || 1e-9) + a.x);
      if (intersects) inside = !inside;
    }
    return inside;
  };

  function buildVertexMarkers(faceRecords, p) {
    const radius = Math.max(0.2, finite(p.vertexSize, 4.2));
    const ringCount = Math.max(1, Math.round(finite(p.vertexRings, 1)));
    const maskEnabled = p.vertexOcclusionMode === 'occlude';
    const fronts = faceRecords.filter(face => face.front);
    const visibleFaces = p.surfaceMode === 'all' ? faceRecords : fronts;
    const candidates = [];
    // Merge projected copies within a fraction of a marker. Leave room at
    // face edges where an incident vertex may project onto the outline.
    const coincidentDistance = Math.min(0.75, radius / 5);
    const faceEdgeClearance = radius / 6;

    for (const face of visibleFaces) {
      face.projected.forEach((point, index) => {
        const z = finite(face.rotated?.[index]?.z, finite(point.z, face.depth));
        const candidate = { point, z, front: face.front };
        const duplicate = candidates.findIndex(entry =>
          pointDistance(point, entry.point) <= coincidentDistance
        );
        if (duplicate < 0) {
          candidates.push(candidate);
        } else {
          const current = candidates[duplicate];
          const depthTolerance = Number.EPSILON * 16 * Math.max(1, Math.abs(z), Math.abs(current.z));
          if (z > current.z + depthTolerance ||
              (Math.abs(z - current.z) <= depthTolerance && face.front && !current.front)) {
            candidates[duplicate] = candidate;
          }
        }
      });
    }

    const loops = [];
    const masks = [];
    const testOcclusion = maskEnabled || p.faceOpacityMode === 'opaque';
    for (const [vertex, { point, z, front }] of candidates.entries()) {
      if (testOcclusion && fronts.some(face => {
        const depthTolerance = Number.EPSILON * 16 * Math.max(1, Math.abs(z), Math.abs(face.depth));
        return face.depth > z + depthTolerance &&
          pointInPolygon(point, face.projected) &&
          distanceToPolygonEdge(point, face.projected) > faceEdgeClearance;
      })) continue;

      const gap = radius / Math.max(ringCount, 15 / 4);
      for (let ring = 0; ring < ringCount; ring++) {
        const path = circlePath(point.x, point.y, radius - ring * gap, 18, {
          algorithm: 'polyhedron',
          vertex,
          closed: true,
          straight: true
        });
        if (!front && p.faceOpacityMode !== 'opaque') markHidden(path);
        loops.push(path);
      }
      if (maskEnabled) {
        masks.push({ center: { x: point.x, y: point.y }, radius: radius + radius / 12 });
      }
    }
    return { loops, masks };
  }

  function clipPathsByCircleMasks(paths, masks) {
    if (!masks.length) return paths;

    const result = [];
    for (const path of paths) {
      const fragments = [];
      let fragment = [];
      let clipped = false;
      const flush = () => {
        if (fragment.length > 1) fragments.push(fragment);
        fragment = [];
      };

      for (let index = 1; index < path.length; index++) {
        const start = path[index - 1];
        const end = path[index];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;

        const unitX = dx / length;
        const unitY = dy / length;
        const intervals = [];
        for (const { center, radius } of masks) {
          if (!(radius > 0) || !Number.isFinite(radius)) continue;
          const offsetX = center.x - start.x;
          const offsetY = center.y - start.y;
          const along = offsetX * unitX + offsetY * unitY;
          if (along <= -radius || along >= length + radius) continue;
          const across = Math.abs(offsetX * unitY - offsetY * unitX);
          const tangentTolerance = Number.EPSILON * 16 * Math.max(radius, Math.abs(offsetX), Math.abs(offsetY));
          if (radius - across <= tangentTolerance) continue;
          const halfWidth = Math.sqrt(radius - across) * Math.sqrt(radius + across);
          const left = Math.max(0, along - halfWidth);
          const right = Math.min(length, along + halfWidth);
          if (right - left > tangentTolerance) intervals.push([left, right]);
        }

        const endpointTolerance = Number.EPSILON * 16 * length;
        const pointAt = distance => {
          if (distance <= endpointTolerance) return start;
          if (length - distance <= endpointTolerance) return end;
          const point = { x: start.x + distance * unitX, y: start.y + distance * unitY };
          if (Number.isFinite(start.z) && Number.isFinite(end.z)) {
            point.z = start.z + (end.z - start.z) * (distance / length);
          }
          return point;
        };
        const append = (first, last) => {
          if (last - first <= endpointTolerance) return;
          if (!fragment.length) fragment.push(pointAt(first));
          fragment.push(pointAt(last));
        };

        let cursor = 0;
        intervals.sort((a, b) => a[0] - b[0]);
        for (const [left, right] of intervals) {
          if (right <= cursor) continue;
          append(cursor, left);
          flush();
          clipped = true;
          cursor = right;
        }
        append(cursor, length);
      }

      if (!clipped) {
        result.push(path);
        continue;
      }

      flush();
      for (const part of fragments) {
        if (path.meta) {
          part.meta = JSON.parse(JSON.stringify(path.meta));
          delete part.meta.closed;
        }
        result.push(part);
      }
    }
    return result;
  }

  window.Vectura.AlgorithmRegistry.polyhedron = {
    generate: (params = {}, rng, noise, bounds = {}) => {
      const p = params || {};
      const mesh = createSolidMesh(p);
      const vertices = mesh.vertices.map((pt) => applyVertexEffects(pt, p, mesh.bounds));
      let paths = [];
      const faceBands = Math.max(0, Math.round(clamp(finite(p.faceBands, 4), 0, 32)));
      const showFaces = p.showFaces !== false;
      const showEdges = p.showEdges !== false;
      const showVertices = p.showVertices !== false;
      // Enhancement toggles — all default OFF so generate() stays byte-identical.
      const depthCueOn = (p.depthCue || 'off') !== 'off';
      const hiddenLineOn = (p.hiddenLineMode || 'backface') !== 'backface';
      const faceRecords = mesh.faces.map((face, index) => {
        const rendered = renderedFace(mesh, vertices, face, index, p, faceBands);
        return {
          index,
          face,
          rendered,
          ...projectFace(rendered.outer, p, bounds),
          projectedBands: rendered.bands.map((band) => projectFace(band, p, bounds)),
        };
      }).sort((a, b) => a.depth - b.depth);

      if (showFaces) {
        faceRecords.forEach((record) => {
          const visible = p.surfaceMode === 'all' ? true : record.front;
          record.projectedBands.forEach((band) => {
            const loop = closePath(band.projected);
            const meta = { face: record.index, closed: true };
            if (depthCueOn) meta.depth = band.depth;
            pushPath(paths, loop, visible && record.front, p, meta);
          });
          if (!showEdges) {
            const loop = closePath(record.projected);
            const meta = { face: record.index, closed: true, outline: true };
            if (depthCueOn) meta.depth = record.depth;
            pushPath(paths, loop, visible && record.front, p, meta);
          }
        });
      }

      if (showEdges) {
        const edgeStyle = p.edgeStyle || 'dash';
        const edgeDash = edgeStyle === 'dash'
          ? [Math.max(1, finite(p.edgeSpacing, 11) * 0.45), Math.max(1, finite(p.edgeSpacing, 11) * 0.35)]
          : null;
        if (finite(p.explode, 0) || finite(p.extrude, 0) || finite(p.shard, 0)) {
          faceRecords.forEach((record) => {
            const visible = p.surfaceMode === 'all' ? true : record.front;
            for (let i = 0; i < record.projected.length; i++) {
              const a = record.projected[i];
              const b = record.projected[(i + 1) % record.projected.length];
              const meta = { edge: true, strokeDash: edgeDash };
              if (depthCueOn) meta.depth = record.depth;
              pushPath(paths, [a, b], visible && record.front, p, meta);
            }
          });
        } else if (hiddenLineOn) {
          // Enhancement #4 — screen-space painter occlusion. Replace the legacy
          // back-face cull with true hidden-line removal/dashing: occlude every
          // mesh edge against the front faces' projected polygons.
          const projVerts = projectMeshVertices(vertices, p, bounds);
          const occluders = faceRecords
            .filter((record) => record.front)
            .map((record) => ({ polygon: record.projected, depth: record.depth }));
          const segments = collectEdges(mesh.faces).map((edge) => {
            const va = projVerts[edge.a];
            const vb = projVerts[edge.b];
            return {
              a: { x: va.screen.x, y: va.screen.y, z: va.z },
              b: { x: vb.screen.x, y: vb.screen.y, z: vb.z },
              meta: depthCueOn
                ? { algorithm: 'polyhedron', straight: true, edge: true, strokeDash: edgeDash, depth: (va.z + vb.z) / 2 }
                : { algorithm: 'polyhedron', straight: true, edge: true, strokeDash: edgeDash },
            };
          });
          G3.occludeSegments(segments, occluders, { mode: p.hiddenLineMode, depthBias: finite(p.depthBias, 0.5) })
            .forEach((path) => paths.push(path));
        } else {
          collectEdges(mesh.faces).forEach((edge) => {
            const a3 = vertices[edge.a];
            const b3 = vertices[edge.b];
            const visibleFaces = edge.faces.map((idx) => faceRecords.find((record) => record.index === idx)).filter(Boolean);
            const front = visibleFaces.some((record) => record.front);
            const a = projectPoint(rotatePoint(a3, viewAngles(p)), { centerX: bounds.width / 2, centerY: bounds.height / 2, scale: 1, ...G3.resolveProjection(p) });
            const b = projectPoint(rotatePoint(b3, viewAngles(p)), { centerX: bounds.width / 2, centerY: bounds.height / 2, scale: 1, ...G3.resolveProjection(p) });
            const meta = { edge: true, strokeDash: edgeDash };
            if (depthCueOn) {
              const za = rotatePoint(a3, viewAngles(p)).z;
              const zb = rotatePoint(b3, viewAngles(p)).z;
              meta.depth = (za + zb) / 2;
            }
            pushPath(paths, [a, b], front, p, meta);
          });
        }
      }

      // Enhancement #3 — silhouette outline + feature creases. Both work off the
      // canonical (un-exploded) mesh topology so shared edges resolve correctly.
      if (p.emphasizeOutline || p.showCreases) {
        const projVerts = projectMeshVertices(vertices, p, bounds);
        const projectedScreen = projVerts.map((pv) => pv.screen);
        if (p.emphasizeOutline) {
          const faceFront = faceRecords.slice().sort((a, b) => a.index - b.index).map((record) => record.front);
          G3.extractSilhouette(mesh.faces, projectedScreen, faceFront, { weightScale: finite(p.outlineWeight, 2) })
            .forEach((path) => {
              path.meta = { algorithm: 'polyhedron', ...(path.meta || {}) };
              paths.push(path);
            });
        }
        if (p.showCreases) {
          // Per-face normals indexed by original face index (not depth-sorted).
          const faceNormals = mesh.faces.map((face) =>
            faceNormal(face.map((idx) => rotatePoint(vertices[idx], viewAngles(p)))));
          G3.extractCreases(collectEdges(mesh.faces), faceNormals, finite(p.creaseAngle, 35), projectedScreen, { weightScale: finite(p.outlineWeight, 2) })
            .forEach((path) => {
              path.meta = { algorithm: 'polyhedron', ...(path.meta || {}) };
              paths.push(path);
            });
        }
      }

      // Enhancement #5 — Lambert-shaded hatching of every visible (front) face.
      if (p.hatchEnable) {
        const lightVec = G3.resolveLight(p);
        // Spacing floor rises under a fast preview to cap line density on drag.
        const previewScale = G3.previewDetailScale(bounds);
        const baseSpacing = Math.max(1, finite(p.hatchSpacing, 6) / Math.max(0.0001, previewScale));
        faceRecords.forEach((record) => {
          if (!record.front) return;
          G3.lambertHatch(record.normal, lightVec, record.projected, {
            baseSpacing,
            angleDeg: finite(p.hatchAngle, 45),
            crossHatch: !!p.crossHatch,
          }).forEach((path) => {
            path.meta = { algorithm: 'polyhedron', ...(path.meta || {}) };
            paths.push(path);
          });
        });
      }

      if (showVertices) {
        const vertexData = buildVertexMarkers(faceRecords, p);
        paths = clipPathsByCircleMasks(paths, vertexData.masks);
        vertexData.loops.forEach((loop) => paths.push(loop));
      }

      const cleaned = cleanPaths(paths);
      // Enhancement #2 — depth cueing via dash density (no-op when depthCue off).
      G3.applyDepthCue(cleaned, p);
      return cleaned;
    },
    // Convert-to-Scene (I1) — the fully-built, DEFORMED index mesh a bake needs.
    // Vertex-level deformers (expand/twist via applyVertexEffects) map cleanly
    // onto the shared vertices; per-face deformers (explode/extrude/shard, which
    // break vertex sharing) bake each face as its OWN polygon so an exploded
    // solid converts faithfully. bulge/faceBands are interior line-art only (no
    // effect on the outer face polygon), so they never trigger the per-face split.
    bakeMesh: (params = {}) => {
      const p = params || {};
      const base = createSolidMesh(p);
      if (!Array.isArray(base.vertices) || !base.vertices.length
        || !Array.isArray(base.faces) || !base.faces.length) return { vertices: [], faces: [] };
      // Shared deformer bake (Scene3D.Mesh) — the SAME pipeline a converted LIVE
      // solid re-evaluates through the compositor, so a baked STL/importedMesh
      // fallback and a live solid stay geometrically identical.
      const deformed = applyPolyhedronDeformers(base, p);
      return {
        vertices: deformed.vertices.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z })),
        faces: deformed.faces.map((f) => f.slice()),
      };
    },
    formula: () => 'Polyhedral faces projected with face-normal visibility and dashed hidden paths.',
  };
})();
