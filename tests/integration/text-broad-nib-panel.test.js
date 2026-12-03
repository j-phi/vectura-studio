const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** w3-lettering: Text panel broad-nib controls. */
describe('Text panel: broad nib', () => {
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

  test('section is collapsed until the toggle is on', () => {
    expect(ref('nibToggle')).toBeTruthy();
    expect(ref('nibReveal').classList.contains('open')).toBe(false);
  });

  test('toggle opens the section, shows scrubs, specimen and the rotation warning', () => {
    ref('nibToggle').click();
    expect(layer().params.broadNib).toBe(true);
    expect(ref('nibReveal').classList.contains('open')).toBe(true);
    expect(doc.querySelectorAll('[data-ref="nibGrid"] .vtp-scrub').length).toBe(2);
    expect(ref('nibSpecimen').querySelectorAll('path').length).toBe(12);
    expect(ref('nibWarn').textContent).toMatch(/cannot be rotated/);
  });

  test('size-follows-nib and preview toggles write their params', () => {
    ref('nibFollowToggle').click(); expect(layer().params.nibSizeFollow).toBe(true);
    ref('nibPreviewToggle').click(); expect(layer().params.nibPreview).toBe(false);
    ref('nibPreviewToggle').click(); expect(layer().params.nibPreview).toBe(true);
  });

  test('a rotated layer gets the hot warning with the angle', () => {
    layer().params.rotation = 15;
    ref('nibToggle').click(); ref('nibToggle').click();
    expect(ref('nibWarn').textContent).toMatch(/rotated 15/);
  });

  test('renderer overlay draws one fill for a broad-nib text layer and none when off', () => {
    layer().params.rotation = 0;
    const calls = [];
    const ctx = app.renderer.ctx;
    const orig = ctx.fill;
    ctx.fill = function (...a) { calls.push(a); return orig ? orig.apply(this, a) : undefined; };
    layer().params.broadNib = true; layer().params.nibPreview = true;
    app.renderer.drawNibPreviews();
    const on = calls.length;
    layer().params.broadNib = false;
    app.renderer.drawNibPreviews();
    ctx.fill = orig;
    expect(on).toBe(1);
    expect(calls.length).toBe(on);
  });
});
