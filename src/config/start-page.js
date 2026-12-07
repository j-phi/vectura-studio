/**
 * Start Page configuration — window.Vectura.START_PAGE.
 *
 * Defaults, enums, limits and shortcut labels for the Start Page, plus
 * sanitize(), which turns any untrusted object (a saved preference snapshot,
 * an import) into a complete, valid `startPage` preference object.
 * Identity text (name, practice line, cover word) is a preference only and is
 * never written into .vectura files.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  // Cover type (the big Name in Ink / Specimen word). The typefaces on offer, the size range and the GLOBAL defaults.
  // Admin: in Developer Mode (Document Setup > Contributor / Presets) use Start Page settings > Cover > "Set as global default", or set the defaults for everyone either in the ADMIN_BUILTIN block below, or by defining `window.Vectura.START_PAGE_ADMIN = { coverFont, coverScale,
  // lockCoverType }` in a script that loads before this file (so a deployment can change them without editing source).
  // A user's own choice (Start Page settings > Cover > Typeface / Size) is saved with their preferences and wins, unless
  // `lockCoverType` is true: then the admin values apply to everyone and the controls are disabled. A user who picks the
  // global default again is stored as "no choice", so later admin changes reach them too.
  // Faces with a `slug` are web faces from the same catalog the Type tool uses (fontsource); the cover loads only the one
  // chosen, at its `weight`, before it measures the word. `group` is the picker section and sets the CSS generic fallback.
  const FALLBACK = { Sans: 'system-ui, sans-serif', Serif: 'Georgia, "Times New Roman", serif', Slab: 'Rockwell, Georgia, serif', Display: 'Impact, system-ui, sans-serif', Script: '"Brush Script MT", cursive', Mono: 'ui-monospace, monospace' };
  const web = (id, family, slug, group, weight) => Object.freeze({ id, name: family, family, slug, group, weight, kern: false, css: `"${family}", ${FALLBACK[group]}` });
  const COVER_FONTS = Object.freeze([
    Object.freeze({ id: 'grotesk', name: 'Space Grotesk', group: 'Sans', css: '"Space Grotesk", system-ui, sans-serif', weight: 700, kern: true }),
    Object.freeze({ id: 'sans', name: 'System sans', group: 'Sans', css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', weight: 700, kern: false }),
    web('inter', 'Inter', 'inter', 'Sans', 800),
    web('montserrat', 'Montserrat', 'montserrat', 'Sans', 800),
    web('outfit', 'Outfit', 'outfit', 'Sans', 800),
    web('bricolage', 'Bricolage Grotesque', 'bricolage-grotesque', 'Sans', 800),
    Object.freeze({ id: 'serif', name: 'Georgia (system serif)', group: 'Serif', css: 'Georgia, "Times New Roman", Times, serif', weight: 700, kern: false }),
    web('playfair', 'Playfair Display', 'playfair-display', 'Serif', 700),
    web('dm-serif', 'DM Serif Display', 'dm-serif-display', 'Serif', 400),
    web('instrument-serif', 'Instrument Serif', 'instrument-serif', 'Serif', 400),
    web('fraunces', 'Fraunces', 'fraunces', 'Serif', 700),
    web('eb-garamond', 'EB Garamond', 'eb-garamond', 'Serif', 700),
    web('cormorant', 'Cormorant Garamond', 'cormorant-garamond', 'Serif', 700),
    web('baskerville', 'Libre Baskerville', 'libre-baskerville', 'Serif', 700),
    web('gloock', 'Gloock', 'gloock', 'Serif', 400),
    web('zilla-slab', 'Zilla Slab', 'zilla-slab', 'Slab', 700),
    web('arvo', 'Arvo', 'arvo', 'Slab', 700),
    web('anton', 'Anton', 'anton', 'Display', 400),
    web('bebas', 'Bebas Neue', 'bebas-neue', 'Display', 400),
    web('oswald', 'Oswald', 'oswald', 'Display', 700),
    web('abril', 'Abril Fatface', 'abril-fatface', 'Display', 400),
    web('lobster', 'Lobster', 'lobster', 'Script', 400),
    web('dancing', 'Dancing Script', 'dancing-script', 'Script', 700),
    Object.freeze({ id: 'mono', name: 'JetBrains Mono', group: 'Mono', css: '"JetBrains Mono", ui-monospace, monospace', weight: 700, kern: false }),
    web('space-mono', 'Space Mono', 'space-mono', 'Mono', 700),
    web('plex-mono', 'IBM Plex Mono', 'ibm-plex-mono', 'Mono', 700),
  ]);
  // The file one web face loads from (latin subset, its cover weight).
  const COVER_FONT_BASE = 'https://cdn.jsdelivr.net/fontsource/fonts';
  const coverFontUrl = (f) => (f && f.slug ? `${COVER_FONT_BASE}/${f.slug}@latest/latin-${f.weight}-normal.woff2` : '');
  const COVER_SCALE = Object.freeze({ min: 50, max: 100, step: 5 }); // % of the size that fits the column (100 = as large as fits)
  const fontId = (v, fallback) => (COVER_FONTS.some((f) => f.id === v) ? v : fallback);
  const scaleOf = (v, fallback) => {
    if (v === null || v === '' || !Number.isFinite(+v)) return fallback;
    const s = Math.round(Math.max(COVER_SCALE.min, Math.min(COVER_SCALE.max, +v)) / COVER_SCALE.step) * COVER_SCALE.step;
    return s;
  };
  const ADMIN_IN = (Vectura.START_PAGE_ADMIN && typeof Vectura.START_PAGE_ADMIN === 'object') ? Vectura.START_PAGE_ADMIN : {};
  // <admin-defaults:begin> Developer Mode > Start Page settings > "Set as global default" rewrites this block; keep both markers.
  const ADMIN_BUILTIN = Object.freeze({ coverFont: 'grotesk', coverScale: 100, lockCoverType: false });
  // <admin-defaults:end>
  const ADMIN = Object.freeze({
    coverFont: fontId(ADMIN_IN.coverFont, ADMIN_BUILTIN.coverFont),
    coverScale: scaleOf(ADMIN_IN.coverScale, ADMIN_BUILTIN.coverScale),
    lockCoverType: ADMIN_IN.lockCoverType === undefined ? ADMIN_BUILTIN.lockCoverType === true : ADMIN_IN.lockCoverType === true,
  });
  const ADMIN_BEGIN = '// <admin-defaults:begin>';
  const ADMIN_END = '// <admin-defaults:end>';
  // The ADMIN_BUILTIN block for { coverFont, coverScale, lockCoverType } (validated), ready to paste or write back.
  const adminRegion = (v) => {
    const o = v && typeof v === 'object' ? v : {};
    const font = fontId(o.coverFont, ADMIN_BUILTIN.coverFont);
    const scale = scaleOf(o.coverScale, ADMIN_BUILTIN.coverScale);
    return `${ADMIN_BEGIN} Developer Mode > Start Page settings > "Set as global default" rewrites this block; keep both markers.\n`
      + `  const ADMIN_BUILTIN = Object.freeze({ coverFont: '${font}', coverScale: ${scale}, lockCoverType: ${o.lockCoverType === true} });\n  ${ADMIN_END}`;
  };
  // Replace the marker-delimited block in the source text of this file; throws when the markers are missing.
  const replaceAdminRegion = (source, region) => {
    const a = String(source).indexOf(ADMIN_BEGIN);
    const b = String(source).indexOf(ADMIN_END);
    if (a < 0 || b < a) throw new Error('This file does not contain the admin-defaults markers. Pick src/config/start-page.js.');
    return String(source).slice(0, a) + region + String(source).slice(b + ADMIN_END.length);
  };

  const DEFAULTS = Object.freeze({
    showOnLaunch: true,
    coverStyle: 'mosaic',
    coverFont: ADMIN.coverFont,
    coverScale: ADMIN.coverScale,
    showName: false,
    showLine: false,
    motionStill: false,
    railCollapsed: false,
    visiblePlates: 5,
    showExamples: true, // example plates show beside (after) the user's own works; unchecked hides them
    animateIn: 'plot',
    hover: 'default',
    colorMode: 'curated',
    seed: null,
    coverWord: 'vectura',
    customWord: '',
    name: '',
    practiceLine: '',
    newPaper: 'A3',
    // "Use as cover": the chosen piece's id (colors follow the page mode), its framing and special fill kind.
    coverArtId: '',
    coverFrame: null,
    coverFill: '',
    communityNotify: false,
    // Per-slot cover choices set in Start Page settings. coverArt: a piece id per style ('' = automatic; mosaic is per
    // letter). coverColors: a stored colorway per slot (null = follow the page colorway).
    coverArt: Object.freeze({ mosaic: Object.freeze([]), word: '', band: '' }),
    coverColors: Object.freeze({ mosaic: Object.freeze([]), word: null, band: null }),
  });

  const ENUMS = Object.freeze({
    coverStyle: Object.freeze(['mosaic', 'word', 'band']),
    colorMode: Object.freeze(['curated', 'mono', 'basic', 'wildcard']),
    animateIn: Object.freeze(['plot', 'sweep', 'fade-up', 'ink-bleed', 'stroke-cascade', 'scan-lines', 'iris', 'none']),
    hover: Object.freeze([
      'default', 'none', 'retrigger', 'lift', 'glare', 'replot',
      'holo', 'ripple', 'stipple', 'breeze', 'gravity', 'current',
    ]),
    visiblePlates: Object.freeze([0, 1, 3, 5, 10, 15, 20, 'all']),
    coverWord: Object.freeze(['vectura', 'vectura-studio', 'last-name', 'first-last', 'studies', 'botanicals', 'experiments', 'custom']),
    newPaper: Object.freeze(['A4', 'A3', 'Letter', '9x12']),
  });

  // What counts as a genuine click that opens art (StartPageDom.onOpenClick). Anything past these is a drag (orbit,
  // pan) or a long press, and the click the browser fires on release is swallowed. 350 ms sits under the ~500 ms OS
  // long-press and above a deliberate click (typically 80-250 ms); touch gets a looser radius for finger wobble.
  const CLICK = Object.freeze({ maxMovePx: 5, maxMoveTouchPx: 10, maxPressMs: 350, clickGapMs: 700 });

  // When a mounted plate drops its canvases. Dropping then remounting churned at fling speed and flashed bare page, so a list
  // shorter than `minPlates` never drops. A longer one drops only plates more than `screens` viewport heights from the scroller's
  // viewport, and only after they have stayed away for `idleMs`. (Plates still mount lazily, 800 px ahead of the viewport.)
  const PLATE_DROP = Object.freeze({ minPlates: 24, screens: 3, idleMs: 10000 });

  // A list that never drops (shorter than PLATE_DROP.minPlates) mounts its not-yet-mounted plates ahead of time, one at a time,
  // when the browser is idle (requestIdleCallback, at most idleTimeoutMs wait; setTimeout fallbackMs where it is missing).
  const PLATE_PREMOUNT = Object.freeze({ enabled: true, idleTimeoutMs: 2000, fallbackMs: 120 });

  // A 3D piece (Scene 3D / Object 3D / the 3D models) is a still drawing framed on its dense body ('focus' fit; see art-geometry.js).
  // `pad` is the air around it on a plate (a fraction of each side); `padDisc` is the larger air on a round plate, whose corners are cut.
  const PLATE_3D = Object.freeze({ pad: 0.1, padDisc: 0.2 });

  // The idle sway of the live 3D models (orbit3d.js) redraws at `fps`; with `crowdAt` or more models swaying on screen at once,
  // or when a frame costs more than `overrunMs` to draw, each model drops to `crowdFps`.
  const ORBIT_SWAY = Object.freeze({ fps: 15, crowdFps: 8, crowdAt: 2, overrunMs: 24 });

  const LIMITS = Object.freeze({
    recentsShown: 8,
    entriesMax: 48,
    docsMaxBytes: 40 * 1024 * 1024,
    // Display-only plate lines (core/start-page/plate-lines.js): a dense work whose export SVG is too big to keep as its thumbnail
    // gets a flattened + simplified vector copy that fits `plateLinesBytes` (the builder's budget, ground rect included);
    // the store refuses a plate over `plateBytesMax`.
    plateLinesBytes: 600 * 1024,
    plateBytesMax: 640 * 1024,
    plateBackfillDelayMs: 4000, // the one-time plate backfill (core/start-page/plate-backfill.js) waits this long after launch, then runs idle
    textMax: Object.freeze({ name: 60, practiceLine: 120, customWord: 24 }),
  });

  const SHORTCUTS = Object.freeze({
    startPage: 'Shift+Cmd+H',
    newCanvas: 'Cmd+N',
    openRecent: 'Alt+Cmd+1..8',
  });

  // Identity text allows letters, numbers, punctuation and symbols (e.g. "Line + Design"). Only control/format
  // characters and angle brackets (markup) are dropped; the text is always rendered via textContent.
  const DISALLOWED_TEXT = /[\p{C}<>]/gu;
  const SEED_RE = /^[A-Z0-9]{5}$/;

  const text = (value, max, fallback) => {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.replace(DISALLOWED_TEXT, '').replace(/\s+/g, ' ').trim();
    return cleaned.slice(0, max).trim();
  };
  const ID_RE = /^[\w:#.\-]{1,80}$/;
  const FILL_RE = /^[a-z][a-z-]{0,31}$/;
  const num = (v, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : null);
  const frame = (v) => {
    if (!v || typeof v !== 'object') return null;
    const z = num(v.z, 0.5, 4);
    const cx = num(v.cx, 0, 1); const cy = num(v.cy, 0, 1);
    const out = {};
    if (v.fit === 'cover' || v.fit === 'contain') out.fit = v.fit;
    if (z != null) out.z = Math.round(z * 1000) / 1000;
    if (cx != null && cy != null) { out.cx = Math.round(cx * 1000) / 1000; out.cy = Math.round(cy * 1000) / 1000; }
    return Object.keys(out).length ? out : null;
  };
  const SLOTS_MAX = 40;
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;
  const KEY_RE = /^[\w:.\-|#]{1,80}$/;
  const artId = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : '');
  const trimTail = (list, empty) => { const out = list.slice(); while (out.length && out[out.length - 1] === empty) out.pop(); return out; };
  const colorway = (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    if (![v.paper, v.ink].every((c) => typeof c === 'string' && HEX_RE.test(c))) return null;
    const ink = v.ink.toLowerCase();
    const textInk = typeof v.textInk === 'string' && HEX_RE.test(v.textInk) ? v.textInk.toLowerCase() : ink;
    return {
      key: typeof v.key === 'string' && KEY_RE.test(v.key) ? v.key : 'custom',
      paper: v.paper.toLowerCase(),
      ink,
      ink2: typeof v.ink2 === 'string' && HEX_RE.test(v.ink2) ? v.ink2.toLowerCase() : null,
      textInk,
      paperName: text(v.paperName, 60, ''),
      penName: text(v.penName, 60, ''),
    };
  };
  const objectOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const coverArt = (v) => {
    const o = objectOf(v);
    return { mosaic: trimTail((Array.isArray(o.mosaic) ? o.mosaic : []).slice(0, SLOTS_MAX).map(artId), ''), word: artId(o.word), band: artId(o.band) };
  };
  const coverColors = (v) => {
    const o = objectOf(v);
    return { mosaic: trimTail((Array.isArray(o.mosaic) ? o.mosaic : []).slice(0, SLOTS_MAX).map(colorway), null), word: colorway(o.word), band: colorway(o.band) };
  };
  const oneOf = (list, value, fallback) => (list.includes(value) ? value : fallback);
  const bool = (value, fallback) => (value === undefined ? fallback : Boolean(value));

  const sanitize = (input) => {
    const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const has = (k) => Object.prototype.hasOwnProperty.call(src, k);
    const pick = (k) => (has(k) ? src[k] : undefined);

    let plates = pick('visiblePlates');
    if (typeof plates === 'string' && plates !== 'all' && plates.trim() !== '') plates = Number(plates);
    let seed = pick('seed');
    seed = typeof seed === 'string' ? seed.toUpperCase() : null;

    return {
      showOnLaunch: bool(pick('showOnLaunch'), DEFAULTS.showOnLaunch),
      coverStyle: oneOf(ENUMS.coverStyle, pick('coverStyle'), DEFAULTS.coverStyle),
      coverFont: fontId(pick('coverFont'), DEFAULTS.coverFont),
      coverScale: scaleOf(pick('coverScale'), DEFAULTS.coverScale),
      showName: bool(pick('showName'), DEFAULTS.showName),
      showLine: bool(pick('showLine'), DEFAULTS.showLine),
      motionStill: bool(pick('motionStill'), DEFAULTS.motionStill),
      railCollapsed: bool(pick('railCollapsed'), DEFAULTS.railCollapsed),
      visiblePlates: oneOf(ENUMS.visiblePlates, plates, DEFAULTS.visiblePlates),
      showExamples: bool(pick('showExamples'), DEFAULTS.showExamples),
      animateIn: oneOf(ENUMS.animateIn, pick('animateIn'), DEFAULTS.animateIn),
      hover: oneOf(ENUMS.hover, pick('hover'), DEFAULTS.hover),
      colorMode: oneOf(ENUMS.colorMode, pick('colorMode'), DEFAULTS.colorMode),
      seed: seed && SEED_RE.test(seed) ? seed : null,
      coverWord: oneOf(ENUMS.coverWord, pick('coverWord'), DEFAULTS.coverWord),
      customWord: text(pick('customWord'), LIMITS.textMax.customWord, DEFAULTS.customWord),
      name: text(pick('name'), LIMITS.textMax.name, DEFAULTS.name),
      practiceLine: text(pick('practiceLine'), LIMITS.textMax.practiceLine, DEFAULTS.practiceLine),
      newPaper: oneOf(ENUMS.newPaper, pick('newPaper'), DEFAULTS.newPaper),
      coverArtId: typeof pick('coverArtId') === 'string' && ID_RE.test(pick('coverArtId')) ? pick('coverArtId') : DEFAULTS.coverArtId,
      coverFrame: frame(pick('coverFrame')),
      coverFill: typeof pick('coverFill') === 'string' && FILL_RE.test(pick('coverFill')) ? pick('coverFill') : DEFAULTS.coverFill,
      communityNotify: bool(pick('communityNotify'), DEFAULTS.communityNotify),
      coverArt: coverArt(pick('coverArt')),
      coverColors: coverColors(pick('coverColors')),
    };
  };

  // The type the cover sets for a preference object: { id, css, weight, kern, scale (percent) }. The admin lock wins.
  const coverType = (prefs) => {
    const p = prefs && typeof prefs === 'object' ? prefs : {};
    const locked = ADMIN.lockCoverType && !(Vectura.DevMode && Vectura.DevMode.isOn && Vectura.DevMode.isOn()); // Developer Mode edits the defaults, so it sees its own pick
    const id = locked ? ADMIN.coverFont : fontId(p.coverFont, ADMIN.coverFont);
    const scale = locked ? ADMIN.coverScale : scaleOf(p.coverScale, ADMIN.coverScale);
    return Object.assign({}, COVER_FONTS.find((f) => f.id === id), { scale });
  };

  Vectura.START_PAGE = Object.freeze({ DEFAULTS, ENUMS, LIMITS, PLATE_DROP, PLATE_PREMOUNT, PLATE_3D, ORBIT_SWAY, CLICK, SHORTCUTS, COVER_FONTS, COVER_SCALE, coverFontUrl, ADMIN, adminRegion, replaceAdminRegion, coverType, sanitize });
})();
