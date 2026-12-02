/*
 * w2-ink-b — brand paper catalogue: data validity against the paper schema,
 * the Brand papers menu in the Paper panel, and apply -> My papers + document.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Brand paper catalogue (w2-ink-b)', () => {
  let runtime, window, document, app, V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    V = window.Vectura;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('every entry maps onto a built-in paper type with valid colour and in-range params; ids unique', () => {
    const entries = V.PAPER_CATALOGUE.ENTRIES;
    expect(entries.length).toBeGreaterThanOrEqual(10);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
    entries.forEach((e) => {
      expect(e.id).toMatch(/^[a-z0-9-]+$/);
      expect(V.PAPERS.ORDER, e.id).toContain(e.base);
      expect(e.base).not.toBe('none');
      expect(e.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(e.source.note.length).toBeGreaterThan(10);
      expect(e.texture).toBeGreaterThanOrEqual(0);
      expect(e.texture).toBeLessThanOrEqual(1);
      expect(e.bleed).toBeGreaterThanOrEqual(0);
      expect(e.bleed).toBeLessThanOrEqual(1);
      Object.entries(e.params).forEach(([k, v]) => {
        const lim = V.PAPERS.PARAM_LIMITS[k];
        expect(lim, `${e.id}.${k} is a paper parameter`).toBeTruthy();
        expect(v).toBeGreaterThanOrEqual(lim.min);
        expect(v).toBeLessThanOrEqual(lim.max);
      });
      // The library accepts the entry as written (nothing clamped away).
      const norm = V.Paper.normalizeCustomEntry(V.UI.PaperCatalogue.customEntry(e));
      expect(norm, e.id).toBeTruthy();
      expect(norm.base).toBe(e.base);
      expect(norm.color).toBe(e.color);
    });
  });

  test('the Paper panel has a Brand papers button that opens a menu grouped by brand', () => {
    const btn = document.getElementById('btn-paper-catalogue');
    expect(btn).toBeTruthy();
    expect(btn.textContent).toBe(V.PAPER_CATALOGUE.UI.BUTTON);
    const items = V.UI.PaperCatalogue.menuItems();
    expect(items.filter((i) => i.category).map((i) => i.category)).toEqual(expect.arrayContaining(['Strathmore', 'Canson', 'Clairefontaine', 'Generic']));
    btn.click();
    expect(document.querySelector('.paper-menu')).toBeTruthy();
  });

  test('applying a sheet saves it to My papers and sets the document paper; re-applying reuses the entry', () => {
    const entry = V.PAPER_CATALOGUE.ENTRIES.find((e) => e.id === 'canson-xl-marker');
    const before = V.Paper.customLibrary().list().length;
    const item = V.UI.PaperCatalogue.apply(entry, app);
    expect(item.name).toBe('Canson XL Marker (bleedproof)');
    expect(V.Paper.customLibrary().list().length).toBe(before + 1);
    const cur = V.Paper.effective();
    expect(cur.type).toBe(item.id);
    expect(cur.custom.base).toBe('bristol-smooth');
    expect(cur.color).toBe(entry.color);
    // Marker paper holds ink on top: less absorbent than the plain Bristol it starts from.
    expect(cur.custom.params.absorbency).toBeLessThan(V.PAPERS.TYPES['bristol-smooth'].absorbency);
    const again = V.UI.PaperCatalogue.apply(entry, app);
    expect(again.id).toBe(item.id);
    expect(V.Paper.customLibrary().list().length).toBe(before + 1);
  });

  test('the SVG export carries no paper (preview only)', () => {
    app.engine.addLayer('wavetable');
    const entry = V.PAPER_CATALOGUE.ENTRIES.find((e) => e.id === 'generic-black');
    V.UI.PaperCatalogue.apply(entry, app);
    expect(V.Paper.effective().color).toBe('#1c1c1e');
    const { svg, pathCount } = app.ui.buildSvgDocument();
    expect(pathCount).toBeGreaterThan(0);
    expect(svg.toLowerCase()).not.toContain('1c1c1e');
    expect(svg.toLowerCase()).not.toContain('paper');
  });
});
