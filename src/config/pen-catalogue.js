/**
 * Pen product catalog — window.Vectura.PEN_CATALOGUE.   (w2-ink-b)
 *
 * Real pen products (brand, family, nib sizes, colours) mapped onto the pen
 * MODELS in src/config/pen-models.js, so every rendering trait (edge, bleed,
 * skips, blobs, special inks) comes from the model for free. A catalogue
 * entry never owns rendering numbers; it only says "this product is that
 * model at this size in this colour". Preview only: SVG export plots
 * pen.width in pen.color.
 *
 * Family record
 *   id          unique, lowercase [a-z0-9-]
 *   brand / family / product    display names
 *   kind        'fineliner' | 'gel' | 'marker' | 'rollerball' | 'paint' | 'metallic' | 'pencil'
 *   model       id of an existing pen model (PEN_MODELS.MODELS)
 *   sizes[]     { label, modelSize?, nominalMm?, laidMm?, estimated? }
 *                 modelSize: a size label of the model; nominal and laid width
 *                            then come from the model (so they cannot drift)
 *                 nominalMm / laidMm: the product's own values when the model
 *                            has no matching size (laid = what the pen puts on
 *                            paper, written to pen.width)
 *                 estimated: true = laid width worked out from the model's
 *                            ratio, not measured or published
 *   defaultSize size label picked first
 *   colours[]   { name, code?, hex?, effect?, approx?, ink? }
 *                 code: the maker's colour number, ONLY where confirmed from a
 *                       maker or retailer stock list (never invented)
 *                 hex:  omitted = the model colour of the same name
 *                 ink:  per-colour ink overrides (PEN_MODELS.INK_KEYS)
 *   ink         family-wide ink overrides (e.g. graphite)
 *   estimated   true = the model mapping itself is a stand-in (no exact model)
 *   source      { note, urls[] } where the sizes / codes come from
 *
 * Colour hexes are our approximations of the maker's names (approx).
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const DOC = 'docs/pen-models.md';
  const src = (note, urls = []) => Object.freeze({ note, urls: Object.freeze(urls.slice()) });
  const MICRON_PDF = 'https://www.jacksonsart.com/media/pdf/pigma-micron.pdf';
  const POSCA_PDF = 'https://cdn.shopify.com/s/files/1/2714/2506/files/Posca_Pen_Guide.pdf';
  const STAEDTLER = 'https://www.staedtler.com/uk/en/products/products-for-colouring/fineliners/pigment-liner-308-fineliner-m308/';

  const col = (name, extra = {}) => Object.freeze({ name, ...extra });
  const sz = (label, modelSize, extra = {}) => Object.freeze({ label, modelSize, ...extra });
  const own = (label, nominalMm, laidMm, estimated = true) => Object.freeze({ label, nominalMm, laidMm, estimated });

  // Graphite grades are shown as "colours": the hex is the mark's grey, the
  // ink override its density (estimated: no manufacturer publishes either).
  const GRAPHITE = [
    col('2H', { hex: '#8e9094', approx: true, ink: { opacity: 0.5, roughness: 0.2 } }),
    col('H', { hex: '#7a7c80', approx: true, ink: { opacity: 0.6, roughness: 0.22 } }),
    col('HB', { hex: '#5e6064', approx: true, ink: { opacity: 0.72, roughness: 0.26 } }),
    col('B', { hex: '#4a4c50', approx: true, ink: { opacity: 0.8, roughness: 0.28 } }),
    col('2B', { hex: '#3c3e42', approx: true, ink: { opacity: 0.86, roughness: 0.3 } }),
    col('4B', { hex: '#2e3034', approx: true, ink: { opacity: 0.92, roughness: 0.33 } }),
    col('6B', { hex: '#232528', approx: true, ink: { opacity: 0.96, roughness: 0.36 } }),
  ];
  const GRAPHITE_INK = { wetness: 0.05, skips: 0.06, jitter: 0.12 };

  const FAMILIES = [
    {
      id: 'sakura-pigma-micron', brand: 'Sakura', family: 'Pigma Micron', product: 'Pigma Micron fineliner', kind: 'fineliner',
      model: 'sakura-pigma-micron', defaultSize: '05',
      codedSizes: ['005', '01', '02', '03', '05', '08'],
      sizes: [sz('003', '003'), sz('005', '005'), sz('01', '01'), sz('02', '02'), sz('03', '03'), sz('04', '04'), sz('05', '05'), sz('08', '08'), sz('10', '10'), sz('12', '12')],
      colours: [
        col('Black', { code: '49' }), col('Blue', { code: '36' }), col('Red', { code: '19' }), col('Green', { code: '29' }),
        col('Brown', { code: '12' }), col('Burgundy', { code: '22', sizes: ['05'] }), col('Purple', { code: '24' }), col('Rose', { code: '21' }),
        col('Orange', { code: '05' }), col('Yellow', { code: '03', sizes: ['05'] }), col('Fresh Green', { code: '32', sizes: ['05'] }), col('Royal Blue', { code: '138', sizes: ['05'] }),
        col('Sepia', { code: '117' }), col('Gray (cool)'),
      ],
      source: src('Color codes are the number after the nib size in the Sakura stock numbers (XSDK005-49 = 005, black), from the Jackson\'s Art Micron list. Sizes 005, 01, 02, 03, 05 and 08 are confirmed there (codes are only shown on those; Yellow, Royal Blue, Burgundy and Fresh Green are listed in 05 only); 003, 04, 10 and 12 follow the model sizes (Sakura tip sizes).', [MICRON_PDF]),
    },
    {
      id: 'staedtler-pigment-liner-308', brand: 'Staedtler', family: 'Pigment Liner 308', product: 'Pigment Liner 308', kind: 'fineliner',
      model: 'staedtler-pigment-liner-308', defaultSize: '0.3',
      sizes: [sz('0.05', '0.05'), sz('0.1', '0.1'), sz('0.2', '0.2'), sz('0.3', '0.3'), sz('0.4', '0.4'), sz('0.5', '0.5'), sz('0.6', '0.6'), sz('0.7', '0.7'), sz('0.8', '0.8'), sz('1.0', '1.0'), sz('1.2', '1.2')],
      colours: [
        col('Black', { code: '9' }), col('Red'), col('Blue'), col('Green'), col('Brown'), col('Orange'), col('Violet'), col('Yellow'), col('Grey'),
      ],
      source: src('Line widths and the black code (-9, e.g. 30805-9 = 0.5 black) are from the Staedtler product page; other color codes are not published there, so none are given. Laid widths are estimated (nominal + 0.02 / 0.04).', [STAEDTLER]),
    },
    {
      id: 'uni-pin-fineliner', brand: 'Uni', family: 'PIN', product: 'uni PIN fineliner', kind: 'fineliner',
      model: 'uni-pin-fineliner', defaultSize: '0.3',
      sizes: [sz('0.03', '0.03'), sz('0.05', '0.05'), sz('0.1', '0.1'), sz('0.2', '0.2'), sz('0.3', '0.3'), sz('0.4', '0.4'), sz('0.5', '0.5'), sz('0.8', '0.8')],
      colours: [col('Black'), col('Sepia'), col('Dark Grey'), col('Light Grey')],
      source: src(`Nominal widths from retailer listings; laid widths are estimated. See ${DOC} (uni-pin-fineliner).`),
    },
    {
      id: 'pilot-g2', brand: 'Pilot', family: 'G2', product: 'G2 retractable gel', kind: 'gel',
      model: 'pilot-g2', defaultSize: '0.7',
      sizes: [sz('0.38', '0.38'), sz('0.5', '0.5'), sz('0.7', '0.7'), sz('1.0', '1.0')],
      colours: [col('Black'), col('Blue'), col('Red'), col('Green'), col('Purple'), col('Turquoise'), col('Orange'), col('Pink'), col('Navy'), col('Burgundy')],
      source: src(`Tip sizes from JetPens; laid widths estimated at about 0.6 of the ball size. See ${DOC} (pilot-g2).`),
    },
    {
      id: 'pilot-juice', brand: 'Pilot', family: 'Juice', product: 'Juice gel', kind: 'gel',
      model: 'pilot-g2', defaultSize: '0.5', estimated: true,
      sizes: [sz('0.38', '0.38', { estimated: true }), sz('0.5', '0.5', { estimated: true }), sz('0.7', '0.7', { estimated: true })],
      colours: [col('Black'), col('Blue'), col('Red'), col('Green'), col('Purple'), col('Orange'), col('Pink'), col('Navy'), col('Burgundy')],
      source: src(`Tip sizes 0.38 / 0.5 / 0.7 are the common Juice sizes; the model is the Pilot G2 (same maker, gel ink), so laid widths and colors are estimated. See ${DOC}.`),
    },
    {
      id: 'pilot-hi-tec-c', brand: 'Pilot', family: 'Hi-Tec-C', product: 'Hi-Tec-C needle-point gel', kind: 'gel',
      model: 'pentel-energel', defaultSize: '0.4', estimated: true,
      sizes: [own('0.25', 0.25, 0.18), own('0.3', 0.3, 0.2), own('0.4', 0.4, 0.26), own('0.5', 0.5, 0.3)],
      colours: [col('Black'), col('Blue'), col('Red')],
      source: src(`Needle-point gel ink, nominal sizes 0.25 / 0.3 / 0.4 / 0.5. No Hi-Tec-C model exists, so it borrows the EnerGel (needle gel); laid widths are estimated at the EnerGel ratio. See ${DOC} (pentel-energel).`),
    },
    {
      id: 'uniball-signo-um153', brand: 'Uni-ball', family: 'Signo Broad', product: 'Signo Broad UM-153', kind: 'gel',
      model: 'uniball-signo-broad-um153', defaultSize: '1.0',
      sizes: [sz('1.0', '1.0')],
      colours: [col('White'), col('Gold'), col('Silver'), col('Black'), col('Blue'), col('Red'), col('Green')],
      source: src(`White, gold and silver gel on dark stock. See ${DOC} (uniball-signo-broad-um153).`),
    },
    {
      id: 'uniball-signo-dx', brand: 'Uni-ball', family: 'Signo DX', product: 'Signo DX UM-151', kind: 'gel',
      model: 'pilot-g2', defaultSize: '0.5', estimated: true,
      sizes: [sz('0.38', '0.38', { estimated: true }), sz('0.5', '0.5', { estimated: true }), sz('0.7', '0.7', { estimated: true })],
      colours: [col('Black'), col('Blue'), col('Red')],
      source: src(`Common Signo DX sizes; no Signo DX model exists, so it borrows the Pilot G2 gel (estimated). See ${DOC}.`),
    },
    {
      id: 'sakura-gelly-roll-classic', brand: 'Sakura', family: 'Gelly Roll Classic', product: 'Gelly Roll Classic', kind: 'gel',
      model: 'sakura-gelly-roll-classic', defaultSize: '08',
      sizes: [sz('05', '05'), sz('06', '06'), sz('08', '08'), sz('10', '10')],
      colours: [col('White'), col('Black'), col('Blue'), col('Red'), col('Green'), col('Purple'), col('Royal Blue'), col('Brown'), col('Orange'), col('Pink'), col('Burgundy')],
      source: src(`Includes the white gel pen for dark stock. See ${DOC} (sakura-gelly-roll-classic).`),
    },
    {
      id: 'sakura-gelly-roll-metallic', brand: 'Sakura', family: 'Gelly Roll Metallic', product: 'Gelly Roll Metallic', kind: 'metallic',
      model: 'sakura-gelly-roll-metallic', defaultSize: '10',
      sizes: [sz('08', '08'), sz('10', '10')],
      colours: [col('Gold'), col('Silver'), col('Copper'), col('Metallic Blue'), col('Metallic Green'), col('Metallic Red'), col('Metallic Purple'), col('Metallic Pink')],
      source: src(`See ${DOC} (sakura-gelly-roll-metallic).`),
    },
    {
      id: 'sakura-gelly-roll-moonlight', brand: 'Sakura', family: 'Gelly Roll Moonlight', product: 'Gelly Roll Moonlight', kind: 'gel',
      model: 'sakura-gelly-roll-moonlight', defaultSize: '08',
      sizes: [sz('06', '06'), sz('08', '08'), sz('10', '10')],
      colours: [],
      source: src(`Fluorescent gel; colors come from the model. See ${DOC} (sakura-gelly-roll-moonlight).`),
    },
    {
      id: 'sakura-gelly-roll-stardust', brand: 'Sakura', family: 'Gelly Roll Stardust', product: 'Gelly Roll Stardust', kind: 'metallic',
      model: 'sakura-gelly-roll-stardust', defaultSize: '10 (bold)',
      sizes: [sz('fine', 'fine'), sz('10 (bold)', '10 (bold)')],
      colours: [],
      source: src(`Glitter gel; colors come from the model. See ${DOC} (sakura-gelly-roll-stardust).`),
    },
    {
      id: 'uni-posca', brand: 'Uni', family: 'Posca', product: 'Posca paint marker', kind: 'paint',
      model: 'uni-posca-pc1mr', defaultSize: 'PC-1MR',
      sizes: [
        sz('PC-1MR', 'PC-1MR (0.7 pin)'), sz('PC-1M', 'PC-1M (0.7-1.0 bullet)', { documentedMm: 1.0 }), sz('PC-3M', 'PC-3M (0.9-1.3)', { documentedMm: 1.5 }), sz('PC-5M', 'PC-5M (2.5)'),
      ],
      colours: [col('White'), col('Black'), col('Metallic Gold'), col('Metallic Silver'), col('Pink'), col('Light Blue'), col('Pastel Green'), col('Fluo Pink'), col('Fluo Yellow'), col('Ruby Red'), col('Prussian Blue')],
      source: src('Tip names and sizes (PC-1MR 0.7, PC-1M 1.0, PC-3M 1.5, PC-5M 2.5 mm) are from the Uni Posca Pen Guide; the pen model keeps nominal widths of 0.85 and 1.1 mm for PC-1M and PC-3M (laid 1.0 and 1.3), so the picker shows the documented widths and the line is flagged estimated. Posca color numbers are not in that guide, so none are given.', [POSCA_PDF]),
    },
    {
      id: 'sharpie-permanent', brand: 'Sharpie', family: 'Permanent', product: 'Sharpie Extra Fine / Ultra Fine / Fine', kind: 'marker',
      model: 'sharpie-ultra-fine', defaultSize: 'Ultra Fine',
      sizes: [sz('Extra Fine', 'Extra Fine'), sz('Ultra Fine', 'Ultra Fine'), sz('Fine', 'Fine')],
      colours: [col('Black'), col('Blue'), col('Red'), col('Turquoise'), col('Lime'), col('Berry'), col('Neon Pink'), col('Neon Orange')],
      source: src(`Nominal widths are the retailer-listed values (the maker publishes no mm); see ${DOC} for the conflicts table.`),
    },
    {
      id: 'stabilo-point-88', brand: 'Stabilo', family: 'Point 88', product: 'Point 88 fineliner', kind: 'fineliner',
      model: 'stabilo-point-88', defaultSize: '0.4',
      sizes: [sz('0.4', '0.4')],
      colours: [col('Black'), col('Blue'), col('Red'), col('Green'), col('Turquoise'), col('Pink'), col('Yellow'), col('Lilac'), col('Neon Orange'), col('Neon Pink'), col('Neon Yellow'), col('Neon Green')],
      source: src(`0.4 mm tip from stabilo.com. See ${DOC} (stabilo-point-88).`),
    },
    {
      id: 'pentel-sign-pen', brand: 'Pentel', family: 'Sign Pen S520', product: 'Sign Pen S520', kind: 'fineliner',
      model: 'pentel-sign-pen', defaultSize: 'fine fibre',
      sizes: [sz('fine fibre', 'fine fibre')],
      colours: [col('Black'), col('Blue'), col('Red'), col('Green')],
      source: src(`See ${DOC} (pentel-sign-pen); the width is a laid estimate (confidence 0.45).`),
    },
    {
      id: 'pentel-hybrid-dual-metallic', brand: 'Pentel', family: 'Hybrid Dual Metallic', product: 'Hybrid Dual Metallic K110', kind: 'metallic',
      model: 'pentel-hybrid-dual-metallic', defaultSize: '1.0',
      sizes: [sz('1.0', '1.0')],
      colours: [col('Black + Red'), col('Black + Green'), col('Blue + Metallic Blue'), col('Gold'), col('Silver'), col('Red + Gold')],
      source: src(`See ${DOC} (pentel-hybrid-dual-metallic).`),
    },
    {
      id: 'generic-foil-marker', brand: 'Generic', family: 'Foil / metallic marker', product: 'Foil or metallic paint marker', kind: 'metallic',
      model: 'uni-posca-pc1mr', defaultSize: '1.0', estimated: true,
      sizes: [own('0.7', 0.7, 0.8), own('1.0', 1.0, 1.0), own('2.0', 2.0, 1.6)],
      colours: [
        col('Gold', { hex: '#c8a24a', effect: 'metallic', approx: true }),
        col('Silver', { hex: '#c0c4ca', effect: 'metallic', approx: true }),
        col('Copper', { hex: '#b8673a', effect: 'metallic', approx: true }),
        col('Bronze', { hex: '#8a6a3a', effect: 'metallic', approx: true }),
      ],
      source: src(`Not one product: metallic paint markers share the Posca model with a metallic special ink. Widths and colors are estimated. See ${DOC}.`),
    },
    {
      id: 'generic-mechanical-pencil', brand: 'Generic', family: 'Mechanical pencil', product: 'Mechanical pencil (graphite lead)', kind: 'pencil',
      model: 'sakura-pigma-micron', defaultSize: '0.5', estimated: true,
      sizes: [own('0.3', 0.3, 0.3), own('0.5', 0.5, 0.5), own('0.7', 0.7, 0.7), own('0.9', 0.9, 0.9)],
      colours: GRAPHITE, ink: GRAPHITE_INK,
      source: src('Lead diameters 0.3 / 0.5 / 0.7 / 0.9 mm are the standard sizes. There is no graphite model: the line is the Pigma Micron with dry, grainy, translucent ink overrides, so widths and grade densities are estimated.'),
    },
    {
      id: 'staedtler-mars-lumograph', brand: 'Staedtler', family: 'Mars Lumograph', product: 'Mars Lumograph wood pencil', kind: 'pencil',
      model: 'sakura-pigma-micron', defaultSize: 'sharp', estimated: true,
      sizes: [own('sharp', 0.4, 0.45), own('worn', 0.8, 0.85)],
      colours: GRAPHITE, ink: GRAPHITE_INK,
      source: src('Grades 2H to 6B. A sharpened wood pencil lays roughly 0.4-0.9 mm depending on the point; both widths and the grade densities are estimates on the Pigma Micron model with graphite overrides.'),
    },
  ];

  const KINDS = Object.freeze({
    fineliner: 'Fineliners', gel: 'Gel pens', marker: 'Markers', rollerball: 'Rollerballs', paint: 'Paint markers', metallic: 'Metallic and glitter', pencil: 'Pencils',
  });
  const KIND_ORDER = Object.freeze(['fineliner', 'gel', 'metallic', 'paint', 'marker', 'rollerball', 'pencil']);

  // Nominal width bands for the picker filter (a family matches when any of
  // its sizes falls in [minMm, maxMm]).
  const WIDTH_BANDS = Object.freeze([
    Object.freeze({ id: 'xfine', label: 'Extra fine (to 0.25 mm)', minMm: 0, maxMm: 0.25 }),
    Object.freeze({ id: 'fine', label: 'Fine (0.26-0.4 mm)', minMm: 0.2501, maxMm: 0.4 }),
    Object.freeze({ id: 'medium', label: 'Medium (0.41-0.7 mm)', minMm: 0.4001, maxMm: 0.7 }),
    Object.freeze({ id: 'broad', label: 'Broad (0.71-1.2 mm)', minMm: 0.7001, maxMm: 1.2 }),
    Object.freeze({ id: 'xbroad', label: 'Extra broad (over 1.2 mm)', minMm: 1.2001, maxMm: 100 }),
  ]);

  const UI = Object.freeze({
    TAB: 'Catalog',
    SEARCH_PLACEHOLDER: 'Search pens (brand, product, color)',
    ALL_BRANDS: 'All brands',
    ALL_FAMILIES: 'All families',
    ALL_WIDTHS: 'Any width',
    NO_RESULTS: 'No pens match these filters.',
    SIZE: 'Size',
    COLOR: 'Color',
    ADD_DOCUMENT: 'Add to document',
    ADD_MY_PENS: 'Add to My pens',
    ESTIMATED: 'estimated',
    TOAST_ADDED: 'Added {name} to the document',
    TOAST_SAVED: 'Added {name} to My pens',
    TOAST_SAVE_FAILED: 'Could not add to My pens',
  });

  Vectura.PEN_CATALOGUE = {
    REV: '2026-12-ink-b2',
    // A size is flagged estimated when its model's confidence is below this.
    ESTIMATED_BELOW: 0.8,
    FAMILIES: Object.freeze(FAMILIES.map((f) => Object.freeze(f))),
    KINDS, KIND_ORDER, WIDTH_BANDS, UI,
  };
})();
