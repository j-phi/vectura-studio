const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

/*
 * Panel chrome (punchlist w4):
 *   1. The Live control is the shared pill switch (.sw-toggle with a checkbox), not a bare button.
 *   3. A noise card header reads: reset, random, eye, trash.
 *   4. Change / Change type on noise, effect and mirror cards is an icon button (Lucide shelving-unit).
 * The reset-arrow spacing (item 2) needs real layout: tests/e2e/panel-chrome.spec.js and
 * tests/e2e/touch/panel-chrome-touch.spec.js.
 */
describe('Panel chrome', () => {
  let runtime; let win; let doc; let app;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    app = win.app;
    win.Vectura.LiveGate.reset();
    await wait();
  });
  afterEach(() => { app.ui.effects?.dispose?.(); runtime?.cleanup?.(); runtime = null; });

  const addAndBuild = (type) => {
    const id = app.engine.addLayer(type);
    app.engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };

  describe('1. Live is a toggle switch', () => {
    test('it uses the shared pill switch with a checkbox, keeps role and aria-checked, and toggles Live', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      const sw = () => doc.querySelector('.live-gate .live-gate-switch');
      const box = () => sw().querySelector('input[type="checkbox"]');
      expect(sw().tagName).toBe('LABEL');
      expect(sw().classList.contains('sw-toggle')).toBe(true);
      expect(sw().getAttribute('role')).toBe('switch');
      expect(sw().querySelector('.sw-track')).toBeTruthy();
      expect(sw().querySelector('.sw-thumb')).toBeTruthy();
      expect(doc.querySelector('.live-gate-label').textContent).toBe('Live');
      expect(sw().getAttribute('aria-checked')).toBe('true');
      expect(box().checked).toBe(true);
      // Keyboard: the checkbox is a real, focusable form control.
      expect(box().disabled).toBe(false);
      expect(box().tabIndex).toBeGreaterThanOrEqual(0);

      box().click();
      expect(win.Vectura.LiveGate.isLive(layer)).toBe(false);
      expect(sw().getAttribute('aria-checked')).toBe('false');
      expect(box().checked).toBe(false);
      expect(doc.querySelector('.live-gate-hint').hidden).toBe(false);
      expect(doc.querySelector('.live-gate-hint').textContent).toBe('Paused until Generate');

      // The visible "Live" word flips it back.
      doc.querySelector('.live-gate-label').click();
      expect(win.Vectura.LiveGate.isLive(layer)).toBe(true);
      expect(sw().getAttribute('aria-checked')).toBe('true');
      expect(box().checked).toBe(true);
    });

    test('setLive from code keeps the checkbox in step', () => {
      const layer = addAndBuild('flowfield');
      win.Vectura.LiveGate.setLive(app, layer, false);
      expect(doc.querySelector('.live-gate-switch input').checked).toBe(false);
      expect(doc.querySelector('.live-gate-switch').getAttribute('aria-checked')).toBe('false');
    });
  });

  describe('3. noise card header order', () => {
    test('reset, random, eye, trash; reset and random left the card body and still work', () => {
      const layer = addAndBuild('wavetable');
      const card = doc.querySelector('#dynamic-controls .noise-card');
      expect(card).toBeTruthy();
      const actions = card.querySelector('.noise-header .noise-actions');
      const order = Array.from(actions.children).map((b) => (
        b.classList.contains('noise-reset') ? 'reset'
          : b.classList.contains('noise-rand') ? 'random'
            : b.dataset.act === 'toggle' ? 'eye'
              : b.dataset.act === 'delete' ? 'trash' : b.className));
      expect(order).toEqual(['reset', 'random', 'eye', 'trash']);
      expect(card.querySelector('.pendulum-controls .noise-reset')).toBeNull();
      expect(card.querySelector('.noise-tools')).toBeNull();

      const noise = layer.params.noises[0];
      const before = noise.amplitude;
      noise.amplitude = before + 5;
      app.ui.buildControls();
      doc.querySelector('#dynamic-controls .noise-card .noise-header .noise-reset').click();
      expect(app.engine.getActiveLayer().params.noises[0].amplitude).toBe(before);
    });
  });

  describe('4. Change type is a shelving-unit icon button', () => {
    test('noise card: the type trigger shows the icon, not the word, and still opens the picker', () => {
      addAndBuild('wavetable');
      const trigger = doc.querySelector('#dynamic-controls [data-noise-type-trigger]');
      const change = trigger.querySelector('.fx-type-change');
      expect(change.querySelector('svg[data-icon="shelving-unit"]')).toBeTruthy();
      expect(change.textContent.trim()).toBe('');
      expect(trigger.getAttribute('aria-label')).toMatch(/Change noise type$/);
      expect(trigger.getAttribute('title')).toBe('Change noise type');
      trigger.click();
      expect(doc.querySelector('#dynamic-controls .fx-noise-picker')).toBeTruthy();
    });

    test('effect card: Change type is an icon button with an accessible name and opens the type picker', async () => {
      const layer = addAndBuild('harmonograph');
      app.ui.effects.run('add', { ownerIds: [layer.id], type: 'ripple' });
      await wait();
      doc.getElementById('fx-tab-effects').click();
      const btn = doc.querySelector('.fx-editor [data-act="change-type"]');
      expect(btn.querySelector('svg[data-icon="shelving-unit"]')).toBeTruthy();
      expect(btn.textContent.trim()).toBe('');
      expect(btn.getAttribute('aria-label')).toBe('Change effect type');
      expect(btn.getAttribute('title')).toBe('Change effect type');
      btn.click();
      expect(doc.querySelectorAll('.fx-editor .vx-type-card').length).toBeGreaterThan(3);
    });

    test('the icon is the Lucide shelving-unit drawing', () => {
      const svg = win.Vectura.Icons.misc.shelvingUnit(16);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('<path d="M12 12V9a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/>');
      expect(svg).toContain('<path d="M4 2v20"/>');
      expect(svg).toContain('stroke="currentColor"');
    });
  });
});
