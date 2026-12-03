/*
 * Ink set pen count (SETTINGS.inkMix.count) is part of the document: saved, restored, dirty-tracked,
 * undoable; and stepping the count with no set chosen regenerates only role-using layers, with history.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('ink mix count persistence', () => {
  let runtime; let window; let app; let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    ({ window } = runtime);
    window.app = new window.Vectura.App();
    app = window.app; V = window.Vectura;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const fivePens = () => [1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, name: `Pen ${i}`, color: '#112233', width: 0.3 }));

  test('captureState carries the count and applyState restores it (3 stays 3 with 5 pens)', () => {
    V.SETTINGS.pens = fivePens();
    V.SETTINGS.inkMix = { count: 3 };
    const snap = JSON.parse(JSON.stringify(app.captureState()));
    expect(snap.settings.inkMix).toEqual({ count: 3 });
    V.SETTINGS.inkMix = { count: 5 };
    app.applyState(snap);
    expect(V.InkMix.sheetCount(V.SETTINGS)).toBe(3);
  });

  test('a file without inkMix keeps the old behavior (follows the pen list)', () => {
    V.SETTINGS.pens = fivePens();
    V.SETTINGS.inkMix = { count: 3 };
    const snap = JSON.parse(JSON.stringify(app.captureState()));
    delete snap.settings.inkMix;
    app.applyState(snap);
    expect(V.InkMix.sheetCount(V.SETTINGS)).toBe(5);
  });

  test('changing the count marks the document dirty', () => {
    V.SETTINGS.pens = fivePens();
    V.SETTINGS.inkMix = { count: 3 };
    app.markDocumentClean();
    expect(app.hasUnsavedChanges ? app.hasUnsavedChanges() : app._documentFingerprint() !== app._cleanFingerprint).toBe(false);
    V.SETTINGS.inkMix = { count: 4 };
    expect(app._documentFingerprint()).not.toBe(app._cleanFingerprint);
  });

  test('setCount with no set chosen is undoable; only role-using Image Trace layers regenerate', () => {
    V.SETTINGS.pens = fivePens();
    V.SETTINGS.inkMix = { count: 3 };
    const real = V.InkLibrary;
    const ui = app.ui;
    const calls = [];
    const eng = app.engine;
    const layers = eng.layers;
    const mk = (id, type, stack) => ({ id, type, params: { stack } });
    eng.layers = [mk('a', 'imageTrace', [{ style: 'hatch' }]), mk('b', 'imageTrace', [{ style: 'opticalmix' }]), mk('c', 'imageTrace', [{ style: 'hatch', role: 'shadow' }]), mk('d', 'wavetable', [])];
    const gen = eng.generate; eng.generate = (id) => calls.push(id);
    let pushed = 0;
    const ph = app.pushHistory; app.pushHistory = () => { pushed += 1; };
    const find = real.find; real.find = () => null;
    const all = real.all; real.all = () => [];
    try {
      ui._inkSetActions.setCount(4);
    } finally {
      real.find = find; real.all = all; eng.generate = gen; app.pushHistory = ph; eng.layers = layers;
    }
    expect(pushed).toBe(1);
    expect(V.InkMix.sheetCount(V.SETTINGS)).toBe(4);
    expect(calls.sort()).toEqual(['b', 'c']);
  });
});
