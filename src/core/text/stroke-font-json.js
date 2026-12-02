/**
 * Polyline JSON single-stroke font import / export (w2-lettering).
 *
 * Schema (documented in docs/stroke-font-json.md):
 *   { format: 'vectura-stroke-font', version: 1, id, label,
 *     yAxis: 'down' | 'up',                       // default 'down'
 *     metrics: { capHeight, baseline?, xHeight?, descender?, mono? },
 *     glyphs: { '<char>': { advance, strokes: [[[x,y], ...], ...], curves?: [0|1, ...] } },
 *     alias?: { '<char>': '<glyph key>' } }
 * Coordinates are in the file's own grid units. import() rescales so the cap height
 * becomes the engine's 14 units, with the baseline at y = 14 (y-down), then registers
 * the face with Vectura.StrokeFont so it plots exactly like a bundled face.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const FORMAT = 'vectura-stroke-font';
  const VERSION = 1;
  const CAP = 14;
  const LIMITS = { bytes: 2 * 1024 * 1024, glyphs: 2048, strokesPerGlyph: 64, pointsPerGlyph: 4000, coord: 10000, keyLen: 32, capMin: 0.001, capMax: 100000 };
  const ID_PREFIX = 'ss-user-';
  const MAX_ERRORS = 8;

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const slug = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const quote = (k) => '"' + (k.length > 12 ? k.slice(0, 12) + '...' : k) + '"';

  /** Validate a parsed JSON value. Returns { ok, errors: string[] } with polite messages. */
  const validate = (doc) => {
    const errors = [];
    const add = (m) => { errors.push(m); };
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      return { ok: false, errors: ['This file does not look like a Vectura stroke font. The top level should be a JSON object with a "glyphs" section.'] };
    }
    if (doc.format != null && doc.format !== FORMAT) add(`The "format" field says "${String(doc.format).slice(0, 40)}", but a Vectura stroke font uses "${FORMAT}".`);
    if (doc.version != null && (!isNum(doc.version) || doc.version > VERSION)) add(`This font file is version ${String(doc.version).slice(0, 10)}, which is newer than this app understands (version ${VERSION}).`);
    if (doc.yAxis != null && doc.yAxis !== 'down' && doc.yAxis !== 'up') add('"yAxis" should be "down" (y grows toward the descender) or "up".');
    const m = doc.metrics;
    if (!m || typeof m !== 'object') add('Add a "metrics" section with at least a "capHeight" (in your grid units).');
    else {
      if (!isNum(m.capHeight) || m.capHeight <= 0) add('"metrics.capHeight" must be a number greater than zero.');
      else if (m.capHeight < LIMITS.capMin || m.capHeight > LIMITS.capMax) add(`"metrics.capHeight" must be between ${LIMITS.capMin} and ${LIMITS.capMax} grid units.`);
      ['baseline', 'xHeight', 'descender', 'mono'].forEach((k) => {
        if (m[k] != null && !isNum(m[k])) add(`"metrics.${k}" must be a number.`);
        else if (m[k] != null && Math.abs(m[k]) > LIMITS.capMax) add(`"metrics.${k}" is out of range.`);
      });
      if (isNum(m.xHeight) && isNum(m.capHeight) && (m.xHeight <= 0 || m.xHeight > m.capHeight * 1.5)) add('"metrics.xHeight" should be between 0 and the cap height.');
      if (isNum(m.mono) && m.mono <= 0) add('"metrics.mono" must be greater than zero.');
    }
    const g = doc.glyphs;
    if (!g || typeof g !== 'object' || Array.isArray(g)) add('Add a "glyphs" object that maps each character to its strokes.');
    else {
      const keys = Object.keys(g);
      if (!keys.length) add('The "glyphs" section is empty.');
      if (keys.length > LIMITS.glyphs) add(`This font has ${keys.length} glyphs; the limit is ${LIMITS.glyphs}.`);
      for (let i = 0; i < keys.length && i < LIMITS.glyphs; i++) {
        const k = keys[i]; const gl = g[k];
        if (k.length > LIMITS.keyLen) { add(`Glyph key ${quote(k)} is too long.`); continue; }
        if (!gl || typeof gl !== 'object') { add(`Glyph ${quote(k)} should be an object with "advance" and "strokes".`); continue; }
        if (!isNum(gl.advance) || gl.advance < 0 || gl.advance > LIMITS.coord) add(`Glyph ${quote(k)}: "advance" must be a number from zero to ${LIMITS.coord}.`);
        if (!Array.isArray(gl.strokes)) { add(`Glyph ${quote(k)}: "strokes" must be a list of polylines (use [] for a blank glyph like space).`); continue; }
        if (gl.strokes.length > LIMITS.strokesPerGlyph) { add(`Glyph ${quote(k)} has more than ${LIMITS.strokesPerGlyph} strokes.`); continue; }
        let pts = 0;
        gl.strokes.forEach((st, si) => {
          if (!Array.isArray(st) || st.length < 2) { add(`Glyph ${quote(k)}, stroke ${si + 1}: a stroke needs at least two [x, y] points.`); return; }
          pts += st.length;
          for (let pi = 0; pi < st.length; pi++) {
            const pt = st[pi];
            if (!Array.isArray(pt) || pt.length < 2 || !isNum(pt[0]) || !isNum(pt[1]) || Math.abs(pt[0]) > LIMITS.coord || Math.abs(pt[1]) > LIMITS.coord) {
              add(`Glyph ${quote(k)}, stroke ${si + 1}, point ${pi + 1}: expected [x, y] with finite numbers.`);
              return;
            }
          }
        });
        if (pts > LIMITS.pointsPerGlyph) add(`Glyph ${quote(k)} has more than ${LIMITS.pointsPerGlyph} points.`);
        if (gl.curves != null && !Array.isArray(gl.curves)) add(`Glyph ${quote(k)}: "curves" must be a list of 0/1 flags, one per stroke.`);
      }
      if (doc.alias != null) {
        if (typeof doc.alias !== 'object' || Array.isArray(doc.alias)) add('"alias" must map a character to another glyph key.');
        else Object.keys(doc.alias).forEach((k) => { if (!Object.prototype.hasOwnProperty.call(g, doc.alias[k])) add(`Alias ${quote(k)} points to a missing glyph.`); });
      }
    }
    const shown = errors.slice(0, MAX_ERRORS);
    if (errors.length > MAX_ERRORS) shown.push(`...and ${errors.length - MAX_ERRORS} more issues.`);
    return { ok: errors.length === 0, errors: shown };
  };

  /** Parse text -> validate -> normalize. Returns { ok, errors, face?, source?, id? }. */
  const parse = (text) => {
    if (typeof text === 'string' && text.length > LIMITS.bytes) return { ok: false, errors: ['That file is larger than 2 MB, which is too big for a stroke font.'] };
    let doc = text;
    if (typeof text === 'string') {
      try { doc = JSON.parse(text); } catch (e) { return { ok: false, errors: ['That file is not valid JSON, so it could not be read as a font.'] }; }
    }
    const v = validate(doc);
    if (!v.ok) return { ok: false, errors: v.errors };
    return { ok: true, errors: [], ...normalize(doc) };
  };

  // Map a source grid onto the engine's font units (cap 14, baseline 14, y-down).
  const normalize = (doc) => {
    const m = doc.metrics;
    const up = doc.yAxis === 'up';
    const s = CAP / m.capHeight;
    const baseline = isNum(m.baseline) ? m.baseline : (up ? 0 : m.capHeight);
    const mapY = (y) => r3(CAP + (up ? -(y - baseline) : (y - baseline)) * s);
    const label = String(doc.label || doc.id || 'Imported font').slice(0, 60);
    const id = ID_PREFIX + (slug(doc.id) || slug(label) || 'font');
    const glyphs = {};
    let yMin = Infinity; let yMax = -Infinity;
    const advances = [];
    Object.keys(doc.glyphs).forEach((k) => {
      const gl = doc.glyphs[k];
      const flags = [];
      const strokes = gl.strokes.map((st, i) => {
        flags.push(gl.curves && gl.curves[i] ? 1 : 0);
        const flat = [];
        st.forEach((pt) => {
          const y = mapY(pt[1]);
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
          flat.push(r3(pt[0] * s), y);
        });
        return flat;
      });
      glyphs[k] = { w: r3(gl.advance * s), s: strokes };
      if (strokes.length) glyphs[k].c = flags;
      if (k.length === 1 && gl.advance > 0 && k !== ' ') advances.push(gl.advance * s);
    });
    if (!Number.isFinite(yMin)) { yMin = 0; yMax = CAP; }
    advances.sort((a, b) => a - b);
    const med = advances.length ? advances[Math.floor(advances.length / 2)] : 10;
    const xTop = isNum(m.xHeight) ? r3(CAP - m.xHeight * s) : 6;
    const descent = isNum(m.descender) ? r3(CAP + Math.abs(m.descender) * s) : 19;
    const metrics = {
      cap: CAP, xTop, baseline: CAP, descent,
      yMin: Math.floor((yMin - 0.01) * 10) / 10, yMax: Math.ceil((yMax + 0.01) * 10) / 10,
      mono: isNum(m.mono) ? r3(m.mono * s) : r3(med),
    };
    const face = { id, label, group: 'Imported', metrics, glyphs, user: true };
    if (doc.alias) face.alias = Object.assign({}, doc.alias);
    // Canonical, re-importable source (stored on the layer so projects stay portable).
    const source = {
      format: FORMAT, version: VERSION, id: doc.id || slug(label), label, yAxis: up ? 'up' : 'down',
      metrics: Object.assign({ capHeight: m.capHeight, baseline }, isNum(m.xHeight) ? { xHeight: m.xHeight } : {}, isNum(m.descender) ? { descender: m.descender } : {}, isNum(m.mono) ? { mono: m.mono } : {}),
      glyphs: doc.glyphs,
    };
    if (doc.alias) source.alias = doc.alias;
    face.source = source;
    return { id, label, face, source };
  };

  // A face id is the slug of the font's name, so two different fonts can share it. Each registered
  // face remembers a hash of its source: a different font arriving under a taken id gets a
  // hash-suffixed id, and ensure() re-registers a layer's own source if the id holds another font.
  const registeredHash = Object.create(null);
  const hashSource = (source) => {
    const t = JSON.stringify(source);
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const lastSource = Object.create(null); // id -> the source object last registered (a cheap identity fast path)
  const holds = (SF, id) => SF.isFace(id) && Object.prototype.hasOwnProperty.call(registeredHash, id);

  /** Parse + register. Returns { ok, errors, id?, label?, source? }. */
  const importFont = (text, opts = {}) => {
    const r = parse(text);
    if (!r.ok) return r;
    const SF = Vectura.StrokeFont;
    if (!SF || !SF.registerFace) return { ok: false, errors: ['The stroke font engine is not ready yet. Try again in a moment.'] };
    const hash = hashSource(r.source);
    let id = opts.asId || r.id;
    if (!opts.asId && holds(SF, id) && registeredHash[id] !== hash) id = `${r.id}-${hash.slice(0, 6)}`;
    if (!(holds(SF, id) && registeredHash[id] === hash)) {
      SF.registerFace(Object.assign({}, r.face, { id }));
      registeredHash[id] = hash;
    }
    lastSource[id] = r.source;
    return { ok: true, errors: [], id, label: r.label, source: r.source };
  };

  const flatToPoints = (flat) => {
    const out = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push([r3(flat[i]), r3(flat[i + 1])]);
    return out;
  };

  /** Build the JSON document for a face id (bundled, imported, or the built-in Vectura face). */
  const exportFont = (faceId) => {
    const SF = Vectura.StrokeFont;
    if (!SF) return null;
    const data = SF.faceData ? SF.faceData(faceId) : null;
    const glyphs = {};
    let label; let metrics; let alias;
    if (data) {
      label = data.label;
      Object.keys(data.glyphs).forEach((k) => {
        const g = data.glyphs[k];
        const o = { advance: g.w, strokes: g.s.map(flatToPoints) };
        if (g.c && g.c.some((f) => f)) o.curves = g.c.slice();
        glyphs[k] = o;
      });
      const mm = data.metrics || {};
      metrics = { capHeight: CAP, baseline: CAP, xHeight: r3(CAP - (isNum(mm.xTop) ? mm.xTop : 6)), descender: r3((isNum(mm.descent) ? mm.descent : 19) - CAP) };
      if (isNum(mm.mono)) metrics.mono = mm.mono;
      alias = data.alias;
    } else {
      // The built-in Vectura face (one family; style variants are transforms).
      label = 'Vectura';
      const G = SF.builtinGlyphs ? SF.builtinGlyphs() : {};
      Object.keys(G).forEach((k) => {
        const o = { advance: G[k].w, strokes: G[k].s.map((st) => st.map((p) => [r3(p[0]), r3(p[1])])) };
        const cv = G[k].s.map((st) => (st.curve ? 1 : 0));
        if (cv.some((f) => f)) o.curves = cv;
        glyphs[k] = o;
      });
      metrics = { capHeight: CAP, baseline: CAP, xHeight: r3(CAP - 6), descender: 5, mono: 11 };
    }
    const doc = { format: FORMAT, version: VERSION, id: String(faceId || 'vectura').replace(/^ss-(user-)?/, ''), label, yAxis: 'down', metrics, glyphs };
    if (alias) doc.alias = alias;
    return doc;
  };

  /** Ensure a stored custom font (layer.params.customFontData) is registered. */
  const ensure = (faceId, source) => {
    const SF = Vectura.StrokeFont;
    if (!SF || !faceId || typeof faceId !== 'string' || faceId.indexOf(ID_PREFIX) !== 0) return false;
    if (!source) return SF.isFace(faceId);
    if (SF.isFace(faceId) && lastSource[faceId] === source) return true;
    // The layer's own source decides: an id that holds a different font is re-registered with this one.
    const p = parse(source);
    if (!p.ok) return SF.isFace(faceId);
    const hash = hashSource(p.source);
    if (faceId !== p.id && faceId !== `${p.id}-${hash.slice(0, 6)}`) return false;
    if (holds(SF, faceId) && registeredHash[faceId] === hash) { lastSource[faceId] = source; return true; }
    const r = importFont(source, { asId: faceId });
    return r.ok && r.id === faceId;
  };

  Vectura.StrokeFontJson = { FORMAT, VERSION, LIMITS, ID_PREFIX, validate, parse, importFont, exportFont, ensure };
})();
