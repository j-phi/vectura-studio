/* w3-output-b */
/**
 * HpglExport: HP-GL (HP Graphics Language) FILE export for pen plotters. Files only; nothing is sent to a machine.
 *
 * One plotter unit is 0.025 mm (40 units per mm), the standard HP-GL unit. The origin is the bottom-left of the
 * sheet and Y grows up the page, so the wizard prepares sections with origin 'bottom-left' (see output-machines.js).
 * Every coordinate is an integer. Pen numbers follow the ink order (1..penCount). A job with more inks than the
 * plotter has pen stalls is refused with a message, never wrapped around silently.
 *
 *   render(prep, base) -> { files: [{ name, mime, text }], error? }
 *   hpglFor(sections, options) -> text
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const UNITS_PER_MM = 40;
  const MAX_COORDS_PER_LINE = 60; // pairs per PD statement: keeps old plotter input buffers happy
  const MIN_COORD = -32768; const MAX_COORD = 32767;

  const u = (mm) => Math.round(mm * UNITS_PER_MM);
  const clampCoord = (n) => Math.max(MIN_COORD, Math.min(MAX_COORD, n));

  const penCountOf = (model, options) => {
    const n = options && isNum(options.penCount) ? options.penCount : (model && model.penCount);
    return isNum(n) && n >= 1 ? Math.floor(n) : 8;
  };

  // Returns an error string when the file cannot be written as asked, else ''.
  const problems = (prep) => {
    const n = penCountOf(prep.model, prep.options);
    if (prep.sections.length > n && prep.options.files !== 'per-pen') {
      return `This drawing uses ${prep.sections.length} inks but the plotter has ${n} pen stalls. Merge inks in Pen Studio, or set Files to "One file per ink" to plot each ink on its own.`;
    }
    const b = prep.bbox;
    if (b && (u(b.maxX) > MAX_COORD || u(b.maxY) > MAX_COORD || u(b.minX) < MIN_COORD || u(b.minY) < MIN_COORD)) {
      return 'The drawing is larger than the HP-GL coordinate range (about 818 mm). Scale the artwork down, then export again.';
    }
    return '';
  };

  const hpglFor = (sections, o, meta) => {
    const m = meta || {};
    const out = [];
    out.push('IN;');
    if (isNum(o.speedCmS) && o.speedCmS > 0) out.push(`VS${Math.round(o.speedCmS * 10) / 10};`);
    sections.forEach((s, si) => {
      const pen = m.penNumbers && isNum(m.penNumbers[si]) ? m.penNumbers[si] : s.index;
      out.push(`SP${pen};`);
      s.paths.forEach((p) => {
        if (!p || p.length < 2) return;
        out.push(`PU${clampCoord(u(p[0].x))},${clampCoord(u(p[0].y))};`);
        let run = [];
        const flush = () => { if (run.length) { out.push(`PD${run.join(',')};`); run = []; } };
        let last = `${clampCoord(u(p[0].x))},${clampCoord(u(p[0].y))}`;
        for (let i = 1; i < p.length; i++) {
          const c = `${clampCoord(u(p[i].x))},${clampCoord(u(p[i].y))}`;
          if (c === last) continue; // rounds to the same unit: no motion
          last = c;
          run.push(c);
          if (run.length >= MAX_COORDS_PER_LINE) flush();
        }
        flush();
        out.push('PU;');
      });
    });
    if (o.returnToOrigin !== false && sections.length) out.push('PU0,0;');
    out.push('SP0;');
    return out.join('\n') + '\n';
  };

  const render = (prep, base) => {
    const err = problems(prep);
    if (err) return { error: err, files: [] };
    const model = prep.model; const o = prep.options;
    const slug = (model && model.id) || 'hpgl';
    const files = [];
    if (o.files === 'per-pen' && prep.sections.length > 1) {
      prep.sections.forEach((s) => files.push({ name: `${base}-${slug}-pen${s.index}.plt`, mime: 'application/vnd.hp-HPGL', text: hpglFor([s], o, { penNumbers: [1] }) }));
    } else {
      files.push({ name: `${base}-${slug}.plt`, mime: 'application/vnd.hp-HPGL', text: hpglFor(prep.sections, o) });
    }
    return { files };
  };

  const api = { render, hpglFor, problems, UNITS_PER_MM, penCountOf };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.HpglExport = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w3-output-b */
