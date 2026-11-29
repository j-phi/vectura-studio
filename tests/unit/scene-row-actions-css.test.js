const fs = require('fs');
const path = require('path');

// A selected scene row must keep its full name until hover/focus: the action strip is hidden on an
// idle active row (hover-capable devices) and only reserves name padding while shown.
describe('scene row action strip CSS', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../src/ui/skin/components.css'), 'utf8');
  test('idle active scene rows hide the strip; hover/focus-within show it and pad the name', () => {
    expect(css).toMatch(/\.lvl-grp-hdr\.scene-grp\.is-active:not\(:hover\):not\(:focus-within\) \.lvl-grp-acts\s*\{[^}]*opacity:\s*0/);
    expect(css).toMatch(/\.lvl-grp-hdr\.scene-grp:focus-within \.lvl-grp-name/);
    expect(css).not.toMatch(/\.lvl-grp-hdr\.scene-grp\.is-active \.lvl-grp-name\s*\{[^}]*padding-right:\s*112px\s*\}\s*\n@media \(hover: hover\)/);
  });
});
