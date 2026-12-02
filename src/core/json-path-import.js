/**
 * JsonPathImport - parses Vectura's JSON path format into layer groups.
 *
 *   { "units": "mm", "width": 200, "height": 150,
 *     "layers": [ { "name": "Ink", "color": "#222", "paths": [
 *         { "points": [[x, y], ...], "closed": false } ] } ] }
 *
 * See docs/json-path-format.md. A one-point path is a pen tap (a near-zero-length stroke).
 * `parse` never throws: it returns `{ ok: false, error }` with a message that names the offending
 * layer / path, or `{ ok: true, groups, extent, warnings, stats }`. Groups have the same shape as
 * the SVG importer's (`{ name, paths, stroke, strokeWidth }`), with every coordinate in millimeters,
 * so both formats share one layer-creation path (src/ui/shell/path-file-import.js).
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const cfg = () => (G.Vectura && G.Vectura.JSON_PATH_IMPORT) || {
    defaultUnits: 'mm', unitsToMm: { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 },
    maxPaths: 200000, maxPoints: 2000000, tapLengthMm: 0.02, defaultLayerName: 'JSON Layer',
  };

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const COLOR_RE = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|(rgb|hsl)a?\([^)]{3,60}\))$/i;

  const fail = (error) => ({ ok: false, error });

  const parse = (input) => {
    const c = cfg();
    let doc = input;
    if (typeof input === 'string') {
      try { doc = JSON.parse(input); } catch (err) {
        return fail(`Not valid JSON: ${err && err.message ? err.message : 'parse error'}.`);
      }
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      return fail('Expected a JSON object with a "layers" array at the top level.');
    }
    const units = doc.units == null ? c.defaultUnits : String(doc.units).toLowerCase();
    const k = c.unitsToMm[units];
    if (!isNum(k)) {
      return fail(`Unknown units "${doc.units}". Use ${Object.keys(c.unitsToMm).join(', ')}.`);
    }
    for (const key of ['width', 'height']) {
      if (doc[key] != null && !(isNum(doc[key]) && doc[key] > 0)) {
        return fail(`"${key}" must be a positive number when present.`);
      }
    }
    if (isNum(doc.width) && !isNum(doc.width * k)) return fail('"width" is too large once converted to millimeters.');
    if (isNum(doc.height) && !isNum(doc.height * k)) return fail('"height" is too large once converted to millimeters.');
    let layers = doc.layers;
    if (layers == null && Array.isArray(doc.paths)) layers = [{ name: doc.name, color: doc.color, paths: doc.paths }];
    if (!Array.isArray(layers) || !layers.length) {
      return fail('Expected a non-empty "layers" array.');
    }

    const warnings = [];
    const groups = [];
    let totalPaths = 0;
    let totalPoints = 0;
    let taps = 0;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const where = `layers[${li}]`;
      if (!layer || typeof layer !== 'object' || Array.isArray(layer)) return fail(`${where} must be an object.`);
      if (!Array.isArray(layer.paths)) return fail(`${where}.paths must be an array.`);
      let stroke;
      if (layer.color != null) {
        if (typeof layer.color === 'string' && COLOR_RE.test(layer.color.trim())) stroke = layer.color.trim();
        else warnings.push(`${where}.color "${layer.color}" is not a color; the default pen color is used.`);
      }
      if (isNum(layer.strokeWidth) && !isNum(layer.strokeWidth * k)) return fail(`${where}.strokeWidth is too large once converted to millimeters.`);
      const paths = [];
      for (let pi = 0; pi < layer.paths.length; pi++) {
        const p = layer.paths[pi];
        const pw = `${where}.paths[${pi}]`;
        if (!p || typeof p !== 'object' || Array.isArray(p) || !Array.isArray(p.points)) {
          return fail(`${pw} must be an object with a "points" array.`);
        }
        if (!p.points.length) { warnings.push(`${pw} has no points and was skipped.`); continue; }
        if (++totalPaths > c.maxPaths) return fail(`More than ${c.maxPaths.toLocaleString()} paths. Split the file or reduce the path count.`);
        totalPoints += p.points.length;
        if (totalPoints > c.maxPoints) return fail(`More than ${c.maxPoints.toLocaleString()} points in total. Simplify the paths or split the file.`);
        const pts = [];
        for (let qi = 0; qi < p.points.length; qi++) {
          const q = p.points[qi];
          if (!Array.isArray(q) || q.length < 2 || !isNum(q[0]) || !isNum(q[1])) {
            return fail(`${pw}.points[${qi}] must be [x, y] with finite numbers.`);
          }
          const sx = q[0] * k; const sy = q[1] * k;
          // Validate after scaling: 1e308 in inches overflows to Infinity.
          if (!isNum(sx) || !isNum(sy)) return fail(`${pw}.points[${qi}] must be finite numbers once converted to millimeters.`);
          pts.push({ x: sx, y: sy });
        }
        let closed = false;
        if (p.closed != null && typeof p.closed !== 'boolean') return fail(`${pw}.closed must be true or false.`);
        if (p.closed === true) {
          if (pts.length >= 3) {
            const a = pts[0]; const b = pts[pts.length - 1];
            if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) pts.push({ x: a.x, y: a.y });
            closed = true;
          } else {
            warnings.push(`${pw} is closed but has fewer than 3 points; it is drawn open.`);
          }
        }
        pts.forEach((q) => {
          if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
          if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
        });
        let out = pts;
        if (pts.length === 1) {
          // A pen tap: a tiny stroke the plotter renders as a dot.
          out = [pts[0], { x: pts[0].x + c.tapLengthMm, y: pts[0].y }];
          out.meta = { algorithm: 'json-path', straight: true, tap: true };
          taps += 1;
        } else {
          out.meta = { algorithm: 'json-path', closed };
        }
        paths.push(out);
      }
      groups.push({
        name: (typeof layer.name === 'string' && layer.name.trim()) || `${c.defaultLayerName} ${li + 1}`,
        paths,
        stroke,
        strokeWidth: isNum(layer.strokeWidth) && layer.strokeWidth > 0 ? layer.strokeWidth * k : undefined,
      });
    }
    if (!totalPaths) return fail('The file has no paths to import.');

    // The extent is the declared drawing box when width/height are given, else the geometry's bounds.
    const hasBox = isNum(doc.width) && isNum(doc.height);
    const extent = hasBox
      ? { minX: 0, minY: 0, maxX: doc.width * k, maxY: doc.height * k }
      : { minX, minY, maxX, maxY };
    return { ok: true, groups, extent, units, warnings, stats: { layers: groups.length, paths: totalPaths, points: totalPoints, taps } };
  };

  const api = { parse };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.JsonPathImport = { ...(Vectura.JsonPathImport || {}), ...api };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
