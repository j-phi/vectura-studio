# Wave 3 - effect-icons lane

## Built
- Scout result. Vectura has one per-type effect icon mechanism: `UI.EffectThumb.sample(type, subtype)`, backed by the `ILLUSTRATIONS` map in `src/ui/effects/effect-thumb.js`. The "Choose an effect" type picker (Effects tab, Change type) shows these drawings on its cards.
- Other surfaces do not use per-type icons:
  - Layer rows and Effects-tab rows show a live thumbnail. It runs the real kernel on a reference grid, so every type already has one. They also show the category glyph (`Icons.fxCategory`, spec 11.5 "icons only where they tell categories apart").
  - The Add effect lists (Effects-tab footer, Layers context menus, Effect menubar) are text only. `menu.js` documents an `icon` prop but does not render it. The context bar and tool drawer have no effect entries.
- 17 types are registered on the base. Before this lane, 10 had a dedicated drawing: ripple, noise, jitter, twist, vortex, polarwrap, taper, dashchop, clip and mirror (line, radial, arc and wallpaper subtypes). The other 7 had none. `sample()` returned `''`, so their picker cards showed an empty preview box. Those 7 are warp, lens, roughen, imageoverlay, shatter, split and linefilter.
- I added 7 new drawings in the same style:
  - Warp: a faint flat sheet outline, with rows and columns bent into an arch.
  - Lens: a grid magnified inside a dashed lens ring. The middle grows and the rim stays put (the real expand formula).
  - Roughen: a faint clean circle, with the same outline given a rough, irregular edge.
  - Image overlay: straight rows that wiggle only over a faint disc (the picture).
  - Shatter: rows cut by faint crack rays and an impact ring. The pieces drift outward and turn, and an impact dot marks the centre.
  - Split: rows cut into a 4 x 2 checkerboard of tiles. Neighbouring tiles slide in opposite directions. Faint dashed cut lines.
  - Line filter: seven rows in drawing order. A window of three is strong, the rest are faint, and brackets mark the window.
- Every registered type now resolves to a dedicated, distinct drawing. The test fails for any new type that ships without one.

## Files touched
- New:
  - `tests/unit/effect-icons.test.js`
  - `docs/punchlist-w3/effect-icons.md`
  - `docs/punchlist-w3/effect-icons-proposals/{stylestack,ribbon,followpath,duplicator}.svg`
  - `docs/punchlist-w3/shots/effect-icons-{sheet,add-menu,layer-rows,picker-distort,picker-shape}.png`
- Shared (additive, `w3-effect-icons` block): `src/ui/effects/effect-thumb.js`, with 7 new keys appended to `ILLUSTRATIONS`. Existing drawings are unchanged.

## CHANGELOG
- Effect picker: Warp, Lens, Roughen, Image overlay, Shatter, Split and Line filter now have their own explanatory drawings (their cards were blank).

## README / Help guide
- None needed. No behaviour, control or shortcut changes.

## Style summary (existing picker drawings)
- Size and stroke:
  - viewBox `0 0 64 40` (1.6:1, the same ratio as the card preview). Shown at about 77 x 47 CSS px (80 % of the preview box).
  - `fill="none" stroke="currentColor"`, so the drawing takes the skin or category ink.
  - Stroke width 1.5, with round linecaps and round linejoins.
- How a drawing explains its effect:
  - It shows the transform. A faint "before" (opacity .28, width 1.1) sits under a strong "after" (opacity 1, width 1.5).
  - Secondary strong lines use opacity .55 to .85.
- Markers:
  - Construction marks (lens or clip radius, mirror axis) are dashed: `2.4 2.2`, width 1.1 to 1.2, opacity about .8.
  - Centres and impact points are a filled dot, r 1.4 to 1.6.
  - The mirror family is scaled 1.25x with heavier opacity because those drawings are sparse.
- Layout and subject:
  - Content spans about x 5 to 59 and y 3 to 37. There is no frame, no text and no arrows.
  - The subject is linework: parallel rows, grids or rings. The drawings are procedural (computed in JS with the `P`, `S`, `faint` and `bold` helpers), not hand-traced paths.
- The new drawings use the same helpers, weights, opacities and dash patterns.

## Proposals for the upcoming types (effects-a, effects-b)
I did not create these effects. Each proposal below is a ready-to-paste `ILLUSTRATIONS` entry for `effect-thumb.js`. It uses the file's existing `f`, `P`, `S`, `faint` and `bold` helpers, plus one local helper, `range`. Rename each key to the type id that lane registers. Static SVG renders are in `docs/punchlist-w3/effect-icons-proposals/`. The contact sheet shows them with a blue dashed border.

