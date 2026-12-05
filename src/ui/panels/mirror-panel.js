/**
 * Vectura mirror panel (v2 redesign).
 *
 * Replaces the legacy buildMirrorModifierControls() flat stack with:
 *   - Top: persistent mirror stack (rows with thumb / color dot / name / summary / eye / lock / trash).
 *   - Bottom: editor with a clickable type-chip header + 4-up picker mode.
 *   - Per-type config bodies: line / radial / arc / wallpaper.
 *   - Inline info popovers with backdrop, escape-to-close.
 *   - Drag-to-rotate angle dial with Shift = 15° snap.
 *
 * State model is unchanged — fields read straight from the existing
 * createMirror{Line,Radial,Arc,Wallpaper} factories:
 *   line:      angle, xShift, yShift, replacedSide ('positive'|'negative')
 *   radial:    count, mode, centerX, centerY, angle
 *   arc:       centerX, centerY, radius, arcStart, arcEnd, replacedSide,
 *              strength, falloff, clipToArc, rotationOffset, copies
 *   wallpaper: group, tileWidth, tileHeight, tileAngle, rotation, centerX, centerY, domainScale
 *
 * Built on the shared design-system components (src/ui/components/): StackRow (the stack), TypePicker
 * (the two-step picker), PictureToggle (Outer/Inner, Clip to arc/Free, modes), PairedSlider (two-column
 * sliders) and DialSlider (angle dials). Their markup keeps the mp-* classes as modifiers on top of the
 * generic vx-* ones, so the panel looks exactly as it did before the extraction.
 *
 * Entry point: window.Vectura.UI.MirrorPanel.build(uiCtx, layer, container).
 * algo-config-panel.js calls this when the active layer is a mirror modifier.
 *
 * Reorder grip uses the existing .noise-card / .noise-drop-indicator drag
 * machinery so it composes with the rest of the modifier stack styling.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  /* ---------- type metadata ---------- */
  const TYPES = {
    line:      { label: 'Line',      hue: 'var(--mirror-line-hue)',   hueRaw: '#4e9ee1', tag: 'Reflect across a straight axis',     preview: 'mp-prev-line'  },
    radial:    { label: 'Radial',    hue: 'var(--mirror-radial-hue)', hueRaw: '#c084fc', tag: 'N-fold kaleidoscope around a point', preview: 'mp-prev-radial' },
    arc:       { label: 'Arc',       hue: 'var(--mirror-arc-hue)',    hueRaw: '#f0a85f', tag: 'Reflect through a circular surface', preview: 'mp-prev-arc'    },
    wallpaper: { label: 'Wallpaper', hue: 'var(--mirror-wall-hue)',   hueRaw: '#5cd99a', tag: 'Tile with one of 17 symmetries',     preview: 'mp-prev-wall'   },
  };

  // Derived from WallpaperGroups.FEATURES so the family field stays in lockstep
  // with the math file's lattice classification. (The pre-2026-05-21 hand-keyed
  // list mis-classified cmm as 'sq' even though it's rhombic.) Falls back to a
  // hard-coded list when the dependency isn't loaded yet — keeps the legacy
  // unit-test shape (length 17, lattice families).
  const buildWallGroups = () => {
    const FEATURES = window.Vectura?.WallpaperGroups?.FEATURES;
    if (FEATURES) {
      return Object.keys(FEATURES).map((id) => ({ id, family: FEATURES[id].lattice }));
    }
    return [
      { id: 'p1', family: 'oblique' }, { id: 'p2', family: 'oblique' },
      { id: 'pm', family: 'rectangular' }, { id: 'pg', family: 'rectangular' },
      { id: 'cm', family: 'rhombic' }, { id: 'pmm', family: 'rectangular' },
      { id: 'pmg', family: 'rectangular' }, { id: 'pgg', family: 'rectangular' },
      { id: 'cmm', family: 'rhombic' }, { id: 'p4', family: 'square' },
      { id: 'p4m', family: 'square' }, { id: 'p4g', family: 'square' },
      { id: 'p3', family: 'hexagonal' }, { id: 'p3m1', family: 'hexagonal' },
      { id: 'p31m', family: 'hexagonal' }, { id: 'p6', family: 'hexagonal' },
      { id: 'p6m', family: 'hexagonal' },
    ];
  };
  const WALL_GROUPS = buildWallGroups();

  // Friendly labels for the composable chip rows.
  const LATTICE_LABELS = {
    oblique:     'Parallelogram',
    rectangular: 'Rectangle',
    rhombic:     'Rhombus',
    square:      'Square',
    hexagonal:   'Hexagon',
  };
  const MIRROR_LABELS = {
    'none':           'None',
    'straight':       'Straight',
    'glide':          'Glide',
    'straight+glide': 'Straight + Glide',
    'corners':        'Through corners',
    'edges':          'Through edges',
    'all':            'All',
  };
  const ROTATION_LABEL = (n) => `${n}-fold`;

  const WALL_GROUP_DESC = {
    p1:   'Translation only — the tile slides but never rotates or mirrors.',
    p2:   'Half-turn (180°) rotation. No mirror lines.',
    pm:   'Parallel straight mirror lines.',
    pg:   'Parallel glide mirrors — slide along the line, then flip.',
    cm:   'Staggered (zig-zag) mirror lines.',
    pmm:  'Grid of perpendicular straight mirror lines.',
    pmg:  'Mirror lines in one direction, glide mirrors crossing them.',
    pgg:  'Two sets of perpendicular glide mirrors. No straight mirrors.',
    cmm:  'Two sets of perpendicular mirrors plus rotations — diamond grid.',
    p4:   'Quarter-turn (90°) rotations only. No mirror lines.',
    p4m:  'Full square symmetry — quarter-turns plus mirrors. Like a windowpane.',
    p4g:  'Quarter-turn rotations plus glide mirrors instead of straight ones.',
    p3:   'Third-turn (120°) rotations only. No mirror lines.',
    p3m1: '120° rotations with mirrors running through tile corners.',
    p31m: '120° rotations with mirrors running through tile edges.',
    p6:   'Sixth-turn (60°) rotations only. Like a snowflake without mirrors.',
    p6m:  'Full hexagonal symmetry — every rotation and every mirror.',
  };

  // Crisp ≤3-word card titles. The full WALL_GROUP_DESC sentence stays as the
  // tooltip / aria description; this is the scannable label. Authored explicitly
  // because deriving from the description left several groups (p4g, p3m1, p31m)
  // with a whole sentence as their "short" label.
  const WALL_GROUP_SHORT = {
    p1:   'Slide Only',
    p2:   'Half-Turn',
    pm:   'Straight Mirrors',
    pg:   'Glide Mirrors',
    cm:   'Zig-Zag Mirrors',
    pmm:  'Mirror Grid',
    pmg:  'Mirror + Glide',
    pgg:  'Glide Grid',
    cmm:  'Diamond Grid',
    p4:   'Quarter-Turn',
    p4m:  'Square Mirror',
    p4g:  'Square Glide',
    p3:   'Third-Turn',
    p3m1: 'Triangle Mirror',
    p31m: 'Triangle Edge',
    p6:   'Snowflake',
    p6m:  'Hex Mirror',
  };

  // Per-group labels for the alternate-domain (variantV1) toggle. `off` is the
  // default v2 fundamental domain (variantV1 = false); `on` is the v1 domain
  // (variantV1 = true). The Crisp/Airy framing is correct for the 3-fold groups
  // and p4g (v1 opens spacing there), but INVERTED for the 6-fold groups where
  // v1 overlaps copies into a denser weave — so those get Open/Woven instead.
  const WALL_VARIANT_LABELS = {
    p4g:  { off: 'Crisp', on: 'Airy',  note: 'Crisp packs the motif tight to the tile; Airy opens a glide gap between copies.' },
    p3:   { off: 'Crisp', on: 'Airy',  note: 'Crisp tiles every triangle; Airy fills alternating triangles for open spacing.' },
    p3m1: { off: 'Crisp', on: 'Airy',  note: 'Crisp is an exact tiling; Airy halves the coverage for airy spacing.' },
    p6:   { off: 'Open',  on: 'Woven', note: 'Open is an exact wedge tiling; Woven overlaps copies into a dense weave.' },
    p6m:  { off: 'Open',  on: 'Woven', note: 'Open is an exact wedge tiling; Woven overlaps copies for a subtle weave.' },
  };
  const variantLabelsFor = (groupId) =>
    WALL_VARIANT_LABELS[groupId] || { off: 'Crisp', on: 'Airy', note: 'Two looks for the same symmetry — Crisp packs the motif tight; Airy gives it breathing room.' };

  // Per-group presentation overrides for the bare-group cards in the Styles
  // gallery — both the icon AND what clicking the card applies, so the two
  // always match. p4 (Quarter-Turn) is shown on a 45° diagonal: a quarter-turn
  // pinwheel reads best tilted, and it keeps p4 visually distinct from the
  // axis-aligned p4m / p4g square cards.
  const WALL_GROUP_CARD_OVERRIDES = {
    p4: { rotation: 45 },
  };

  /* ---------- info topics ---------- */
  const keyRow = (code, sym, text) => `
    <div class="mp-ip-key-row">
      <span class="mp-ip-key-code">${code}</span>
      <svg class="mp-ip-key-svg" viewBox="0 0 36 24"><use href="#mp-${sym}"/></svg>
      <span>${text}</span>
    </div>`;

  const INFO_TOPICS = {
    'source-side': {
      tag: 'Line mirror · which half is kept',
      title: 'Source side',
      body: `
        <p>Pick which side of the mirror axis is the <strong>source</strong> — the half whose geometry gets reflected over to the other side.</p>
        <p><code>Positive</code> keeps the right (or above-axis) side as the source; the opposite side becomes the reflection.</p>
        <p><code>Negative</code> keeps the left (or below-axis) side instead.</p>
        <div class="mp-ip-note">Reflecting a half-shape that touches the axis gives a smooth, joined silhouette. Useful for arches, faces, lettering.</div>`,
    },
    'radial-mode': {
      tag: 'Radial mirror · how wedges relate',
      title: 'Symmetry mode',
      body: `
        <p>Four ways to arrange copies around the center.</p>
        <p><strong>Rotation</strong> — every wedge is just a rotated copy of the source. No reflections. Looks like a windmill.</p>
        <p><strong>Dihedral</strong> — rotation <em>plus</em> reflection. Every wedge has a mirror twin, doubling the symmetry. The classic kaleidoscope.</p>
        <p><strong>Edge</strong> — alternating wedges are mirror-flipped across each wedge boundary. Cleanest plotter output: each wedge holds one slice of the source.</p>
        <p><strong>N-fold</strong> — the whole artwork is repeated around the center, 2 to 36 times, with nothing clipped. Turn on <em>Reflect each wedge</em> to add a mirrored twin of every copy.</p>`,
    },
    'arc-side': {
      tag: 'Arc mirror · which side is warped',
      title: 'Reflect side',
      body: `
        <p>The arc surface (the dashed circle) splits the canvas into <strong>inside</strong> and <strong>outside</strong>. Pick which side stays untouched and which gets the warped reflection.</p>
        <p><code>Outer</code> — geometry outside the circle stays straight; the inside becomes the inversion.</p>
        <p><code>Inner</code> — geometry inside the circle stays straight; the outside fans/splays away from the surface.</p>`,
    },
    'wall-rect': {
      tag: 'Lattice · the repeat grid',
      title: 'Lattice shape',
      body: `
        <p>The <strong>lattice</strong> is the invisible grid your motif repeats on — the shape of one tile before any mirroring or spinning.</p>
        <p><strong>Square</strong> and <strong>Hexagon</strong> are the most symmetric, so they unlock the richest patterns. <strong>Rectangle</strong>, <strong>Rhombus</strong> (a stretched diamond), and <strong>Parallelogram</strong> (a leaning rectangle) give looser, more directional repeats.</p>
        <div class="mp-ip-note">Pick the lattice first — it decides which rotations and mirrors are even possible. Then dial those in with the rows below. The Tile width / height sliders set the size of one repeat.</div>`,
    },
    'wall-sq': {
      tag: 'Rotation · how many turns match',
      title: 'Rotation order',
      body: `
        <p><strong>Rotation order</strong> is how many times you can spin the tile in a full circle and have it land back on itself. Higher numbers = more pinwheel energy.</p>
        <div class="mp-ip-key">
          ${keyRow('2-fold', 'krot2', 'Half-turn (180°). The tile matches when flipped upside down.')}
          ${keyRow('3-fold', 'krot3', 'Third-turn (120°). Triangular, three-armed spins.')}
          ${keyRow('4-fold', 'krot4', 'Quarter-turn (90°). Crisp pinwheels — needs a square lattice.')}
          ${keyRow('6-fold', 'krot6', 'Sixth-turn (60°). Snowflake spin — needs a hexagon lattice.')}
        </div>
        <div class="mp-ip-note"><strong>1-fold</strong> means no rotation at all — the tile only slides. Greyed-out options don’t fit the current lattice; switch lattice to unlock them.</div>`,
    },
    'wall-hex': {
      tag: 'Mirrors · reflected vs slid copies',
      title: 'Mirror type',
      body: `
        <p>Mirrors decide whether copies are <strong>flipped reflections</strong> or just <strong>slid-over duplicates</strong> — the difference between a kaleidoscope and a wallpaper roll.</p>
        <div class="mp-ip-key">
          ${keyRow('Straight', 'km', 'A true reflection — fold the pattern on the line and both halves match.')}
          ${keyRow('Glide', 'kg', 'Slide along the line, <em>then</em> flip — like staggered footprints.')}
        </div>
        <p><strong>None</strong> leaves copies unmirrored. <strong>Through corners</strong> and <strong>Through edges</strong> are two ways mirror lines can cross a hexagon tile — corners point the reflections at the tile’s tips, edges run them along its sides. <strong>All</strong> turns on every mirror the lattice allows (full kaleidoscope).</p>
        <div class="mp-ip-note">Only the mirror types that fit your lattice + rotation appear as chips — the rest are hidden automatically.</div>`,
    },
  };

  /* ---------- SVG sprite (injected once) ---------- */
  const SPRITE_ID = 'mp-sprite';
  const SPRITE_HTML = `
    <symbol id="mp-prev-line" viewBox="0 0 100 60">
      <line x1="50" y1="2" x2="50" y2="58" stroke="var(--mirror-line-hue)" stroke-width="0.8" stroke-dasharray="2.5 2"/>
      <g stroke-linecap="round" fill="none" stroke-width="1.5">
        <path d="M 50 32 C 50 38, 44 38, 44 44 L 44 60" stroke="#9ec5e8"/>
        <path d="M 50 32 C 50 38, 56 38, 56 44 L 56 60" stroke="var(--mirror-line-hue)"/>
        <path d="M 50 18 C 50 27, 34 27, 34 33 L 34 60" stroke="#9ec5e8"/>
        <path d="M 50 18 C 50 27, 66 27, 66 33 L 66 60" stroke="var(--mirror-line-hue)"/>
        <path d="M 50 4  C 50 16, 22 16, 22 24 L 22 60" stroke="#9ec5e8"/>
        <path d="M 50 4  C 50 16, 78 16, 78 24 L 78 60" stroke="var(--mirror-line-hue)"/>
      </g>
    </symbol>
    <symbol id="mp-prev-radial" viewBox="0 0 100 60">
      <circle cx="50" cy="30" r="2" fill="var(--mirror-radial-hue)"/>
      <g stroke="var(--mirror-radial-hue)" stroke-width="1.4" fill="none" transform="translate(50 30)">
        <g><path d="M0 -22 q4 8 0 16"/></g>
        <g transform="rotate(60)"><path d="M0 -22 q4 8 0 16"/></g>
        <g transform="rotate(120)"><path d="M0 -22 q4 8 0 16"/></g>
        <g transform="rotate(180)"><path d="M0 -22 q4 8 0 16"/></g>
        <g transform="rotate(240)"><path d="M0 -22 q4 8 0 16"/></g>
        <g transform="rotate(300)"><path d="M0 -22 q4 8 0 16"/></g>
      </g>
    </symbol>
    <symbol id="mp-prev-arc" viewBox="0 0 100 60">
      <circle cx="50" cy="30" r="17" fill="none" stroke="var(--mirror-arc-hue)" stroke-width="0.8" stroke-dasharray="2.2 2"/>
      <g stroke="#f3c694" stroke-width="1.4" fill="none" stroke-linecap="round">
        <path d="M 2 4  Q 22 16 40.4 16 L 59.6 16 Q 78 16 98 4"/>
        <path d="M 2 17 Q 22 23 34.5 23 L 65.5 23 Q 78 23 98 17"/>
        <path d="M 2 30 L 98 30"/>
        <path d="M 2 43 Q 22 37 34.5 37 L 65.5 37 Q 78 37 98 43"/>
        <path d="M 2 56 Q 22 44 40.4 44 L 59.6 44 Q 78 44 98 56"/>
      </g>
      <circle cx="50" cy="30" r="1.4" fill="var(--mirror-arc-hue)"/>
    </symbol>
    <symbol id="mp-prev-wall" viewBox="0 0 100 60">
      <g stroke="var(--mirror-wall-hue)" stroke-width="1" fill="none">
        <path d="M10 10 L25 25 M25 10 L10 25"/><path d="M35 10 L50 25 M50 10 L35 25"/>
        <path d="M60 10 L75 25 M75 10 L60 25"/><path d="M85 10 L100 25 M100 10 L85 25"/>
        <path d="M10 35 L25 50 M25 35 L10 50"/><path d="M35 35 L50 50 M50 35 L35 50"/>
        <path d="M60 35 L75 50 M75 35 L60 50"/><path d="M85 35 L100 50 M100 35 L85 50"/>
      </g>
    </symbol>

    <symbol id="mp-mode-rotate" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="1.6" fill="currentColor"/>
      <g transform="translate(16 16)" stroke="currentColor" fill="none">
        <path d="M0 -10 a4 4 0 0 1 3 5"/>
        <path transform="rotate(120)" d="M0 -10 a4 4 0 0 1 3 5"/>
        <path transform="rotate(240)" d="M0 -10 a4 4 0 0 1 3 5"/>
      </g>
    </symbol>
    <symbol id="mp-mode-dihedral" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="1.4" fill="currentColor"/>
      <g transform="translate(16 16)" stroke="currentColor" fill="none">
        <path d="M0 -10 q3 4 0 8"/><path d="M0 -10 q-3 4 0 8"/>
        <g transform="rotate(120)"><path d="M0 -10 q3 4 0 8"/><path d="M0 -10 q-3 4 0 8"/></g>
        <g transform="rotate(240)"><path d="M0 -10 q3 4 0 8"/><path d="M0 -10 q-3 4 0 8"/></g>
      </g>
    </symbol>
    <symbol id="mp-mode-nfold" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="1.4" fill="currentColor"/>
      <g transform="translate(16 16)" stroke="currentColor" fill="none">
        <path d="M-2.5 -13 l2.5 -1 l2.5 1 l0 7 l-5 0 z"/>
        <g transform="rotate(90)"><path d="M-2.5 -13 l2.5 -1 l2.5 1 l0 7 l-5 0 z"/></g>
        <g transform="rotate(180)"><path d="M-2.5 -13 l2.5 -1 l2.5 1 l0 7 l-5 0 z"/></g>
        <g transform="rotate(270)"><path d="M-2.5 -13 l2.5 -1 l2.5 1 l0 7 l-5 0 z"/></g>
      </g>
    </symbol>
    <symbol id="mp-mode-edge" viewBox="0 0 32 32">
      <g stroke-dasharray="1.6 1.6" opacity="0.5" stroke="currentColor" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/><line x1="5" y1="22" x2="27" y2="10"/><line x1="5" y1="10" x2="27" y2="22"/>
      </g>
      <g transform="translate(16 16)" stroke="currentColor" fill="none">
        <path d="M-7 -7 l5 0 l-3 6 z"/>
        <g transform="rotate(60)"><path d="M-7 -7 l5 0 l-3 6 z"/></g>
        <g transform="rotate(120)"><path d="M-7 -7 l5 0 l-3 6 z"/></g>
        <g transform="rotate(180)"><path d="M-7 -7 l5 0 l-3 6 z"/></g>
        <g transform="rotate(240)"><path d="M-7 -7 l5 0 l-3 6 z"/></g>
        <g transform="rotate(300)"><path d="M-7 -7 l5 0 l-3 6 z"/></g>
      </g>
    </symbol>

    <symbol id="mp-side-pos" viewBox="0 0 32 32">
      <line x1="16" y1="3" x2="16" y2="29" stroke-dasharray="1.5 1.5" stroke="currentColor"/>
      <rect x="17" y="9" width="11" height="14" fill="currentColor" opacity="0.18"/>
      <path d="M22 13 q5 4 0 8" stroke="currentColor" fill="none"/>
      <path d="M10 13 q-5 4 0 8" stroke="currentColor" fill="none" opacity="0.4"/>
    </symbol>
    <symbol id="mp-side-neg" viewBox="0 0 32 32">
      <line x1="16" y1="3" x2="16" y2="29" stroke-dasharray="1.5 1.5" stroke="currentColor"/>
      <rect x="4" y="9" width="11" height="14" fill="currentColor" opacity="0.18"/>
      <path d="M10 13 q-5 4 0 8" stroke="currentColor" fill="none"/>
      <path d="M22 13 q5 4 0 8" stroke="currentColor" fill="none" opacity="0.4"/>
    </symbol>
    <symbol id="mp-side-outer" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="10" stroke-dasharray="1.5 1.5" opacity="0.6" fill="none" stroke="currentColor"/>
      <g stroke-linecap="round" fill="none" stroke="currentColor">
        <path d="M 0 8 L 10 8 Q 16 12 22 8 L 32 8"/>
        <path d="M 0 12 L 6.83 12 Q 16 14.5 25.17 12 L 32 12"/>
        <path d="M 0 16 L 32 16"/>
        <path d="M 0 20 L 6.83 20 Q 16 17.5 25.17 20 L 32 20"/>
        <path d="M 0 24 L 10 24 Q 16 20 22 24 L 32 24"/>
      </g>
    </symbol>
    <symbol id="mp-side-inner" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="10" stroke-dasharray="1.5 1.5" opacity="0.6" fill="none" stroke="currentColor"/>
      <g stroke-linecap="round" fill="none" stroke="currentColor">
        <path d="M 0 0 Q 5 8 10 8 L 22 8 Q 27 8 32 0"/>
        <path d="M 0 6 Q 4 12 6.83 12 L 25.17 12 Q 28 12 32 6"/>
        <path d="M 0 16 L 32 16"/>
        <path d="M 0 26 Q 4 20 6.83 20 L 25.17 20 Q 28 20 32 26"/>
        <path d="M 0 32 Q 5 24 10 24 L 22 24 Q 27 24 32 32"/>
      </g>
    </symbol>

    <!-- Wallpaper-group atlas icons.
         Asymmetric F-glyph (no X/Y symmetry) instanced per group with
         the correct rotations, hflips, and axis lines. Mirror axes use
         dash 1.5 1.5; glide axes use dash 0.5 2.0. Rotation centers are
         marked with order-coded shapes: lens=2, triangle=3, square=4,
         hexlet=6. See mockups/mirror-iconset.html for the design preview
         and mockups/mirror-iconset-spec.md for per-group rationale. -->
    <g id="mp-wg-glyph" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="-3" y="-3" width="6" height="6" rx="0.7"/>
      <path d="M-1.5 -1.5 H1.5 V1.5"/>
      <path d="M-1.5 1.5 L1.5 -1.5"/>
    </g>
    <g id="mp-wg-lens"><path d="M-1.2 0 Q0 -0.7 1.2 0 Q0 0.7 -1.2 0 Z"/></g>
    <g id="mp-wg-tri"><path d="M0 -1.4 L1.21 0.7 L-1.21 0.7 Z"/></g>
    <g id="mp-wg-sq"><rect x="-1" y="-1" width="2" height="2"/></g>
    <g id="mp-wg-hex"><path d="M-0.7 -1.2 L0.7 -1.2 L1.4 0 L0.7 1.2 L-0.7 1.2 L-1.4 0 Z"/></g>

    <symbol id="mp-wg-p1" viewBox="0 0 32 32">
      <path d="M9 9 L24 9 L28 23 L13 23 Z" fill="none" stroke="currentColor" stroke-width="0.8" stroke-dasharray="0.5 2.0" opacity="0.35"/>
      <use href="#mp-wg-glyph" transform="translate(9 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9)"/>
      <use href="#mp-wg-glyph" transform="translate(13 23)"/>
      <use href="#mp-wg-glyph" transform="translate(28 23)"/>
    </symbol>

    <symbol id="mp-wg-p2" viewBox="0 0 32 32">
      <use href="#mp-wg-lens" transform="translate(16 16)"/>
      <use href="#mp-wg-lens" transform="translate(16 9)"/>
      <use href="#mp-wg-lens" transform="translate(16 23)"/>
      <use href="#mp-wg-lens" transform="translate(8 16)"/>
      <use href="#mp-wg-lens" transform="translate(24 16)"/>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) rotate(180)"/>
      <use href="#mp-wg-glyph" transform="translate(8 23) rotate(180)"/>
      <use href="#mp-wg-glyph" transform="translate(24 23)"/>
    </symbol>

    <symbol id="mp-wg-pm" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <line x1="3" y1="3" x2="3" y2="29"/>
      </g>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(8 23)"/>
      <use href="#mp-wg-glyph" transform="translate(24 23) scale(-1 1)"/>
    </symbol>

    <symbol id="mp-wg-pg" viewBox="0 0 32 32">
      <line x1="3" y1="16" x2="29" y2="16" stroke="currentColor" stroke-width="1.1" stroke-dasharray="0.5 2.0" opacity="0.45"/>
      <path d="M26 13.5 L28.3 15 L26 16.5" fill="none" stroke="currentColor" stroke-width="1.0" opacity="0.55"/>
      <use href="#mp-wg-glyph" transform="translate(8 10)"/>
      <use href="#mp-wg-glyph" transform="translate(22 10)"/>
      <use href="#mp-wg-glyph" transform="translate(15 22) scale(1 -1)"/>
      <use href="#mp-wg-glyph" transform="translate(29 22) scale(1 -1)"/>
    </symbol>

    <symbol id="mp-wg-cm" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" fill="none">
        <line x1="16" y1="3" x2="16" y2="29" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="3"  y1="3" x2="3"  y2="29" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="8"  y1="3" x2="8"  y2="29" stroke-dasharray="0.5 2.0" opacity="0.45"/>
      </g>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(16 23)"/>
      <use href="#mp-wg-glyph" transform="translate(0 23) scale(-1 1)"/>
    </symbol>

    <symbol id="mp-wg-pmm" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <line x1="3" y1="16" x2="29" y2="16"/>
      </g>
      <use href="#mp-wg-lens" transform="translate(16 16)"/>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(8 23) scale(1 -1)"/>
      <use href="#mp-wg-glyph" transform="translate(24 23) scale(-1 -1)"/>
    </symbol>

    <symbol id="mp-wg-pmg" viewBox="0 0 32 32">
      <line x1="16" y1="3" x2="16" y2="29" stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5"/>
      <line x1="3" y1="16" x2="29" y2="16" stroke="currentColor" stroke-width="1.1" stroke-dasharray="0.5 2.0" opacity="0.45"/>
      <use href="#mp-wg-lens" transform="translate(8 16)"/>
      <use href="#mp-wg-lens" transform="translate(24 16)"/>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(0 23) scale(1 -1)"/>
      <use href="#mp-wg-glyph" transform="translate(16 23) rotate(180)"/>
    </symbol>

    <symbol id="mp-wg-pgg" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="0.5 2.0" opacity="0.45" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <line x1="3" y1="16" x2="29" y2="16"/>
      </g>
      <use href="#mp-wg-lens" transform="translate(8 8)"/>
      <use href="#mp-wg-lens" transform="translate(24 8)"/>
      <use href="#mp-wg-lens" transform="translate(8 24)"/>
      <use href="#mp-wg-lens" transform="translate(24 24)"/>
      <use href="#mp-wg-glyph" transform="translate(8 12)"/>
      <use href="#mp-wg-glyph" transform="translate(24 12) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(0 20) scale(1 -1)"/>
      <use href="#mp-wg-glyph" transform="translate(16 20) rotate(180)"/>
    </symbol>

    <symbol id="mp-wg-cmm" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" fill="none">
        <line x1="16" y1="3" x2="16" y2="29" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="3" y1="16" x2="29" y2="16" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="5" y1="5" x2="27" y2="27" stroke-dasharray="0.5 2.0" opacity="0.45"/>
        <line x1="5" y1="27" x2="27" y2="5" stroke-dasharray="0.5 2.0" opacity="0.45"/>
      </g>
      <use href="#mp-wg-lens" transform="translate(16 16)"/>
      <use href="#mp-wg-glyph" transform="translate(8 9)"/>
      <use href="#mp-wg-glyph" transform="translate(24 9) scale(-1 1)"/>
      <use href="#mp-wg-glyph" transform="translate(8 23) scale(1 -1)"/>
      <use href="#mp-wg-glyph" transform="translate(24 23) scale(-1 -1)"/>
    </symbol>

    <symbol id="mp-wg-p4" viewBox="0 0 32 32">
      <use href="#mp-wg-sq" transform="translate(16 16)"/>
      <use href="#mp-wg-lens" transform="translate(22 10)"/>
      <use href="#mp-wg-lens" transform="translate(22 22)"/>
      <use href="#mp-wg-lens" transform="translate(10 22)"/>
      <use href="#mp-wg-lens" transform="translate(10 10)"/>
      <use href="#mp-wg-glyph" transform="translate(16 16) rotate(0)   translate(0 -8)"/>
      <use href="#mp-wg-glyph" transform="translate(16 16) rotate(90)  translate(0 -8)"/>
      <use href="#mp-wg-glyph" transform="translate(16 16) rotate(180) translate(0 -8)"/>
      <use href="#mp-wg-glyph" transform="translate(16 16) rotate(270) translate(0 -8)"/>
    </symbol>

    <symbol id="mp-wg-p4m" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <line x1="3" y1="16" x2="29" y2="16"/>
        <line x1="4" y1="4" x2="28" y2="28"/>
        <line x1="4" y1="28" x2="28" y2="4"/>
      </g>
      <use href="#mp-wg-sq" transform="translate(16 16)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(22.5)  translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(67.5)  translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(112.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(157.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(202.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(247.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(292.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(337.5) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-wg-p4g" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" fill="none">
        <line x1="4" y1="4" x2="28" y2="28" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="4" y1="28" x2="28" y2="4" stroke-dasharray="1.5 1.5" opacity="0.5"/>
        <line x1="16" y1="3" x2="16" y2="29" stroke-dasharray="0.5 2.0" opacity="0.45"/>
        <line x1="3" y1="16" x2="29" y2="16" stroke-dasharray="0.5 2.0" opacity="0.45"/>
      </g>
      <use href="#mp-wg-sq" transform="translate(5 5)"/>
      <use href="#mp-wg-sq" transform="translate(27 5)"/>
      <use href="#mp-wg-sq" transform="translate(5 27)"/>
      <use href="#mp-wg-sq" transform="translate(27 27)"/>
      <use href="#mp-wg-lens" transform="translate(16 16)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(22)  translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(-22) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(68)  translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(112) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(158) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(202) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(248) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(292) translate(0 -9)"><g transform="scale(0.65)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-wg-p3" viewBox="0 0 32 32">
      <path d="M16 8 L9.07 20 L22.93 20 Z" fill="none" stroke="currentColor" stroke-width="0.8" stroke-dasharray="0.5 2.0" opacity="0.35"/>
      <use href="#mp-wg-tri" transform="translate(16 16)"/>
      <use href="#mp-wg-tri" transform="translate(5 14)"/>
      <use href="#mp-wg-tri" transform="translate(27 14)"/>
      <use href="#mp-wg-glyph" transform="translate(16 8)"/>
      <use href="#mp-wg-glyph" transform="translate(9.07 20) rotate(120)"/>
      <use href="#mp-wg-glyph" transform="translate(22.93 20) rotate(240)"/>
    </symbol>

    <symbol id="mp-wg-p3m1" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <g transform="rotate(60 16 16)"><line x1="16" y1="3" x2="16" y2="29"/></g>
        <g transform="rotate(-60 16 16)"><line x1="16" y1="3" x2="16" y2="29"/></g>
      </g>
      <use href="#mp-wg-tri" transform="translate(16 16)"/>
      <use href="#mp-wg-tri" transform="translate(16 4)"/>
      <use href="#mp-wg-tri" transform="translate(16 28)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(30)  translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(90)  translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(150) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(210) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(270) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(330) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-wg-p31m" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="3" y1="16" x2="29" y2="16"/>
        <g transform="rotate(60 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
        <g transform="rotate(120 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
      </g>
      <use href="#mp-wg-tri" transform="translate(16 16)"/>
      <use href="#mp-wg-tri" transform="translate(27 10)"/>
      <use href="#mp-wg-tri" transform="translate(5 10)"/>
      <use href="#mp-wg-tri" transform="translate(16 29)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(-60) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(0)   translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(60)  translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(120) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(180) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(240) translate(0 -8)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-wg-p6" viewBox="0 0 32 32">
      <use href="#mp-wg-hex" transform="translate(16 16)"/>
      <use href="#mp-wg-tri" transform="translate(10 16)"/>
      <use href="#mp-wg-tri" transform="translate(22 16)"/>
      <use href="#mp-wg-lens" transform="translate(16 10)"/>
      <use href="#mp-wg-lens" transform="translate(16 22)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(0)   translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(60)  translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(120) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(180) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(240) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(300) translate(0 -9)"><g transform="scale(0.7)"><use href="#mp-wg-glyph"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-wg-p6m" viewBox="0 0 32 32">
      <g stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.5 1.5" opacity="0.5" fill="none">
        <line x1="3" y1="16" x2="29" y2="16"/>
        <g transform="rotate(30 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
        <g transform="rotate(60 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
        <g transform="rotate(90 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
        <g transform="rotate(120 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
        <g transform="rotate(150 16 16)"><line x1="3" y1="16" x2="29" y2="16"/></g>
      </g>
      <use href="#mp-wg-hex" transform="translate(16 16)"/>
      <use href="#mp-wg-tri" transform="translate(10 16)"/>
      <use href="#mp-wg-tri" transform="translate(22 16)"/>
      <use href="#mp-wg-lens" transform="translate(16 10)"/>
      <use href="#mp-wg-lens" transform="translate(16 22)"/>
      <g transform="translate(16 16)">
        <g transform="rotate(15)  translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(45)  translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(75)  translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(105) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(135) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(165) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(195) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(225) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(255) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(285) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
        <g transform="rotate(315) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph"/></g></g>
        <g transform="rotate(345) translate(0 -10)"><g transform="scale(0.6)"><use href="#mp-wg-glyph" transform="scale(-1 1)"/></g></g>
      </g>
    </symbol>

    <symbol id="mp-ic-eye" viewBox="0 0 24 24"><path d="M2 12 s3.5 -7 10 -7 10 7 10 7 -3.5 7 -10 7 -10 -7 -10 -7z"/><circle cx="12" cy="12" r="2.5"/></symbol>
    <symbol id="mp-ic-eye-off" viewBox="0 0 24 24"><path d="M3 3 l18 18"/><path d="M10.7 6.2 a10 10 0 0 1 1.3 -.2 c6.5 0 10 7 10 7 a17 17 0 0 1 -2.4 3.2"/><path d="M5.6 7.6 a17 17 0 0 0 -3.6 4.4 s3.5 7 10 7 a10 10 0 0 0 4.4 -1.1"/></symbol>
    <symbol id="mp-ic-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11 V8 a4 4 0 0 1 8 0 v3"/></symbol>
    <symbol id="mp-ic-trash" viewBox="0 0 24 24"><path d="M5 7 h14"/><path d="M9 7 V5 a1 1 0 0 1 1 -1 h4 a1 1 0 0 1 1 1 V7"/><path d="M7 7 l1 12 a2 2 0 0 0 2 2 h4 a2 2 0 0 0 2 -2 l1 -12"/></symbol>
    <symbol id="mp-ic-plus" viewBox="0 0 24 24"><path d="M12 5 v14"/><path d="M5 12 h14"/></symbol>
    <symbol id="mp-ic-cross" viewBox="0 0 24 24"><path d="M6 6 l12 12"/><path d="M18 6 l-12 12"/></symbol>
    <symbol id="mp-ic-pick" viewBox="0 0 24 24">
      <rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/>
      <rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>
    </symbol>

    <symbol id="mp-kp" viewBox="0 0 36 24">
      <rect x="3" y="3" width="14" height="8"/><rect x="19" y="3" width="14" height="8"/>
      <rect x="3" y="13" width="14" height="8"/><rect x="19" y="13" width="14" height="8"/>
    </symbol>
    <symbol id="mp-kc" viewBox="0 0 36 24">
      <rect x="3" y="3" width="14" height="8"/><rect x="19" y="3" width="14" height="8"/>
      <rect x="3" y="13" width="14" height="8"/><rect x="19" y="13" width="14" height="8"/>
      <circle cx="10" cy="7"  r="1.4" fill="currentColor"/><circle cx="26" cy="7"  r="1.4" fill="currentColor"/>
      <circle cx="10" cy="17" r="1.4" fill="currentColor"/><circle cx="26" cy="17" r="1.4" fill="currentColor"/>
      <circle cx="18" cy="12" r="1.6" fill="currentColor"/>
    </symbol>
    <symbol id="mp-krot2" viewBox="0 0 36 24">
      <circle cx="18" cy="12" r="1.4" fill="currentColor"/>
      <path d="M11 6 q4 -3 7 0"/><path d="M25 18 q-4 3 -7 0"/>
      <path d="M11 6 l-2 0 m2 0 l0 -2"/><path d="M25 18 l2 0 m-2 0 l0 2"/>
    </symbol>
    <symbol id="mp-krot3" viewBox="0 0 36 24">
      <circle cx="18" cy="12" r="1.4" fill="currentColor"/>
      <g transform="translate(18 12)">
        <path d="M0 -8 q3 3 -2 5"/>
        <g transform="rotate(120)"><path d="M0 -8 q3 3 -2 5"/></g>
        <g transform="rotate(240)"><path d="M0 -8 q3 3 -2 5"/></g>
      </g>
    </symbol>
    <symbol id="mp-krot4" viewBox="0 0 36 24">
      <circle cx="18" cy="12" r="1.4" fill="currentColor"/>
      <g transform="translate(18 12)">
        <path d="M0 -8 q3 3 -2 5"/>
        <g transform="rotate(90)"><path d="M0 -8 q3 3 -2 5"/></g>
        <g transform="rotate(180)"><path d="M0 -8 q3 3 -2 5"/></g>
        <g transform="rotate(270)"><path d="M0 -8 q3 3 -2 5"/></g>
      </g>
    </symbol>
    <symbol id="mp-krot6" viewBox="0 0 36 24">
      <circle cx="18" cy="12" r="1.2" fill="currentColor"/>
      <g transform="translate(18 12)">
        <path d="M0 -8 q2 3 -1 5"/>
        <g transform="rotate(60)"><path d="M0 -8 q2 3 -1 5"/></g>
        <g transform="rotate(120)"><path d="M0 -8 q2 3 -1 5"/></g>
        <g transform="rotate(180)"><path d="M0 -8 q2 3 -1 5"/></g>
        <g transform="rotate(240)"><path d="M0 -8 q2 3 -1 5"/></g>
        <g transform="rotate(300)"><path d="M0 -8 q2 3 -1 5"/></g>
      </g>
    </symbol>
    <symbol id="mp-km" viewBox="0 0 36 24">
      <line x1="18" y1="2" x2="18" y2="22" stroke-dasharray="1.5 1.5" opacity="0.6"/>
      <path d="M6 8 q5 -3 9 0"/><path d="M30 8 q-5 -3 -9 0"/>
      <path d="M6 16 q5 3 9 0"/><path d="M30 16 q-5 3 -9 0"/>
    </symbol>
    <symbol id="mp-kg" viewBox="0 0 36 24">
      <line x1="18" y1="2" x2="18" y2="22" stroke-dasharray="1.5 1.5" opacity="0.6"/>
      <path d="M5 6 q5 -3 9 0"/><path d="M31 18 q-5 3 -9 0"/>
      <path d="M19 8 v8" opacity="0.55"/>
      <path d="M19 16 l-1.5 -2 m1.5 2 l1.5 -2" opacity="0.55"/>
    </symbol>
  `;

  function ensureSprite() {
    if (document.getElementById(SPRITE_ID)) return;
    const wrap = document.createElement('div');
    wrap.id = SPRITE_ID;
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${SPRITE_HTML}</defs></svg>`;
    document.body.appendChild(wrap);
  }

  /* ---------- pure helpers ---------- */

  function defaultParamsFor(type) {
    // Mirror the existing factory shape; emit ALL fields so type-change resets cleanly.
    switch (type) {
      case 'line':      return { angle: 90, xShift: 0, yShift: 0, replacedSide: 'positive' };
      case 'radial':    return { mode: 'dihedral', count: 6, angle: 0, centerX: 0, centerY: 0 };
      case 'arc':       return { centerX: 0, centerY: 0, radius: 80, arcStart: -180, arcEnd: 180,
                                 replacedSide: 'outer', strength: 100, falloff: 0, minRadius: 0,
                                 clipToArc: false, rotationOffset: 0, copies: 1 };
      case 'wallpaper': return { group: 'p4m', tileWidth: 60, tileHeight: 60, tileAngle: 90,
                                 rotation: 0, centerX: 0, centerY: 0, domainScale: 1, variantV1: false };
    }
    return {};
  }

  function deriveWallpaperSymmetry(mirror) {
    const WG = window.Vectura?.WallpaperGroups;
    const fallback = { lattice: 'square', rotation: 4, mirrors: 'straight' };
    if (mirror?.symmetry?.lattice) return mirror.symmetry;
    if (WG?.FEATURES?.[mirror?.group]) return { ...WG.FEATURES[mirror.group] };
    return fallback;
  }

  function showCrystallographicNames() {
    return window.Vectura?.SETTINGS?.showCrystallographicNames === true;
  }

  // Persisted Styles/Build mode for the wallpaper editor. Mirrors the
  // showCrystallographicNames SETTINGS pattern — read/write window.Vectura.SETTINGS
  // directly so the cookie-persistence layer (ui/persistence.js) round-trips it.
  // 'styles' = gallery-first (default), 'build' = advanced chip/slider editor.
  function wallpaperMode() {
    const m = window.Vectura?.SETTINGS?.wallpaperPanelMode;
    return m === 'build' ? 'build' : 'styles';
  }
  function setWallpaperMode(mode) {
    const S = window.Vectura?.SETTINGS;
    if (S) S.wallpaperPanelMode = mode === 'build' ? 'build' : 'styles';
  }

  // The wallpaper mirror's "source" geometry is the modifier container's
  // descendant shape geometry — exactly what the engine reflects when it tiles.
  // We read effectivePaths (post other-modifier) falling back to raw paths so
  // the live preview matches the canvas. Returns Array<Array<{x,y}>>.
  function nameFor(mirror) {
    switch (mirror.type) {
      case 'line':      return `Line · ${Math.round(mirror.angle ?? 0)}°`;
      case 'radial':    return `Radial · ${mirror.count ?? 6}× ${mirror.mode === 'nfold' ? 'N-fold' : (mirror.mode ?? 'dihedral')}`;
      case 'arc':       return `Arc · r ${Math.round(mirror.radius ?? 80)}`;
      case 'wallpaper': {
        if (showCrystallographicNames()) return `Wallpaper · ${mirror.group ?? 'p4m'}`;
        const sym = deriveWallpaperSymmetry(mirror);
        const mir = sym.mirrors === 'none' ? 'no mirror' : 'mirrored';
        return `Wallpaper · ${sym.lattice} · ${sym.rotation}-fold · ${mir}`;
      }
    }
    return 'Mirror';
  }

  function summaryFor(mirror) {
    switch (mirror.type) {
      case 'line': {
        const sym = mirror.replacedSide === 'negative' ? '−' : '+';
        return `${Math.round(mirror.angle ?? 0)}° · SHIFT ${Math.round(mirror.xShift ?? 0)},${Math.round(mirror.yShift ?? 0)} · SIDE ${sym}`;
      }
      case 'radial':
        if (mirror.mode === 'nfold') return `${mirror.count ?? 6} FOLDS · ${mirror.reflect ? 'REFLECT' : 'ROTATE'} · ${Math.round(mirror.angle ?? 0)}°`;
        return `${mirror.count ?? 6} WEDGES · ${(mirror.mode ?? 'dihedral').toUpperCase()} · ${Math.round(mirror.angle ?? 0)}°`;
      case 'arc':
        return `R ${Math.round(mirror.radius ?? 80)} · ${Math.round(mirror.arcStart ?? -180)}→${Math.round(mirror.arcEnd ?? 180)}° · ${(mirror.replacedSide ?? 'outer').toUpperCase()} · ${Math.round(mirror.strength ?? 100)}%`;
      case 'wallpaper':
        return `${(mirror.group ?? 'p4m').toUpperCase()} · ${Math.round(mirror.tileWidth ?? 60)}×${Math.round(mirror.tileHeight ?? 60)} · ${Math.round(mirror.rotation ?? 0)}°`;
    }
    return '';
  }

  // The shared design-system components (src/ui/components/*) build every control here. bindBodyControls()
  // mounts UI.Slider into each slider host through UI.PairedSlider.hydrate, so the per-type template
  // functions stay declarative HTML strings.
  const sliderHost = (param, min, max, opts = {}) => UI.PairedSlider.hostHtml({
    param, min, max, step: opts.step, fmt: opts.fmt, locked: opts.locked, label: opts.label,
  });
  const sd = (param, label, min, max, opts = {}) => ({ param, label, min, max, ...opts });
  const pair = (left, right) => UI.PairedSlider.pairHtml({ left, right });
  const field = (def) => UI.PairedSlider.fieldHtml(def);
  const dialRow = (def) => UI.DialSlider.html(def);
  const toggle = (def) => UI.PictureToggle.html(def);

  // Dial math lives in UI.DialSlider; re-exported below for the unit tests and wallpaper preview.
  const pointToAngleDeg = (...a) => UI.DialSlider.pointToAngleDeg(...a);
  const touchDialValue = (...a) => UI.DialSlider.touchDialValue(...a);
  const TOUCH_DIAL_DEG_PER_PX = 0.5;

  function infoTrigger(topicId, label) {
    return `<button type="button" class="mp-info-trigger" data-info-open="${topicId}" title="${label}" aria-label="${label}">i</button>`;
  }

  function renderPopovers(topicIds) {
    return `
      <div class="mp-info-backdrop" data-info-close></div>
      ${topicIds.map((id) => {
        const t = INFO_TOPICS[id];
        if (!t) return '';
        return `
          <div class="mp-info-popover" data-info-id="${id}" role="dialog" aria-modal="true">
            <div class="mp-ip-head">
              <div>
                <span class="mp-ip-title-tag">${t.tag}</span>
                <div class="mp-ip-title">${t.title}</div>
              </div>
              <button type="button" class="mp-ip-close" data-info-close aria-label="Close">
                <svg><use href="#mp-ic-cross"/></svg>
              </button>
            </div>
            <div class="mp-ip-body">${t.body}</div>
          </div>`;
      }).join('')}
    `;
  }

  /* ---------- type-specific config bodies ---------- */

  function lineConfig(m) {
    return `
      ${renderPopovers(['source-side'])}
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Source side ${infoTrigger('source-side', 'About source side')}</div>
        ${toggle({ param: 'replacedSide', value: m.replacedSide, variant: 'side', options: [
          { value: 'positive', label: 'Positive', href: '#mp-side-neg' },
          { value: 'negative', label: 'Negative', href: '#mp-side-pos' },
        ] })}
      </div>

      ${dialRow({ param: 'angle', label: 'Angle', value: m.angle, fmt: 'deg' })}

      ${pair(sd('xShift', 'Shift X', -200, 200), sd('yShift', 'Shift Y', -200, 200))}
    `;
  }

  function radialConfig(m) {
    return `
      ${renderPopovers(['radial-mode'])}
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Symmetry mode ${infoTrigger('radial-mode', 'About symmetry modes')}</div>
        ${toggle({ param: 'mode', value: m.mode, variant: 'mode', options: [
          { value: 'rotation', label: 'Rotation', href: '#mp-mode-rotate' },
          { value: 'dihedral', label: 'Dihedral', href: '#mp-mode-dihedral' },
          { value: 'edge', label: 'Edge', href: '#mp-mode-edge' },
          { value: 'nfold', label: 'N-fold', href: '#mp-mode-nfold' },
        ] })}
      </div>

      ${field(sd('count', m.mode === 'nfold' ? 'Folds' : 'Wedges', 2, m.mode === 'nfold' ? 36 : 24))}

      ${m.mode === 'nfold' ? `<div class="mp-ctrl-grp mp-nfold-reflect">
        <div class="mp-ctrl-lbl">Reflect each wedge</div>
        ${toggle({ param: 'reflect', value: m.reflect === true, variant: 'side', options: [
          { value: false, label: 'Off', svg: '<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 17l5-12 5 12z"/><path d="M20 17l5-12 5 12z" opacity=".35"/></svg>' },
          { value: true, label: 'On', svg: '<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17l5-12 5 12z"/><path d="M31 17l-5-12-5 12z"/><path d="M18 3v16" stroke-dasharray="2 2" opacity=".6"/></svg>' },
        ] })}
      </div>` : ''}

      ${dialRow({ param: 'angle', label: 'Rotation offset', value: m.angle, fmt: 'deg' })}

      ${pair(sd('centerX', 'Center X', -200, 200), sd('centerY', 'Center Y', -200, 200))}
    `;
  }

  function arcConfig(m) {
    return `
      ${renderPopovers(['arc-side'])}
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Reflect side ${infoTrigger('arc-side', 'About reflect side')}</div>
        ${toggle({ param: 'replacedSide', value: m.replacedSide, variant: 'side', options: [
          { value: 'outer', label: 'Outer', href: '#mp-side-inner' },
          { value: 'inner', label: 'Inner', href: '#mp-side-outer' },
        ] })}
      </div>

      ${pair(sd('radius', 'Radius', 10, 400), sd('copies', 'Copies', 1, 12))}

      ${pair(sd('arcStart', 'Arc start', -180, 180, { fmt: 'deg' }), sd('arcEnd', 'Arc end', -180, 180, { fmt: 'deg' }))}

      ${pair(sd('strength', 'Strength', 0, 100, { fmt: 'pct' }), sd('falloff', 'Falloff', 0, 100, { fmt: 'pct' }))}

      ${pair(sd('minRadius', 'Min radius', 0, 400), null)}

      ${dialRow({ param: 'rotationOffset', label: 'Rotation offset', value: m.rotationOffset, fmt: 'deg' })}
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Clip output</div>
        ${toggle({ param: 'clipToArc', value: String(!!m.clipToArc), variant: 'text', options: [
          { value: 'true', label: 'Clip to arc' },
          { value: 'false', label: 'Free' },
        ] })}
      </div>

      ${pair(sd('centerX', 'Center X', -200, 200), sd('centerY', 'Center Y', -200, 200))}
    `;
  }

  // True when the live mirror matches a recipe — every field the recipe sets
  // equals the mirror's (numeric fields within a small tolerance). Fields the
  // recipe omits (locked axes, variant) are ignored, mirroring how a recipe is
  // applied via Object.assign. `symmetry` is derived from `group`, so skip it.
  function matchesPresetMirror(mirror, recipeMirror) {
    if (!mirror || !recipeMirror) return false;
    for (const k of Object.keys(recipeMirror)) {
      if (k === 'symmetry') continue;
      const b = recipeMirror[k];
      const a = mirror[k];
      if (typeof b === 'number') {
        if (Math.abs((Number(a) || 0) - b) > 1e-6) return false;
      } else if (a !== b) {
        return false;
      }
    }
    return true;
  }

  // Friendly, evocative card label for a bare crystallographic group.
  function wallGroupLabel(groupId) {
    if (WALL_GROUP_SHORT[groupId]) return WALL_GROUP_SHORT[groupId];
    // Fallback: first clause of the description (legacy groups without a short).
    const desc = WALL_GROUP_DESC[groupId] || '';
    const lead = desc.split(/[—.·]/)[0].trim();
    return lead || groupId;
  }

  // STYLES (gallery) mode: a scrollable grid of cards — the 17 bare groups
  // (friendly labels from WALL_GROUP_DESC, never raw pXX) plus the named recipes
  // from WallpaperPresets.list(). Each card hosts a live WallpaperPreview thumb.
  // A "Surprise me" dice button (WallpaperPresets.randomize) tops the grid.
  function wallStylesHtml(m) {
    const WG = window.Vectura?.WallpaperGroups;
    const sym = deriveWallpaperSymmetry(m);
    const activeGroup = (WG?.featuresToGroupId?.(sym)) || m.group || 'p4m';
    const groupIds = WG?.GROUP_IDS || WALL_GROUPS.map((g) => g.id);

    const presets = (window.Vectura?.WallpaperPresets?.list?.() || []);
    // The current mirror "is" a recipe when every field that recipe sets matches
    // the live mirror (locked axes / unset fields are ignored). When one matches
    // we highlight that recipe card and suppress the bare-group highlight so a
    // single, unambiguous card reads as selected.
    const activePreset = presets.findIndex((p) => matchesPresetMirror(m, p.mirror));

    const groupCards = groupIds.map((gid) => {
      const isActive = gid === activeGroup && activePreset === -1;
      const label = wallGroupLabel(gid);
      const sub = showCrystallographicNames() ? gid : '';
      const desc = WALL_GROUP_DESC[gid] || gid;
      const aria = `${label} — ${desc}`.replace(/"/g, '&quot;');
      return `
        <button type="button" class="mp-stylecard mp-wallgrid-card ${isActive ? 'is-active' : ''}"
          data-style-group="${gid}" aria-pressed="${isActive}" aria-label="${aria}"
          title="${desc.replace(/"/g, '&quot;')}">
          <span class="mp-stylecard-thumb" data-style-thumb data-style-group-thumb="${gid}" aria-hidden="true"></span>
          <span class="mp-stylecard-name">${label}</span>
          ${sub ? `<span class="mp-stylecard-sub">${sub}</span>` : ''}
        </button>`;
    }).join('');

    const presetCards = presets.map((p, i) => {
      const nm = String(p.name || p.id);
      const gid = p.mirror && p.mirror.group;
      const symLbl = gid ? wallGroupLabel(gid) : 'Recipe';
      const isActive = i === activePreset;
      const aria = `${nm} recipe — ${symLbl} symmetry${isActive ? ' (selected)' : ''}`.replace(/"/g, '&quot;');
      return `
        <button type="button" class="mp-stylecard mp-wallgrid-card mp-stylecard--preset ${isActive ? 'is-active' : ''}"
          data-style-preset="${i}" aria-pressed="${isActive}" aria-label="${aria}"
          title="${nm.replace(/"/g, '&quot;')}">
          <span class="mp-stylecard-thumb" data-style-thumb data-style-preset-thumb="${i}" aria-hidden="true"></span>
          <span class="mp-stylecard-name">${nm}</span>
          <span class="mp-stylecard-sub">${symLbl}</span>
        </button>`;
    }).join('');

    return `
      <div class="mp-wallgrid-bar">
        <button type="button" class="mp-wallgrid-dice" data-act="surprise"
          title="Surprise me — pick a random valid pattern. Hold Shift to keep the current lattice family.">
          <span class="mp-wallgrid-dice-glyph">⚄</span> Surprise me
        </button>
        <span class="mp-wallgrid-dice-hint">Hold Shift to keep the lattice</span>
      </div>
      ${presetCards ? `<div class="mp-wallgrid-section">Recipes</div><div class="mp-wallgrid" data-wallgrid="presets">${presetCards}</div>` : ''}
      <div class="mp-wallgrid-section">All symmetries</div>
      <div class="mp-wallgrid" data-wallgrid="groups">${groupCards}</div>
    `;
  }

  function wallConfig(m) {
    const mode = wallpaperMode();
    const toggle = `
      <div class="mp-wallmode" role="tablist" aria-label="Wallpaper editor mode">
        <button type="button" class="mp-wallmode-btn ${mode === 'styles' ? 'is-active' : ''}"
          role="tab" aria-selected="${mode === 'styles'}" data-wall-mode="styles">Styles</button>
        <button type="button" class="mp-wallmode-btn ${mode === 'build' ? 'is-active' : ''}"
          role="tab" aria-selected="${mode === 'build'}" data-wall-mode="build">Build</button>
      </div>`;
    const body = mode === 'styles' ? wallStylesHtml(m) : wallBuildHtml(m);
    return `${toggle}${body}`;
  }

  function wallBuildHtml(m) {
    const WG = window.Vectura?.WallpaperGroups;
    const sym = deriveWallpaperSymmetry(m);
    const groupId = (WG?.featuresToGroupId?.(sym)) || m.group || 'p4m';
    const groupDef = WG?.GROUPS?.[groupId];
    const hasV1 = !!(groupDef && groupDef.hasV1);
    const variantOn = hasV1 && !!m.variantV1;
    const locked = WG?.getLockedAxes?.(groupId) || { tileHeight: false, tileAngle: false };
    const lockedAttr = (on) => on ? 'disabled aria-disabled="true"' : '';
    const lockedCls  = (on) => on ? ' is-locked' : '';
    // Touch-safe, actionable explanation of why a slider is locked — replaces the
    // hover-only pXX `title`. Names the axis that forces the value in plain words.
    const lockHint   = (on) => on
      ? ` <span class="mp-lock-hint" data-testid="wall-lock-hint">locked by symmetry</span>`
      : '';
    const lockNote   = (on, what) => on
      ? `<div class="mp-lock-note" data-testid="wall-lock-note">This pattern's symmetry sets ${what} automatically. Switch the Lattice (e.g. to Parallelogram) to unlock it.</div>`
      : '';

    // Lattice row
    const lattices = ['oblique', 'rectangular', 'rhombic', 'square', 'hexagonal'];
    const latticeChips = lattices.map((lat) => {
      const active = lat === sym.lattice ? 'is-active' : '';
      return `<button type="button" class="mp-chip ${active}" aria-pressed="${lat === sym.lattice}"
        data-sym-axis="lattice" data-sym-val="${lat}"
        title="${LATTICE_LABELS[lat]}">${LATTICE_LABELS[lat]}</button>`;
    }).join('');

    // Rotation row — all 5 rotations; disable any that don't apply to the current lattice.
    const allRotations = [1, 2, 3, 4, 6];
    const validRotations = WG?.LATTICE_ROTATIONS?.[sym.lattice] || [sym.rotation];
    const rotationChips = allRotations.map((rot) => {
      const valid = validRotations.includes(rot);
      const active = (rot === sym.rotation && valid) ? 'is-active' : '';
      const dis = valid ? '' : 'disabled aria-disabled="true"';
      const title = valid
        ? `${rot}-fold rotation`
        : `${rot}-fold rotation not available for ${LATTICE_LABELS[sym.lattice]?.toLowerCase() || sym.lattice} lattice`;
      return `<button type="button" class="mp-chip ${active}" aria-pressed="${active === 'is-active'}"
        data-sym-axis="rotation" data-sym-val="${rot}" ${dis}
        title="${title}">${ROTATION_LABEL(rot)}</button>`;
    }).join('');

    // Mirror row — contextual on (lattice, rotation).
    const mirrorOpts = WG?.MIRROR_CHAINS?.[`${sym.lattice}:${sym.rotation}`] || ['none'];
    const mirrorChips = mirrorOpts.map((mir) => {
      const active = mir === sym.mirrors ? 'is-active' : '';
      const label = MIRROR_LABELS[mir] || mir;
      return `<button type="button" class="mp-chip ${active}" aria-pressed="${mir === sym.mirrors}"
        data-sym-axis="mirrors" data-sym-val="${mir}"
        title="${label}">${label}</button>`;
    }).join('');

    // Friendly name badge is ALWAYS shown now (un-gated from the
    // showCrystallographicNames pref) so users always see where they landed
    // after a snap. The crystallographic id is appended when the pref is on.
    const friendly = wallGroupLabel(groupId);
    const badge = `<div class="mp-wall-badge" data-testid="wall-name-badge">→ ${friendly}${showCrystallographicNames() ? ` <span class="mp-wall-badge-id">${groupId}</span>` : ''}</div>`;
    const desc = WALL_GROUP_DESC[groupId] || '';
    return `
      ${renderPopovers(['wall-rect', 'wall-sq', 'wall-hex'])}
      <div class="mp-snap-line" data-testid="wall-snap-line" aria-live="polite" hidden></div>
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Lattice ${infoTrigger('wall-rect', 'About lattice families')}</div>
        <div class="mp-chip-row" data-symmetry-row="lattice">${latticeChips}</div>
      </div>
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Rotation order ${infoTrigger('wall-sq', 'About rotation orders')}</div>
        <div class="mp-chip-row" data-symmetry-row="rotation">${rotationChips}</div>
      </div>
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Mirrors ${infoTrigger('wall-hex', 'About mirror types')}</div>
        <div class="mp-chip-row" data-symmetry-row="mirrors">${mirrorChips}</div>
      </div>
      ${desc ? `<div class="mp-wall-desc" data-testid="wall-desc">${desc}</div>` : ''}
      <div class="mp-ctrl-row-2">
        <div class="mp-ctrl-grp">
          <div class="mp-ctrl-lbl">Tile width</div>
          ${sliderHost('tileWidth', 20, 400, { label: 'Tile width' })}
        </div>
        <div class="mp-ctrl-grp${lockedCls(locked.tileHeight)}">
          <div class="mp-ctrl-lbl">Tile height${lockHint(locked.tileHeight)}</div>
          ${sliderHost('tileHeight', 20, 400, { label: 'Tile height', locked: locked.tileHeight })}
          ${lockNote(locked.tileHeight, 'the tile height to match the tile width')}
        </div>
      </div>
      ${dialRow({ param: 'tileAngle', label: 'Tile angle', value: m.tileAngle, mode: 'range', min: 45, max: 135, fmt: 'deg', modeAttr: false,
        rowClass: lockedCls(locked.tileAngle), groupClass: lockedCls(locked.tileAngle), disabled: !!locked.tileAngle, locked: locked.tileAngle,
        labelHtml: `Tile angle${lockHint(locked.tileAngle)}`, noteHtml: lockNote(locked.tileAngle, 'the tile angle') })}
      ${dialRow({ param: 'rotation', label: 'Pattern angle', value: m.rotation, mode: 'compass', modeAttr: true, fmt: 'deg' })}
      ${pair(sd('centerX', 'Center X', -200, 200), sd('centerY', 'Center Y', -200, 200))}
      <div class="mp-ctrl-row-2">
        <div class="mp-ctrl-grp">
          <div class="mp-ctrl-lbl">Tile scale</div>
          ${sliderHost('domainScale', 0.3, 2, { step: 0.05, fmt: 'scale', label: 'Tile scale' })}
        </div>
      </div>
      ${hasV1 ? (() => {
        const vl = variantLabelsFor(groupId);
        return `
      <div class="mp-ctrl-grp">
        <div class="mp-ctrl-lbl">Tile layout</div>
        ${toggle({ param: 'variantV1', value: String(variantOn), variant: 'text', options: [
          { value: 'false', label: vl.off },
          { value: 'true', label: vl.on },
        ] })}
        <div class="mp-wall-desc">${vl.note}</div>
      </div>
      `;
      })() : ''}
      ${badge}
    `;
  }

  function bodyHtmlFor(mirror) {
    switch (mirror.type) {
      case 'line':      return lineConfig(mirror);
      case 'radial':    return radialConfig(mirror);
      case 'arc':       return arcConfig(mirror);
      case 'wallpaper': return wallConfig(mirror);
    }
    return '';
  }

  /* ---------- main builder ---------- */

  // Panel-only state lives off-band so we don't pollute the serialized
  // .vectura modifier object. Keyed on the layer reference; entries are
  // garbage-collected when a layer goes away.
  const PANEL_STATE = new WeakMap();

  // Effect mode (layer-effects 3A): opts = { modifier, stateKey, commit(fn, { rebuild }), edit(fn),
  // endEdit(), locked } edits a Mirror EFFECT's params through the effect command layer instead of a
  // legacy mirror container. modifier is the effect's params ({ mirrors, ... }); stateKey is an object that
  // keys the panel state. commit/edit call fn(params): every mutator edits the params object it is GIVEN and
  // finds its axis by id there (never a captured live object), so the command layer can dry-run it on a copy
  // to skip a no-op edit and then run it for real (undo + regeneration happen there). In legacy mode the
  // params are the live modifier state.
  // Returns { destroy } in effect mode so the host can release the keyboard hooks.
  function build(uiCtx, layer, container, opts = null) {
    ensureSprite();
    const modifier = opts ? opts.modifier : uiCtx.getModifierState(layer);
    if (!modifier) return;
    if (!Array.isArray(modifier.mirrors)) modifier.mirrors = [];
    // let: in effect mode the command layer may swap effect.params for a normalized copy after an edit, so the
    // vectura:effects-changed handler re-reads the live axes list (opts.getParams) before it syncs the inputs.
    let mirrors = modifier.mirrors;

    // Make sure ids are stable so the row + canvas-mapping logic that the
    // legacy renderer / drag-preview keys off of keeps working. Colors are
    // already populated by the factories in modifiers.js.
    mirrors.forEach((m, i) => {
      if (!m.id) m.id = `mirror-${i + 1}`;
    });

    // Make sure at least one mirror exists per the design's "auto-add Line" rule.
    if (mirrors.length === 0) {
      mirrors.push(makeMirror('line', 0, uiCtx));
    }

    // Panel state survives rebuild via the WeakMap (no persistence to disk).
    const stateKey = opts && opts.stateKey ? opts.stateKey : layer;
    const pState = PANEL_STATE.get(stateKey) || {};
    PANEL_STATE.set(stateKey, pState);
    let selectedId = pState.selectedId;
    if (!mirrors.find((m) => m.id === selectedId)) {
      selectedId = mirrors[mirrors.length - 1].id;
    }
    let pickerState = pState.pickerState || 'closed'; // 'closed' | 'new' | 'replace'
    if (opts && pickerState === 'new') pickerState = 'closed'; // effect mode has no "new" picker

    const root = document.createElement('div');
    root.className = 'mp-root vx-root';
    root.dataset.testid = 'mirror-panel';

    container.appendChild(root);

    const persistPanelState = () => {
      pState.selectedId = selectedId;
      pState.pickerState = pickerState;
    };

    // The axis with this id inside the params a mutator was given (a dry-run copy or the live params).
    const axisIn = (p, id) => (p && Array.isArray(p.mirrors) ? p.mirrors.find((x) => x.id === id) : undefined);

    const commit = (fn, { rebuild = true } = {}) => {
      if (opts) {
        opts.commit((p) => { fn(p); persistPanelState(); }, { rebuild });
        return;
      }
      if (uiCtx.app?.pushHistory) uiCtx.app.pushHistory();
      fn(modifier);
      persistPanelState();
      // Use the lightweight refresh that skips control rebuild for slider drags
      // (we'll DOM-patch the row text + sliders in place), and the full rebuild
      // otherwise so the editor body swaps cleanly.
      uiCtx.refreshModifierLayer(layer, { rebuildControls: rebuild });
    };

    function selectedMirror() {
      return mirrors.find((m) => m.id === selectedId);
    }

    function setTypeColor() {
      const sel = selectedMirror();
      const t = sel ? TYPES[sel.type] : TYPES.line;
      root.style.setProperty('--mp-type-color', t.hueRaw);
      root.style.setProperty('--vx-type-color', t.hueRaw);
    }

    function pathMultiplier() {
      // Worst-case path inflation per the legacy estimator. Useful as a
      // soft warning when users stack many radial wedges.
      return mirrors.reduce((acc, m) => {
        if (m.enabled === false) return acc;
        if (m.type === 'radial') {
          const n = Math.max(2, Math.round(m.count ?? 6));
          return acc * (m.mode === 'dihedral' || (m.mode === 'nfold' && m.reflect) ? 2 * n : n);
        }
        if (m.type === 'line' || m.type === 'arc') return acc * 2;
        return acc;
      }, 1);
    }

    function renderStack() {
      const mult = pathMultiplier();
      const badge = mult > 16
        ? `<span class="mp-stack-warn vx-stack-warn" title="High path-count multiplier">~${mult}× paths</span>`
        : '';
      const rowsHtml = mirrors.map((m) => {
        const t = TYPES[m.type] || TYPES.line;
        return UI.StackRow.html({
          id: m.id,
          idAttr: 'data-mirror-id',
          name: nameFor(m),
          summary: summaryFor(m),
          color: t.hueRaw,
          thumbHref: `#${t.preview}`,
          enabled: m.enabled !== false,
          locked: !!m.locked,
          selected: m.id === selectedId && pickerState === 'closed',
          markSelected: !!opts,
          noun: 'mirror',
        });
      }).join('');
      const host = document.createElement('div');
      // Compatibility hook: pre-existing e2e tests / external selectors key off #mirror-stack from the
      // legacy panel. Keep it as a stable anchor.
      host.innerHTML = UI.StackRow.stackHtml({
        id: 'mirror-stack',
        label: 'Mirror stack',
        count: mirrors.length,
        badgeHtml: badge,
        rowsHtml,
        addLabel: 'Add mirror',
        addActive: pickerState === 'new',
      });
      const sec = host.firstElementChild;
      const byId = (id) => mirrors.find((x) => x.id === id);

      UI.StackRow.bind(sec, {
        onSelect: (id) => {
          selectedId = id;
          pickerState = 'closed';
          persistPanelState();
          renderAll();
        },
        onToggle: (id) => {
          if (!byId(id)) return;
          commit((p) => { const m = axisIn(p, id); if (m) m.enabled = m.enabled === false; }, { rebuild: false });
          renderAll(); // local re-render swaps icon + class
        },
        onLock: (id) => {
          if (!byId(id)) return;
          commit((p) => { const m = axisIn(p, id); if (m) m.locked = !m.locked; }, { rebuild: false });
          renderAll();
        },
        onDelete: (id) => {
          const idx = mirrors.findIndex((x) => x.id === id);
          commit((p) => {
            p.mirrors = (p.mirrors || []).filter((x) => x.id !== id);
            if (p.mirrors.length === 0) {
              p.mirrors.push(makeMirror('line', 0, uiCtx));
            }
          });
          // Selection: nearest neighbor or first
          const next = modifier.mirrors[Math.min(idx, modifier.mirrors.length - 1)];
          if (next) selectedId = next.id;
          pickerState = 'closed';
          persistPanelState();
          renderAll();
        },
        onReorder: (id, newIndex) => {
          commit((p) => {
            const list = p.mirrors || [];
            const order = list.map((x) => x.id).filter((x) => x !== id);
            order.splice(newIndex, 0, id);
            const map = new Map(list.map((x) => [x.id, x]));
            p.mirrors = order.map((x) => map.get(x)).filter(Boolean);
          });
          renderAll();
        },
        onAdd: () => {
          pickerState = 'new';
          persistPanelState();
          renderAll();
        },
      });
      return sec;
    }

    function renderEditor() {
      const sec = document.createElement('section');
      sec.className = 'mp-editor vx-editor';

      const hdr = document.createElement('div');
      hdr.className = 'mp-editor-hdr vx-editor-hdr';

      const body = document.createElement('div');
      body.className = 'mp-editor-body vx-editor-body';

      if (pickerState !== 'closed') {
        const cur = pickerState === 'replace' ? selectedMirror()?.type : null;
        const onPick = (type) => {
          if (pickerState === 'replace') {
            const target = selectedMirror();
            if (target) {
              // Set pickerState before commit so persistPanelState() inside
              // commit saves 'closed', preventing the rebuild from re-showing
              // the picker.
              pickerState = 'closed';
              commit((p) => {
                const idx = (p.mirrors || []).findIndex((x) => x.id === target.id);
                if (idx < 0) return;
                const cur = p.mirrors[idx];
                // Replace params entirely so stale fields from the previous
                // type (e.g. line.angle when switching to arc) don't linger.
                const fresh = makeMirror(type, idx, uiCtx);
                // Preserve the row's identity, color, and per-mirror flags.
                fresh.id = cur.id;
                if (cur.color) fresh.color = cur.color;
                fresh.enabled = cur.enabled !== false;
                fresh.locked = !!cur.locked;
                fresh.guideVisible = cur.guideVisible !== false;
                p.mirrors[idx] = fresh;
                selectedId = fresh.id;
              });
            }
          } else {
            const m = makeMirror(type, mirrors.length, uiCtx);
            // Set selectedId and pickerState before commit so the rebuild
            // triggered by refreshModifierLayer sees the correct state.
            selectedId = m.id;
            pickerState = 'closed';
            commit((p) => { (p.mirrors || (p.mirrors = [])).push(m); });
          }
          persistPanelState();
          renderAll();
        };
        UI.TypePicker.mount(sec, {
          stepTag: 'Step 1 / 2 — pick a type',
          title: pickerState === 'replace' ? 'Change mirror type' : 'Choose a mirror type',
          resetNote: pickerState === 'replace'
            ? `Pick a new type. Parameters reset to that type's defaults.`
            : `Each card previews the actual transformation. Click one to add it to the stack.`,
          groups: [{
            items: ['line', 'radial', 'arc', 'wallpaper'].map((k) => ({
              id: k, label: TYPES[k].label, desc: TYPES[k].tag, thumbHref: `#${TYPES[k].preview}`, color: TYPES[k].hueRaw,
            })),
          }],
          current: cur,
          onPick,
          onCancel: () => {
            pickerState = 'closed';
            persistPanelState();
            renderAll();
          },
        });
        return sec;
      } else {
        const sel = selectedMirror();
        const t = sel ? TYPES[sel.type] : TYPES.line;
        const isLocked = !!sel?.locked;
        if (!isLocked) hdr.classList.add('is-clickable');
        if (isLocked) hdr.classList.add('is-locked');
        hdr.innerHTML = `
          <div class="mp-editor-hdr-left vx-editor-hdr-left">
            <span class="mp-step-tag vx-step-tag">Editing mirror</span>
            <span class="mp-type-chip vx-type-chip"><span class="mp-chip-dot vx-chip-dot"></span>${t.label} mirror</span>
          </div>
          <button type="button" class="mp-change-cta vx-change-cta is-icon" data-act="change-type" aria-label="Change mirror type" title="Change mirror type"${isLocked ? ' disabled' : ''}>${(window.Vectura.Icons && window.Vectura.Icons.misc && window.Vectura.Icons.misc.shelvingUnit) ? window.Vectura.Icons.misc.shelvingUnit(16) : '<svg><use href="#mp-ic-pick"/></svg>'}</button>
        `;
        if (!isLocked) {
          const openPicker = (e) => {
            if (e) e.stopPropagation();
            pickerState = 'replace';
            persistPanelState();
            renderAll();
          };
          hdr.querySelector('[data-act="change-type"]').addEventListener('click', openPicker);
          hdr.addEventListener('click', openPicker);
        }

        body.innerHTML = bodyHtmlFor(sel || {});
        if (isLocked) body.classList.add('is-locked');
        bindBodyControls(body, sel);
      }

      sec.appendChild(hdr);
      sec.appendChild(body);
      return sec;
    }

    // The mounted body's slider instances (per param), so a model change made elsewhere (a canvas handle drag)
    // can move the inputs in place.
    let bodySliders = null;

    function bindBodyControls(body, mirror) {
      bodySliders = null;
      if (!mirror) return;

      // Sliders — each [data-mp-slider] host mounts the shared UI.Slider
      // (gradient fill, editable value chip, release halo, dblclick reset).
      // History contract: pushHistory MUST capture the pre-gesture state so
      // undo rewinds to the value before this gesture started. mirror[param]
      // is only mutated inside onChange, so on the FIRST onChange of a gesture
      // it still holds the pre-gesture value — push history before assigning,
      // exactly once per gesture. onCommit (release / chip commit / dblclick
      // reset) closes the gesture.
      const typeDefaults = defaultParamsFor(mirror.type);
      bodySliders = UI.PairedSlider.hydrate(body, {
        value: (param) => {
          const cur = Number(mirror[param]);
          return Number.isFinite(cur) ? cur : (typeDefaults[param] ?? undefined);
        },
        defaults: (param) => (param in typeDefaults ? typeDefaults[param] : undefined),
        onChange: (param, v, { first }) => {
          if (opts) opts.edit((p) => { const t = axisIn(p, mirror.id); if (t) t[param] = v; });
          else {
            if (first && uiCtx.app?.pushHistory) uiCtx.app.pushHistory();
            mirror[param] = v;
          }
          // sync dial pin if present (range-gauge dials map the value through the top-semicircle,
          // compass dials show it directly)
          UI.DialSlider.sync(body, param, v);
          refreshRowText();
          // Recompute mirrored geometry + redraw. Skip the panel rebuild so
          // the slider DOM stays put and the drag remains smooth.
          if (!opts) uiCtx.refreshModifierLayer(layer, { rebuildControls: false });
        },
        onCommit: () => { if (opts && opts.endEdit) opts.endEdit(); },
      });

      // Tile clicks: side / mode / clipToArc / variantV1
      UI.PictureToggle.bind(body, (param, parsed, raw) => {
        let v = parsed;
        if (param === 'count' || param === 'copies') v = parseInt(raw, 10);
        commit((p) => { const t = axisIn(p, mirror.id); if (t) t[param] = v; });
        // Tile state (active class, active-family header) is encoded in the
        // rendered HTML — re-render the panel so it reflects the new value.
        renderAll();
      });

      // Wallpaper composable-symmetry chips: rebuild the (lattice, rotation,
      // mirrors) tuple, resolve through nearestValidGroup, and dual-write
      // mirror.group + mirror.symmetry so the engine keeps reading mirror.group
      // and a roundtrip preserves both fields.
      body.querySelectorAll('[data-sym-axis]').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (el.disabled) return;
          e.stopPropagation();
          const WG = window.Vectura?.WallpaperGroups;
          if (!WG?.nearestValidGroup) return;
          const axis = el.dataset.symAxis;
          let val = el.dataset.symVal;
          if (axis === 'rotation') val = parseInt(val, 10);
          const sym = deriveWallpaperSymmetry(mirror);
          const next = { ...sym, [axis]: val };
          const groupId = WG.nearestValidGroup(next);
          const resolvedSym = WG.FEATURES[groupId] || sym;
          // SNAPPING FEEDBACK: detect axes the user did NOT click that the
          // resolver changed anyway (because the requested tuple wasn't a valid
          // group). We flash those chips + show a transient plain-language line.
          const snapped = ['lattice', 'rotation', 'mirrors'].filter((a) =>
            a !== axis && String(next[a]) !== String(resolvedSym[a]));
          // Stash snap feedback in panel state so it survives the rebuild that
          // refreshModifierLayer triggers (the last panel to render applies it).
          if (snapped.length) {
            pState.pendingSnap = { axes: snapped, sym: { ...resolvedSym } };
          }
          commit((p) => {
            const t = axisIn(p, mirror.id);
            if (!t) return;
            t.group = groupId;
            t.symmetry = { ...resolvedSym };
          });
          renderAll();
        });
      });

      // Angle dials: drag / touch fine drag / double-click reset, all driving the row's slider.
      UI.DialSlider.bind(body, { defaultFor: (param) => defaultParamsFor(mirror.type)[param] });

      // Info popovers
      body.querySelectorAll('[data-info-open]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = el.dataset.infoOpen;
          closeAllPopovers(body);
          const pop = body.querySelector(`.mp-info-popover[data-info-id="${id}"]`);
          const back = body.querySelector('.mp-info-backdrop');
          if (pop) pop.classList.add('is-open');
          if (back) back.classList.add('is-open');
        });
      });
      body.querySelectorAll('[data-info-close]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          closeAllPopovers(body);
        });
      });

      // Wallpaper-only wiring (Styles gallery, dice, mode toggle, previews).
      if (mirror.type === 'wallpaper') bindWallpaperControls(body, mirror);
    }

    // Transient snap feedback: highlight auto-changed chips and surface a
    // plain-language line. CSS owns the fade (motion.css, .mp-chip.mp-snap-*).
    // Reads from pState.pendingSnap so it applies on the live (rebuilt) panel.
    function applyPendingSnap() {
      const snap = pState.pendingSnap;
      if (!snap) return;
      pState.pendingSnap = null;
      flashSnap(snap.axes, snap.sym);
    }

    function flashSnap(snappedAxes, resolvedSym) {
      const body = root.querySelector('.mp-editor-body');
      if (!body) return;
      snappedAxes.forEach((axis) => {
        const chip = body.querySelector(`[data-sym-axis="${axis}"].is-active`);
        if (chip) {
          chip.classList.add('mp-snap-flash');
          setTimeout(() => chip.classList.remove('mp-snap-flash'), 1400);
        }
      });
      const labelFor = {
        lattice: LATTICE_LABELS[resolvedSym.lattice] || resolvedSym.lattice,
        rotation: ROTATION_LABEL(resolvedSym.rotation),
        mirrors: MIRROR_LABELS[resolvedSym.mirrors] || resolvedSym.mirrors,
      };
      const parts = snappedAxes.map((a) => `${a === 'rotation' ? 'rotation' : a} → ${labelFor[a]}`);
      const line = body.querySelector('[data-testid="wall-snap-line"]');
      if (line) {
        line.textContent = `Adjusted ${parts.join(' and ')} to keep a valid pattern.`;
        line.hidden = false;
        line.classList.add('mp-snap-show');
        setTimeout(() => { line.classList.remove('mp-snap-show'); line.hidden = true; }, 2600);
      }
    }

    function bindWallpaperControls(body, mirror) {
      // Mode toggle: persist Styles/Build choice in SETTINGS, then rebuild.
      body.querySelectorAll('[data-wall-mode]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          setWallpaperMode(el.dataset.wallMode);
          renderAll();
        });
      });

      // Identity thumbnails via the WallpaperPreview seam. These are CANONICAL
      // icons: we deliberately pass NO sourcePaths so every card renders the
      // same fixed reference motif under its own group's symmetry. This keeps
      // each card stable and representative of the symmetry — it must not drift
      // as the user clicks recipes (which would mutate the layer's
      // effectivePaths and repaint every card differently each time).
      const Preview = window.Vectura?.WallpaperPreview;
      // Resolve the active skin's wallpaper accent once so icons stroke in the
      // same colour as the rest of the wallpaper UI (re-skin friendly).
      let iconColor;
      try {
        iconColor = (typeof getComputedStyle === 'function')
          ? getComputedStyle(root).getPropertyValue('--mp-type-color').trim() || undefined
          : undefined;
      } catch (_) { iconColor = undefined; }
      const renderThumb = (el, mirrorCfg) => {
        if (!Preview?.render || !el) return;
        try { Preview.render(el, { mirror: mirrorCfg, size: 72, color: iconColor }); } catch (_) {}
      };
      const WG = window.Vectura?.WallpaperGroups;
      body.querySelectorAll('[data-style-group-thumb]').forEach((el) => {
        const gid = el.dataset.styleGroupThumb;
        renderThumb(el, { group: gid, symmetry: WG?.FEATURES?.[gid], ...(WALL_GROUP_CARD_OVERRIDES[gid] || {}) });
      });
      const presets = window.Vectura?.WallpaperPresets?.list?.() || [];
      body.querySelectorAll('[data-style-preset-thumb]').forEach((el) => {
        const p = presets[parseInt(el.dataset.stylePresetThumb, 10)];
        if (p) renderThumb(el, p.mirror);
      });

      // Both bare-group and recipe cards reset every preset-settable geometry
      // field to the canonical factory defaults before applying their own
      // values. Recipe.mirror and a group card are both PARTIALs — they only set
      // the fields they care about — so without the reset a prior selection's
      // unset fields (tileWidth, tileHeight, domainScale, …) leak in and the same
      // card renders differently depending on what was selected before it. The
      // reset is derived from createWallpaperMirror so it never drifts from the
      // factory; it spans only the geometry subset, preserving id/enabled/color/etc.
      const GEOM_KEYS = ['group', 'symmetry', 'tileWidth', 'tileHeight', 'tileAngle', 'rotation', 'centerX', 'centerY', 'domainScale', 'variantV1'];
      const geomDefaults = () => {
        const base = window.Vectura?.Modifiers?.createWallpaperMirror?.(0) || {
          group: 'p4m', symmetry: { lattice: 'square', rotation: 4, mirrors: 'straight' },
          tileWidth: 60, tileHeight: 60, tileAngle: 90, rotation: 0,
          centerX: 0, centerY: 0, domainScale: 1, variantV1: false,
        };
        return GEOM_KEYS.reduce((acc, k) => { acc[k] = base[k]; return acc; }, {});
      };

      // Apply a bare group card. Resets geometry to factory defaults, then writes
      // the group + symmetry and any per-card override (e.g. p4's 45° tilt) so a
      // previously selected recipe's spacing/aspect/rotation doesn't linger.
      body.querySelectorAll('[data-style-group]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const gid = el.dataset.styleGroup;
          const resolvedSym = WG?.FEATURES?.[gid];
          const override = WALL_GROUP_CARD_OVERRIDES[gid] || {};
          commit((p) => {
            const t = axisIn(p, mirror.id);
            if (!t) return;
            Object.assign(t, geomDefaults());
            t.group = gid;
            if (resolvedSym) t.symmetry = { ...resolvedSym };
            Object.assign(t, override);
          });
          renderAll();
        });
      });

      // Apply a named recipe card: reset to defaults, then merge p.mirror over
      // that clean base.
      body.querySelectorAll('[data-style-preset]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const p = presets[parseInt(el.dataset.stylePreset, 10)];
          if (!p) return;
          commit((params) => { const t = axisIn(params, mirror.id); if (t) Object.assign(t, geomDefaults(), p.mirror); });
          renderAll();
        });
      });

      // Surprise me — random valid group via the WallpaperPresets seam.
      // Shift keeps the current lattice family (axis-lock); discoverable via
      // the button title + hint text. Always undoable (commit pushes history).
      body.querySelectorAll('[data-act="surprise"]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const Presets = window.Vectura?.WallpaperPresets;
          if (!Presets?.randomize) return;
          const locked = { lattice: !!(window.Vectura.InputModifiers.readModifiers(e).shift) };
          const override = Presets.randomize({ locked, current: mirror });
          // Same clean-base reset as the recipe path: randomize() omits
          // centerX/centerY, so without geomDefaults() a panned center would
          // survive a roll — making the same button depend on prior state.
          commit((p) => { const t = axisIn(p, mirror.id); if (t) Object.assign(t, geomDefaults(), override); });
          renderAll();
        });
      });
    }

    function refreshRowText() {
      const sel = selectedMirror();
      if (!sel) return;
      const row = root.querySelector(`.mp-row[data-mirror-id="${sel.id}"]`);
      if (!row) return;
      const nameEl = row.querySelector('.mp-row-name-text');
      const sumEl = row.querySelector('.mp-row-summary');
      if (nameEl) nameEl.textContent = nameFor(sel);
      if (sumEl) sumEl.textContent = summaryFor(sel);
    }

    function renderAll() {
      setTypeColor();
      root.innerHTML = '';
      // A Mirror effect holds exactly one mirror: effect mode (opts) has no axis stack and no
      // "Add mirror". More mirrors come from Add effect > Mirror. Legacy containers keep the stack.
      if (!opts) root.appendChild(renderStack());
      root.appendChild(renderEditor());
      applyPendingSnap();
    }

    // Register ESC-cancels-picker for the currently-mounted panel.
    const escapeHook = () => {
      if (pickerState !== 'closed') {
        pickerState = 'closed';
        persistPanelState();
        renderAll();
        return true;
      }
      return false;
    };
    UI._mirrorPanelEscapeHook = escapeHook;

    // Register the wallpaper-family cycle hook (⌘← / ⌘→). Returns true when
    // it actually advanced a wallpaper mirror so the host can stopPropagation.
    const cycleHook = (dir) => {
      if (pickerState !== 'closed') return false;
      const sel = selectedMirror();
      if (!sel || sel.type !== 'wallpaper' || sel.locked) return false;
      const WG = window.Vectura?.WallpaperGroups;
      if (!WG?.cycleInFamily || !WG.FEATURES) return false;
      const curId = WG.featuresToGroupId(deriveWallpaperSymmetry(sel)) || sel.group || 'p4m';
      const nextId = WG.cycleInFamily(curId, dir);
      if (nextId === curId) return false;
      const nextSym = WG.FEATURES[nextId];
      if (!nextSym) return false;
      commit((p) => {
        const t = axisIn(p, sel.id);
        if (!t) return;
        t.group = nextId;
        t.symmetry = { ...nextSym };
      });
      renderAll();
      return true;
    };
    UI._mirrorPanelCycleHook = cycleHook;

    // Effect mode: canvas handles edit the axis through the effects commands, so refresh the stack row
    // summary and any dial pins on vectura:effects-changed (the panel is not rebuilt by overlay drags).
    let onFxChanged = null;
    if (opts && typeof window !== 'undefined') {
      onFxChanged = (ev) => {
        if (!root.isConnected) { window.removeEventListener('vectura:effects-changed', onFxChanged); return; }
        if (ev && ev.detail && ev.detail.reason && ev.detail.reason !== 'params') return;
        const live = typeof opts.getParams === 'function' ? opts.getParams() : null;
        if (live && Array.isArray(live.mirrors)) mirrors = live.mirrors;
        refreshRowText();
        const sel = selectedMirror();
        // Move every numeric input and dial pin to the model in place (no rebuild, so a drag stays smooth).
        if (sel) Object.keys(defaultParamsFor(sel.type)).forEach((k) => {
          if (typeof sel[k] !== 'number') return;
          const inst = bodySliders && bodySliders[k];
          if (inst && typeof inst.setValue === 'function' && inst.getValue && Number(inst.getValue()) !== sel[k]) {
            try { inst.setValue(sel[k], { silent: true }); } catch (_e) { /* ignore */ }
          }
          try { UI.DialSlider.sync(root, k, sel[k]); } catch (_e) { /* ignore */ }
        });
      };
      window.addEventListener('vectura:effects-changed', onFxChanged);
    }

    renderAll();
    if (!opts) return undefined;
    return {
      destroy() {
        if (onFxChanged) window.removeEventListener('vectura:effects-changed', onFxChanged);
        if (UI._mirrorPanelCycleHook === cycleHook) UI._mirrorPanelCycleHook = null;
        if (UI._mirrorPanelEscapeHook === escapeHook) UI._mirrorPanelEscapeHook = null;
      },
    };
  }

  function closeAllPopovers(scope) {
    (scope || document).querySelectorAll('.mp-info-popover.is-open, .mp-info-backdrop.is-open')
      .forEach((el) => el.classList.remove('is-open'));
  }

  function makeMirror(type, index, uiCtx) {
    // Reuse the existing factory functions to keep state model identical.
    const Modifiers = (G.Vectura && G.Vectura.Modifiers) || {};
    const f = type === 'radial' ? Modifiers.createRadialMirror
            : type === 'arc' ? Modifiers.createArcMirror
            : type === 'wallpaper' ? Modifiers.createWallpaperMirror
            : Modifiers.createMirrorLine;
    if (typeof f === 'function') return f(index || 0);
    // Defensive fallback (only hit in tests without Modifiers loaded)
    return Object.assign({ id: `mirror-${index + 1}`, type, enabled: true, locked: false, guideVisible: true }, defaultParamsFor(type));
  }

  // ESC has three precedence levels on the panel:
  //   1. Close any open info popover.
  //   2. Otherwise, cancel the picker if one is open.
  //   3. Otherwise, do nothing (let the host handle it).
  // We expose a single hook here so build() can register the active cancel.
  UI._mirrorPanelEscapeHook = UI._mirrorPanelEscapeHook || null;
  UI._mirrorPanelCycleHook = UI._mirrorPanelCycleHook || null;
  if (typeof document !== 'undefined' && !UI._mirrorPanelEscBound) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const open = document.querySelector('.mp-info-popover.is-open');
        if (open) {
          closeAllPopovers();
          e.stopPropagation();
          return;
        }
        const hook = UI._mirrorPanelEscapeHook;
        if (typeof hook === 'function') {
          if (hook()) e.stopPropagation();
        }
        return;
      }
      // ⌘← / ⌘→ — cycle through groups sharing the current lattice. Only
      // active when a wallpaper mirror is selected and editable.
      const isArrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (isArrow && (e.metaKey || e.ctrlKey) && !e.altKey) {
        // Stay out of the way when the user is editing text.
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        const hook = UI._mirrorPanelCycleHook;
        if (typeof hook === 'function') {
          if (hook(e.key === 'ArrowRight' ? 1 : -1)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      }
    });
    UI._mirrorPanelEscBound = true;
  }

  UI.MirrorPanel = {
    build,
    // pure helpers exported for unit tests
    defaultParamsFor,
    nameFor,
    summaryFor,
    pointToAngleDeg,
    touchDialValue,
    TOUCH_DIAL_DEG_PER_PX,
    TYPES,
    WALL_GROUPS,
    INFO_TOPICS,
    ensureSprite,
  };
})();
