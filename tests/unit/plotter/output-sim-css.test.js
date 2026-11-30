/** CSS contract for the plot simulation panel: distance-readable controls, thin tracks. Reads components.css as text. */
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '../../../src/ui/skin/components.css'), 'utf8');
const block = css.slice(css.indexOf('/* === w1-output start === */'), css.indexOf('/* === w1-output end === */'));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const decls = (sel) => {
  const m = new RegExp(`(?:^|\\n)${esc(sel)}\\s*\\{([^}]*)\\}`).exec(block);
  return m ? m[1] : '';
};

describe('plot simulation CSS contract', () => {
  test('the block exists and is delimited', () => {
    expect(block.length).toBeGreaterThan(200);
  });
  test('readouts and play button are large; the scrubber uses the hit-size token', () => {
    expect(decls('.ops-val')).toMatch(/font-size:\s*var\(--stp-font-readout/);
    expect(decls('.ops-play')).toMatch(/min-width:\s*\d{3}px/);
    expect(decls('.ops-scrub')).toMatch(/height:\s*var\(--stp-hit/);
    expect(decls('.ops-speed')).toMatch(/min-width:\s*(5[6-9]|[6-9]\d)px/);
  });
  test('timeline tracks are thin (at most 20px) and their labels use the small readable token', () => {
    const h = /height:\s*(\d+)px/.exec(decls('.ops-trackbox'));
    expect(h && Number(h[1])).toBeLessThanOrEqual(20);
    expect(decls('.ops-tracklbl')).toMatch(/font-size:\s*var\(--stp-font-small/);
  });
  test('the overlay sits in the main area so the header (emergency stop) stays reachable', () => {
    expect(decls('.stp-main')).toMatch(/position:\s*relative/);
    expect(decls('.ops-root')).toMatch(/position:\s*absolute/);
  });
});
