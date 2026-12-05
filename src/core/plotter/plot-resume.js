/* w4-output-a */
/**
 * PlotResume: pure helpers for resumable plots. No DOM, no hardware.
 *   alongMm(program, pathIndex, endLine)      mm of drawing done in a path, read from a G-code or EBB program
 *   pathLengths(job)                          length in mm of each drawn path, in plot order
 *   planResume(job, point, backupMm)          where to restart: the stop point moved back along the drawing
 *   sliceJob(job, plan)                       a copy of the job that starts at that point
 *   describe(point, pathCount)                "path 37 of 120, 42 mm along"
 * Backing up never crosses a pen change: the plot restarts at the earliest point of the same pen at most.
 */
(() => {
  const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const EPS = 1e-9;

  const wordOf = (line, letter) => {
    const m = new RegExp('(?:^|[^A-Za-z])' + letter + '(-?\\d*\\.?\\d+)', 'i').exec(String(line));
    return m ? parseFloat(m[1]) : undefined;
  };

  // Length (mm) of the drawing moves of one path that ran up to and including `endLine`.
  const alongMm = (program, pathIndex, endLine) => {
    if (!program || !Array.isArray(program.lines) || !program.pathDrawStarts) return 0;
    const start = program.pathDrawStarts[pathIndex];
    if (!num(start) || !num(endLine) || endLine < start) return 0;
    const next = program.pathStartIndices && num(program.pathStartIndices[pathIndex + 1]) ? program.pathStartIndices[pathIndex + 1] : program.lines.length;
    const last = Math.min(endLine, next - 1, program.lines.length - 1);
    let sum = 0;
    if (program.ebb) {
      const spm = num(program.stepsPerMm) ? program.stepsPerMm : 80;
      for (let i = start; i <= last; i++) {
        const m = /^SM,\s*\d+,\s*(-?\d+),\s*(-?\d+)/i.exec(program.lines[i]);
        if (!m) continue;
        const a1 = parseInt(m[1], 10); const a2 = parseInt(m[2], 10);
        sum += Math.hypot((a1 + a2) / 2 / spm, (a1 - a2) / 2 / spm);
      }
      return sum;
    }
    let x = 0; let y = 0;
    for (let i = 0; i <= last; i++) {
      const line = program.lines[i];
      const nx = wordOf(line, 'X'); const ny = wordOf(line, 'Y');
      if (nx === undefined && ny === undefined) continue;
      const tx = nx === undefined ? x : nx; const ty = ny === undefined ? y : ny;
      if (i >= start) sum += Math.hypot(tx - x, ty - y);
      x = tx; y = ty;
    }
    return sum;
  };

  const polyLength = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    return s;
  };

  // Flat list of drawn paths in plot order (paths with two or more points), with their place in the job.
  const flatPaths = (job) => {
    const out = [];
    (job && job.pens || []).forEach((pen, penIdx) => {
      const paths = (pen.paths || []);
      if (!paths.some((p) => p && p.length >= 2)) return;
      paths.forEach((p, rawIdx) => {
        if (p && p.length >= 2) out.push({ penIdx, rawIdx, path: p, length: polyLength(p) });
      });
    });
    return out;
  };

  const pathLengths = (job) => flatPaths(job).map((f) => f.length);

  // point = { pathIndex, alongMm }. Returns { pathIndex, alongMm, backedUpMm, pathCount }.
  const planResume = (job, point, backupMm) => {
    const flat = flatPaths(job);
    const pt = point || {};
    let idx = Math.max(0, Math.min(flat.length - 1, Math.floor(num(pt.pathIndex) ? pt.pathIndex : 0)));
    if (!flat.length) return { pathIndex: 0, alongMm: 0, backedUpMm: 0, pathCount: 0 };
    let along = Math.max(0, Math.min(flat[idx].length, num(pt.alongMm) ? pt.alongMm : 0));
    let left = Math.max(0, num(backupMm) ? backupMm : 0);
    let backed = 0;
    while (left > EPS) {
      if (along >= left) { backed += left; along -= left; left = 0; break; }
      backed += along; left -= along; along = 0;
      if (idx === 0 || flat[idx - 1].penIdx !== flat[idx].penIdx) break; // start of the plot or of this pen
      idx -= 1;
      along = flat[idx].length;
    }
    return { pathIndex: idx, alongMm: along < 1e-6 ? 0 : along, backedUpMm: backed, pathCount: flat.length };
  };

  const pointAt = (path, dist) => {
    let left = dist;
    for (let i = 1; i < path.length; i++) {
      const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      if (left <= seg + EPS) {
        const t = seg > EPS ? left / seg : 0;
        return { index: i, point: { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t } };
      }
      left -= seg;
    }
    return { index: path.length - 1, point: { x: path[path.length - 1].x, y: path[path.length - 1].y } };
  };

  const shiftIndexed = (obj, from) => {
    if (!obj) return obj;
    const out = {};
    Object.keys(obj).forEach((k) => { const n = Number(k); if (n >= from) out[n - from] = obj[k]; });
    return out;
  };

  // A copy of `job` that begins at the plan point. The first path is cut so its first point is the restart point.
  const sliceJob = (job, plan) => {
    const flat = flatPaths(job);
    if (!flat.length) return job;
    const idx = Math.max(0, Math.min(flat.length - 1, plan && num(plan.pathIndex) ? plan.pathIndex : 0));
    const along = plan && num(plan.alongMm) ? plan.alongMm : 0;
    const first = flat[idx];
    const pens = [];
    job.pens.forEach((pen, penIdx) => {
      if (penIdx < first.penIdx) return;
      if (penIdx > first.penIdx) { pens.push(pen); return; }
      const raw = first.rawIdx;
      const paths = pen.paths.slice(raw).map((p) => p);
      if (along > EPS) {
        const cut = pointAt(first.path, along);
        const atVertex = Math.hypot(cut.point.x - first.path[cut.index].x, cut.point.y - first.path[cut.index].y) < 1e-6;
        paths[0] = [cut.point].concat(first.path.slice(atVertex ? cut.index + 1 : cut.index));
        if (paths[0].length < 2) paths[0] = [cut.point, first.path[first.path.length - 1]]; // cut at the very end: a zero-length last stroke
      }
      const copy = Object.assign({}, pen, { paths });
      if (pen.reloadBefore) {
        const rb = pen.reloadBefore.filter((i) => i >= raw && !(along > EPS && i === raw)).map((i) => i - raw);
        copy.reloadBefore = rb;
      }
      if (pen.waitBefore) {
        const wb = shiftIndexed(pen.waitBefore, raw);
        if (along > EPS) delete wb[0];
        copy.waitBefore = wb;
      }
      pens.push(copy);
    });
    const out = Object.assign({}, job, { pens });
    if (job.stats) {
      const lens = pathLengths(out);
      out.stats = Object.assign({}, job.stats, { pathCount: lens.length, drawLength: lens.reduce((a, b) => a + b, 0) });
    }
    return out;
  };

  const fmtMm = (v) => (Math.round(v * 10) / 10) + ' mm';
  const describe = (point, pathCount) => {
    const p = point || {};
    const n = (num(p.pathIndex) ? p.pathIndex : 0) + 1;
    const total = num(pathCount) ? pathCount : (num(p.pathCount) ? p.pathCount : 0);
    const a = num(p.alongMm) ? p.alongMm : 0;
    return 'path ' + n + (total ? ' of ' + total : '') + ', ' + fmtMm(a) + ' along';
  };

  const api = { alongMm, pathLengths, planResume, sliceJob, describe, flatPaths };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PlotResume = api;
  }
  if (isNode) module.exports = api;
})();
/* end w4-output-a */
