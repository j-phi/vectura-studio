const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** Text panel: import / export of polyline JSON stroke fonts (docs/stroke-font-json.md). */
describe('Text panel: JSON stroke font import / export', () => {
  let runtime; let window; let app; let doc;
  const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
  const FONT = {
    format: 'vectura-stroke-font', version: 1, id: 'panel-test', label: 'Panel Test', yAxis: 'down',
    metrics: { capHeight: 14, baseline: 14 },
    glyphs: { ' ': { advance: 5, strokes: [] }, A: { advance: 10, strokes: [[[1, 14], [5, 0], [9, 14]]] }, B: { advance: 10, strokes: [[[1, 0], [1, 14]]] } },
  };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    window = runtime.window; doc = window.document;
    app = new window.Vectura.App();
    await Promise.resolve();
    const id = app.engine.addLayer('text');
    app.engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
  });
  afterAll(() => runtime.cleanup());

  const layer = () => app.engine.layers.find((l) => l.id === app.engine.activeLayerId);
  const ref = (n) => doc.querySelector(`[data-ref="${n}"]`);
  const dropFile = (text, name = 'f.json') => {
    const file = new window.File([text], name, { type: 'application/json' });
    const ev = new window.Event('drop', { bubbles: true, cancelable: true });
    ev.dataTransfer = { files: [file], types: ['Files'] };
    doc.querySelector('.vtp-panel').dispatchEvent(ev);
  };
  const settle = () => new Promise((r) => setTimeout(r, 60));

  test('the panel has Import and Export controls', () => {
    expect(ref('fontImport').textContent).toMatch(/Import JSON font/);
    expect(ref('fontExport').textContent).toMatch(/Export face/);
    expect(ref('fontFile').getAttribute('accept')).toMatch(/json/);
  });

  test('dropping a valid font file selects it, stores its source and plots its strokes', async () => {
    dropFile(JSON.stringify(FONT));
    await settle();
    expect(layer().params.font).toBe('ss-user-panel-test');
    expect(layer().params.customFontData.id).toBe('panel-test');
    expect(ref('fontMsg').textContent).toMatch(/Imported "Panel Test"/);
    layer().params.text = 'AB';
    app.regen();
    expect(layer().paths.length).toBeGreaterThan(0);
  });

  test('the picker lists the imported face under an Imported group', () => {
    doc.querySelector('.vtp-fontpick-trigger').click();
    const secs = Array.from(doc.querySelectorAll('.vtp-fp-pop .vtp-fp-sec')).map((e) => e.textContent);
    expect(secs).toContain('Imported');
    const opt = Array.from(doc.querySelectorAll('.vtp-fp-opt')).find((o) => o.dataset.value === 'ss-user-panel-test');
    expect(opt).toBeTruthy();
    doc.querySelector('.vtp-fontpick-trigger').click();
  });

  test('a bad file shows polite errors and leaves the font alone', async () => {
    const before = layer().params.font;
    dropFile('{"format":"vectura-stroke-font","metrics":{},"glyphs":{}}');
    await settle();
    expect(layer().params.font).toBe(before);
    expect(ref('fontMsg').classList.contains('err')).toBe(true);
    expect(ref('fontMsg').textContent).toMatch(/capHeight/);
  });

  test('choosing a bundled face drops the stored custom font data', () => {
    doc.querySelector('.vtp-fontpick-trigger').click();
    Array.from(doc.querySelectorAll('.vtp-fp-opt')).find((o) => o.dataset.value === 'ss-sans').click();
    expect(layer().params.font).toBe('ss-sans');
    expect(layer().params.customFontData).toBeNull();
  });

  test('choosing the imported face again re-attaches its source (portable layer)', () => {
    doc.querySelector('.vtp-fontpick-trigger').click();
    Array.from(doc.querySelectorAll('.vtp-fp-opt')).find((o) => o.dataset.value === 'ss-user-panel-test').click();
    expect(layer().params.customFontData.id).toBe('panel-test');
  });

  test('Export face downloads the current face as JSON', () => {
    let blob = null; let name = '';
    window.URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
    window.URL.revokeObjectURL = () => {};
    const orig = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    ref('fontExport').click();
    window.HTMLAnchorElement.prototype.click = orig;
    expect(name).toBe('panel-test.stroke-font.json');
    expect(blob.size).toBeGreaterThan(50);
  });
});
