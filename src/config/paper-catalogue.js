/**
 * Brand paper catalogue — window.Vectura.PAPER_CATALOGUE.   (w2-ink-b)
 *
 * Named sheets mapped onto the built-in paper types (src/config/papers.js), so
 * the procedural paper renderer does the work. Picking one saves it to My
 * papers (a custom paper: base type + colour + a few realism parameters) and
 * applies it to the document. Preview only: SVG export stays plotter-clean.
 *
 *   id        unique [a-z0-9-]
 *   brand / name   menu text
 *   base      a built-in paper type (not 'none')
 *   color     stock colour (#rrggbb). Estimated unless the note says otherwise
 *   texture / bleed  the slider values a fresh pick starts from (0..1)
 *   params    optional overrides of PAPERS.PARAM_KEYS (clamped by PARAM_LIMITS)
 *   estimated true = colour and parameter tweaks are our reading of the sheet,
 *             not measured
 *   source    { note, urls[] }: what is stated by the maker, what is ours
 *
 * Gradient (two-stop linear / radial) papers are NOT in this catalogue: they
 * need a project-paper field, a renderer path and a panel control (see the
 * w2 ink-b lane note, Known gaps).
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const src = (note, urls = []) => Object.freeze({ note, urls: Object.freeze(urls.slice()) });
  const P = (o) => Object.freeze({ ...o, params: Object.freeze({ ...(o.params || {}) }) });

  const ENTRIES = [
    P({
      id: 'strathmore-bristol-smooth', brand: 'Strathmore', name: 'Bristol Smooth (300/400 series)', base: 'bristol-smooth',
      color: '#fbfbf7', texture: 0.25, bleed: 0.3, estimated: true,
      source: src('Plate-finish bristol board, the standard for fineliner and technical pens. Colour and bleed are the stock Bristol smooth values, not measured per series.'),
    }),
    P({
      id: 'strathmore-400-drawing', brand: 'Strathmore', name: '400 Series Drawing (medium surface)', base: 'bristol-vellum',
      color: '#f7f5ec', texture: 0.34, bleed: 0.4, estimated: true, params: { grainMm: 0.5, tooth: 0.32 },
      source: src('Medium-surface drawing paper (vellum-like tooth). Tooth is slightly raised from the vellum default; estimated.'),
    }),
    P({
      id: 'canson-xl-marker', brand: 'Canson', name: 'XL Marker (bleedproof)', base: 'bristol-smooth',
      color: '#fcfcfa', texture: 0.2, bleed: 0.15, estimated: true, params: { absorbency: 0.07, bleedMm: 0.018, feather: 0.03 },
      source: src('Smooth marker paper sold as bleedproof: ink sits on top, so absorbency, bleed radius and feathering are cut well below Bristol smooth. Values are estimated.'),
    }),
    P({
      id: 'clairefontaine-pollen', brand: 'Clairefontaine', name: 'Pollen (ivory, smooth)', base: 'bristol-smooth',
      color: '#f3ecd6', texture: 0.2, bleed: 0.35, estimated: true, params: { absorbency: 0.2, bleedMm: 0.04, feather: 0.12, mottle: 0.1 },
      source: src('Smooth ivory sheet liked for fountain pens and gel ink. The ivory tint and the slightly higher absorbency are our estimates; no maker data.'),
    }),
    P({
      id: 'arches-hot-press', brand: 'Arches', name: 'Hot Press watercolor', base: 'hot-press',
      color: '#f6f1e3', texture: 0.4, bleed: 0.45, estimated: true,
      source: src('Natural-white cotton hot press. Colour is estimated; the surface is the built-in hot-press paper.'),
    }),
    P({
      id: 'arches-cold-press', brand: 'Arches', name: 'Cold Press watercolor', base: 'cold-press',
      color: '#f5efe0', texture: 0.5, bleed: 0.55, estimated: true,
      source: src('Natural-white cotton cold press. Colour is estimated; the surface is the built-in cold-press paper.'),
    }),
    P({
      id: 'bienfang-graphics-360', brand: 'Bienfang', name: 'Graphics 360 (translucent marker)', base: 'tracing',
      color: '#eef0f1', texture: 0.3, bleed: 0.2, estimated: true,
      source: src('Translucent marker / layout paper; mapped to the tracing type. Estimated.'),
    }),
    P({
      id: 'generic-kraft', brand: 'Generic', name: 'Kraft (brown)', base: 'kraft',
      color: '#c39a6b', texture: 0.55, bleed: 0.5, estimated: false,
      source: src('The built-in kraft type, unchanged.'),
    }),
    P({
      id: 'generic-black', brand: 'Generic', name: 'Black paper', base: 'black',
      color: '#1c1c1e', texture: 0.5, bleed: 0.4, estimated: false,
      source: src('The built-in black stock, unchanged: use white gel, metallic or paint pens.'),
    }),
    P({
      id: 'generic-newsprint', brand: 'Generic', name: 'Newsprint pad', base: 'newsprint',
      color: '#e4dfd0', texture: 0.5, bleed: 0.7, estimated: false,
      source: src('The built-in newsprint type, unchanged: ink feathers noticeably.'),
    }),
  ];

  const UI = Object.freeze({
    BUTTON: 'Brand papers…',
    BUTTON_TITLE: 'Apply a named sheet (Bristol, Canson XL Marker, Strathmore, Arches, kraft, black…) and save it to My papers',
    TOAST_APPLIED: 'Applied {name} (saved in My papers)',
    TOAST_FAILED: 'Could not save {name} to My papers',
    ESTIMATED_SUFFIX: ' (estimated)',
  });

  Vectura.PAPER_CATALOGUE = { REV: '2026-12-ink-b1', ENTRIES: Object.freeze(ENTRIES), UI };
})();
