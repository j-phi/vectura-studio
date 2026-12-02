/*
 * Vectura Studio - Image overlay effect (registers into Vectura.Effects).
 * Existing lines gain a wiggle whose strength follows a picture, so the picture appears through motion: where
 * the picture is dark the line swings the full Amplitude, where it is light the line stays straight (Invert
 * swaps that). Works on any paths (hatch, grids, text strokes) because it only needs positions and directions.
 *
 * The picture comes from the shared image source helper (Vectura.ImageSource: the same decoded raster store and
 * built-in sphere the picture algorithms use) and is turned into coverage by Vectura.ToneMap, so Contrast and
 * Invert mean what they mean everywhere else. Frequency is wiggles per millimeter and is capped so one wiggle is
 * never tighter than a few pen widths (the pen would blot it solid); a note says so when the cap bites.
 * Sine wiggles leave as smooth bezier curves (anchors every eighth of a wave). Zigzag puts a sharp corner at each
 * peak and keeps straight segments between them.
 * Pure and deterministic. The point budget lowers Frequency (never silently) and names the slider.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).imageoverlay || {};
  const R = (CFG.ranges || {}).imageoverlay || {};
  const L = CFG.labels || {};
  const T = CFG.imageOverlay || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const TAU = Math.PI * 2;

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');

  // The decoded picture for these params, or null while it is still decoding. No picture chosen: the built-in
  // sphere, rendered once into a small raster.
  let builtinRaster = null;
  const builtinImage = () => {
    if (builtinRaster) return builtinRaster;
    const IS = Vectura.ImageSource;
    const n = 96;
    const data = new Uint8ClampedArray(n * n * 4);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const v = Math.round(255 * IS.builtin((x + 0.5) / n, (y + 0.5) / n));
        const i = (y * n + x) * 4;
        data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
      }
    }
    builtinRaster = { width: n, height: n, data };
    return builtinRaster;
  };
  // Decodes in flight, by id: every apply during a decode used to start another one. Entries leave on completion.
  const pendingDecodes = new Set();
  // The picture is referenced by `imageId`, like the noise-rack images: the raster lives in the shared store
  // (NOISE_IMAGES, which the project file saves) or the runtime store, so the effect params stay small. Documents
  // saved before that carry the picture as an `imageSrc` data URL instead; those still decode on demand.
  const resolveImage = (p) => {
    const IS = Vectura.ImageSource;
    if (!IS) return null;
    if (!p.imageSrc && !p.imageId) return builtinImage();
    const store = IS.store || {};
    const shared = Vectura.NOISE_IMAGES || {};
    if (p.imageId && (store[p.imageId] || shared[p.imageId])) return store[p.imageId] || shared[p.imageId];
    if (p.imageSrc) {
      const id = IS.hashStr ? IS.hashStr(p.imageSrc) : '';
      if (id && store[id]) return store[id];
      // Not decoded yet (a file just opened): start it once, pass the art through, and redraw when it lands.
      if (typeof IS.decode === 'function' && !pendingDecodes.has(id || p.imageSrc)) {
        const key = id || p.imageSrc;
        pendingDecodes.add(key);
        IS.decode(p.imageSrc, (done) => {
          pendingDecodes.delete(key);
          if (!done) return;
          const app = Vectura.app || window.app;
          if (app && typeof app.regen === 'function') app.regen();
        });
      }
      return null;
    }
    return builtinImage();
  };

  // Where the picture sits over the art box, in millimeters.
  const placement = (img, bbox, fit) => {
    const w = Math.max(1e-6, num(bbox.w));
    const h = Math.max(1e-6, num(bbox.h));
    let pw = w;
    let ph = h;
    if (fit !== 'stretch') {
      const a = img.width / img.height;
      const s = fit === 'fill' ? Math.max(w, h * a) : Math.min(w, h * a);
      pw = s;
      ph = s / a;
    }
    return { x0: num(bbox.minX) + (w - pw) / 2, y0: num(bbox.minY) + (h - ph) / 2, w: pw, h: ph };
  };

  const pathLength = (path) => {
    let len = 0;
    for (let i = 1; i < path.length; i += 1) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return len;
  };

  // Position along a path by arc length (binary search over the cumulative lengths).
  const makeWalker = (path, cum) => {
    const total = cum[cum.length - 1];
    return (s) => {
      const t = clamp(s, 0, total);
      let lo = 1;
      let hi = cum.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] < t) lo = mid + 1; else hi = mid;
      }
      const c0 = cum[lo - 1];
      const c1 = cum[lo];
      const u = c1 - c0 > 1e-12 ? (t - c0) / (c1 - c0) : 0;
      const a = path[lo - 1];
      const b = path[lo];
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    };
  };

  const penWidthOf = (ctx) => {
    const pens = Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    const w = num(ctx.penWidthMm, 0) || num(ctx.docBounds && ctx.docBounds.penWidth, 0) || num(pens[0] && pens[0].width, 0);
    return w > 0 ? w : num(T.defaultPenWidthMm, 0.3);
  };

  E.register('imageoverlay', {
    label: L.imageoverlay || 'Image overlay',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'amplitude', label: 'Amplitude', type: 'range', ...R.amplitude },
      { key: 'frequency', label: 'Frequency', type: 'range', ...R.frequency },
      { key: 'shape', label: 'Wave', type: 'seg', options: [{ value: 'sine', label: 'Sine' }, { value: 'zigzag', label: 'Zigzag' }] },
      { key: 'invert', label: 'Invert', type: 'seg', options: [{ value: false, label: 'Dark' }, { value: true, label: 'Light' }] },
      { key: 'contrast', label: 'Contrast', type: 'range', ...R.contrast },
      { key: 'fit', label: 'Fit', type: 'seg', options: [{ value: 'fit', label: 'Fit' }, { value: 'fill', label: 'Fill' }, { value: 'stretch', label: 'Stretch' }] },
      { key: 'imageSrc', label: 'Picture', type: 'custom' },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    // Resamples nothing itself (stepHint is Infinity) but takes the registry's post pass: corner flags in,
    // simplified bezier anchors out, so a sine wiggle leaves as smooth curves and zigzag peaks stay sharp.
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const list = Array.isArray(paths) ? paths : [];
      const id = ctx.effect && ctx.effect.id;
      const clone = (path) => {
        const out = path.map((pt) => (pt.c ? { x: pt.x, y: pt.y, c: 1 } : { x: pt.x, y: pt.y }));
        if (path.meta) out.meta = path.meta;
        return out;
      };
      const passthrough = () => list.map((path) => clone(path || []));
      const amp = Math.max(0, num(p.amplitude, D.amplitude));
      const img = resolveImage(p);
      if (id) notices.delete(id);
      if (!img || amp < 1e-9 || !list.length) return passthrough();
      const bbox = ctx.bbox;
      if (!bbox || !(num(bbox.w) > 0 || num(bbox.h) > 0)) return passthrough();

      // Frequency, capped against the pen.
      const pen = penWidthOf(ctx);
      const capF = 1 / (num(T.minWavelengthPenFactor, 3) * pen);
      let freq = Math.max(num(R.frequency && R.frequency.min, 0.1), num(p.frequency, D.frequency));
      const notes = [];
      if (freq > capF) {
        freq = capF;
        notes.push(`Frequency was capped at ${E.fmt(capF)} per mm so wiggles stay ${E.fmt(num(T.minWavelengthPenFactor, 3))} pen widths apart for a ${E.fmt(pen)} mm pen. Use a thinner pen or lower Frequency.`);
      }
      const zigzag = p.shape === 'zigzag';
      let wl = 1 / freq;

      // Point budget: first fewer samples per wave, then a lower frequency; never a silent drop.
      let total = 0;
      list.forEach((path) => { if (Array.isArray(path) && path.length > 1) total += pathLength(path); });
      const budget = Math.max(1000, num(T.maxPointsTotal, 800000));
      const spp0 = num(T.samplesPerWavelength, 12);
      const sppMin = num(T.minSamplesPerWavelength, 5);
      const curveStep = Math.max(0.05, num(T.curveStepMm, 0.5));
      const stepFor = (w, spp) => (zigzag ? Math.min(curveStep, w / 4) : w / spp);
      let spp = spp0;
      let ds = stepFor(wl, spp);
      if (total / ds > budget) {
        if (!zigzag) {
          spp = Math.max(sppMin, (budget * wl) / total);
          ds = stepFor(wl, spp);
        }
        if (total / ds > budget) {
          if (zigzag) {
            ds = Math.max(ds, total / budget);
            wl = Math.max(wl, ds * 4);
          } else {
            wl = (total * sppMin) / budget;
            spp = sppMin;
            ds = wl / spp;
          }
          freq = 1 / wl;
          notes.push(`Image overlay lowered Frequency to ${E.fmt(freq)} per mm to stay within the point budget. Lower Frequency, or split the art across layers.`);
        }
      }
      if (id && notes.length) notices.set(id, notes.join(' '));

      // Picture as coverage (dark = 1). Contrast is a percent here and a fraction in the tone map.
      const place = placement(img, bbox, p.fit);
      const cell = Math.max(0.05, num(T.cellMm, 0.5));
      const tone = Vectura.ToneMap.fromImageData(img, {
        x0: place.x0, y0: place.y0, widthMm: place.w, heightMm: place.h, cellSizeMm: cell,
        contrast: num(p.contrast, 0) / 100, invert: Boolean(p.invert),
      });
      const cover = (x, y) => (tone.contains(x, y) ? tone.sample(x, y) : 0);

      const k = TAU * freq;
      const wave = zigzag
        ? (s) => {
          const x = s * freq;
          const u = x - Math.floor(x);
          return u < 0.25 ? 4 * u : (u < 0.75 ? 2 - 4 * u : 4 * u - 4);
        }
        : (s) => Math.sin(k * s);
      return list.map((path) => {
        if (!Array.isArray(path) || path.length < 2) return clone(path || []);
        const cum = [0];
        for (let i = 1; i < path.length; i += 1) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
        const len = cum[cum.length - 1];
        if (len < 1e-6) return clone(path);
        const closed = path.length > 3 && Math.hypot(path[0].x - path[path.length - 1].x, path[0].y - path[path.length - 1].y) < 1e-6;
        const at = makeWalker(path, cum);
        // Sample positions: an even grid, source corners, and (zigzag) every peak, as sharp corners.
        const marks = [];
        const n = Math.max(1, Math.round(len / ds));
        for (let q = 0; q <= n; q += 1) marks.push({ s: (len * q) / n, c: q === 0 || q === n });
        for (let i = 1; i < path.length - 1; i += 1) if (path[i].c) marks.push({ s: cum[i], c: true });
        if (zigzag) for (let m = 0; (2 * m + 1) / (4 * freq) < len; m += 1) marks.push({ s: (2 * m + 1) / (4 * freq), c: true });
        marks.sort((a, b) => a.s - b.s || (b.c ? 1 : 0) - (a.c ? 1 : 0));
        const keep = [];
        for (let i = 0; i < marks.length; i += 1) {
          const m = marks[i];
          if (!m.c) {
            const prev = keep[keep.length - 1];
            const next = marks.slice(i + 1, i + 4).find((o) => o.c);
            if ((prev && prev.c && m.s - prev.s < ds * 0.2) || (next && next.s - m.s < ds * 0.2)) continue;
          } else if (keep.length && m.s - keep[keep.length - 1].s < 1e-9) { keep[keep.length - 1].c = true; continue; }
          keep.push({ s: m.s, c: m.c });
        }
        const e = Math.min(ds, 0.25);
        const out = keep.map((m) => {
          const a = at(m.s);
          const b = at(m.s + e);
          const z = at(m.s - e);
          let tx = b.x - z.x;
          let ty = b.y - z.y;
          const tl = Math.hypot(tx, ty) || 1;
          tx /= tl; ty /= tl;
          const d = amp * cover(a.x, a.y) * wave(m.s);
          const pt = { x: a.x - ty * d, y: a.y + tx * d };
          if (m.c) pt.c = 1;
          return pt;
        });
        if (closed) out[out.length - 1] = { ...out[0] };
        out.meta = { ...(path.meta || {}), anchors: E.curveAnchors(out, closed), closed, forceCurves: true };
        return out;
      });
    },
    scaleParams(p, s) {
      const out = { ...p };
      out.amplitude = num(p.amplitude, D.amplitude) * s;
      out.frequency = clamp(num(p.frequency, D.frequency) / s, num(R.frequency && R.frequency.min, 0.1), num(R.frequency && R.frequency.max, 3));
      return out;
    },
    summary: (p) => `${E.fmt(p.amplitude)} mm · ${E.fmt(p.frequency)}/mm · ${p.shape === 'zigzag' ? 'zigzag' : 'sine'}`,
  });
})();
