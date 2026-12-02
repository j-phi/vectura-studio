/**
 * Pen catalogue queries and pen building — window.Vectura.PenCatalogue.   (w2-ink-b)
 *
 * Reads Vectura.PEN_CATALOGUE (src/config/pen-catalogue.js, product families)
 * and Vectura.PEN_MODELS (rendering models). Pure: no DOM, no document writes.
 *
 *   families() / get(id) / brands() / familiesOf(brand)
 *   filter({ brand, family, band, kind, query })  -> families (catalogue order)
 *   sizesOf(family) -> [{ label, nominalMm, laidMm, estimated, modelSize }]
 *   coloursOf(family) -> [{ name, code, hex, effect, secondHex, approx, ink }]
 *   makePen(family, sizeLabel, colourName) -> a document / My pens pen record
 *   validate(family) -> [problem strings] (used by the unit tests)
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const cat = () => Vectura.PEN_CATALOGUE || { FAMILIES: [], WIDTH_BANDS: [] };
  const models = () => (Vectura.PEN_MODELS && Vectura.PEN_MODELS.MODELS) || Object.create(null);
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const lc = (s) => `${s ?? ''}`.toLowerCase();
  const round3 = (n) => Math.round(n * 1000) / 1000;

  const families = () => cat().FAMILIES;
  const get = (id) => families().find((f) => f.id === id) || null;
  const brands = () => Array.from(new Set(families().map((f) => f.brand)));
  const familiesOf = (brand) => families().filter((f) => !brand || f.brand === brand);
  const modelOf = (family) => (family && own(models(), family.model) ? models()[family.model] : null);

  const estimatedBelow = () => {
    const v = cat().ESTIMATED_BELOW;
    return Number.isFinite(v) ? v : 0.8;
  };
  // Estimated when flagged on the size or family, when the source note says
  // so, or when the model's own confidence is below the catalogue threshold.
  const isEstimated = (s, family, model) => {
    if (s.estimated || family.estimated) return true;
    if (model && Number.isFinite(model.confidence) && model.confidence < estimatedBelow()) return true;
    return /\bestimated\b/i.test(`${(family.source && family.source.note) || ''}`);
  };

  const sizesOf = (family) => {
    const model = modelOf(family);
    if (!family || !Array.isArray(family.sizes)) return [];
    return family.sizes.map((s) => {
      const ms = s.modelSize && model ? model.sizes.find((m) => m.label === s.modelSize) : null;
      const nominalMm = ms ? ms.nominalWidthMm : s.nominalMm;
      const laidMm = ms ? ms.laidWidthMm : s.laidMm;
      return {
        label: s.label,
        modelSize: ms ? ms.label : null,
        nominalMm,
        laidMm,
        // A size is estimated when flagged, when the family stands in for a
        // product with no model of its own, or when it carries its own widths
        // flagged as such. Model sizes inherit the model's confidence.
        estimated: isEstimated(s, family, model),
        // The width shown in pickers: the maker's documented value where the
        // model keeps a different nominal (documentedMm), else the nominal.
        displayMm: Number.isFinite(s.documentedMm) ? s.documentedMm : nominalMm,
      };
    });
  };

  // sizeLabel (optional): drop colours the maker does not stock in that size
  // (colour.sizes) and hide codes outside family.codedSizes.
  const coloursOf = (family, sizeLabel) => {
    const model = modelOf(family);
    const mc = (model && model.colours) || [];
    const byName = (name) => mc.find((c) => lc(c.name) === lc(name)) || null;
    const asColour = (c, extra = {}) => ({
      name: c.name,
      code: extra.code || null,
      hex: extra.hex || c.hex,
      effect: extra.effect || c.effect || 'plain',
      secondHex: c.secondHex || c.glowHex || null,
      approx: Boolean(extra.approx || c.approx),
      ink: extra.ink || null,
    });
    if (!family) return [];
    if (!family.colours || !family.colours.length) return mc.map((c) => asColour(c));
    const hasSize = sizeLabel !== undefined && sizeLabel !== null;
    const codeOk = !hasSize || !Array.isArray(family.codedSizes) || family.codedSizes.includes(sizeLabel);
    return family.colours
      .filter((c) => !hasSize || !Array.isArray(c.sizes) || c.sizes.includes(sizeLabel))
      .map((c) => {
        const base = byName(c.name) || { name: c.name };
        return asColour({ ...base, name: c.name }, codeOk ? c : { ...c, code: null });
      });
  };

  const bandOf = (id) => (cat().WIDTH_BANDS || []).find((b) => b.id === id) || null;

  const filter = ({ brand, family, band, kind, query } = {}) => {
    const b = band ? bandOf(band) : null;
    const q = lc(query).trim().split(/\s+/).filter(Boolean);
    return families().filter((f) => {
      if (brand && f.brand !== brand) return false;
      if (family && f.id !== family) return false;
      if (kind && f.kind !== kind) return false;
      if (b && !sizesOf(f).some((s) => s.nominalMm >= b.minMm && s.nominalMm <= b.maxMm)) return false;
      if (q.length) {
        const hay = lc([f.brand, f.family, f.product, f.kind, ...f.sizes.map((s) => s.label), ...coloursOf(f).map((c) => `${c.name} ${c.code || ''}`)].join(' '));
        if (!q.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  };

  const cleanInk = (...parts) => {
    const limits = (Vectura.PEN_MODELS && Vectura.PEN_MODELS.PARAM_LIMITS) || {};
    const out = {};
    parts.forEach((p) => {
      if (!p) return;
      Object.keys(p).forEach((k) => {
        const lim = limits[k];
        const v = p[k];
        if (!lim || typeof v !== 'number' || !Number.isFinite(v)) return;
        out[k] = Math.max(lim[0], Math.min(lim[1], v));
      });
    });
    return Object.keys(out).length ? out : null;
  };

  const newId = () => `pen-${Math.random().toString(36).slice(2, 9)}`;

  // A pen record (id, name, color, width + model fields). The size's laid
  // width is what pen.width plots; nibMm keeps the nominal nib for the Pen
  // Studio lab and pen files.
  const makePen = (family, sizeLabel, colourName) => {
    const f = typeof family === 'string' ? get(family) : family;
    if (!f) return null;
    const model = modelOf(f);
    if (!model) return null;
    const sizes = sizesOf(f);
    const size = sizes.find((s) => s.label === sizeLabel) || sizes.find((s) => s.label === f.defaultSize) || sizes[0];
    const colours = coloursOf(f, size && size.label);
    const colour = colours.find((c) => lc(c.name) === lc(colourName)) || colours[0];
    if (!size || !colour) return null;
    const penName = `${f.brand} ${f.family} ${size.label} ${colour.name}`;
    const short = `${f.family} ${size.label} ${colour.name}`;
    const pen = {
      id: newId(),
      name: (penName.length <= 48 ? penName : short).slice(0, 48),
      color: colour.hex,
      width: round3(size.laidMm),
    };
    const PM = Vectura.PenModel;
    if (PM && PM.applyModel) {
      PM.applyModel(pen, f.model, size.modelSize || undefined);
      pen.width = round3(size.laidMm);
      if (PM.syncSizeToWidth) PM.syncSizeToWidth(pen);
    } else {
      pen.model = f.model;
      pen.size = size.modelSize || 'custom';
    }
    pen.color = colour.hex;
    const fx = colour.effect || 'plain';
    if (fx !== (model.effect || 'plain')) pen.effect = fx;
    if (colour.secondHex && fx !== 'plain') pen.color2 = colour.secondHex;
    const ink = cleanInk(f.ink, colour.ink);
    if (ink) pen.ink = ink;
    pen.nibMm = size.nominalMm;
    const code = colour.code ? ` #${colour.code}` : '';
    pen.desc = `${f.brand} ${f.product} ${size.label}${code}${size.estimated ? ' (estimated)' : ''}`.slice(0, 80);
    return pen;
  };

  const validate = (family) => {
    const problems = [];
    const id = family && family.id;
    if (!family || typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) problems.push('bad id');
    if (!family) return problems;
    ['brand', 'family', 'product', 'kind'].forEach((k) => { if (!family[k] || typeof family[k] !== 'string') problems.push(`missing ${k}`); });
    if (!(cat().KINDS && own(cat().KINDS, family.kind))) problems.push(`unknown kind ${family.kind}`);
    const model = modelOf(family);
    if (!model) { problems.push(`unknown model ${family.model}`); return problems; }
    if (!family.source || !family.source.note) problems.push('missing source note');
    const sizes = sizesOf(family);
    if (!sizes.length) problems.push('no sizes');
    const seen = new Set();
    sizes.forEach((s) => {
      if (seen.has(s.label)) problems.push(`duplicate size ${s.label}`);
      seen.add(s.label);
      if (!(s.nominalMm > 0)) problems.push(`size ${s.label}: nominal width not positive`);
      if (!(s.laidMm > 0)) problems.push(`size ${s.label}: laid width not positive`);
    });
    family.sizes.forEach((s) => { if (s.modelSize && !model.sizes.some((m) => m.label === s.modelSize)) problems.push(`size ${s.label}: model has no size ${s.modelSize}`); });
    if (family.defaultSize && !seen.has(family.defaultSize)) problems.push(`defaultSize ${family.defaultSize} not in sizes`);
    const cols = coloursOf(family);
    if (!cols.length) problems.push('no colours');
    const names = new Set();
    cols.forEach((c) => {
      if (names.has(lc(c.name))) problems.push(`duplicate colour ${c.name}`);
      names.add(lc(c.name));
      if (!/^#[0-9a-f]{6}$/i.test(`${c.hex}`)) problems.push(`colour ${c.name}: no hex (not a model colour either)`);
    });
    return problems;
  };

  Vectura.PenCatalogue = { families, get, brands, familiesOf, filter, sizesOf, coloursOf, makePen, validate, bandOf };
})();
