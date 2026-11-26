const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe('Noise drag-bar collapse (UI-only state)', () => {
  let runtime; let app; let engine; let doc; let win;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
    engine.activeLayerId = engine.addLayer('wavetable');
    const l = engine.getActiveLayer();
    l.params.noises.push({ ...JSON.parse(JSON.stringify(l.params.noises[0])), id: 'noise-2' });
    app.ui.storeLayerParams(l);
    app.ui.buildControls();
    await wait();
  });
  afterEach(() => runtime.cleanup());

  const cards = () => Array.from(doc.querySelectorAll('#left-panel-content .noise-card'));
  const ptr = (el, type) => {
    const ev = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 0 });
    Object.defineProperty(ev, 'pointerId', { value: 1 });
    Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
    el.dispatchEvent(ev);
  };
  const tap = (el) => { ptr(el, 'pointerdown'); ptr(win, 'pointerup'); };

  it('a grip tap collapses that card, sets aria-expanded and survives a rebuild; saved noises are untouched', async () => {
    const saved = JSON.stringify(engine.getActiveLayer().params.noises);
    expect(cards()).toHaveLength(2);
    const grip = () => cards()[0].querySelector('.noise-grip');
    expect(grip().getAttribute('aria-expanded')).toBe('true');
    expect(grip().getAttribute('aria-controls')).toBe(cards()[0].querySelector('.pendulum-controls').id);
    tap(grip());
    expect(cards()[0].classList.contains('is-collapsed')).toBe(true);
    expect(cards()[1].classList.contains('is-collapsed')).toBe(false);
    expect(grip().getAttribute('aria-expanded')).toBe('false');
    app.ui.buildControls();
    await wait();
    expect(cards()[0].classList.contains('is-collapsed')).toBe(true);
    expect(cards()[0].querySelector('.noise-grip').getAttribute('aria-expanded')).toBe('false');
    expect(JSON.stringify(engine.getActiveLayer().params.noises)).toBe(saved);
    expect(JSON.stringify(engine.getActiveLayer().params)).not.toMatch(/collaps/i);
  });

  it('keyboard Enter and Space on the grip toggle', () => {
    const grip = cards()[1].querySelector('.noise-grip');
    grip.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(cards()[1].classList.contains('is-collapsed')).toBe(true);
    grip.dispatchEvent(new win.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(cards()[1].classList.contains('is-collapsed')).toBe(false);
  });
});
