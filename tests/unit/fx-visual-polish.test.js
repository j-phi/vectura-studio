/*
 * Layer Effects W2 visual fixes (review P1-1, P1-4, P2-7, P2-8, P2-11): on-color ink tokens clear 4.5:1 in
 * every skin, every effect type has its own picker drawing and row thumbnail, picker items carry one-line
 * descriptions and their own category color, and the Falloff block offers all five modes.
 */
const fs = require('fs');
const path = require('path');
const M = require('../helpers/fx-color-metrics');
const { loadUIComponent } = require('../helpers/load-ui-component');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const SKIN_DIR = path.resolve(__dirname, '../../src/ui/skin');
const SKINS = ['meridian-dark', 'meridian-light', 'meridian-lark', 'classic-dark', 'classic-light', 'classic-lark'];
const CATS = ['distort', 'shape', 'clip', 'mirror', 'noise', 'extra'];
const tok = (css, name) => { const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6}|white|black)\\b`)); return m ? m[1].toLowerCase() : null; };
const hex = (v) => (v === 'white' ? '#ffffff' : v === 'black' ? '#000000' : v);

describe('on-color ink tokens', () => {
  test.each(['tokens', ...SKINS])('%s: every category ink reads >= 4.5:1 on its color (and on hover)', (skin) => {
    const css = fs.readFileSync(path.join(SKIN_DIR, `${skin}.css`), 'utf8');
    const mix = hex(tok(css, '--fx-cta-hover-mix'));
    expect(mix).toBeTruthy();
    CATS.forEach((c) => {
      const bg = tok(css, `--fx-cat-${c}`);
      const ink = hex(tok(css, `--fx-cat-${c}-ink`));
      expect(ink).toBeTruthy();
      expect(M.contrast(ink, bg)).toBeGreaterThanOrEqual(4.5);
      const to = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const a = to(bg); const b = to(mix);
      const hov = `#${a.map((v, i) => Math.round(v * 0.88 + b[i] * 0.12).toString(16).padStart(2, '0')).join('')}`;
      expect(M.contrast(ink, hov)).toBeGreaterThanOrEqual(4.5);
    });
  });
});

describe('effect thumbnails and picker items', () => {
  let rt; let win; let UI;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    win = rt.window;
    const code = fs.readFileSync(path.resolve(__dirname, '../../src/ui/effects/effect-thumb.js'), 'utf8');
    win.eval(code);
    UI = win.Vectura.UI;
  });
  afterAll(() => rt.cleanup());

  test('every type has a distinct picker drawing', () => {
    const ids = ['ripple', 'noise', 'jitter', 'twist', 'taper', 'clip', 'mirror:line', 'mirror:radial', 'mirror:arc', 'mirror:wallpaper'];
    const drawings = ids.map((id) => { const [t, s] = id.split(':'); return UI.EffectThumb.sample(t, s); });
    drawings.forEach((d) => expect(d).toMatch(/^<svg/));
    expect(new Set(drawings).size).toBe(ids.length);
  });

  test('row thumbnails are distinct per type and follow the effect settings', () => {
    const E = win.Vectura.Effects;
    const thumbs = ['ripple', 'noise', 'jitter', 'twist', 'taper', 'clip', 'mirror'].map((t) => UI.EffectThumb.forOwner(null, E.create(t)));
    thumbs.forEach((d) => expect(d).toMatch(/^<svg/));
    expect(new Set(thumbs).size).toBe(thumbs.length);
    const a = E.create('twist'); const b = E.create('twist');
    b.params = { ...b.params, angle: 200 };
    expect(UI.EffectThumb.forOwner(null, a)).not.toBe(UI.EffectThumb.forOwner(null, b));
  });

  test('picker descriptions are one-liners that are not the category name', () => {
    const U = win.Vectura.EFFECTS_UI;
    U.categories.forEach((c) => c.items.forEach((id) => {
      expect(typeof U.itemDescs[id]).toBe('string');
      expect(U.itemDescs[id].length).toBeGreaterThan(8);
      expect(U.itemDescs[id]).not.toMatch(/^(Distort|Shape|Clip|Mirror)$/);
    }));
  });
});

describe('FalloffBlock modes (spec 11.4)', () => {
  test('the editor offers all five modes; noise shows Scale and Seed, band shows an axis toggle', () => {
    const rt = loadUIComponent(['utils', 'motion', 'slider', 'pointer-reorder', 'paired-slider', 'picture-toggle', 'falloff-block']);
    const UI = rt.window.Vectura.UI;
    const host = rt.document.createElement('div');
    rt.document.body.appendChild(host);
    const changes = [];
    UI.FalloffBlock.mount(host, { falloffs: [{ id: 'a', mode: 'noise', amount: 100, threshold: 50, feather: 0, invert: false, scale: 0.02, seed: 3 }], onChange: (l) => changes.push(l) });
    expect(Array.from(host.querySelectorAll('[data-fo-mode]')).map((b) => b.dataset.foMode)).toEqual(['edges', 'vertical', 'radial', 'band', 'noise']);
    expect(host.querySelector('[data-vx-slider="scale"]')).toBeTruthy();
    expect(host.querySelector('[data-vx-slider="seed"]')).toBeTruthy();
    host.querySelector('[data-fo-mode="band"]').click();
    expect(host.querySelector('[data-set="axis"]')).toBeTruthy();
    expect(host.querySelector('[data-vx-slider="scale"]')).toBeFalsy();
    host.querySelector('[data-fo-mode="noise"]').click();
    expect(changes[changes.length - 1][0].threshold).toBe(50);
    rt.cleanup();
  });
});
