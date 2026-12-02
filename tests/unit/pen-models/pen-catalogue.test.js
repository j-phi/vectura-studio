import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// w2-ink-b: pen product catalogue (src/config/pen-catalogue.js + src/core/pen-catalogue.js).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILES = [
  'src/config/pen-models.js', 'src/core/pen-validate.js', 'src/core/pen-model.js',
  'src/config/pen-catalogue.js', 'src/core/pen-catalogue.js',
];

describe('pen catalogue (product -> model mapping)', () => {
  let dom; let V; let C;
  beforeAll(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
    const ctx = dom.getInternalVMContext();
    FILES.forEach((rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel }));
    V = dom.window.Vectura;
    C = V.PenCatalogue;
  });
  afterAll(() => dom?.window?.close());

  it('has a wide product list and unique, well-formed family ids', () => {
    const fams = C.families();
    expect(fams.length).toBeGreaterThanOrEqual(18);
    const ids = fams.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/));
  });

  it('every family is valid against the pen-model schema (model, sizes, colours, source)', () => {
    C.families().forEach((f) => expect(C.validate(f), f.id).toEqual([]));
  });

  it('every size has positive nominal and laid widths, and model sizes inherit the model values', () => {
    C.families().forEach((f) => {
      const model = V.PEN_MODELS.MODELS[f.model];
      C.sizesOf(f).forEach((s) => {
        expect(s.nominalMm, `${f.id} ${s.label}`).toBeGreaterThan(0);
        expect(s.laidMm, `${f.id} ${s.label}`).toBeGreaterThan(0);
        if (s.modelSize) {
          const ms = model.sizes.find((m) => m.label === s.modelSize);
          expect(s.laidMm).toBe(ms.laidWidthMm);
        }
      });
    });
  });

  it('colour codes are only given with a source link, and estimated stand-ins are flagged', () => {
    C.families().forEach((f) => {
      if (f.colours.some((c) => c.code)) expect(f.source.urls.length, f.id).toBeGreaterThan(0);
      if (f.estimated) C.sizesOf(f).forEach((s) => expect(s.estimated, `${f.id} ${s.label}`).toBe(true));
    });
    // Confirmed from the Jackson's Art Micron list / Staedtler product page.
    const micron = C.coloursOf(C.get('sakura-pigma-micron'));
    expect(micron.find((c) => c.name === 'Black').code).toBe('49');
    expect(micron.find((c) => c.name === 'Red').code).toBe('19');
    expect(C.coloursOf(C.get('staedtler-pigment-liner-308')).find((c) => c.name === 'Black').code).toBe('9');
    expect(C.coloursOf(C.get('uni-posca')).some((c) => c.code)).toBe(false);
  });

  it('makePen builds a pen the document validator accepts, with the size\'s laid width', () => {
    const pen = C.makePen('sakura-pigma-micron', '05', 'Red');
    expect(pen.model).toBe('sakura-pigma-micron');
    expect(pen.size).toBe('05');
    expect(pen.width).toBe(0.46);
    expect(pen.color).toBe('#c0262d');
    expect(pen.nibMm).toBe(0.45);
    expect(pen.desc).toContain('#19');
    const ok = V.PenValidate.validatePen(pen);
    expect(ok).toBeTruthy();
    expect(ok.model).toBe('sakura-pigma-micron');
  });

  it('a size the model lacks writes the product width and marks the size custom', () => {
    const pen = C.makePen('pilot-hi-tec-c', '0.25', 'Black');
    expect(pen.model).toBe('pentel-energel');
    expect(pen.width).toBe(0.18);
    expect(pen.size).toBe('custom');
    expect(pen.desc).toContain('estimated');
  });

  it('graphite grades carry ink overrides inside the model limits; foil markers carry a metallic effect', () => {
    const hb = C.makePen('generic-mechanical-pencil', '0.5', 'HB');
    const sixB = C.makePen('generic-mechanical-pencil', '0.5', '6B');
    expect(sixB.ink.opacity).toBeGreaterThan(hb.ink.opacity);
    Object.entries(hb.ink).forEach(([k, v]) => {
      const [lo, hi] = V.PEN_MODELS.PARAM_LIMITS[k];
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
    });
    expect(C.makePen('generic-foil-marker', '1.0', 'Gold').effect).toBe('metallic');
    // A model colour with its own effect keeps it; a plain colour on a plain model sets none.
    expect(C.makePen('uniball-signo-um153', '1.0', 'White').effect).toBe('white');
    expect(C.makePen('sakura-pigma-micron', '05', 'Black').effect).toBeUndefined();
  });

  it('families with no colour list expose every model colour', () => {
    const moon = C.coloursOf(C.get('sakura-gelly-roll-moonlight'));
    expect(moon.length).toBe(V.PEN_MODELS.MODELS['sakura-gelly-roll-moonlight'].colours.length);
  });

  it('filters by brand, family, width band and search text (and combines them)', () => {
    expect(C.filter({ brand: 'Pilot' }).map((f) => f.id).sort()).toEqual(['pilot-g2', 'pilot-hi-tec-c', 'pilot-juice']);
    expect(C.filter({ family: 'uni-posca' }).length).toBe(1);
    const xfine = C.filter({ band: 'xfine' }).map((f) => f.id);
    expect(xfine).toContain('sakura-pigma-micron');
    expect(xfine).not.toContain('pentel-hybrid-dual-metallic');
    expect(C.filter({ band: 'xbroad' }).map((f) => f.id)).toContain('uni-posca');
    expect(C.filter({ query: 'white' }).map((f) => f.id)).toEqual(expect.arrayContaining(['uniball-signo-um153', 'sakura-gelly-roll-classic']));
    expect(C.filter({ query: 'pencil 6b' }).map((f) => f.id)).toEqual(['generic-mechanical-pencil', 'staedtler-mars-lumograph']);
    expect(C.filter({ query: '#49' }).length).toBe(0); // search is on names and codes, not the hash sign
    expect(C.filter({ query: '49' }).map((f) => f.id)).toContain('sakura-pigma-micron');
    expect(C.filter({ brand: 'Pilot', band: 'xbroad' })).toEqual([]);
    expect(C.filter({ query: 'zzzz-no-pen' })).toEqual([]);
  });

  it('estimated follows model confidence, flags and notes across every family (fix: ink-b review)', () => {
    C.families().forEach((f) => {
      const model = V.PEN_MODELS.MODELS[f.model];
      C.sizesOf(f).forEach((s) => {
        const raw = f.sizes.find((x) => x.label === s.label);
        const expected = Boolean(raw.estimated || f.estimated || model.confidence < 0.8 || /\bestimated\b/i.test(f.source.note));
        expect(s.estimated, `${f.id} ${s.label}`).toBe(expected);
      });
    });
    ['staedtler-pigment-liner-308', 'uni-pin-fineliner', 'pilot-g2', 'uniball-signo-um153', 'sakura-gelly-roll-classic', 'sakura-gelly-roll-metallic', 'sakura-gelly-roll-moonlight', 'sakura-gelly-roll-stardust', 'uni-posca', 'sharpie-permanent', 'pentel-sign-pen', 'pentel-hybrid-dual-metallic'].forEach((id) => {
      const f = C.get(id);
      C.sizesOf(f).forEach((s) => expect(s.estimated, `${id} ${s.label}`).toBe(true));
    });
    expect(C.makePen('pilot-g2', '0.7', 'Black').desc).toContain('(estimated)');
  });

  it('Posca shows the documented PC-1M / PC-3M widths', () => {
    const sizes = C.sizesOf(C.get('uni-posca'));
    expect(sizes.find((s) => s.label === 'PC-1M').displayMm).toBe(1.0);
    expect(sizes.find((s) => s.label === 'PC-3M').displayMm).toBe(1.5);
    expect(sizes.find((s) => s.label === 'PC-1MR').displayMm).toBe(0.7);
  });

  it('Micron colors and codes are limited to the sizes the stock list carries', () => {
    const m = C.get('sakura-pigma-micron');
    const names = (size) => C.coloursOf(m, size).map((c) => c.name);
    ['Yellow', 'Royal Blue', 'Burgundy', 'Fresh Green'].forEach((n) => {
      expect(names('05')).toContain(n);
      ['005', '01', '02', '03', '04', '08'].forEach((sz) => expect(names(sz)).not.toContain(n));
    });
    expect(C.coloursOf(m, '04').some((c) => c.code)).toBe(false);
    expect(C.coloursOf(m, '05').find((c) => c.name === 'Black').code).toBe('49');
    expect(m.source.note).not.toMatch(/005-08/);
    expect(C.makePen(m, '04', 'Yellow').color).toBe(C.coloursOf(m, '04')[0].hex);
  });

  it('UI copy uses American spelling', () => {
    const UIs = JSON.stringify(V.PEN_CATALOGUE.UI);
    expect(UIs).not.toMatch(/colour|catalogue/i);
    C.families().forEach((f) => expect(f.source.note, f.id).not.toMatch(/colour/i));
  });
});
