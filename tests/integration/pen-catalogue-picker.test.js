/*
 * w2-ink-b — Catalogue tab of the pen picker: brand / family / width filters,
 * search, and adding a catalogue pen to the document or to My pens.
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const POPOVER_SRC = path.resolve(__dirname, '../../src/ui/panels/pen-picker-popover.js');
const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Pen picker: Catalogue tab (w2-ink-b)', () => {
  let runtime, window, document, app, SETTINGS;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    if (!window.Vectura?.UI?.PenPicker) window.eval(fs.readFileSync(POPOVER_SRC, 'utf8'));
    app = new window.Vectura.App();
    window.app = app;
    SETTINGS = window.Vectura.SETTINGS;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });
  beforeEach(() => {
    SETTINGS.pens = [{ id: 'pen-1', name: 'Pen 1', color: '#ffffff', width: 0.3 }];
    try { window.localStorage.removeItem('vectura.penLibrary'); } catch (_e) { /* none */ }
  });
  afterEach(() => window.Vectura.UI.PenPicker?.close?.());

  const openCatalogue = () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    window.Vectura.UI.openPenPicker({ anchorEl: anchor, tab: 'catalogue', app });
    return document.querySelector('.pen-pick-pop');
  };
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event(el.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }));
  };
  const cardIds = (pop) => Array.from(pop.querySelectorAll('.pen-cat-card')).map((c) => c.dataset.familyId);

  test('opens on the Catalogue tab listing every family, with brand, family and width filters', () => {
    const pop = openCatalogue();
    expect(pop.querySelector('.pen-pick-tab[data-tab="catalogue"]').classList.contains('active')).toBe(true);
    expect(pop.querySelector('.pen-pick-body[data-tab="catalogue"]').classList.contains('hidden')).toBe(false);
    expect(pop.querySelector('.pen-pick-body[data-tab="pens"]').classList.contains('hidden')).toBe(true);
    expect(cardIds(pop).length).toBe(window.Vectura.PenCatalogue.families().length);
    expect(pop.querySelector('.pen-cat-brand')).toBeTruthy();
    expect(pop.querySelector('.pen-cat-family')).toBeTruthy();
    expect(pop.querySelector('.pen-cat-band')).toBeTruthy();
  });

  test('brand filter narrows the list and the family filter follows the brand', () => {
    const pop = openCatalogue();
    change(pop.querySelector('.pen-cat-brand'), 'Pilot');
    expect(cardIds(pop).sort()).toEqual(['pilot-g2', 'pilot-hi-tec-c', 'pilot-juice']);
    const familyOpts = Array.from(pop.querySelectorAll('.pen-cat-family option')).map((o) => o.value).filter(Boolean);
    expect(familyOpts.sort()).toEqual(['pilot-g2', 'pilot-hi-tec-c', 'pilot-juice']);
    change(pop.querySelector('.pen-cat-family'), 'pilot-juice');
    expect(cardIds(pop)).toEqual(['pilot-juice']);
  });

  test('width band and search combine; an empty result says so', () => {
    const pop = openCatalogue();
    change(pop.querySelector('.pen-cat-band'), 'xbroad');
    expect(cardIds(pop)).toContain('uni-posca');
    expect(cardIds(pop)).not.toContain('sakura-pigma-micron');
    change(pop.querySelector('.pen-cat-search'), 'gold');
    expect(cardIds(pop)).not.toContain('sakura-pigma-micron');
    change(pop.querySelector('.pen-cat-search'), 'no-such-pen');
    expect(cardIds(pop)).toEqual([]);
    expect(pop.querySelector('.pen-cat-empty')).toBeTruthy();
  });

  test('Add to document appends a model pen with the chosen size and colour (one undo step, layers untouched)', () => {
    const layerId = app.engine.addLayer('wavetable');
    const layer = app.engine.layers.find((l) => l.id === layerId);
    const penBefore = layer.penId;
    const pop = openCatalogue();
    const card = pop.querySelector('.pen-cat-card[data-family-id="sakura-pigma-micron"]');
    change(card.querySelector('.pen-cat-size'), '08');
    change(card.querySelector('.pen-cat-colour'), 'Red');
    expect(card.querySelector('.pen-cat-meta').textContent).toContain('0.55');
    card.querySelector('.pen-cat-add-doc').click();
    expect(SETTINGS.pens.length).toBe(2);
    const pen = SETTINGS.pens[1];
    expect(pen.model).toBe('sakura-pigma-micron');
    expect(pen.size).toBe('08');
    expect(pen.width).toBe(0.55);
    expect(pen.color).toBe('#c0262d');
    expect(layer.penId).toBe(penBefore);
    // Adding the identical pen again reuses it.
    card.querySelector('.pen-cat-add-doc').click();
    expect(SETTINGS.pens.length).toBe(2);
    // The Pens tab lists it.
    const penRows = Array.from(pop.querySelectorAll('.pen-pick-row')).map((r) => r.dataset.penId);
    expect(penRows).toContain(pen.id);
  });

  test('Add to My pens stores a model pen in the pen library, not in the document', () => {
    const pop = openCatalogue();
    const card = pop.querySelector('.pen-cat-card[data-family-id="uniball-signo-um153"]');
    change(card.querySelector('.pen-cat-colour'), 'White');
    card.querySelector('.pen-cat-add-mine').click();
    expect(SETTINGS.pens.length).toBe(1);
    const lib = window.Vectura.PenLibrary.library().list();
    expect(lib.length).toBe(1);
    expect(lib[0].model).toBe('uniball-signo-broad-um153');
    expect(lib[0].effect).toBe('white');
    expect(lib[0].width).toBe(0.7);
  });
});
