const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** Text panel: Signature controls (pin corner, knockout, date line). */
describe('Text panel: signature controls', () => {
  let runtime; let window; let app; let doc;
  const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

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

  const ref = (n) => doc.querySelector(`[data-ref="${n}"]`);
  const layer = () => app.engine.layers.find((l) => l.id === app.engine.activeLayerId);
  const change = (el, v) => { el.value = v; el.dispatchEvent(new window.Event('change', { bubbles: true })); };

  test('defaults live in config: signature off, bottom right, knockout on', () => {
    const d = window.Vectura.ALGO_DEFAULTS.text;
    expect([d.signature, d.signatureCorner, d.signatureKnockout, d.signatureDate]).toEqual([false, 'br', true, 'none']);
    expect(d.signatureFontSize).toBeGreaterThan(0);
  });

  test('the Signature section is collapsed until the toggle is on', () => {
    expect(ref('sigToggle')).toBeTruthy();
    expect(ref('sigReveal').classList.contains('open')).toBe(false);
  });

  test('switching it on opens the section, leaves fit-to-frame and shrinks an oversized face', () => {
    layer().params.fontSize = 40; layer().params.fitToFrame = true;
    ref('sigToggle').click();
    expect(layer().params.signature).toBe(true);
    expect(layer().params.fitToFrame).toBe(false);
    expect(layer().params.fontSize).toBe(window.Vectura.ALGO_DEFAULTS.text.signatureFontSize);
    expect(ref('sigReveal').classList.contains('open')).toBe(true);
  });

  test('corner, placement and knockout controls write their params', () => {
    change(ref('sigCorner'), 'tl'); expect(layer().params.signatureCorner).toBe('tl');
    change(ref('sigZone'), 'margin'); expect(layer().params.signatureZone).toBe('margin');
    ref('sigKnockToggle').click(); expect(layer().params.signatureKnockout).toBe(false);
    ref('sigKnockToggle').click(); expect(layer().params.signatureKnockout).toBe(true);
    expect(doc.querySelectorAll('[data-ref="sigGrid"] .vtp-scrub').length).toBe(2);
  });

  test('picking a date style stamps today once and the text layer shows two lines', () => {
    layer().params.text = 'Jay Phi';
    change(ref('sigDate'), 'iso');
    expect(layer().params.signatureDate).toBe('iso');
    expect(layer().params.signatureDateValue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const stamped = layer().params.signatureDateValue;
    change(ref('sigDate'), 'long');
    expect(layer().params.signatureDateValue).toBe(stamped);
    app.regen();
    const ys = new Set(layer().paths.map((p) => Math.round(p[0].y / 4)));
    expect(ys.size).toBeGreaterThan(2);
  });
});
