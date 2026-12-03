/*
 * Ink sets (roles + pen count) and the ink-set library in the full runtime: stepper, Apply keeps existing
 * inks, Apply and recolor changes them, My ink sets save / export / import.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('ink set panel', () => {
  let runtime; let window; let ui; let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    ({ window } = runtime);
    window.app = new window.Vectura.App();
    ui = window.app.ui; V = window.Vectura;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const kraft = () => V.InkLibrary.find('builtin-kraft');

  test('section renders with the built-in sets, role swatches and a stepper', () => {
    const doc = window.document;
    expect(doc.getElementById('ink-set-section-body').querySelectorAll('#ink-set-select option').length).toBeGreaterThanOrEqual(5);
    expect(doc.querySelectorAll('#ink-set-swatches .ink-set-swatch').length).toBe(5);
    expect(typeof ui._inkSetActions.applySet).toBe('function');
  });

  test('stepper adds pens without recoloring existing ones and dims roles beyond the count', () => {
    V.SETTINGS.pens = [{ id: 'p1', name: 'Pen 1', color: '#123456', width: 0.3 }];
    V.SETTINGS.inkMix = { count: 1, setId: 'builtin-kraft' };
    ui.refreshInkSetUI();
    ui._inkSetActions.setCount(3);
    expect(V.SETTINGS.pens.length).toBe(3);
    expect(V.SETTINGS.pens[0].color).toBe('#123456');
    expect(V.SETTINGS.pens[1].color).toBe(kraft().roles.shadow);
    expect(V.SETTINGS.pens[2].color).toBe(kraft().roles.accent);
    expect(window.document.getElementById('ink-set-count').textContent).toBe('3');
    const dim = Array.from(window.document.querySelectorAll('#ink-set-swatches .is-fallback')).map((e) => e.dataset.role);
    expect(dim).toEqual(['tint', 'paper']);
    ui._inkSetActions.setCount(99);
    expect(V.InkMix.sheetCount(V.SETTINGS)).toBe(5);
  });

  test('Apply leaves existing inks alone; Apply and recolor changes them (one undo step each)', () => {
    V.SETTINGS.pens = [{ id: 'p1', name: 'Pen 1', color: '#123456', width: 0.3 }, { id: 'p2', name: 'Pen 2', color: '#654321', width: 0.3 }];
    V.SETTINGS.inkMix = { count: 2 };
    ui._inkSetActions.applySet(kraft(), 3, { recolor: false });
    expect(V.SETTINGS.pens.map((p) => p.color)).toEqual(['#123456', '#654321', kraft().roles.accent]);
    ui._inkSetActions.applySet(kraft(), 3, { recolor: true });
    expect(V.SETTINGS.pens.map((p) => p.color)).toEqual([kraft().roles.key, kraft().roles.shadow, kraft().roles.accent]);
  });

  test('save, export and import round trip outside any document', async () => {
    const L = V.InkLibrary;
    const before = L.mine().length;
    const saved = L.saveFromPens('Test set', V.SETTINGS.pens, 3);
    expect(saved.ok).toBe(true);
    expect(L.mine().length).toBe(before + 1);
    const exp = L.exportMine();
    expect(exp.ok).toBe(true);
    L.library().remove(saved.item.id);
    expect(L.mine().length).toBe(before);
    const imp = L.importText(exp.text);
    expect(imp.ok).toBe(true);
    expect(L.mine().some((s) => s.name === 'Test set')).toBe(true);
    expect(L.importText('{"schema":"nope"}').ok).toBe(false);
  });
});
