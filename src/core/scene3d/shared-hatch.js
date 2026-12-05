/**
 * Scene3D.SharedHatch (w4-scene3d) — the shared-screen hatch fill law.
 *
 * One screen-space hatch lattice (one angle, one spacing, anchored at the page origin) is masked by face class and cast
 * shadow. Faces and shadow therefore share one hatch family, and the classes differ only by how many lattice lines they
 * keep (every 1st, 2nd, 3rd ... line) and, optionally, by an angle offset or a pen. This is the same idea the Isometric
 * Voxel Field generator uses in 2D ("Shared Screen Hatch"), applied to Scene3D meshes.
 *
 * Classes (face tone comes from the reading map's Light channel, so darker faces keep more lines):
 *   lit     faces turned toward the light      shade   faces in between      dark   faces turned away from the light
 *   shadow  the cast shadow on the ground
 *
 * A pure post-step on the finished ink, like the reading map: it never recomputes the scene. Off or absent, nothing runs.
 * The law replaces the visible fill lines and the cast-shadow lines; outlines, creases, the ground and hidden fill stay.
 * DOM-free. Registers `Vectura.Scene3D.SharedHatch`.
 */
(function registerScene3DSharedHatch() {
  'use strict';

  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});
  const Scene3D = (Vectura.Scene3D = Vectura.Scene3D || {});

  const CLASSES = Object.freeze([
    { id: 'lit', label: 'Lit faces', every: 3 },
    { id: 'shade', label: 'Mid-tone faces', every: 2 },
    { id: 'dark', label: 'Faces turned from the light', every: 1 },
    { id: 'shadow', label: 'Cast shadow', every: 1 },
  ]);
  const CLASS_IDS = CLASSES.map((c) => c.id);
  const EVERY_MAX = 6; // 0 = the class draws nothing
  const SPACING_MIN = 0.4;
  const SPACING_MAX = 12;
  const LIT_BELOW = 1 / 3; // face darkness (0 lit .. 1 dark) class edges
  const SHADE_BELOW = 2 / 3;
  const STEP = 0.5; // mm between class samples along a line
  const MAX_LINES = 4000; // per class: a finer spacing than this is raised, with a notice

  const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

  // null when the scene has no enabled shared hatch.
  const normalize = (raw) => {
    if (!isObject(raw) || raw.enabled !== true) return null;
    const src = isObject(raw.classes) ? raw.classes : {};
    const classes = {};
    CLASSES.forEach((c) => {
      const one = isObject(src[c.id]) ? src[c.id] : {};
      classes[c.id] = {
        every: Math.round(clamp(finite(one.every, c.every), 0, EVERY_MAX)),
        angle: clamp(finite(one.angle, 0), -90, 90), // offset from the shared angle (0 = the shared family)
        pen: typeof one.pen === 'string' && one.pen ? one.pen : null,
      };
    });
    return {
      angle: clamp(finite(raw.angle, 45), -180, 180),
      spacing: clamp(finite(raw.spacing, 2), SPACING_MIN, SPACING_MAX),
      classes,
    };
  };

  const classOfDarkness = (d) => (d < LIT_BELOW ? 'lit' : d < SHADE_BELOW ? 'shade' : 'dark');

  const inRing = (ring, x, y) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i]; const b = ring[j];
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };

  // The cast-shadow regions (outer rings) read from the shadow ink's own picking polygons.
  const shadowRings = (paths, familyOf) => {
    const seen = new Set();
    const rings = [];
    (paths || []).forEach((p) => {
      if (!Array.isArray(p) || familyOf(p) !== 'shadow') return;
      const poly = p.meta && p.meta.sceneTarget && p.meta.sceneTarget.pickPolygon;
      if (!Array.isArray(poly) || poly.length < 3) return;
      const k = `${poly.length}|${poly[0].x.toFixed(2)}|${poly[0].y.toFixed(2)}|${poly[1].x.toFixed(2)}|${poly[1].y.toFixed(2)}`;
      if (seen.has(k)) return;
      seen.add(k);
      rings.push(poly);
    });
    return rings;
  };

  // The class under a page point: a face (by tone) wins over the shadow; null = nothing to hatch there.
  const makeClassAt = (field, rings) => (x, y) => {
    const d = field ? field.at(x, y) : NaN;
    if (!Number.isNaN(d)) return classOfDarkness(d);
    for (let i = 0; i < rings.length; i += 1) if (inRing(rings[i], x, y)) return 'shadow';
    return null;
  };

  // Lattice geometry at one angle: unit direction d, unit normal n, line index range, and the span along d.
  const lattice = (angleDeg, spacing, W, H) => {
    const a = (angleDeg * Math.PI) / 180;
    const d = { x: Math.cos(a), y: Math.sin(a) };
    const n = { x: -d.y, y: d.x };
    const corners = [[0, 0], [W, 0], [0, H], [W, H]];
    const pn = corners.map(([x, y]) => x * n.x + y * n.y);
    const pd = corners.map(([x, y]) => x * d.x + y * d.y);
    return {
      d, n,
      k0: Math.ceil(Math.min(...pn) / spacing), k1: Math.floor(Math.max(...pn) / spacing),
      t0: Math.min(...pd), t1: Math.max(...pd),
    };
  };

  // Returns { paths, notice }. `paths` has the visible fill and the shadow ink replaced by the shared lattice lines.
  const apply = (paths, field, spec, helpers, size) => {
    if (!Array.isArray(paths) || !spec) return { paths, notice: null };
    const { familyOf, isOccluded } = helpers;
    const W = Math.max(1, Number(size && size.width) || 200);
    const H = Math.max(1, Number(size && size.height) || 200);
    const classAt = makeClassAt(field, shadowRings(paths, familyOf));

    const kept = paths.filter((p) => {
      if (!Array.isArray(p) || !p.meta) return true;
      const fam = familyOf(p);
      if (fam === 'shadow') return false;
      return !(fam === 'fill' && p.meta.kind === 'sceneFill' && p.meta.sceneTarget && !isOccluded(p));
    });

    const out = [];
    let notice = null;
    CLASSES.forEach((c) => {
      const cs = spec.classes[c.id];
      if (!cs.every) return;
      const angle = spec.angle + cs.angle;
      let spacing = spec.spacing;
      let lat = lattice(angle, spacing, W, H);
      const lines = (l) => (l.k1 - l.k0) / cs.every;
      if (lines(lat) > MAX_LINES) {
        spacing *= Math.ceil(lines(lat) / MAX_LINES);
        lat = lattice(angle, spacing, W, H);
        notice = `Shared hatch spacing was raised to ${spacing.toFixed(1)} mm: move Spacing up to remove this notice.`;
      }
      const meta = () => ({
        algorithm: 'scene3d',
        kind: 'sceneFill',
        surfaceLocked: true,
        sharedHatch: c.id,
        sceneTarget: c.id === 'shadow'
          ? { objectId: 'ground', faceId: 'face:ground', regionClass: 'castShadow', casterId: null, pickPolygon: [], edgeClass: null, depth: 0, normal: { x: 0, y: 1, z: 0 }, facingUp: true, occluded: false }
          : { objectId: 'scene', faceId: `face:shared:${c.id}`, regionClass: 'sharedHatch', pickPolygon: [], edgeClass: null, depth: 0, occluded: false },
        ...(cs.pen ? { penId: cs.pen } : {}),
      });
      const push = (pts) => { pts.meta = meta(); out.push(pts); };
      for (let k = lat.k0; k <= lat.k1; k += 1) {
        if (((k % cs.every) + cs.every) % cs.every !== 0) continue;
        const off = k * spacing;
        const at = (t) => ({ x: lat.n.x * off + lat.d.x * t, y: lat.n.y * off + lat.d.y * t });
        const inClass = (t) => {
          const q = at(t);
          return q.x >= 0 && q.x <= W && q.y >= 0 && q.y <= H && classAt(q.x, q.y) === c.id;
        };
        // bisect between a sample inside the class (tIn) and one outside (tOut); returns the last inside t
        const edge = (tIn, tOut) => {
          let a = tIn; let b = tOut;
          for (let i = 0; i < 5; i += 1) { const m = (a + b) / 2; if (inClass(m)) a = m; else b = m; }
          return a;
        };
        let start = null;
        let prevT = lat.t0;
        let prevIn = inClass(prevT);
        if (prevIn) start = prevT;
        for (let t = lat.t0 + STEP; prevT < lat.t1; t += STEP) {
          const tt = Math.min(t, lat.t1);
          const now = inClass(tt);
          if (now && !prevIn) start = edge(tt, prevT);
          else if (!now && prevIn && start !== null) {
            const end = edge(prevT, tt);
            if (end - start > 1e-6) push([at(start), at(end)]);
            start = null;
          }
          prevT = tt; prevIn = now;
        }
        if (start !== null && prevIn && prevT - start > 1e-6) push([at(start), at(prevT)]);
      }
    });
    return { paths: kept.concat(out), notice };
  };

  Scene3D.SharedHatch = { CLASSES, CLASS_IDS, EVERY_MAX, SPACING_MIN, SPACING_MAX, normalize, apply, classOfDarkness };
  if (typeof module !== 'undefined' && module.exports) module.exports = Scene3D.SharedHatch;
})();
