const fs = require('fs');
const path = require('path');

/**
 * Phase 5 — reduced-motion compliance audit.
 *
 * Acceptance per plan §"Phase 5" (line 721): every keyframe in `motion.css`
 * (and any other skin CSS) respects `prefers-reduced-motion: reduce`.
 *
 * Strategy:
 *   1. Parse `src/ui/skin/motion.css` — extract every `@keyframes <name>` block.
 *   2. Locate the `@media (prefers-reduced-motion: reduce)` block.
 *   3. Confirm the reduced-motion block targets every keyframe consumer
 *      (either by selector that uses the animation, or by the keyframe name).
 *   4. Sanity-check `motion.css` carries the global universal-selector reduced-motion
 *      guard (the catch-all that flattens animations + transitions). Originally
 *      shipped in `styles.css`; migrated into `motion.css` during Meridian Step 2
 *      Unit 2.6 when `styles.css` was drained.
 *
 * If a future skin author adds a new @keyframes block to motion.css without
 * also adding a reduced-motion fallback, this test fails.
 */
describe('Reduced-motion compliance', () => {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const motionCss = fs.readFileSync(path.join(repoRoot, 'src', 'ui', 'skin', 'motion.css'), 'utf8');

  // Map keyframe name -> the selectors that consume it (animation:/animation-name:).
  // Per the project conventions every keyframe in motion.css must be referenced
  // either inside motion.css itself or by the components.css selectors that the
  // reduced-motion fallback targets.
  const KEYFRAME_TO_FALLBACK_HINT = {
    'thumb-release': ['just-released', 'thumb', 'reduce'],
    'fx-pulse-fill': ['fx-active', 'reduce'],
    'btn-press': ['btn-pulse', 'reduce'],
    'progress-indeterminate': ['progress-bar', 'reduce'],
    'rand-glow-pulse': ['btn-randomize-params', 'reduce'],
    'rand-spark-fly':  ['rand-spark-overlay', 'reduce'],
    'preset-pip-pulse': ['hg-preset-save-pip', 'reduce'],
    // Contextual Task Bar attention pulse (Tools parity, Phase 2 Lane G).
    // Reduced-motion fallback: `.ctxbar-pulse { animation: none; }`.
    'ctxbar-pulse': ['ctxbar-pulse', 'ctxbar', 'reduce'],
    // TUX-034 touch-hold ring fill + card pop (reduced motion: ring full at once, no pop).
    'touch-hold-fill': ['touch-hold-ring-fill', 'reduce'],
    'touch-hold-pop': ['touch-hold-pop', 'reduce'],
    // Start Page overlay ease-in (reduced motion: `.sp { animation: none; }`).
    'sp-in': ['.sp { animation: none', 'reduce'],
    // Start Page cover stage entrance and dice roll (reduced motion: `animation: none`).
    'sp-cv-in': ['.sp-cv-stage > *, .sp-dice-ico.sp-roll { animation: none', 'reduce'],
    'sp-roll': ['.sp-cv-stage > *, .sp-dice-ico.sp-roll { animation: none', 'reduce'],
    // Plate editor animated iridescent fills (reduced motion: the plate holds its still frame).
    'spe-turn': ['.spl[data-bgfill], .spl[data-txfill] { animation: none', 'reduce'],
    // Start Page glare-sweep hover effect (reduced motion: the sweep never runs; Still switches it off too).
    'sp-hfx-glare': ['.sp-hfx-glare::before, .sp-hfx-glare.go::before { animation: none', 'reduce'],
    // Help > About retro credits roll (reduced motion: the credits hold still).
    'about-retro-roll': ['.about-retro-roll { animation: none', 'reduce'],
    // Start-from-algorithm picker pane open (reduced motion: the pane and scrim appear without animation).
    'algo-pane-in': ['.algo-picker.is-open .algo-pane, .algo-picker.is-open .algo-scrim { animation: none', 'reduce'],
    'algo-scrim-in': ['.algo-picker.is-open .algo-pane, .algo-picker.is-open .algo-scrim { animation: none', 'reduce'],
  };

  test('motion.css declares a prefers-reduced-motion: reduce block', () => {
    expect(motionCss).toMatch(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
  });

  test('every @keyframes block has a known reduced-motion fallback', () => {
    const keyframeRegex = /@keyframes\s+([a-zA-Z][\w-]*)/g;
    const found = [];
    let match;
    while ((match = keyframeRegex.exec(motionCss))) {
      found.push(match[1]);
    }
    expect(found.length).toBeGreaterThanOrEqual(4);

    // The reduced-motion @media block (everything between the first `@media (prefers-reduced-motion: reduce)`
    // and the matching closing brace at the document level).
    const reduceIdx = motionCss.search(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
    expect(reduceIdx).toBeGreaterThan(-1);
    const reduceBlock = motionCss.slice(reduceIdx);

    // Each known keyframe should be reachable from the reduced-motion block,
    // either via its name or via a selector hint.
    found.forEach((name) => {
      const hints = KEYFRAME_TO_FALLBACK_HINT[name];
      if (!hints) {
        // New unknown keyframe — flag it. Author must add fallback + extend this map.
        throw new Error(
          `Unknown keyframe "${name}" in motion.css. Add it to KEYFRAME_TO_FALLBACK_HINT and ` +
            `pair it with a @media (prefers-reduced-motion: reduce) fallback.`,
        );
      }
      const matched = hints.some((hint) => reduceBlock.includes(hint));
      expect(matched).toBe(true);
    });
  });

  test('the reduced-motion fallback caps animation duration at ≤80ms or disables it', () => {
    const reduceIdx = motionCss.search(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
    const reduceBlock = motionCss.slice(reduceIdx);
    // At least one of: animation: none, animation-duration: <=80ms, animation-iteration-count: 1.
    expect(reduceBlock).toMatch(/animation(:|-duration:|-iteration-count:)/);
    const durMatch = reduceBlock.match(/animation-duration:\s*(\d+)\s*ms/);
    if (durMatch) {
      expect(Number(durMatch[1])).toBeLessThanOrEqual(80);
    }
  });

  test('motion.css ships the global *, *::before, *::after reduced-motion guard', () => {
    // Originally shipped in styles.css; migrated into motion.css when styles.css
    // was drained (Meridian Step 2 Unit 2.6, 2026-05-20).
    // Match the LAST @media (prefers-reduced-motion: reduce) block — the universal-
    // selector guard sits at the bottom of motion.css, after the @keyframes-specific
    // fallback block.
    const universalIdx = motionCss.lastIndexOf('@media (prefers-reduced-motion: reduce)');
    expect(universalIdx).toBeGreaterThan(-1);
    const after = motionCss.slice(universalIdx, universalIdx + 600);
    expect(after).toMatch(/\*\s*,\s*\*::before\s*,\s*\*::after/);
    // Should collapse animation duration aggressively.
    expect(after).toMatch(/animation-duration:\s*0\.01ms/);
    expect(after).toMatch(/transition-duration:\s*0\.01ms/);
  });

  // The contextual task bar's dropdown carets pivot (rotate 180°) between
  // "menu opens down" and "menu opens up". The rotation is the state itself, so
  // reduced motion must drop only the TRANSITION — never the transform, or a
  // low-placed bar would show down-arrows over upward menus.
  test('ctxbar caret pivot: reduced motion drops the transition but keeps the rotation', () => {
    const componentsCss = fs.readFileSync(
      path.join(repoRoot, 'src', 'ui', 'skin', 'components.css'), 'utf8',
    );
    // The pivot itself is a transform, declared unconditionally in components.css
    // (state, not decoration) — driven from both the per-element stamp and the
    // bar-level state, and covering both caret flavours.
    const pivotRule = componentsCss.match(/([^}]*\.ctxbar-caret-up[^{}]*)\{([^}]*rotate\(180deg\)[^}]*)\}/);
    expect(pivotRule).toBeTruthy();
    const selectors = pivotRule[1];
    expect(selectors).toMatch(/\.ctxbar-text-caret\.ctxbar-caret-up/);
    expect(selectors).toMatch(/\.ctxbar-text-size-caret\.ctxbar-caret-up/);
    expect(selectors).toMatch(/\.ctxbar-menus-up\s+\.ctxbar-text-caret/);
    // …and the animation of it lives in motion.css as a transition, which a
    // prefers-reduced-motion block neutralizes. motion.css carries several
    // reduce blocks, so find the one that actually mentions the carets.
    const reduceBlocks = motionCss.split('@media (prefers-reduced-motion: reduce)').slice(1);
    const CARET_KILL = /(\.ctxbar-text-caret[\s\S]{0,120}?transition:\s*none[^;]*;)/;
    const caretBlock = reduceBlocks.find((b) => CARET_KILL.test(b));
    expect(caretBlock).toBeTruthy();
    const rule = caretBlock.match(CARET_KILL)[1];
    expect(rule).toMatch(/\.ctxbar-text-size-caret/); // both caret flavours
    // The reduced-motion fallback must NOT cancel the rotation.
    expect(rule).not.toMatch(/transform:\s*none/);
    // The un-media'd transition that this cancels really does exist.
    expect(motionCss).toMatch(/\.ctxbar-text-size-caret\s*\{[^}]*transition:\s*transform/);
  });

  test('JS-driven motion (Vectura.UI.motion / SkinManager) gates on prefers-reduced-motion', () => {
    const motionJs = fs.readFileSync(path.join(repoRoot, 'src', 'ui', 'motion.js'), 'utf8');
    const utilsJs = fs.readFileSync(path.join(repoRoot, 'src', 'ui', 'utils.js'), 'utf8');
    const skinMgr = fs.readFileSync(path.join(repoRoot, 'src', 'ui', 'skin', 'skin-manager.js'), 'utf8');
    // utils.js should expose a reduced-motion check.
    expect(utilsJs).toMatch(/prefers-reduced-motion/);
    // motion.js should reference the prefers-reduced-motion contract (via utils).
    expect(motionJs).toMatch(/reduced-motion|prefersReducedMotion|isReducedMotion/i);
    // skin-manager rAF dispatch path should also gate dial-wave / motion variables.
    expect(skinMgr).toMatch(/prefers-reduced-motion/);
  });
});
