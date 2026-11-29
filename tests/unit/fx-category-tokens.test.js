/*
 * Layer Effects category color tokens (spec 11.5, layer-effects 1C).
 * Every skin palette defines --fx-cat-*; each color is >= 4.5:1 on that skin's panel and control
 * surfaces (text-safe, so it also clears the 3:1 UI-mark bar), the six categories stay apart under
 * normal and simulated color-vision deficiency, and none clashes with Mirror's four type hues.
 */
const fs = require('fs');
const path = require('path');
const M = require('../helpers/fx-color-metrics');

const SKIN_DIR = path.resolve(__dirname, '../../src/ui/skin');
const SKINS = ['meridian-dark', 'meridian-light', 'meridian-lark', 'classic-dark', 'classic-light', 'classic-lark'];
const CATS = ['distort', 'shape', 'clip', 'mirror', 'noise', 'extra'];
const MIRROR_HUES = { line: '#4e9ee1', radial: '#c084fc', arc: '#f0a85f', wallpaper: '#5cd99a' };
const SURFACES = ['--ui-bg', '--ui-panel', '--ui-panel-alt', '--ui-ctrl'];

const read = (f) => fs.readFileSync(path.join(SKIN_DIR, f), 'utf8');
const token = (css, name) => {
  const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  return m ? m[1].toLowerCase() : null;
};

describe('fx category tokens', () => {
  test('tokens.css declares a default for every category', () => {
    const css = read('tokens.css');
    CATS.forEach((c) => expect(token(css, `--fx-cat-${c}`)).toMatch(/^#[0-9a-f]{6}$/));
  });

  describe.each(SKINS)('%s', (skin) => {
    const css = read(`${skin}.css`);
    const colors = Object.fromEntries(CATS.map((c) => [c, token(css, `--fx-cat-${c}`)]));
    const surfaces = SURFACES.map((s) => [s, token(css, s)]);

    test('defines all six category tokens and its surfaces', () => {
      CATS.forEach((c) => expect(colors[c]).toMatch(/^#[0-9a-f]{6}$/));
      surfaces.forEach(([, v]) => expect(v).toMatch(/^#[0-9a-f]{6}$/));
    });

    test('>= 4.5:1 against every panel and control surface', () => {
      CATS.forEach((c) => surfaces.forEach(([s, bg]) => {
        expect({ c, s, ratio: M.contrast(colors[c], bg) >= 4.5 }).toEqual({ c, s, ratio: true });
      }));
    });

    test('categories are distinct (normal vision dE2000 >= 15, CVD >= 8)', () => {
      for (let i = 0; i < CATS.length; i++) {
        for (let j = i + 1; j < CATS.length; j++) {
          const a = colors[CATS[i]];
          const b = colors[CATS[j]];
          expect(M.deltaE2000(M.lab(a), M.lab(b))).toBeGreaterThanOrEqual(15);
          M.CVD_KINDS.forEach((k) => {
            expect(M.deltaE2000(M.labUnder(a, k), M.labUnder(b, k))).toBeGreaterThanOrEqual(8);
          });
        }
      }
    });

    if (/light$/.test(skin)) {
      test('Mirror and Noise are clearly apart on light skins (dE2000 >= 30, CVD >= 12)', () => {
        expect(M.deltaE2000(M.lab(colors.mirror), M.lab(colors.noise))).toBeGreaterThanOrEqual(30);
        M.CVD_KINDS.forEach((k) => {
          expect(M.deltaE2000(M.labUnder(colors.mirror, k), M.labUnder(colors.noise, k))).toBeGreaterThanOrEqual(12);
        });
      });
    }

    test('clear of the four Mirror type hues (dE2000 >= 15)', () => {
      CATS.forEach((c) => Object.values(MIRROR_HUES).forEach((h) => {
        expect(M.deltaE2000(M.lab(colors[c]), M.lab(h))).toBeGreaterThanOrEqual(15);
      }));
    });
  });
});
