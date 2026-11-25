/*
 * Layer Effects final polish (P3 review items 1-4, 6): source-level guards for the CSS rules and the Mirror
 * thumbnail. The rendered behavior is covered by tests/e2e/layer-effects-p3-polish.spec.js.
 */
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.resolve(__dirname, '../../src/ui/skin/components.css'), 'utf8');

describe('P3 polish CSS', () => {
  test('the Effects-tab card flash is gated by prefers-reduced-motion (item 2)', () => {
    const m = css.match(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.fx-tab \.vx-row\.is-flash \{[^}]*\}/);
    expect(m).toBeTruthy();
    expect(m[0]).toMatch(/animation:\s*none/);
  });

  test('the Source noise rack row summary is not upper-cased (item 4)', () => {
    expect(css).toMatch(/\.vx-root \.vx-row-summary\.noise-card-summary \{[^}]*text-transform:\s*none/);
  });

  test('iPad Effects-tab rows keep one line: no wrapped actions, trash folded into the more menu (item 1)', () => {
    expect(css).toMatch(/body\.touch-ui \.fx-tab \.vx-row \{ grid-template-columns: auto minmax\(0, 1fr\) auto;/);
    expect(css).toMatch(/body\.touch-ui \.fx-tab \.vx-row-actions \[data-act="delete"\] \{ display: none; \}/);
    expect(css).not.toMatch(/body\.touch-ui \.fx-tab \.vx-row-actions \{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });

  test('group rows that carry effects compact their actions so the name keeps room (item 6)', () => {
    expect(css).toMatch(/\.lvl-grp-hdr\.has-fx \.l6-fx \{[^}]*min-width:\s*0/);
  });
});

describe('Mirror row thumbnail (item 3)', () => {
  test('mirror illustrations avoid the dim opacities that vanish on dark skins', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/ui/effects/effect-thumb.js'), 'utf8');
    const a = src.indexOf("'mirror:line'");
    const b = src.indexOf('};', src.indexOf("'mirror:wallpaper'"));
    const block = src.slice(a, b);
    const ops = [...block.matchAll(/opacity="(?:\$\{)?([^"}]+)/g)].map((m) => m[1]);
    expect(ops.length).toBeGreaterThan(0);
    expect(block).not.toMatch(/opacity="\.[0-7]"/);
    expect(block).not.toMatch(/0\.5 \+/);
  });
});
