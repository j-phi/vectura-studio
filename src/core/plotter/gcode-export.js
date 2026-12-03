/* w2-output */
/**
 * GcodeExport: turns pen-grouped document geometry into G-code FILES (and, for AxiDraw / NextDraw, an SVG plus a
 * Python script). Pure: it never opens a serial port, calls WebSerial or touches a device.
 *
 *   prepare(input, options, model) -> { sections, stats, checks, summary, ... }   geometry, ordering, checks, time
 *   build(input, options, model)   -> { files: [{ name, text, mime }], ... }       prepare + render
 *   fitArcs(points, tolerance)     -> [{ t: 'L' | 'A', ... }]                      G2/G3 where an arc fits
 *
 * input:   { groups: [{ penId, pen, polylines, layers? }], docSize: { width, height }, name? }
 * options: the wizard settings (see Vectura.OUTPUT_MACHINES.GCODE_DEFAULTS)
 *
 * The time estimate comes from PlotEstimate on a PlotJob-shaped job, the same estimator Send to Plotter uses.
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const dep = (nodePath, globalName) => {
    if (isNode) { try { return require(nodePath); } catch (e) { return null; } }
    return (typeof window !== 'undefined' && window.Vectura && window.Vectura[globalName]) || null;
  };
  const PJ = () => dep('./plot-job.js', 'PlotJob');
  const PE = () => dep('../plot-estimate.js', 'PlotEstimate');
  const OP = () => dep('./output-paths.js', 'OutputPaths');
  const MC = () => dep('./machine-checks.js', 'MachineChecks');
  const MACH = () => dep('../../config/output-machines.js', 'OUTPUT_MACHINES');
  const AX = () => dep('./axidraw-export.js', 'AxiDrawExport');
  const PS = () => dep('./plot-safety.js', 'PlotSafety');
  const PSP = () => dep('./pen-speed.js', 'PenSpeed'); // w4-output-b
  const profileList = () => {
    const p = dep('../../config/plotters.js', 'PLOTTER_PROFILES');
    const list = isNode && p ? p.PLOTTER_PROFILES : p; // in Node the module object is returned
    return Array.isArray(list) ? list : [];
  };

  // Machine limits for a model: the linked Send to Plotter profile (PlotSafety feed cap + edge margin) when there is
  // one, else the model's own numbers. Keeps the file from asking for a faster move than Send to Plotter allows.
  const limitsFor = (model) => {
    const prof = model && model.profileId ? profileList().find((p) => p.id === model.profileId) : null;
    const safety = PS();
    if (prof && safety && safety.feedCapInfo) {
      return { maxFeedXY: safety.feedCapInfo(prof, null).cap, edgeMargin: safety.edgeMarginOf ? safety.edgeMarginOf(prof) : 2, source: 'profile' };
    }
    return { maxFeedXY: model && isNum(model.maxFeedXY) ? model.maxFeedXY : null, edgeMargin: null, source: 'model' };
  };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const fmt = (n, d) => {
    const dd = Math.max(0, Math.min(6, d === undefined ? 3 : d));
    let s = Number(n).toFixed(dd);
    if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, '');
    if (s === '-0' || s === '') s = '0';
    return s;
  };

  // ---- arcs ---------------------------------------------------------------------------------------------------
  const circleFrom3 = (a, b, c) => {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-12) return null;
    const a2 = a.x * a.x + a.y * a.y; const b2 = b.x * b.x + b.y * b.y; const c2 = c.x * c.x + c.y * c.y;
    const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
    const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
    return { cx, cy, r: Math.hypot(a.x - cx, a.y - cy) };
  };

  // Does points i..k lie on one circle within tol, turning one way, sweeping under a full turn?
  const arcRun = (p, i, k, tol, maxRadius) => {
    const m = (i + k) >> 1;
    const c = circleFrom3(p[i], p[m], p[k]);
    if (!c || c.r > maxRadius || c.r < 0.05) return null;
    let sweep = 0; let sign = 0; let maxDev = 0; let maxSag = 0;
    let prev = Math.atan2(p[i].y - c.cy, p[i].x - c.cx);
    for (let j = i; j <= k; j++) {
      const dev = Math.abs(Math.hypot(p[j].x - c.cx, p[j].y - c.cy) - c.r);
      if (dev > tol) return null;
      if (dev > maxDev) maxDev = dev;
      if (j === i) continue;
      const ang = Math.atan2(p[j].y - c.cy, p[j].x - c.cx);
      let da = ang - prev;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(da) < 1e-9) return null;
      const s = da > 0 ? 1 : -1;
      if (sign === 0) sign = s; else if (s !== sign) return null;
      if (Math.abs(da) > Math.PI * 0.75) return null;
      // the arc must hug each CHORD too, not only the vertices (a square's corners all sit on one circle)
      const chord = Math.hypot(p[j].x - p[j - 1].x, p[j].y - p[j - 1].y);
      // Vertex drift and chord sagitta add up, so the sum (a safe upper bound on the true arc-to-polyline distance)
      // is what must stay inside the tolerance.
      const sag = c.r - Math.sqrt(Math.max(0, c.r * c.r - (chord * chord) / 4));
      if (sag > maxSag) maxSag = sag;
      if (maxDev + maxSag > tol) return null;
      sweep += da; prev = ang;
    }
    if (Math.abs(sweep) > 2 * Math.PI - 0.05) return null;
    return { cx: c.cx, cy: c.cy, r: c.r, cw: sweep < 0 };
  };

  const fitArcs = (p, tol, opts) => {
    const o = opts || {};
    const minPts = o.minPoints || 4; const maxRun = o.maxRun || 400; const maxRadius = o.maxRadius || 2000;
    const segs = [];
    const n = p.length;
    let i = 0;
    while (i < n - 1) {
      let best = null; let bestK = -1;
      if (n - i >= minPts) {
        for (let k = i + minPts - 1; k < n && k - i <= maxRun; k++) {
          const r = arcRun(p, i, k, tol, maxRadius);
          if (!r) break;
          best = r; bestK = k;
        }
      }
      if (best) {
        segs.push({ t: 'A', to: p[bestK], cw: best.cw, cx: best.cx, cy: best.cy });
        i = bestK;
      } else {
        segs.push({ t: 'L', to: p[i + 1] });
        i += 1;
      }
    }
    return segs;
  };

  // ---- options + coordinates -----------------------------------------------------------------------------------
  const resolveOptions = (model, overrides) => {
    const M = MACH();
    const base = M ? M.defaultsFor(model && model.id) : {};
    const o = Object.assign({}, base, overrides || {});
    o.units = o.units === 'in' ? 'in' : 'mm';
    const pen = Object.assign({}, (model && model.pen) || {}, (overrides && overrides.pen) || {});
    // A Z pen height is a length: typed in the chosen units, held in mm. (Servo S values are not lengths.)
    const toMm = (v) => (o.units === 'in' && pen.mechanism === 'z' ? v * 25.4 : v);
    if (isNum(o.penUp)) { o.penUp = toMm(o.penUp); pen.up = o.penUp; }
    if (isNum(o.penDown)) { o.penDown = toMm(o.penDown); pen.down = o.penDown; }
    o.pen = pen;
    // Feeds: never above the machine cap. A feed that is not a positive number is reported by feedChecks().
    const lim = limitsFor(model);
    o.feedIssues = [];
    ['drawFeed', 'travelFeed'].forEach((k) => {
      if (!isNum(o[k]) || o[k] <= 0) { o.feedIssues.push({ key: k, kind: 'range' }); return; }
      if (lim.maxFeedXY && o[k] > lim.maxFeedXY) { o.feedIssues.push({ key: k, kind: 'clamped', from: o[k], to: lim.maxFeedXY }); o[k] = lim.maxFeedXY; }
    });
    o.limits = lim;
    // GRBL 1.1 ignores M1 (optional stop), so the machine would never wait for the pen swap. Only a model that
    // honors M1 may use it; everything else gets M0.
    if (!(model && model.honorsM1 === true)) o.pause = 'M0';
    else o.pause = o.pause === 'M1' ? 'M1' : 'M0';
    if (!isNum(o.decimals) || (o.units === 'in' && o.decimals === 3 && !(overrides && isNum(overrides.decimals)))) o.decimals = o.units === 'in' ? 4 : 3;
    if (model && model.typeId && (model.typeId === 'axidraw' || model.typeId === 'nextdraw')) {
      o.origin = 'top-left'; o.units = 'mm'; o.feedIssues = [];
      // the script's pen heights are percent of servo travel; the safety checks read the same numbers
      if (isNum(o.penPosUp)) pen.up = o.penPosUp;
      if (isNum(o.penPosDown)) pen.down = o.penPosDown;
    }
    return o;
  };

  const toMachine = (origin, W, H) => {
    if (origin === 'bottom-left') return (pt) => ({ x: pt.x, y: H - pt.y });
    if (origin === 'center') return (pt) => ({ x: pt.x - W / 2, y: H / 2 - pt.y });
    return (pt) => ({ x: pt.x, y: pt.y }); // top-left: Y increases down the page (same as Send to Plotter)
  };

  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'file';

  // ---- sections (what becomes one pen run) ------------------------------------------------------------------
  const buildSections = (groups, o) => {
    let list;
    if (o.grouping === 'canvas-order') {
      const flat = [];
      groups.forEach((g, gi) => {
        const layers = g.layers && g.layers.length ? g.layers : [{ layerId: g.penId, name: (g.pen && g.pen.name) || g.penId, layerIndex: gi, polylines: g.polylines }];
        layers.forEach((l) => flat.push({ penId: g.penId, pen: g.pen, layerName: l.name, layerIndex: l.layerIndex, polylines: l.polylines }));
      });
      flat.sort((a, b) => a.layerIndex - b.layerIndex);
      list = [];
      flat.forEach((f) => {
        const last = list[list.length - 1];
        if (last && last.penId === f.penId) { last.polylines = last.polylines.concat(f.polylines); last.layers.push(f.layerName); }
        else list.push({ penId: f.penId, pen: f.pen, polylines: f.polylines.slice(), layers: [f.layerName] });
      });
    } else {
      list = groups.map((g) => ({ penId: g.penId, pen: g.pen, polylines: g.polylines, layers: (g.layers || []).map((l) => l.name) }));
      if (Array.isArray(o.penOrder)) {
        const rank = new Map(o.penOrder.map((id, i) => [id, i]));
        list = list.map((s, i) => ({ s, i })).sort((a, b) => {
          const ra = rank.has(a.s.penId) ? rank.get(a.s.penId) : 1e9; const rb = rank.has(b.s.penId) ? rank.get(b.s.penId) : 1e9;
          return ra - rb || a.i - b.i;
        }).map((x) => x.s);
      }
    }
    return list.filter((s) => s.polylines && s.polylines.length);
  };

  const optimizeSection = (polylines, o) => {
    const pj = PJ();
    if (o.pathMode === 'exact') {
      return pj.optimizePolylines(polylines, { enabled: o.ordering === 'nearest', simplify: 0, minLength: 0, dedupe: false, sort: true, merge: false },
        o.ordering === 'nearest' ? 'optimized' : 'document', 1);
    }
    const sorted = pj.optimizePolylines(polylines, { enabled: true, simplify: isNum(o.simplify) ? o.simplify : 0.02, minLength: 0, dedupe: true, sort: o.ordering === 'nearest', merge: true, mergeTol: 0.1 },
      o.ordering === 'nearest' ? 'optimized' : 'document', 1);
    if (o.pathMode === 'smooth') return OP().smoothPolylines(sorted, { passes: isNum(o.smoothAmount) ? o.smoothAmount : 1 });
    return sorted;
  };

  const jobFor = (sections, o, model) => {
    const pen = o.pen || {};
    const mech = pen.mechanism === 'z';
    return {
      units: 'mm',
      returnToOrigin: o.returnToOrigin !== false,
      pens: sections.map((s) => ({
        penId: s.id, pen: { id: s.id, name: s.name, color: s.color },
        settings: {
          drawFeed: s.drawFeed !== undefined ? s.drawFeed : o.drawFeed, travelFeed: s.travelFeed !== undefined ? s.travelFeed : o.travelFeed, zFeed: mech && pen.zFeed > 0 ? pen.zFeed : 5000,
          down: mech ? Math.abs(pen.down - pen.up) : 1, up: 0, downDelay: pen.downDelay || 0, upDelay: pen.upDelay || 0,
        },
        paths: s.paths,
        ...(s.waits ? { waitBefore: s.waits } : null), // w3-output-a
      })),
    };
  };

  const estimateFor = (sections, o, model) => {
    const job = jobFor(sections, o, model);
    const E = PE();
    const prof = { id: model ? model.id : 'output', motion: { travelFeed: o.travelFeed, accel: model && model.accel }, pen: { zFeed: 5000 } };
    if (E && E.estimateJob) {
      const r = E.estimateJob(job, prof, { accel: model && model.accel });
      return { seconds: r.seconds, drawLength: r.drawLength, travelLength: r.travelLength, penLifts: r.penLifts, pathCount: r.pathCount };
    }
    const r = PJ().estimate(job, prof);
    return { seconds: r.estSeconds, drawLength: r.drawLength, travelLength: r.travelLength, penLifts: r.penLifts, pathCount: r.pathCount };
  };

  const bboxOf = (sections) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    sections.forEach((s) => s.paths.forEach((p) => p.forEach((pt) => {
      if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x; if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
    })));
    return minX === Infinity ? null : { minX, minY, maxX, maxY };
  };

  // ---- split by mask: each subject pen group becomes an "inside" and an "outside" pen layer ----------------------------
  const applySplit = (groups, o) => {
    const op = OP();
    const name = o.splitMask && o.splitMask.layer;
    if (!name) return { groups };
    const polys = op.findLayerPolygons(groups, name);
    if (!polys.length) return { groups, error: `No closed outline was found on a layer named "${name}". Choose a layer that draws closed shapes.` };
    const out = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      const layers = g.layers && g.layers.length ? g.layers : [{ layerId: g.penId, name: (g.pen && g.pen.name) || g.penId, layerIndex: gi, polylines: g.polylines }];
      const isMask = (l) => String(l.name).trim().toLowerCase() === String(name).trim().toLowerCase();
      const maskLayers = layers.filter(isMask); const subject = layers.filter((l) => !isMask(l));
      if (maskLayers.length) out.push({ penId: g.penId, pen: Object.assign({}, g.pen, { name: `${(g.pen && g.pen.name) || g.penId} (mask outline)` }), polylines: maskLayers.reduce((a, l) => a.concat(l.polylines), []), layers: maskLayers });
      if (!subject.length) continue;
      const r = op.splitByMask(subject.reduce((a, l) => a.concat(l.polylines), []), polys);
      if (r.error) return { groups, error: r.error };
      const base = (g.pen && g.pen.name) || g.penId;
      if (r.inside.length) out.push({ penId: `${g.penId}:inside`, pen: Object.assign({}, g.pen, { name: `${base} (inside mask)` }), polylines: r.inside, layers: [] });
      if (r.outside.length) out.push({ penId: `${g.penId}:outside`, pen: Object.assign({}, g.pen, { name: `${base} (outside mask)` }), polylines: r.outside, layers: [] });
    }
    return { groups: out };
  };

  /**
   * Geometry, ordering, bridging, checks and time. No text is written here.
   */
  const prepare = (input, options, model) => {
    const o = resolveOptions(model, options);
    const doc = input.docSize || { width: 0, height: 0 };
    const W = doc.width; const H = doc.height;
    const op = OP();
    const warnings = [];
    const xf = toMachine(o.origin, W, H);
    let groups = (input.groups || []).filter((g) => g && g.polylines && g.polylines.length);
    const split = applySplit(groups, o);
    groups = split.groups;
    const errors = split.error ? [split.error] : [];
    const base = buildSections(groups, o);
    let pen = { x: 0, y: 0 };
    let before = null;
    const sections = base.map((s, idx) => {
      let polys = s.polylines;
      if (o.crop && W > 0 && H > 0) polys = op.clipToRect(polys, { x: 0, y: 0, w: W, h: H });
      let paths = optimizeSection(polys, o).map((p) => p.map(xf));
      const out = { id: `${s.penId}`, index: idx + 1, penId: s.penId, name: (s.pen && s.pen.name) || s.penId, color: (s.pen && s.pen.color) || '#000000', layers: s.layers, paths };
      /* w4-output-b: this pen's own speeds (share of the machine cap); absent keys keep the global feeds */
      const psp = PSP();
      if (psp && s.pen && psp.hasCustom(s.pen)) {
        const maxFeed = (o.limits && o.limits.maxFeedXY) || Math.max(o.drawFeed, o.travelFeed);
        const ov = psp.overrides(s.pen, maxFeed);
        if (ov.drawFeed !== undefined) out.drawFeed = ov.drawFeed;
        if (ov.travelFeed !== undefined) out.travelFeed = ov.travelFeed;
      }
      /* end w4-output-b */
      return out;
    }).filter((s) => s.paths.length);
    if (o.closedStart || o.bridgeGap > 0) {
      before = estimateFor(sections.map((s) => ({ ...s })), o, model);
      sections.forEach((s) => {
        if (o.closedStart) s.paths = op.rotateClosedToNearest(s.paths, pen);
        if (o.bridgeGap > 0) {
          const r = op.bridgeGaps(s.paths, o.bridgeGap);
          s.paths = r.paths; s.bridged = r.bridged;
        }
        if (s.paths.length) pen = s.paths[s.paths.length - 1][s.paths[s.paths.length - 1].length - 1];
      });
    }
    /* w3-output-a: drying-aware scheduling, off unless dryingOn */
    let drying = null;
    if (o.dryingOn === true) {
      const DS = dep('./drying-schedule.js', 'DryingSchedule');
      if (model && (model.typeId === 'axidraw' || model.typeId === 'nextdraw')) {
        warnings.push('Drying waits are not written to AxiDraw or NextDraw files, so drying scheduling was skipped. Use a G-code machine, or add pauses in the vendor software.');
      } else if (DS) {
        const dr = DS.resolve({ maxWet: o.dryingMaxWet, drySeconds: o.dryingSeconds, cellMm: o.dryingCellMm, drawFeed: o.drawFeed, travelFeed: o.travelFeed });
        drying = { totalWait: 0, reordered: 0, peakBefore: 0, peakAfter: 0, maxWet: dr.maxWet, drySeconds: dr.drySeconds, cellMm: dr.cellMm };
        sections.forEach((s) => {
          const r = DS.apply(s.paths, dr);
          if (r.error) { warnings.push(r.error); return; }
          s.paths = r.paths; s.waits = {};
          r.waits.forEach((w, k) => { if (w > 0) s.waits[k] = w; });
          drying.totalWait += r.totalWait; drying.reordered += r.reordered;
          drying.peakBefore = Math.max(drying.peakBefore, r.peakBefore); drying.peakAfter = Math.max(drying.peakAfter, r.peakAfter);
        });
      }
    }
    /* end w3-output-a */
    const stats = estimateFor(sections, o, model);
    if (drying) stats.waitSeconds = drying.totalWait; // w3-output-a
    const bbox = bboxOf(sections);
    const checks = MC() ? MC().check(model, o, { bbox, page: doc, edgeMargin: o.limits && o.limits.edgeMargin }) : [];
    if (!sections.length) warnings.push('There is nothing to export: no paths are left after cropping.');
    const inks = sections.map((s) => ({ index: s.index, name: s.name, color: s.color, layers: s.layers || [], paths: s.paths.length, drawLength: s.paths.reduce((n, p) => n + op.pathLength(p), 0) }));
    return { options: o, model, sections, inks, stats, before, bbox, checks, warnings, errors, docSize: doc, name: input.name || 'vectura', drying };
  };

  // ---- G-code text ------------------------------------------------------------------------------------------------
  const renderGcode = (prep, sections, extra) => {
    const o = prep.options; const model = prep.model;
    const dec = o.decimals;
    const inch = o.units === 'in';
    const U = (v) => (inch ? v / 25.4 : v);
    const W = (letter, v) => letter + fmt(U(v), dec);
    const pen = o.pen;
    const lines = [];
    const add = (l) => lines.push(l);
    const x = extra || {};
    const stats = x.stats || prep.stats;
    const E = PE();
    // Arc fitting is the slow part of a build. A live preview passes a point budget; over it, arcs are skipped (and
    // flagged) and the real export rebuilds without a budget.
    let totalPts = 0; sections.forEach((s) => s.paths.forEach((p) => { totalPts += p.length; }));
    const arcsOn = !!o.arcs && !(isNum(x.arcBudget) && totalPts > x.arcBudget);
    if (o.arcs && !arcsOn) prep.arcsSkipped = true;
    add('; Vectura Studio G-code (file export, nothing was sent to a machine)');
    add(`; Machine: ${model ? model.name : 'custom'}`);
    add(`; Units: ${o.units} | Origin: ${o.origin}${o.origin === 'top-left' ? ' (Y increases down the page)' : ' (Y increases up the page)'} | Page: ${fmt(prep.docSize.width, 2)} x ${fmt(prep.docSize.height, 2)} mm`);
    add(`; Paths: ${o.pathMode}${o.pathMode === 'exact' ? '' : ` (simplify ${o.simplify} mm)`} | Order: ${o.ordering} | Arcs: ${arcsOn ? `on (tolerance ${o.arcTolerance} mm)` : 'off'} | Crop to page: ${o.crop ? 'yes' : 'no'}`);
    if (o.bridgeGap > 0) add(`; Pen-down bridging: gaps up to ${o.bridgeGap} mm`);
    if (prep.drying) add(`; Drying schedule: at most ${prep.drying.maxWet} wet strokes per ${prep.drying.cellMm} mm cell, ${prep.drying.drySeconds} s to dry, ${Math.round(prep.drying.totalWait)} s of waits`); // w3-output-a
    add(`; Pens: ${sections.length} | Paths: ${stats.pathCount} | Estimated time: ${E && E.formatDuration ? E.formatDuration(stats.seconds) : Math.round(stats.seconds) + ' s'}`);
    if (sections.length > 1 && x.pause !== false) add(`; Pen changes pause with ${o.pause}`);
    add(inch ? 'G20' : 'G21');
    add('G90');
    add('G17');

    let curF = null;
    const feedStr = (f) => { const s = 'F' + fmt(U(f), 2); return s; };
    const withF = (parts, f) => { if (curF !== f) { parts.push(feedStr(f)); curF = f; } return parts.join(' '); };
    const dwell = (s) => { if (s > 0) add('G4 P' + fmt(s, 3)); };
    const sTpl = (tpl, v) => String(tpl).replace(/\{s\}/g, fmt(v, 0)).split(/\r?\n/).filter((l) => l.trim());
    const penUp = () => {
      if (pen.mechanism === 'z') add(withF(['G1', W('Z', pen.up)], pen.zFeed));
      else sTpl(pen.upTemplate || 'M5', pen.up).forEach(add);
      dwell(pen.upDelay);
    };
    const penDown = () => {
      if (pen.mechanism === 'z') add(withF(['G1', W('Z', pen.down)], pen.zFeed));
      else sTpl(pen.downTemplate || 'M3 S{s}', pen.down).forEach(add);
      dwell(pen.downDelay);
    };
    let curTravel = o.travelFeed; let curDraw = o.drawFeed; // w4-output-b: the current pen's feeds
    const travelTo = (pt) => add(withF(['G1', W('X', pt.x), W('Y', pt.y)], curTravel));

    penUp();
    sections.forEach((s, si) => {
      if (si > 0 && x.pause !== false) {
        if (o.penChangePosition === 'origin') travelTo({ x: 0, y: 0 });
        add(`${o.pause} ; Change to pen ${s.index}: ${s.name}`);
      }
      curTravel = s.travelFeed !== undefined ? s.travelFeed : o.travelFeed; curDraw = s.drawFeed !== undefined ? s.drawFeed : o.drawFeed; // w4-output-b
      add(`; --- Pen ${s.index}: ${s.name} (${s.color}) | ${s.paths.length} paths ---`);
      s.paths.forEach((p, pi) => {
        if (s.waits && s.waits[pi] > 0) { add(`; Drying wait before path ${pi + 1}`); dwell(s.waits[pi]); } // w3-output-a
        travelTo(p[0]);
        penDown();
        if (arcsOn) {
          let cur = p[0];
          fitArcs(p, o.arcTolerance).forEach((seg) => {
            if (seg.t === 'A') {
              add(withF([seg.cw ? 'G2' : 'G3', W('X', seg.to.x), W('Y', seg.to.y), W('I', seg.cx - cur.x), W('J', seg.cy - cur.y)], curDraw));
            } else add(withF(['G1', W('X', seg.to.x), W('Y', seg.to.y)], curDraw));
            cur = seg.to;
          });
        } else {
          for (let i = 1; i < p.length; i++) add(withF(['G1', W('X', p[i].x), W('Y', p[i].y)], curDraw));
        }
        penUp();
      });
    });
    curTravel = o.travelFeed; // w4-output-b: return home at the global travel feed, as the estimate does
    if (o.returnToOrigin !== false && sections.length) travelTo({ x: 0, y: 0 });
    return lines.join('\n') + '\n';
  };

  const build = (input, options, model, runtime) => {
    const rt = runtime || {};
    const prep = prepare(input, options, model);
    const o = prep.options;
    const base = slug(prep.name);
    const files = [];
    const type = model && model.typeId;
    // Safety: an error-level check (or a failed split) blocks the export. Warnings never do.
    const blockers = prep.errors.concat(prep.checks.filter((c) => c.level === 'error').map((c) => `${c.title}. ${c.fix}`));
    if (blockers.length || !prep.sections.length) return Object.assign(prep, { files, blocked: true, blockers: blockers.length ? blockers : prep.warnings.slice() });
    if (type === 'axidraw' || type === 'nextdraw') {
      const ax = AX();
      if (ax) ax.render(prep, base).forEach((f) => files.push(f));
      return Object.assign(prep, { files, blocked: false, blockers: [] });
    }
    if (type === 'hpgl') { // w3-output-b
      const hp = dep('./hpgl-export.js', 'HpglExport');
      const r = hp ? hp.render(prep, base) : { error: 'The HP-GL module did not load.', files: [] };
      if (r.error) return Object.assign(prep, { files, blocked: true, blockers: [r.error] });
      r.files.forEach((f) => files.push(f));
      return Object.assign(prep, { files, blocked: false, blockers: [] });
    }
    const mslug = slug(model ? model.id : 'machine');
    if (o.files === 'per-pen' && prep.sections.length > 1) {
      prep.sections.forEach((s) => {
        const stats = estimateFor([s], o, model);
        files.push({ name: `${base}-${mslug}-pen${s.index}-${slug(s.name)}.nc`, mime: 'text/plain', text: renderGcode(prep, [s], { pause: false, stats, arcBudget: rt.arcBudget }) });
      });
    } else {
      files.push({ name: `${base}-${mslug}.nc`, mime: 'text/plain', text: renderGcode(prep, prep.sections, { arcBudget: rt.arcBudget }) });
    }
    return Object.assign(prep, { files, blocked: false, blockers: [] });
  };

  const api = { prepare, build, applySplit, fitArcs, resolveOptions, toMachine, slug, renderGcode, estimateFor };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.GcodeExport = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w2-output */