```js
    /* w3-effect-icons: upcoming types (rename keys to the registered ids) */
    // Line style stack: one plain line (faint) and the same line in four stacked styles (squiggle, sawtooth, slashes, loops).
    stylestack: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const squig = P(range(96, (t) => { const x = 8 + 48 * t; return [x, 13 + 2.2 * Math.sin(x * 0.9)]; }));
      const saw = []; for (let x = 8; x <= 56; x += 6) { saw.push([x, 23]); saw.push([x + 6, 18.5]); saw.push([x + 6, 23]); }
      const slashes = range(11, (t) => 8 + 48 * t).map((x) => `M${f(x - 1.6)} 30.5L${f(x + 1.6)} 25.5`).join('');
      const loops = P(range(160, (t) => { const a = t * Math.PI * 2 * 5; return [8 + 48 * t + 2.6 * Math.cos(a + Math.PI), 34.5 - 2.6 * Math.sin(a)]; }));
      return S(faint('M8 5H56') + bold(squig) + bold(P(saw.filter((p) => p[0] <= 56))) + bold(slashes) + `<path d="${loops}" opacity=".85"/>`);
    },
    // Taper and ribbon: a centreline (faint) grown into a pointed ribbon, filled with parallel offset passes.
    ribbon: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const c = (t) => [8 + 48 * t, 20 + 8 * Math.sin(t * Math.PI * 1.6 - 0.6)];
      const side = (k) => range(64, (t) => {
        const [x, y] = c(t);
        const [x2, y2] = c(Math.min(1, t + 0.01)); const [x1, y1] = c(Math.max(0, t - 0.01));
        const dx = x2 - x1; const dy = y2 - y1; const L = Math.hypot(dx, dy) || 1;
        const w = 6.5 * Math.sin(Math.PI * t) * k;
        return [x - (dy / L) * w, y + (dx / L) * w];
      });
      return S(faint(P(range(64, c))) + bold(`${P([...side(1), ...side(-1).reverse()])}Z`)
        + `<path d="${P(side(0.5))}" opacity=".55" stroke-width="1.1"/><path d="${P(side(-0.5))}" opacity=".55" stroke-width="1.1"/>`);
    },
    // Follow path: one small motif repeated along a dashed guide curve, each turned to the curve.
    followpath: () => {
      const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      const g = (t) => [6 + 52 * t, 30 - 18 * Math.sin(t * Math.PI) + 4 * Math.sin(t * Math.PI * 3)];
      let motifs = '';
      for (let i = 0; i < 6; i += 1) {
        const t = 0.08 + (i / 5) * 0.84;
        const [x, y] = g(t); const [xa, ya] = g(t + 0.01); const [xb, yb] = g(t - 0.01);
        const a = Math.atan2(ya - yb, xa - xb);
        const pt = (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
        motifs += bold(P([pt(-2.6, 3.2), pt(2.6, 0), pt(-2.6, -3.2)]));
      }
      return S(`<path d="${P(range(64, g))}" stroke-dasharray="2.4 2.2" stroke-width="1.1" opacity=".8"/>` + motifs);
    },
    // Duplicator: one shape, then copies that step right, turn and shrink, fading as they go.
    duplicator: () => {
      let out = '';
      for (let i = 0; i < 5; i += 1) {
        const cx = 12 + i * 10; const cy = 22 - i * 1.6; const s = 7.5 * (1 - i * 0.12); const a = (i * 14 * Math.PI) / 180;
        const pt = (u, v) => [cx + u * s * Math.cos(a) - v * s * Math.sin(a), cy + u * s * Math.sin(a) + v * s * Math.cos(a)];
        const d = `${P([pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)])}Z`;
        out += i === 0 ? bold(d) : `<path d="${d}" opacity="${f(1 - i * 0.16)}"/>`;
      }
      return S(out);
    },
    /* end w3-effect-icons */
```

Note for the integrator: effects-a's "taper and ribbon" may extend the existing `taper` type instead of adding a new id. In that case, use the ribbon drawing only for a new `ribbon` subtype or id. Keep the existing `taper` drawing. `tests/unit/effect-icons.test.js` goes red when a merged lane registers a type without a drawing. That failure tells you to wire these proposals.

## Verification
- RED: the shared test queue was jammed, so I proved RED by running the test's own assertions in the app, with the HEAD `effect-thumb.js` swapped in. The result was 20 ids, 7 missing (shatter, split, warp, lens, roughen, linefilter, imageoverlay) and 6 duplicates (all empty strings). With the change: 0 missing, 0 duplicates.
- Contact sheet: `docs/punchlist-w3/shots/effect-icons-sheet.png`. It shows all 20 drawings plus the 4 proposals at three sizes: real card size (dark and light skin), 28 px and 4x. In the lineup the new drawings match the old ones in weight and density.
- In the running app (Playwright on :8321), after loading a lissajous layer, adding all 7 new effects and opening Change type:
  - The picker had 20 cards and none were empty: `effect-icons-picker-distort.png`, `effect-icons-picker-shape.png`.
  - Layer rows: `effect-icons-layer-rows.png`.
  - Add effect menu (text only, unchanged): `effect-icons-add-menu.png`.
  - No page errors.

## Known gaps
- The Add effect lists show no per-type icons. They are text-only menus, and `menu.js` does not render its documented `icon` prop. Adding icons there would be a new UI surface (a 64 x 40 drawing does not fit a menu row). Left for a design decision.
- Layer rows keep the category glyph by design (spec 11.5). Their thumbnail is the live kernel render, not the picker drawing.
- The Warp drawing shows the default Arc style, and the Split drawing shows the default Checker mode. The drawings do not change with the style or mode.

## PRH ideas
- PRH: render `item.icon` in `UI.overlays.Menu` (or remove it from the doc comment), so the prop matches its documentation.
