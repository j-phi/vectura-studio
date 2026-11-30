const fs = require('fs');
const path = require('path');

// The first-run Layer Effects hint (`.l6-hint`, layers panel) pulses to draw the eye. An endless animation keeps
// WebKit compositing every frame: Playwright's per-call actionability waits went from ~40 s to ~110 s for the whole
// layers-panel touch spec (webkit-*). The pulse must therefore be finite and still honour reduced motion.
describe('.l6-hint motion', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'src', 'ui', 'skin', 'components.css'), 'utf8');
  const rule = css.match(/\.l6-hint\s*\{[^}]*\}/);

  test('the pulse runs a finite number of times', () => {
    expect(rule, '.l6-hint rule exists').toBeTruthy();
    const anim = rule[0].match(/animation:\s*([^;]*?)(?:\/\*|;)/);
    expect(anim, 'declares an animation').toBeTruthy();
    expect(anim[1]).not.toMatch(/\binfinite\b/);
    expect(anim[1]).toMatch(/\b\d+\b\s*$/);
  });

  test('reduced motion switches it off', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.l6-hint \{ animation: none; \} \}/);
  });
});
