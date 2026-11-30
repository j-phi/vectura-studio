const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Single-stroke face pack in the bespoke Text panel: the font picker lists a
 * "Single-stroke" group with the eight pack faces, selecting one renders it,
 * and the synthetic Bold / Italic / Monospace toggles + Vertical Align select
 * write their params and re-render the stroke text.
 */
describe('Text panel: Single-stroke face group', () => {
  let runtime; let window; let app; let doc;
  const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    window = runtime.window;
    doc = window.document;
    app = new window.Vectura.App();
    await Promise.resolve();
    const id = app.engine.addLayer('text');
    app.engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
  });
  afterAll(() => runtime.cleanup());

  const layer = () => app.engine.layers.find((l) => l.id === app.engine.activeLayerId);
  const trigger = () => doc.querySelector('.vtp-fontpick-trigger');
  const popover = () => doc.querySelector('.vtp-fp-pop');
  const openPicker = () => { if (!popover().classList.contains('open')) trigger().click(); return popover(); };
  const options = () => Array.from(popover().querySelectorAll('.vtp-fp-opt'));
  const sections = () => Array.from(popover().querySelectorAll('.vtp-fp-sec')).map((e) => e.textContent);

  test('the picker lists a Single-stroke group with all eight faces', () => {
    openPicker();
    expect(sections()).toContain('Single-stroke');
    const values = options().map((o) => o.dataset.value);
    ['ss-sans', 'ss-smallcaps', 'ss-serif', 'ss-comic', 'ss-arch', 'ss-cursive', 'ss-ocr', 'ss-dingbats']
      .forEach((v) => expect(values).toContain(v));
    // previews are drawn from the real glyph data, labelled with the face name
    const row = options().find((o) => o.dataset.value === 'ss-serif');
    expect(row.querySelector('svg.vtp-fp-opt-svg')).toBeTruthy();
    expect(row.querySelector('.vtp-fp-opt-name').getAttribute('aria-label')).toBe('Serif');
    expect(row.querySelector('.vtp-fp-tag').textContent).toBe('Single-stroke');
  });

  test('selecting a pack face sets the layer font, hides the legacy Style select and renders strokes', () => {
    openPicker();
    options().find((o) => o.dataset.value === 'ss-cursive').click();
    expect(layer().params.font).toBe('ss-cursive');
    expect(doc.querySelector('[data-ref="variantField"]').style.display).toBe('none');
    expect(doc.querySelector('[data-ref="fpName"]').getAttribute('aria-label')).toBe('Cursive');
    expect(doc.querySelector('[data-ref="fpTagMini"]').textContent).toBe('Single-stroke');
    app.engine.generate(layer().id);
    expect(layer().paths.length).toBeGreaterThan(0);
  });

  test('Bold / Italic / Monospace toggles and Vertical Align write params and re-render', () => {
    const count = () => { app.engine.generate(layer().id); return layer().paths.length; };
    layer().params.text = 'Hi';
    const plain = count();
    const btn = (k) => doc.querySelector(`.vtp-glyph-btn[data-style="${k}"]`);
    btn('bold').click();
    expect(layer().params.fontBold).toBe(true);
    expect(btn('bold').getAttribute('aria-pressed')).toBe('true');
    expect(count()).toBe(plain * 2);          // every stroke duplicated
    btn('italic').click();
    expect(layer().params.fontItalic).toBe(true);
    btn('mono').click();
    expect(layer().params.monospace).toBe(true);
    const va = doc.querySelector('[data-ref="vAlignSelect"]');
    expect(Array.from(va.options).map((o) => o.value)).toEqual(['auto', 'top', 'cap-middle', 'center', 'baseline', 'bottom']);
    va.value = 'baseline';
    va.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(layer().params.vAlign).toBe('baseline');
  });

  test('legacy documents: a layer saved with the built-in font renders as before', () => {
    layer().params.font = 'sans';
    layer().params.fontBold = false; layer().params.fontItalic = false; layer().params.monospace = false;
    layer().params.vAlign = 'auto';
    app.ui.buildControls();
    expect(doc.querySelector('[data-ref="variantField"]').style.display).toBe('');
    app.engine.generate(layer().id);
    expect(layer().paths.length).toBeGreaterThan(0);
  });
});
